import { createPool, runInTransaction, insert } from '../src/db.js'
import { hashPassword } from '../src/passwords.js'

const catalog = [
  ['Solid oak','Hardwood','Oak','Honey',7.5],
  ['Luxury vinyl plank','Vinyl','Wood grain','Ash',4.25],
  ['Porcelain tile','Tile','Porcelain','Ivory',3.95,'12" x 24"'],
  ['Ceramic tile','Tile','Ceramic','Blue',2.75,'12" x 12"'],
  ['Loop carpet','Carpet','Nylon','Sand',3.25],
  ['Engineered walnut','Engineered wood','Walnut','Brown',6],
  ['Maple laminate','Laminate','Maple','Natural',42,null,'box',20]
]
const day = 86400000
const now = Date.now()
const stamp = ms => new Date(ms).toISOString().slice(0,19).replace('T',' ')
const date = ms => stamp(ms).slice(0,10)

async function seed(db) {
  const products = []
  for (const [name,category,material,color,unit_price,dimensions = null,unit = 'sqft',coverage = null] of catalog) {
    const id = await insert(db, 'products', { name, category, material, color, unit_price,
      dimensions, unit, coverage, brand: 'Lake Flooring' })
    const [row] = await db.query('SELECT * FROM products WHERE id=?', [id])
    products.push(row)
  }
  const clients = []
  for (const [first_name, last_name] of [['Lee','Bell'],['Jo','Diaz'],['Sam','Park'],['Alex','Lane']]) {
    const address = (clients.length + 1) + ' Pine St, Detroit, MI'
    const id = await insert(db, 'users', { first_name, last_name, address, phone: '313-555-0100',
      card_token: 'tok_visa', password_hash: await hashPassword(process.env.DEMO_PASSWORD),
      email: first_name.toLowerCase() + '@example.org' })
    clients.push({ id, address })
  }
  // Leave the last client inactive and three requests unquoted.
  async function project(client, product, area, daysAgo, paidHours, actual) {
    const issued = now - daysAgo * day
    const scheduled = date(issued - day)
    const project_id = await insert(db, 'projects', { client_id: client.id, service_address: client.address,
      preferred_start: scheduled, budget: 5000, created_at: stamp(actual ? issued - 5*day : now),
      status: actual ? 'accepted' : 'requested' })
    const room_id = await insert(db, 'rooms', { project_id, name: 'Den', product_id: product.id, area, removal: false })
    if (!actual) return
    const quote_id = await insert(db, 'quotes', { project_id, scheduled_start: scheduled, labor: 300,
      created_at: stamp(issued - 4*day) })
    const material_id = await insert(db, 'materials', { quote_id, room_id, product_id: product.id,
      product_snapshot: JSON.stringify(product), waste_percent: 10, quantity: area * 11 / 10, unit_price: product.unit_price })
    const accepted_at = stamp(issued - 3*day)
    await insert(db, 'negotiations', { project_id, quote_id, author_id: client.id, action: 'accept', created_at: accepted_at })
    const order_id = await insert(db, 'orders', { project_id, quote_id, accepted_at, status: 'completed',
      installed_on: scheduled, completed_on: date(issued) })
    await insert(db, 'installations', { material_id, actual_quantity: actual, installed_area: area })
    const bill_id = await insert(db, 'bills', { order_id, created_at: stamp(issued) })
    const [quote] = await db.query('SELECT total FROM quote_totals WHERE id=?', [quote_id])
    const version_id = await insert(db, 'bill_versions', { bill_id, amount: quote.total,
      note: 'As quoted', created_at: stamp(issued) })
    if (paidHours) await insert(db, 'payments', { bill_id, version_id, paid_at: stamp(issued + paidHours * 3600000) })
  }
  await project(clients[0], products[0], 500, 6, 4, 620)
  await project(clients[0], products[1], 300, 12, 8, 325)
  await project(clients[1], products[2], 500, 10, null, 540)
  await project(clients[1], products[3], 200, 21, null, 220)
  for (const product of products.slice(0,3)) await project(clients[2], product, 250, -15)
}

if (!process.env.DEMO_PASSWORD?.trim() || process.env.DEMO_PASSWORD.length < 12 || process.env.DEMO_PASSWORD.length > 128)
  throw Error('Set DEMO_PASSWORD (12–128 characters)')
const pool = createPool()
try {
  await runInTransaction(pool, seed)
} catch (error) {
  console.error(error.code)
  process.exitCode = 1
} finally {
  await pool.end()
}
