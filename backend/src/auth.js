import { randomBytes, createHash } from 'node:crypto'
import { verify } from '@node-rs/argon2'
import { hashPassword, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH } from './passwords.js'
import { insert, TABLE } from './db.js'
import { ROLE } from './workflow.js'
import { check } from './errors.js'
import { Type, object, text, id, choice, nullable } from './schema.js'

const credentials = {
  email: Type.String({ format: 'email', maxLength: 254 }),
  password: Type.String({
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
    pattern: '\\S',
    format: 'password'
  })
}

const contact = {
  first_name: text(80),
  last_name: text(80),
  address: text(300),
  phone: Type.String({ pattern: '^(?=(?:[^0-9]*[0-9]){7})[+0-9 ().-]{7,30}$' })
}

export const profile = object({
  id,
  role: choice(ROLE.client, ROLE.contractor),
  email: credentials.email,
  ...contact,
  address: nullable(contact.address),
  phone: nullable(contact.phone)
})

const publicAccess = {
  public: true,
  config: { rateLimit: { max: 15, timeWindow: '1 minute' } }
}

export const accountRoutes = [
  {
    method: 'POST',
    url: '/register',
    summary: 'Register a client with a simulated card',
    ...publicAccess,
    body: object({ ...credentials, ...contact, card_token: choice('tok_visa', 'tok_mastercard') }),
    handler: registerClient
  },
  {
    method: 'POST',
    url: '/login',
    summary: 'Start a 24-hour session',
    ...publicAccess,
    body: object(credentials),
    response: object({ token: text(), user: profile }),
    handler: startSession
  },
  {
    method: 'GET',
    url: '/me',
    summary: 'Get current profile',
    response: profile,
    handler: async (request) => request.user
  },
  {
    method: 'POST',
    url: '/logout',
    summary: 'Revoke current session',
    handler: revokeSession
  }
]

const PROFILE_FIELDS = Object.keys(profile.properties).join(', ')
const SELECT_PROFILE = `SELECT ${PROFILE_FIELDS} FROM users WHERE id=?`
const SELECT_ACCOUNT = `SELECT ${PROFILE_FIELDS}, password_hash FROM users WHERE email=?`
const SELECT_SESSION = `
  SELECT ${PROFILE_FIELDS}
  FROM users JOIN sessions ON users.id=user_id
  WHERE digest=? AND expires_at>NOW()`
const DELETE_EXPIRED = 'DELETE FROM sessions WHERE expires_at<=NOW()'
const CREATE_SESSION = 'INSERT INTO sessions VALUES (?,?,NOW()+INTERVAL 1 DAY)'
const REVOKE_SESSION = 'DELETE FROM sessions WHERE digest=?'

const SESSION_TOKEN = /^Bearer ([a-f0-9]{64})$/i
const TOKEN_ENCODING = 'hex'
const DIGEST_ALGORITHM = 'sha256'
const AUTH_ERROR = {
  missing: 'Bearer token required',
  expired: 'Invalid or expired session',
  forbidden: 'Access denied',
  credentials: 'Invalid credentials'
}

export async function authenticate(request) {
  const digest = readSessionDigest(request)
  const [user] = await request.server.db.query(SELECT_SESSION, [digest])
  check(user, AUTH_ERROR.expired, 401)

  const { role } = request.routeOptions.config
  check(!role || role === user.role, AUTH_ERROR.forbidden, 403)
  request.user = user
}

export async function getProfile(db, userId) {
  const [user] = await db.query(SELECT_PROFILE, [userId])
  return user
}

async function registerClient({ server, body }) {
  const { password, ...client } = body
  const password_hash = await hashPassword(password)
  const clientId = await insert(server.db, TABLE.users, { ...client, password_hash })
  return { id: clientId }
}

async function startSession({ server, body }) {
  const { db } = server
  const user = await verifyCredentials(db, body)
  const token = randomBytes(32).toString(TOKEN_ENCODING)

  await db.query(DELETE_EXPIRED)
  await db.query(CREATE_SESSION, [hashToken(token), user.id])
  return { token, user }
}

async function verifyCredentials(db, { email, password }) {
  const [account] = await db.query(SELECT_ACCOUNT, [email])
  check(account && (await verify(account.password_hash, password)), AUTH_ERROR.credentials, 401)

  const { password_hash, ...user } = account
  return user
}

async function revokeSession(request) {
  const digest = readSessionDigest(request)
  await request.server.db.query(REVOKE_SESSION, [digest])
  return { id: request.user.id }
}

function readSessionDigest({ headers }) {
  const match = SESSION_TOKEN.exec(headers.authorization)
  check(match, AUTH_ERROR.missing, 401)
  return hashToken(match[1])
}

function hashToken(token) {
  return createHash(DIGEST_ALGORITHM).update(token).digest()
}
