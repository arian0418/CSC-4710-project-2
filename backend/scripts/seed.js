import { createPool, runInTransaction, insert, TABLE } from '../src/db.js'
import { hashPassword, validateSetupPassword } from '../src/passwords.js'
import { ORDER, PROJECT, RESPONSE } from '../src/workflow.js'
import { catalog, clients } from './fixtures.js'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const TODAY = Date.now()
const WASTE_PERCENT = 10
const PASSWORD_REQUIRED = 'Set DEMO_PASSWORD (12–128 characters)'
const SELECT_PRODUCT = 'SELECT * FROM products WHERE id=?'
const SELECT_TOTAL = 'SELECT total FROM quote_totals WHERE id=?'

validateSetupPassword(process.env.DEMO_PASSWORD, PASSWORD_REQUIRED)

const pool = createPool()
try {
  await runInTransaction(pool, seedDatabase)
} catch (error) {
  console.error(error.code)
  process.exitCode = 1
} finally {
  await pool.end()
}

async function seedDatabase(db) {
  const [oak, vinyl, porcelain, ceramic] = await seedProducts(db)
  const [lee, jo, sam] = await seedClients(db)

  const installations = [
    { client: lee, product: oak, area: 500, daysAgo: 6, paidHours: 4, actual: 620 },
    { client: lee, product: vinyl, area: 300, daysAgo: 12, paidHours: 8, actual: 325 },
    { client: jo, product: porcelain, area: 500, daysAgo: 10, actual: 540 },
    { client: jo, product: ceramic, area: 200, daysAgo: 21, actual: 220 }
  ]
  for (const installation of installations) {
    await seedInstallation(db, installation)
  }

  const scheduled = formatDate(TODAY + 14 * DAY)
  for (const product of [oak, vinyl, porcelain]) {
    await seedRequest(db, { client: sam, product, area: 250, scheduled })
  }
}

async function seedProducts(db) {
  const products = []
  for (const item of catalog) {
    const id = await insert(db, TABLE.products, { brand: 'Lake Flooring', unit: 'sqft', ...item })
    const [product] = await db.query(SELECT_PRODUCT, [id])
    products.push(product)
  }
  return products
}

async function seedClients(db) {
  const registered = []
  for (const client of clients) {
    const address = `${registered.length + 1} Pine St, Detroit, MI`
    const id = await insert(db, TABLE.users, {
      ...client,
      address,
      phone: '313-555-0100',
      card_token: 'tok_visa',
      password_hash: await hashPassword(process.env.DEMO_PASSWORD),
      email: `${client.first_name.toLowerCase()}@example.org`
    })
    registered.push({ id, address })
  }
  return registered
}

async function seedInstallation(db, installation) {
  const issued = TODAY - installation.daysAgo * DAY
  const scheduled = formatDate(issued - DAY)
  const request = await seedRequest(db, { ...installation, issued, scheduled })
  const agreement = { ...installation, ...request, issued, scheduled }

  const quote = await seedQuote(db, agreement)
  const orderId = await seedOrder(db, { ...agreement, ...quote })
  await seedBill(db, { ...agreement, ...quote, orderId })
}

async function seedRequest(db, { client, product, area, scheduled, issued }) {
  const projectId = await insert(db, TABLE.projects, {
    client_id: client.id,
    service_address: client.address,
    preferred_start: scheduled,
    budget: 5000,
    created_at: formatTimestamp(issued ? issued - 5 * DAY : TODAY),
    status: issued ? PROJECT.accepted : PROJECT.requested
  })

  const roomId = await insert(db, TABLE.rooms, {
    project_id: projectId,
    name: 'Den',
    product_id: product.id,
    area,
    removal: false
  })
  return { projectId, roomId }
}

async function seedQuote(db, { projectId, roomId, product, area, scheduled, issued }) {
  const quoteId = await insert(db, TABLE.quotes, {
    project_id: projectId,
    scheduled_start: scheduled,
    labor: 300,
    created_at: formatTimestamp(issued - 4 * DAY)
  })

  const materialId = await insert(db, TABLE.materials, {
    quote_id: quoteId,
    room_id: roomId,
    product_id: product.id,
    product_snapshot: JSON.stringify(product),
    waste_percent: WASTE_PERCENT,
    quantity: (area * (100 + WASTE_PERCENT)) / 100,
    unit_price: product.unit_price
  })
  return { quoteId, materialId }
}

async function seedOrder(db, installation) {
  const { client, projectId, quoteId, materialId, issued, scheduled, actual, area } = installation
  const agreement = { project_id: projectId, quote_id: quoteId }
  const accepted = formatTimestamp(issued - 3 * DAY)
  await insert(db, TABLE.negotiations, {
    ...agreement,
    author_id: client.id,
    action: RESPONSE.accept,
    created_at: accepted
  })
  const orderId = await insert(db, TABLE.orders, {
    ...agreement,
    accepted_at: accepted,
    status: ORDER.completed,
    installed_on: scheduled,
    completed_on: formatDate(issued)
  })
  await recordUsage(db, { materialId, actual, area })
  return orderId
}

async function recordUsage(db, { materialId, actual, area }) {
  await insert(db, TABLE.installations, {
    material_id: materialId,
    actual_quantity: actual,
    installed_area: area
  })
}

async function seedBill(db, { orderId, quoteId, issued, paidHours }) {
  const created_at = formatTimestamp(issued)
  const billId = await insert(db, TABLE.bills, { order_id: orderId, created_at })
  const [quote] = await db.query(SELECT_TOTAL, [quoteId])
  const versionId = await insert(db, TABLE.billVersions, {
    bill_id: billId,
    amount: quote.total,
    note: 'As quoted',
    created_at
  })

  if (paidHours) {
    await insert(db, TABLE.payments, {
      bill_id: billId,
      version_id: versionId,
      paid_at: formatTimestamp(issued + paidHours * HOUR)
    })
  }
}

function formatTimestamp(milliseconds) {
  return new Date(milliseconds).toISOString().slice(0, 19).replace('T', ' ')
}

function formatDate(milliseconds) {
  return formatTimestamp(milliseconds).slice(0, 10)
}
