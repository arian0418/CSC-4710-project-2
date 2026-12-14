import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { build } from '../src/app.js'
import { createPool } from '../src/db.js'

const PASSWORD = 'local test only!'
const ADMIN_EMAIL = 'anna@example.org'
const OTHER_EMAIL = 'other@example.org'
const PROJECTS = '/projects'
const PRODUCTS = '/products'
const REGISTER = '/register'
const LOGIN = '/login'
const SCHEMA_FILE = new URL('../../db/schema.sql', import.meta.url)
const client = {
  first_name: 'Pat',
  last_name: 'Smith',
  address: '1 Main',
  phone: '555-1234',
  card_token: 'tok_visa',
  email: 'pat@example.org',
  password: PASSWORD
}

const oak = {
  name: 'Oak',
  category: 'Wood',
  brand: 'Mill',
  material: 'Oak',
  color: 'Brown',
  unit_price: 4,
  unit: 'sqft'
}
const project = { service_address: '1 Main', preferred_start: '2026-03-01', budget: 3000 }
const den = { name: 'Den', area: 500, removal: true }
const bath = { name: 'Bath', length_ft: 3, width_ft: 4, removal: false }
const photo = {
  mime: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
}
const bill = { amount: 2500, note: 'Repair' }

assert.equal(process.env.DATABASE, 'flooring_test', 'Use a disposable DATABASE=flooring_test')
const db = createPool()
const app = await build(db)
after(() => app.close())

await initializeDatabase()
const guest = createClient()
const anna = await login(ADMIN_EMAIL)
await guest.post(REGISTER, client)
await guest.post(REGISTER, { ...client, email: OTHER_EMAIL })

test('registration, sessions and catalog permissions', async () => {
  const spec = await guest.get('/docs/json')
  assert.ok(spec.paths[PRODUCTS].post)
  await guest.get(PRODUCTS, 401)
  await guest.post(REGISTER, { ...client, role: 'contractor' }, 400)
  await guest.post(REGISTER, client, 409)
  await guest.post(LOGIN, { email: client.email, password: 'incorrect password' }, 401)

  const session = await login(client.email)
  await session.post(PRODUCTS, oak, 403)
  await session.post('/logout')
  await session.get('/me', 401)
})

test('multi-room request through payment', async (context) => {
  const pat = await login(client.email)
  const other = await login(OTHER_EMAIL)
  const { id: oakId } = await anna.post(PRODUCTS, oak)
  assert.equal((await pat.get(PRODUCTS))[0].unit_price, '4.00')

  const url = await submitProject(pat, oakId)
  await other.get(url, 404)
  await context.test('photo limits and ownership', () => verifyPhotos({ pat, other, url }))
  const agreement = await negotiateQuote({ pat, url, oakId })
  await context.test('installation requires all actuals', () => completeOrder(url, agreement))
  await context.test('dispute, revision and concurrent payment', () => verifyBilling(pat, url))
  await context.test('accepted quote, 10% overrun and dashboard permissions', () =>
    verifyReports(pat, agreement.order)
  )
  await context.test('validation and rollback', () => verifyRollback(pat, oakId))
  await context.test('rejection and cancellation', () => verifyClosure(pat, oakId))
  await context.test('retirement preserves agreements', () => verifyRetirement({ pat, url, oakId }))
})

test('demo dashboard covers ties, unpaid aging, grace periods and inactive clients', async () => {
  runScript('scripts/seed.js', { DEMO_PASSWORD: PASSWORD })
  const shoppers = await report('window-shoppers')
  assert.equal(shoppers.find((row) => row.first_name === 'Sam').requests, 3)
  assert.equal((await report('popular')).at(-1).installed_area, '0.00')
  assert.equal((await report('problem-customers'))[0].overdue_bills, 2)

  await payWithinGracePeriod()
  assert.deepEqual(await report('problem-customers'), [])
  const excellent = await report('excellent-customers')
  assert.equal(excellent.find((row) => row.first_name === 'Lee').average_hours, '6.00')

  await db.query('UPDATE installations SET installed_area=1 WHERE installed_area=12')
  await db.query('UPDATE installations SET installed_area=490 WHERE actual_quantity=605')
  assert.equal((await report('largest')).length, 2)
})

async function submitProject(pat, oakId) {
  const rooms = [den, bath].map((room) => ({ ...room, product_id: oakId }))
  const { id } = await pat.post(PROJECTS, { ...project, rooms })
  const url = `${PROJECTS}/${id}`
  const details = await pat.get(url)
  assert.equal(details.total_area, '512.00')
  return url
}

async function verifyPhotos({ pat, other, url }) {
  const photos = url + '/photos'
  const first = await pat.post(photos, photo)
  for (let count = 1; count < 5; count++) {
    await pat.post(photos, photo)
  }
  await pat.post(photos, photo, 409)

  const download = photos + '?photo_id=' + first.id
  assert.deepEqual(await pat.get(download), photo)
  await other.get(download, 404)
}

async function negotiateQuote({ pat, url, oakId }) {
  const quote = await prepareQuote(url, oakId)
  const quotes = url + '/quotes'
  const responses = url + '/responses'
  const first = await anna.post(quotes, quote)
  await pat.post(responses, { action: 'counter', quote_id: first.id, note: 'Less labor?' })

  const second = await anna.post(quotes, { ...quote, labor: 100 })
  await pat.post(responses, { action: 'accept', quote_id: first.id }, 409)
  await pat.assertSingleSuccess(responses, { action: 'accept', quote_id: second.id })

  await anna.put(PRODUCTS + '/' + oakId, { ...oak, unit_price: 7 })
  const agreement = await pat.get(url)
  assert.equal(agreement.materials[0].product_snapshot.unit_price, '4.00')
  assert.equal(agreement.quotes[0].total, '2420.00')
  assert.equal(agreement.quotes[1].total, '2320.00')
  assert.equal(agreement.order.quote_id, second.id)
  return agreement
}

async function prepareQuote(url, oakId) {
  const { rooms } = await anna.get(url)
  const box = await anna.post(PRODUCTS, { ...oak, unit: 'box', coverage: 10, unit_price: 15 })
  return {
    scheduled_start: '2026-03-03',
    labor: 200,
    charges: [{ label: 'Discount', amount: -10 }],
    materials: [
      { room_id: rooms[0].id, product_id: oakId, waste_percent: 10 },
      { room_id: rooms[1].id, product_id: box.id, waste_percent: 10 }
    ]
  }
}

async function completeOrder(url, { order, materials }) {
  const path = url + '/order'
  await anna.post(url + '/bills', bill, 409)
  await anna.post(path, { status: 'in_progress', installed_on: '2026-03-03' })

  const [wood, boxes] = materials.filter((item) => item.quote_id === order.quote_id)
  const installations = [
    { material_id: wood.id, actual_quantity: 605, installed_area: 500 },
    { material_id: boxes.id, actual_quantity: 2, installed_area: 12 }
  ]
  const completion = { status: 'completed', completed_on: '2026-03-05' }
  await anna.post(path, { ...completion, installations: installations.slice(0, 1) }, 400)
  await anna.post(path, { ...completion, installations })
}

async function verifyBilling(pat, url) {
  const bills = url + '/bills'
  const messages = url + '/messages'
  const payments = url + '/payments'
  const { id: version_id } = await anna.post(bills, bill)
  await pat.post(messages, { version_id, note: 'Why?' })
  await anna.post(messages, { version_id, note: 'Repairs' })
  assert.equal((await pat.get(url)).bill.status, 'disputed')

  const revision = await anna.post(bills, { version_id, amount: 2400, note: 'Credit' })
  await pat.post(payments, { version_id }, 409)
  await pat.assertSingleSuccess(payments, { version_id: revision.id })
  await anna.post(bills, { ...bill, version_id: revision.id }, 409)

  const history = await pat.get(url)
  assert.equal(history.versions.length, 2)
  assert.equal(history.messages.length, 2)
  assert.equal(history.bill.status, 'paid')
}

function report(name) {
  return anna.get('/dashboard/' + name)
}

async function verifyReports(pat, order) {
  await pat.get('/dashboard/inactive', 403)
  await anna.get('/dashboard/sales?month=2026-13', 400)
  assert.equal((await report('best-customers'))[0].total_paid, '2400.00')
  assert.deepEqual(await report('window-shoppers'), [])
  const month = order.accepted_at.slice(0, 7)
  assert.equal((await report('sales?month=' + month))[0].quoted_amount, '2320.00')
  assert.equal((await report('inactive')).length, 1)
  assert.equal((await report('largest'))[0].total_area, '512.00')
  assert.equal((await report('popular'))[0].installed_area, '500.00')
  assert.equal((await report('overruns'))[0].additional_cost, '220.00')
  assert.deepEqual(await report('overdue'), [])
  assert.deepEqual(await report('problem-customers'), [])
  assert.equal((await report('excellent-customers'))[0].bills, 1)
}

async function payWithinGracePeriod() {
  const bills = await report('overdue')
  assert.equal(bills.length, 2)
  const youngerBill = bills[1]
  const [current] = await db.query('SELECT project_id, version_id FROM billing WHERE id=?', [
    youngerBill.bill_id
  ])
  const jo = await login('jo@example.org')
  await jo.post(`${PROJECTS}/${current.project_id}/payments`, { version_id: current.version_id })
}

async function verifyRollback(pat, oakId) {
  const room = { ...den, product_id: oakId }
  const valid = { ...project, rooms: [room] }
  const before = await pat.get(PROJECTS)

  await pat.post(PROJECTS, { ...valid, budget: null }, 400)
  await pat.post(PROJECTS, { ...valid, preferred_start: '2026-02-29' }, 400)
  await pat.post(PROJECTS, { ...valid, rooms: [{ ...room, length_ft: 10, width_ft: 50 }] }, 400)
  await pat.post(PROJECTS, { ...valid, rooms: [room, { ...room, product_id: 9999 }] }, 400)
  assert.deepEqual(await pat.get(PROJECTS), before)
}

async function verifyClosure(pat, oakId) {
  const request = { ...project, rooms: [{ ...den, product_id: oakId }] }
  const first = await pat.post(PROJECTS, request)
  const responses = `${PROJECTS}/${first.id}/responses`
  await anna.post(responses, { action: 'reject' }, 400)
  await anna.post(responses, { action: 'reject', note: 'No availability' })
  await pat.post(responses, { action: 'cancel' }, 409)

  const second = await pat.post(PROJECTS, request)
  await pat.post(`${PROJECTS}/${second.id}/responses`, { action: 'cancel' })
}

async function verifyRetirement({ pat, url, oakId }) {
  await anna.put(PRODUCTS + '/' + oakId, { ...oak, active: false })
  await pat.post(PROJECTS, { ...project, rooms: [{ ...den, product_id: oakId }] }, 400)
  const products = await pat.get(PRODUCTS)
  assert.equal(
    products.some((item) => item.id === oakId),
    false
  )
  const history = await pat.get(url)
  assert.equal(history.materials[0].product_snapshot.active, true)
}

async function initializeDatabase() {
  const schema = readFileSync(SCHEMA_FILE, 'utf8')
  for (const statement of schema.split(';')) {
    if (statement.trim()) await db.query(statement)
  }
  runScript('scripts/admin.js', { ADMIN_EMAIL, ADMIN_PASSWORD: PASSWORD })
}

function runScript(script, settings) {
  execFileSync(process.execPath, [script], { env: { ...process.env, ...settings } })
}

async function login(email) {
  const { token } = await guest.post(LOGIN, { email, password: PASSWORD })
  return createClient(token)
}

function createClient(token) {
  const headers = token ? { authorization: 'Bearer ' + token } : {}
  async function request(options, status = 200) {
    const response = await app.inject({ ...options, headers })
    const failure = `${options.method} ${options.url}`
    assert.equal(response.statusCode, status, failure)
    return response.json()
  }

  return {
    get: (url, status) => request({ method: 'GET', url }, status),
    post: (url, payload, status) => request({ method: 'POST', url, payload }, status),
    put: (url, payload, status) => request({ method: 'PUT', url, payload }, status),
    assertSingleSuccess: (url, payload) => assertSingleSuccess({ headers, url, payload })
  }
}

async function assertSingleSuccess(options) {
  const send = () => app.inject({ ...options, method: 'POST' })
  const responses = await Promise.all([send(), send()])
  const statuses = responses.map((response) => response.statusCode).sort()
  assert.deepEqual(statuses, [200, 409])
}
