import { check } from './errors.js'
import { ROLE } from './workflow.js'
import { insert } from './db.js'
import { T, object, text, choice, id, date, timestamp, nullable, decimal, list, amount } from './schema.js'

const orderStatus = choice('in_progress','completed','canceled')
const message = { version_id: id, note: text() }
export const orderHistory = {
  schema: {
    order: nullable(object({ id, project_id: id, quote_id: id, accepted_at: timestamp, status: text(),
      installed_on: nullable(date), completed_on: nullable(date), notes: nullable(text()) })),
    bill: nullable(object({ id, order_id: id, project_id: id, client_id: id, version_id: id, amount: decimal,
      status: choice('open','disputed','paid'), created_at: timestamp, paid_at: nullable(timestamp) })),
    versions: T.Array(object({ id, bill_id: id, created_at: timestamp, amount: decimal, note: text() })),
    messages: T.Array(object({ ...message, id, author_id: id, created_at: timestamp, action: choice('dispute','reply') }))
  },
  async read(db, projectId) {
    const [order] = await db.query('SELECT * FROM orders WHERE project_id=?', [projectId])
    const [bill] = await db.query('SELECT * FROM billing WHERE project_id=?', [projectId])
    const versions = bill ? await db.query('SELECT * FROM bill_versions WHERE bill_id=? ORDER BY id', [bill.id]) : []
    const messages = bill ? await db.query(`SELECT m.* FROM bill_messages m JOIN bill_versions v
      ON v.id=m.version_id WHERE v.bill_id=? ORDER BY m.id`, [bill.id]) : []
    return { order: order ?? null, bill: bill ?? null, versions, messages }
  }
}

const installation = object({ material_id: id, actual_quantity: amount(0.01),
  installed_area: amount(0.01, 99999999.99) })

async function updateOrder(db, { project, body }) {
  const [order] = await db.query('SELECT * FROM orders WHERE project_id=?', [project.id])
  check(order && ['scheduled','in_progress'].includes(order.status), 'No active order')
  const { status, notes, completed_on, installations } = body
  const installed = body.installed_on ?? order.installed_on
  if (status === 'completed') {
    check(installed && completed_on && installed <= completed_on && installations,
      'Provide ordered installation and completion dates and actuals', 400)
    const items = await db.query('SELECT id FROM materials WHERE quote_id=?', [order.quote_id])
    const remaining = new Set(items.map(item => item.id))
    for (const row of installations) {
      check(remaining.delete(row.material_id), 'Unknown or duplicate material', 400)
      await insert(db, 'installations', row)
    }
    check(!remaining.size, 'Supply actual usage for every material', 400)
  } else {
    check(!completed_on && !installations, 'Submit actuals at completion', 400)
  }
  await db.query('UPDATE orders SET status=?, installed_on=?, completed_on=?, notes=? WHERE id=?',
    [status, installed, completed_on ?? null, notes ?? order.notes, order.id])
  return { id: order.id }
}

async function current(db, project, versionId) {
  const [bill] = await db.query('SELECT * FROM billing WHERE project_id=?', [project.id])
  check(!bill?.paid_at, 'Already paid')
  check(bill?.version_id === versionId, 'Provide the current bill version_id')
  return bill
}


async function issueBill(db, {project, body }) {
    const [order] = await db.query("SELECT id FROM orders WHERE project_id=? AND status='completed'", [project.id])
    check(order, 'Complete the order first')
    const bill = await current(db, project, body.version_id)
    const bill_id = bill?.id ?? await insert(db, 'bills', { order_id: order.id })
    return { id: await insert(db, 'bill_versions', { bill_id, amount: body.amount, note: body.note }) }
}

async function addBillMessage(db, {project, user, body }) {
    const bill = await current(db, project, body.version_id)
    const client = user.role === 'client'
    check(client || bill.status === 'disputed', 'No dispute to reply to')
    return { id: await insert(db, 'bill_messages', { ...body, author_id: user.id, action: client ? 'dispute' : 'reply' }) }
}

async function payBill(db, {project, body, user }) {
    const bill = await current(db, project, body.version_id)
    const [client] = await db.query('SELECT card_token FROM users WHERE id=?', [user.id])
    check(client.card_token, 'Missing registered card')
    await insert(db, 'payments', { bill_id: bill.id, version_id: bill.version_id })
    return { id: bill.id }
}

export const orderRoutes = [
{method: 'POST', path: '/order', summary: 'Start, cancel or complete an order with actual usage per material',
    description: 'Completion needs installed_on (unless already recorded), completed_on and one entry per accepted material ID. Supply actual_quantity in selling units and installed_area in square feet.',
    role: ROLE.contractor, body: object({ status: orderStatus, installed_on: T.Optional(date),
      completed_on: T.Optional(date), notes: T.Optional(text()), installations: T.Optional(list(installation)) }), handler: updateOrder},
{method: 'POST', path: '/bills', summary: 'Issue final amount or revise using current version_id',
    description: 'The note explains credits or changes. Return value is the new version ID. Omit version_id on first issue.',
    role: ROLE.contractor, body: object({ amount: amount(), note: text(), version_id: T.Optional(id) }), handler: issueBill},
{method: 'POST', path: '/messages', summary: 'Dispute a bill as client or reply as contractor',
    body: object(message), handler: addBillMessage},
{method: 'POST', path: '/payments', summary: 'Pay current bill in full using registered test card',
    role: 'client', body: object({ version_id: id }), handler: payBill}
]
