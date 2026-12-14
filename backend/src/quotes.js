import { check } from './errors.js'
import { ROLE } from './workflow.js'
import { insert } from './db.js'
import { T, object, text, choice, id, date, timestamp, nullable, decimal, list, amount } from './schema.js'
import { product } from './catalog.js'

const responseActions = choice('accept','counter','reject','cancel')
const charge = { label: text(120), amount: amount(-999999999.99) }
const material = { room_id: id, product_id: id, waste_percent: amount(0, 100) }
const quote = {
  scheduled_start: date, scheduled_end: T.Optional(date), labor: amount(), note: T.Optional(text()),
  materials: list(object(material)), charges: T.Optional(T.Array(object(charge), { maxItems: 100 }))
}
export const quoteHistory = {
  schema: {
    quotes: T.Array(object({ id, project_id: id, created_at: timestamp, scheduled_start: date,
      scheduled_end: nullable(date), labor: decimal, note: nullable(text()), material_cost: decimal,
      other: decimal, total: decimal })),
    materials: T.Array(object({ ...material, id, quote_id: id, product_snapshot: product,
      waste_percent: decimal, quantity: decimal, unit_price: decimal, cost: decimal,
      actual_quantity: nullable(decimal), installed_area: nullable(decimal) })),
    charges: T.Array(object({ id, quote_id: id, label: text(), amount: decimal })),
    negotiations: T.Array(object({ id, project_id: id, quote_id: nullable(id), author_id: id,
      action: responseActions, note: nullable(text()), created_at: timestamp }))
  },
  async read(db, projectId) {
    const materials = await db.query(`SELECT m.*, i.actual_quantity, i.installed_area FROM materials m
      JOIN quotes q ON q.id=m.quote_id LEFT JOIN installations i ON i.material_id=m.id
      WHERE q.project_id=? ORDER BY m.id`, [projectId])
    for (const row of materials) row.product_snapshot = JSON.parse(row.product_snapshot)
    return {
      quotes: await db.query('SELECT * FROM quote_totals WHERE project_id=? ORDER BY id', [projectId]),
      materials,
      charges: await db.query('SELECT c.* FROM charges c JOIN quotes q ON c.quote_id=q.id WHERE q.project_id=? ORDER BY c.id', [projectId]),
      negotiations: await db.query('SELECT * FROM negotiations WHERE project_id=? ORDER BY id', [projectId])
    }
  }
}

async function issue(db, { project, body: { materials, charges = [], ...body } }) {
  check(['requested','countered'].includes(project.status), 'Awaiting a request or counterproposal')
  check(!body.scheduled_end || body.scheduled_end >= body.scheduled_start, 'Invalid schedule', 400)
  const rooms = await db.query('SELECT id FROM rooms WHERE project_id=?', [project.id])
  const remaining = new Set(rooms.map(r => r.id))
  check(rooms.length === materials.length, 'Include every room once', 400)
  const quote_id = await insert(db, 'quotes', { project_id: project.id, ...body })
  for (const item of materials) {
    check(remaining.delete(item.room_id), 'Unknown or duplicate room', 400)
    const [row] = await db.query('SELECT * FROM products WHERE id=? AND active', [item.product_id])
    check(row, 'Unknown or retired product', 400)
    const [estimate] = await db.query(`SELECT CASE WHEN ?='sqft' THEN ROUND(needed,2)
      ELSE CEIL(needed / ?) END quantity FROM (
        SELECT area * (100 + CAST(? AS DECIMAL(5,2))) / 100 needed FROM rooms WHERE id=?
      ) r`, [row.unit, row.coverage, item.waste_percent, item.room_id])
    await insert(db, 'materials', { ...item, quote_id, product_snapshot: JSON.stringify(row),
      quantity: estimate.quantity, unit_price: row.unit_price })
  }
  for (const row of charges) await insert(db, 'charges', { ...row, quote_id })
  const [totals] = await db.query('SELECT total FROM quote_totals WHERE id=?', [quote_id])
  check(Number(totals.total) >= 0, 'Discount exceeds price', 400)
  await db.query("UPDATE projects SET status='quoted' WHERE id=?", [project.id])
  return { id: quote_id }
}


async function respondToQuote(db, {project, body, user }) {
    const status = { accept: 'accepted', counter: 'countered', reject: 'rejected', cancel: 'canceled' }[body.action]
    check(['requested','countered','quoted'].includes(project.status), 'Request closed')
    if (user.role === 'contractor') {
      check(body.action === 'reject' && body.note, 'Contractor rejection requires an explanation', 400)
    } else if (body.action !== 'cancel') {
      check(project.status === 'quoted', 'No quote awaiting response')
      check(body.action !== 'counter' || body.note, 'Counterproposal requires a note', 400)
    }
    const [latest] = await db.query('SELECT MAX(id) id FROM quotes WHERE project_id=?', [project.id])
    check((body.quote_id ?? null) === latest.id, 'Provide the current quote_id')
    const responseId = await insert(db, 'negotiations', { ...body, project_id: project.id, author_id: user.id })
    await db.query('UPDATE projects SET status=? WHERE id=?', [status, project.id])
    if (status === 'accepted') await insert(db, 'orders', { project_id: project.id, quote_id: latest.id })
    return { id: responseId }
}

export const quoteRoutes = [
{method: 'POST', path: '/quotes', summary: 'Quote one product per room using current catalog prices',
    role: ROLE.contractor, body: object(quote),
    description: 'Use requested or substitute product IDs. Labor is a dollar amount. Negative charges are discounts. Waste is a percentage (10 means 10%).', handler: issue},
{method: 'POST', path: '/responses', summary: 'Respond to the latest quote or close an open request',
    description: 'Include the latest quote_id if one exists. Client counters and contractor rejections require a note. Acceptance creates an order. Returns the negotiation ID.',
    body: object({ action: responseActions, quote_id: T.Optional(id), note: T.Optional(text()) }), handler: respondToQuote}
]
