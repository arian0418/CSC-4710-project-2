import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../src/app.js'
import { hashPassword } from '../src/passwords.js'
import { createPool, insert } from '../src/db.js'

assert.equal(process.env.DATABASE, 'flooring_test', 'Use a disposable DATABASE=flooring_test')
const db = createPool()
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

const project = {
  service_address: '1 Main', preferred_start: '2026-03-01', budget: 3000,
  rooms: [{ name: 'Den', area: 500, removal: true }, { name: 'Bath', length_ft: 3, width_ft: 4, removal: false }]
}

test('multi-room agreement, installation, billing and race protection', async () => {
  const payload = { ...project, rooms: project.rooms.map(r => ({ ...r, product_id: oak })) }
  const post = (token, path, data, status) => request(token, 'POST', path, data, status)
  const { id } = await post(pat, '/projects', payload)
  const url = '/projects/' + id
  const detail = () => request(pat, 'GET', url)
  const submit = (token, path, data, status) => post(token, url + '/' + path, data, status)
  await request(other, 'GET', url, undefined, 404)
  const { rooms, total_area } = await detail()
  assert.equal(total_area, '512.00')
  const photo = { mime: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=' }
  for (let n = 0; n < 5; n++) await submit(pat, 'photos', photo)
  await submit(pat, 'photos', photo, 409)
  assert.deepEqual(await request(pat, 'GET', url + '/photos?photo_id=1'), photo)
  const box = await post(anna, '/products', { ...product, unit: 'box', coverage: 10, unit_price: 15 })
  const quote = { scheduled_start: '2026-03-03', labor: 200, charges: [{ label: 'Discount', amount: -10 }],
    materials: rooms.map((r, i) => ({ room_id: r.id, product_id: i ? box.id : oak, waste_percent: 10 })) }
  const first = await submit(anna, 'quotes', quote)
  await submit(pat, 'responses', { action: 'counter', quote_id: first.id, note: 'Less labor?' })
  const second = await submit(anna, 'quotes', { ...quote, labor: 100 })
  await submit(pat, 'responses', { action: 'accept', quote_id: first.id }, 409)
  async function race(path, payload) {
    const send = () => app.inject({ url: url + '/' + path, method: 'POST', payload, headers: { authorization: 'Bearer ' + pat } })
    const responses = await Promise.all([send(), send()])
    assert.deepEqual(responses.map(r => r.statusCode).sort(), [200, 409])
  }
  await race('responses', { action: 'accept', quote_id: second.id })
  await request(anna, 'PUT', '/products/' + oak, { ...product, unit_price: 7 })
  const agreement = await detail()
  assert.equal(agreement.materials[0].product_snapshot.unit_price, '4.00')
  assert.equal(agreement.quotes[0].total, '2420.00')
  assert.equal(agreement.quotes[1].total, '2320.00')
  assert.equal(agreement.order.quote_id, second.id)
  const bill = { amount: 2500, note: 'Repair' }
  await submit(anna, 'bills', bill, 409)
  await submit(anna, 'order', { status: 'in_progress', installed_on: '2026-03-03' })
  const installations = agreement.materials.slice(2).map((m, i) => ({
    material_id: m.id, actual_quantity: i ? 2 : 605, installed_area: i ? 12 : 500 }))
  const completion = { status: 'completed', completed_on: '2026-03-05', installations }
  await submit(anna, 'order', { ...completion, installations: installations.slice(0,1) }, 400)
  await submit(anna, 'order', completion)
  const version = await submit(anna, 'bills', bill)
  const version_id = version.id
  await submit(pat, 'messages', { version_id, note: 'Why?' })
  await submit(anna, 'messages', { version_id, note: 'Repairs' })
  assert.equal((await detail()).bill.status, 'disputed')
  const revision = await submit(anna, 'bills', { version_id, amount: 2400, note: 'Credit' })
  await submit(pat, 'payments', { version_id }, 409)
  await race('payments', { version_id: revision.id })
  await submit(anna, 'bills', { ...bill, version_id: revision.id }, 409)
  const history = await detail()
  assert.equal(history.versions.length, 2)
  assert.equal(history.messages.length, 2)
  assert.equal(history.bill.status, 'paid')
})

test('dashboard uses the accepted version and counts exactly 10% overrun', async () => {
  const report = path => request(anna, 'GET', '/dashboard/' + path)
  await request(pat, 'GET', '/dashboard/inactive', undefined, 403)
  await request(anna, 'GET', '/dashboard/sales?month=2026-13', undefined, 400)
  assert.equal((await report('best-customers'))[0].total_paid, '2400.00')
  assert.deepEqual(await report('window-shoppers'), [])
  const month = new Date().toISOString().slice(0,7)
  assert.equal((await report('sales?month=' + month))[0].quoted_amount, '2320.00')
  assert.equal((await report('inactive')).length, 1)
  assert.equal((await report('largest'))[0].total_area, '512.00')
  assert.equal((await report('popular'))[0].installed_area, '500.00')
  assert.equal((await report('overruns'))[0].additional_cost, '220.00')
  assert.deepEqual(await report('overdue'), [])
  assert.deepEqual(await report('problem-customers'), [])
  assert.equal((await report('excellent-customers'))[0].bills, 1)
})

test('demo dashboard covers ties, unpaid aging, grace periods and inactive clients', async () => {
  const { execFileSync } = await import('node:child_process')
  execFileSync(process.execPath, ['scripts/seed.js'], { env: { ...process.env, DEMO_PASSWORD: password } })
  const report = path => request(anna, 'GET', '/dashboard/' + path)
  assert.equal((await report('window-shoppers'))[0].requests, 3)
  assert.equal((await report('popular')).at(-1).installed_area, '0.00')
  assert.equal((await report('problem-customers'))[0].overdue_bills, 2)
  const bills = await report('overdue')
  assert.equal(bills.length, 2)
  const [{ id, version_id }] = await db.query('SELECT * FROM billing WHERE id=?', [bills[1].bill_id])
  await request(await login('jo@example.org'), 'POST', '/projects/' +
    (await db.query('SELECT project_id FROM billing WHERE id=?', [id]))[0].project_id + '/payments', { version_id })
  assert.deepEqual(await report('problem-customers'), [])
  assert.equal((await report('excellent-customers')).find(row => row.first_name === 'Lee').average_hours, '6.00')
  await db.query('UPDATE installations SET installed_area=1 WHERE installed_area=12')
  await db.query('UPDATE installations SET installed_area=490 WHERE actual_quantity=605')
  assert.equal((await report('largest')).length, 2)
})

test('invalid requests roll back, terminal responses close requests, catalog retirement preserves history', async () => {
  const post = (payload, status) => request(pat, 'POST', '/projects', payload, status)
  const room = { ...project.rooms[0], product_id: oak }
  const valid = { ...project, rooms: [room] }
  const before = await request(pat, 'GET', '/projects')
  await post({ ...valid, budget: null }, 400)
  await post({ ...valid, preferred_start: '2026-02-29' }, 400)
  await post({ ...valid, rooms: [{ ...room, length_ft: 10, width_ft: 50 }] }, 400)
  await post({ ...valid, rooms: [room, { ...room, product_id: 9999 }] }, 400)
  assert.deepEqual(await request(pat, 'GET', '/projects'), before)
  const { id } = await post(valid)
  const path = '/projects/' + id + '/responses'
  await request(anna, 'POST', path, { action: 'reject' }, 400)
  await request(anna, 'POST', path, { action: 'reject', note: 'No availability' })
  await request(pat, 'POST', path, { action: 'cancel' }, 409)
  const second = await post(valid)
  await request(pat, 'POST', '/projects/' + second.id + '/responses', { action: 'cancel' })
  await request(anna, 'PUT', '/products/' + oak, { ...product, active: false })
  await post(valid, 400)
  assert.equal((await request(pat, 'GET', '/products')).some(item => item.id === oak), false)
  assert.equal((await request(pat, 'GET', '/projects/1')).materials[0].product_snapshot.active, true)
})
