import { check } from './errors.js'
import { ROLE, ORDER } from './workflow.js'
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
  list,
  amount
} from './schema.js'

const orderStatus = choice(ORDER.inProgress, ORDER.completed, ORDER.canceled)
export const orderSchema = nullable(
  object({
    id,
    project_id: id,
    quote_id: id,
    accepted_at: timestamp,
    status: text(),
    installed_on: nullable(date),
    completed_on: nullable(date),
    notes: nullable(text())
  })
)

const installation = object({
  material_id: id,
  actual_quantity: amount(0.01),
  installed_area: amount(0.01, 99999999.99)
})

export const orderRoutes = [
  {
    method: 'POST',
    path: '/order',
    summary: 'Start, cancel or complete an order with actual usage per material',
    description:
      'Completion needs installed_on (unless already recorded), completed_on and one entry per accepted material ID. Supply actual_quantity in selling units and installed_area in square feet.',
    role: ROLE.contractor,
    body: object({
      status: orderStatus,
      installed_on: Type.Optional(date),
      completed_on: Type.Optional(date),
      notes: Type.Optional(text()),
      installations: Type.Optional(list(installation))
    }),
    handler: updateOrder
  }
]

const ACTIVE_ORDERS = [ORDER.scheduled, ORDER.inProgress]
const SELECT_ORDER = 'SELECT * FROM orders WHERE project_id=?'
const SELECT_MATERIAL_IDS = 'SELECT id FROM materials WHERE quote_id=?'
const UPDATE_ORDER = `
  UPDATE orders SET status=?, installed_on=?, completed_on=?, notes=?
  WHERE id=?`

const ORDER_ERROR = {
  inactive: 'No active order',
  incomplete: 'Provide ordered installation and completion dates and actuals',
  premature: 'Submit actuals at completion',
  material: 'Unknown or duplicate material',
  missing: 'Supply actual usage for every material'
}

export async function getOrder(db, projectId) {
  const [order] = await db.query(SELECT_ORDER, [projectId])
  return order
}

async function updateOrder(db, { project, body }) {
  const order = await getOrder(db, project.id)
  check(ACTIVE_ORDERS.includes(order?.status), ORDER_ERROR.inactive)

  const installed = body.installed_on ?? order.installed_on
  validateCompletion(body, installed)
  if (body.status === ORDER.completed) {
    await recordInstallations(db, { quoteId: order.quote_id, installations: body.installations })
  }

  await db.query(UPDATE_ORDER, [
    body.status,
    installed,
    body.completed_on ?? null,
    body.notes ?? order.notes,
    order.id
  ])
  return { id: order.id }
}

function validateCompletion({ status, completed_on, installations }, installed) {
  if (status !== ORDER.completed) {
    check(!completed_on && !installations, ORDER_ERROR.premature, 400)
    return
  }

  const validDates = installed && completed_on && installed <= completed_on
  check(validDates && installations, ORDER_ERROR.incomplete, 400)
}

async function recordInstallations(db, { quoteId, installations }) {
  const materials = await db.query(SELECT_MATERIAL_IDS, [quoteId])
  const remaining = new Set(materials.map((material) => material.id))

  for (const installation of installations) {
    check(remaining.has(installation.material_id), ORDER_ERROR.material, 400)
    remaining.delete(installation.material_id)
    await insert(db, TABLE.installations, installation)
  }
  check(remaining.size === 0, ORDER_ERROR.missing, 400)
}
