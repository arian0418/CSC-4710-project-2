import { randomBytes, createHash } from 'node:crypto'
import { hash, verify, Algorithm } from '@node-rs/argon2'
import { insert } from './db.js'
import { T, object, text, id, choice, result, check } from './schema.js'

const digest = token => createHash('sha256').update(token).digest()
export const hashPassword = password => hash(password, {
  algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1
})
const credentials = {
  email: T.String({ format: 'email', maxLength: 254 }),
  password: T.String({ minLength: 12, maxLength: 128, pattern: '\\S', format: 'password' })
}
const contact = { first_name: text(80), last_name: text(80), address: text(300),
  phone: T.String({ pattern: '^[+0-9 ().-]{7,30}$' }) }
export const profile = object({ id, role: choice('client','contractor'), email: credentials.email,
  ...contact, address: { ...contact.address, nullable: true }, phone: { ...contact.phone, nullable: true } })
const fields = 'id, role, email, first_name, last_name, address, phone'

export async function authenticate(req) {
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization || '')
  check(match, 'Bearer token required', 401)
  const [user] = await req.server.db.query(
    `SELECT ${fields} FROM users JOIN sessions ON users.id=user_id
     WHERE digest=? AND expires_at>NOW()`, [digest(match[1])])
  check(user, 'Invalid or expired session', 401)
  const role = req.routeOptions.config.role
  check(!role || role === user.role, 'Access denied', 403)
  req.user = user
}

export function auth({ db, api }) {
  const config = { rateLimit: { max: 15, timeWindow: '1 minute' } }
  api('POST', '/register', 'Register a client with a simulated card', {
    public: true, config, body: object({ ...credentials, ...contact,
      card_token: choice('tok_visa','tok_mastercard') })
  }, async ({ body: { password, ...client } }) => ({
    id: await insert(db, 'users', { ...client, password_hash: await hashPassword(password) })
  }))

  api('POST', '/login', 'Start a 24-hour session', {
    public: true, config, body: object(credentials), response: object({ token: text(), user: profile })
  }, async ({ body }) => {
    const [row] = await db.query(`SELECT ${fields}, password_hash FROM users WHERE email=?`, [body.email])
    check(row && await verify(row.password_hash, body.password), 'Invalid credentials', 401)
    const { password_hash, ...user } = row
    const token = randomBytes(32).toString('hex')
    await db.query('DELETE FROM sessions WHERE expires_at<=NOW()')
    await db.query('INSERT INTO sessions VALUES (?,?,NOW()+INTERVAL 1 DAY)', [digest(token), user.id])
    return { token, user }
  })

  api('GET', '/me', 'Get current profile', { response: profile }, async req => req.user)
  api('POST', '/logout', 'Revoke current session', { response: result }, async req => {
    await db.query('DELETE FROM sessions WHERE digest=?', [digest(req.headers.authorization.slice(7))])
    return { id: req.user.id }
  })
}
