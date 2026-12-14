import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../src/app.js'
import { hashPassword } from '../src/auth.js'
import { database, insert } from '../src/db.js'

assert.equal(process.env.DATABASE, 'flooring_test', 'Use a disposable DATABASE=flooring_test')
const db = database()
await db.query('SELECT 1')
const app = await build(db)
after(() => app.close())
const ddl = readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8')
for (const sql of ddl.split(';')) if (sql.trim()) await db.query(sql)

const password = 'local test only!'
const client = { first_name: 'Pat', last_name: 'Smith', address: '1 Main', phone: '555-1234',
  card_token: 'tok_visa', email: 'pat@example.org', password }
const product = { name: 'Oak', category: 'Wood', brand: 'Mill', material: 'Oak',
  color: 'Brown', unit_price: 4, unit: 'sqft' }

async function request(token, method, url, payload, status = 200) {
  const headers = token ? { authorization: 'Bearer ' + token } : {}
  const r = await app.inject({ method, url, headers, payload })
  assert.equal(r.statusCode, status, method + ' ' + url + ' ' + r.body.slice(0, 300))
  return r.json()
}
const login = async email => (await request(null, 'POST', '/login', { email, password })).token
let anna, pat, other, oak

test('registration, sessions and catalog permissions', async () => {
  const spec = await request(null, 'GET', '/docs/json')
  assert.ok(spec.paths['/products'].post)
  await request(null, 'GET', '/products', undefined, 401)
  await request(null, 'POST', '/register', { ...client, role: 'contractor' }, 400)
  await request(null, 'POST', '/register', client)
  await request(null, 'POST', '/register', client, 409)
  await request(null, 'POST', '/register', { ...client, email: 'other@example.org' })
  await insert(db, 'users', { role: 'contractor', email: 'anna@example.org',
    first_name: 'Anna', last_name: 'Johnson', password_hash: await hashPassword(password) })
  pat = await login(client.email)
  anna = await login('anna@example.org')
  other = await login('other@example.org')
  await request(pat, 'POST', '/products', product, 403)
  oak = (await request(anna, 'POST', '/products', product)).id
  assert.equal((await request(pat, 'GET', '/products'))[0].unit_price, '4.00')
  const session = await login(client.email)
  await request(session, 'POST', '/logout')
  await request(session, 'GET', '/me', undefined, 401)
})
