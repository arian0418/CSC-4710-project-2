import { check } from './errors.js'
import { ROLE, PROJECT, RESPONSE, AWAITING_QUOTE, OPEN_PROJECTS } from './workflow.js'
import { insert, TABLE } from './db.js'
import {
  Type,
  object,
  text,
  choice,
  id,
  date,
  timestamp,
  nullable,
  decimal,
  list,
  amount
} from './schema.js'
import { productSchema, getActiveProduct } from './catalog.js'

const responseActions = choice(...Object.values(RESPONSE))
const chargeFields = { label: text(120), amount: amount(-999999999.99) }
const materialFields = { room_id: id, product_id: id, waste_percent: amount(0, 100) }

const quoteFields = {
  scheduled_start: date,
  scheduled_end: Type.Optional(date),
  labor: amount(),
  note: Type.Optional(text()),
  materials: list(object(materialFields)),
  charges: Type.Optional(Type.Array(object(chargeFields), { maxItems: 100 }))
}

export const quoteHistoryFields = {
  quotes: Type.Array(
    object({
      id,
      project_id: id,
      created_at: timestamp,
      scheduled_start: date,
      scheduled_end: nullable(date),
      labor: decimal,
      note: nullable(text()),
      material_cost: decimal,
      other: decimal,
      total: decimal
    })
  ),
  materials: Type.Array(
    object({
      ...materialFields,
      id,
      quote_id: id,
      product_snapshot: productSchema,
      waste_percent: decimal,
      quantity: decimal,
      unit_price: decimal,
      cost: decimal,
      actual_quantity: nullable(decimal),
      installed_area: nullable(decimal)
    })
  ),
  charges: Type.Array(object({ id, quote_id: id, label: text(), amount: decimal })),
  negotiations: Type.Array(
    object({
      id,
      project_id: id,
      quote_id: nullable(id),
      author_id: id,
      action: responseActions,
      note: nullable(text()),
      created_at: timestamp
    })
  )
}

export const quoteRoutes = [
  {
    method: 'POST',
    path: '/quotes',
    summary: 'Quote one product per room using current catalog prices',
    role: ROLE.contractor,
    body: object(quoteFields),
    description:
      'Use requested or substitute product IDs. Labor is a dollar amount. Negative charges are discounts. Waste is a percentage (10 means 10%).',
    handler: issueQuote
  },
  {
    method: 'POST',
    path: '/responses',
    summary: 'Respond to the latest quote or close an open request',
    description:
      'Include the latest quote_id if one exists. Client counters and contractor rejections require a note. Acceptance creates an order. Returns the negotiation ID.',
    body: object({
      action: responseActions,
      quote_id: Type.Optional(id),
      note: Type.Optional(text())
    }),
    handler: respondToQuote
  }
]

const NEXT_STATUS = {
  [RESPONSE.accept]: PROJECT.accepted,
  [RESPONSE.counter]: PROJECT.countered,
  [RESPONSE.reject]: PROJECT.rejected,
  [RESPONSE.cancel]: PROJECT.canceled
}

const QUOTE_ERROR = {
  unexpected: 'Awaiting a request or counterproposal',
  schedule: 'Invalid schedule',
  roomCount: 'Include every room once',
  room: 'Unknown or duplicate room',
  discount: 'Discount exceeds price',
  closed: 'Request closed',
  explanation: 'Contractor rejection requires an explanation',
  noQuote: 'No quote awaiting response',
  counter: 'Counterproposal requires a note',
  stale: 'Provide the current quote_id'
}

const SELECT_ROOMS = 'SELECT id FROM rooms WHERE project_id=?'
const SELECT_TOTAL = 'SELECT total FROM quote_totals WHERE id=?'
const SELECT_LATEST = 'SELECT MAX(id) id FROM quotes WHERE project_id=?'
const UPDATE_STATUS = 'UPDATE projects SET status=? WHERE id=?'
const ESTIMATE_QUANTITY = `
  SELECT CASE WHEN ?='sqft' THEN ROUND(needed,2)
              ELSE CEIL(needed / ?)
         END quantity
  FROM (
    SELECT area * (100 + CAST(? AS DECIMAL(5,2))) / 100 needed
    FROM rooms WHERE id=?
  ) estimate`

async function issueQuote(db, { project, body }) {
  validateQuote(project, body)
  const { materials, charges = [], ...terms } = body
  const rooms = await db.query(SELECT_ROOMS, [project.id])
  check(rooms.length === materials.length, QUOTE_ERROR.roomCount, 400)

  const quoteId = await insert(db, TABLE.quotes, { project_id: project.id, ...terms })
  await recordMaterials(db, { quoteId, rooms, materials })
  for (const charge of charges) {
    await insert(db, TABLE.charges, { ...charge, quote_id: quoteId })
  }

  const [totals] = await db.query(SELECT_TOTAL, [quoteId])
  check(Number(totals.total) >= 0, QUOTE_ERROR.discount, 400)
  await db.query(UPDATE_STATUS, [PROJECT.quoted, project.id])
  return { id: quoteId }
}

function validateQuote(project, { scheduled_start, scheduled_end }) {
  check(AWAITING_QUOTE.includes(project.status), QUOTE_ERROR.unexpected)
  check(!scheduled_end || scheduled_end >= scheduled_start, QUOTE_ERROR.schedule, 400)
}

async function recordMaterials(db, { quoteId, rooms, materials }) {
  const unquotedRooms = new Set(rooms.map((room) => room.id))
  for (const item of materials) {
    check(unquotedRooms.has(item.room_id), QUOTE_ERROR.room, 400)
    unquotedRooms.delete(item.room_id)
    const estimate = await estimateMaterial(db, item)
    await insert(db, TABLE.materials, { ...item, quote_id: quoteId, ...estimate })
  }
}

async function estimateMaterial(db, { product_id, waste_percent, room_id }) {
  const product = await getActiveProduct(db, product_id)
  const [estimate] = await db.query(ESTIMATE_QUANTITY, [
    product.unit,
    product.coverage,
    waste_percent,
    room_id
  ])
  return {
    product_snapshot: JSON.stringify(product),
    quantity: estimate.quantity,
    unit_price: product.unit_price
  }
}

async function respondToQuote(db, { project, body, user }) {
  validateResponse({ project, body, user })
  const [latest] = await db.query(SELECT_LATEST, [project.id])
  check((body.quote_id ?? null) === latest.id, QUOTE_ERROR.stale)

  const responseId = await insert(db, TABLE.negotiations, {
    ...body,
    project_id: project.id,
    author_id: user.id
  })

  const status = NEXT_STATUS[body.action]
  await db.query(UPDATE_STATUS, [status, project.id])
  if (status === PROJECT.accepted) {
    await insert(db, TABLE.orders, { project_id: project.id, quote_id: latest.id })
  }
  return { id: responseId }
}

function validateResponse({ project, body, user }) {
  check(OPEN_PROJECTS.includes(project.status), QUOTE_ERROR.closed)

  if (user.role === ROLE.contractor) {
    check(body.action === RESPONSE.reject && body.note, QUOTE_ERROR.explanation, 400)
    return
  }
  if (body.action === RESPONSE.cancel) return

  check(project.status === PROJECT.quoted, QUOTE_ERROR.noQuote)
  check(body.action !== RESPONSE.counter || body.note, QUOTE_ERROR.counter, 400)
}

const SELECT_MATERIALS = `
  SELECT m.*, i.actual_quantity, i.installed_area
  FROM materials m
  JOIN quotes q ON q.id=m.quote_id
  LEFT JOIN installations i ON i.material_id=m.id
  WHERE q.project_id=? ORDER BY m.id`
const SELECT_QUOTES = 'SELECT * FROM quote_totals WHERE project_id=? ORDER BY id'
const SELECT_CHARGES = `
  SELECT c.* FROM charges c JOIN quotes q ON c.quote_id=q.id
  WHERE q.project_id=? ORDER BY c.id`
const SELECT_NEGOTIATIONS = 'SELECT * FROM negotiations WHERE project_id=? ORDER BY id'

export async function getQuoteHistory(db, projectId) {
  const materials = await db.query(SELECT_MATERIALS, [projectId])
  return {
    quotes: await db.query(SELECT_QUOTES, [projectId]),
    materials: materials.map(parseProductSnapshot),
    charges: await db.query(SELECT_CHARGES, [projectId]),
    negotiations: await db.query(SELECT_NEGOTIATIONS, [projectId])
  }
}

function parseProductSnapshot(material) {
  return { ...material, product_snapshot: JSON.parse(material.product_snapshot) }
}
