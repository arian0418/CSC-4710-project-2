import { check } from './errors.js'
import { ROLE, ORDER } from './workflow.js'
import { insert, TABLE } from './db.js'
import { Type, object, text, choice, id, timestamp, nullable, decimal, amount } from './schema.js'

const BILL = { open: 'open', disputed: 'disputed', paid: 'paid' }
const MESSAGE = { dispute: 'dispute', reply: 'reply' }
const message = { version_id: id, note: text() }

export const billingFields = {
  bill: nullable(
    object({
      id,
      order_id: id,
      project_id: id,
      client_id: id,
      version_id: id,
      amount: decimal,
      status: choice(...Object.values(BILL)),
      created_at: timestamp,
      paid_at: nullable(timestamp)
    })
  ),
  versions: Type.Array(
    object({ id, bill_id: id, created_at: timestamp, amount: decimal, note: text() })
  ),
  messages: Type.Array(
    object({
      ...message,
      id,
      author_id: id,
      created_at: timestamp,
      action: choice(...Object.values(MESSAGE))
    })
  )
}

export const billingRoutes = [
  {
    method: 'POST',
    path: '/bills',
    summary: 'Issue final amount or revise using current version_id',
    description:
      'The note explains credits or changes. Return value is the new version ID. Omit version_id on first issue.',
    role: ROLE.contractor,
    body: object({ amount: amount(), note: text(), version_id: Type.Optional(id) }),
    handler: issueBill
  },
  {
    method: 'POST',
    path: '/messages',
    summary: 'Dispute a bill as client or reply as contractor',
    body: object(message),
    handler: addBillMessage
  },
  {
    method: 'POST',
    path: '/payments',
    summary: 'Pay current bill in full using registered test card',
    role: ROLE.client,
    body: object({ version_id: id }),
    handler: payBill
  }
]

const SELECT_COMPLETED_ORDER = 'SELECT id FROM orders WHERE project_id=? AND status=?'
const SELECT_BILL = 'SELECT * FROM billing WHERE project_id=?'
const SELECT_CARD = 'SELECT card_token FROM users WHERE id=?'
const SELECT_VERSIONS = 'SELECT * FROM bill_versions WHERE bill_id=? ORDER BY id'
const SELECT_MESSAGES = `
  SELECT m.* FROM bill_messages m
  JOIN bill_versions v ON v.id=m.version_id
  WHERE v.bill_id=? ORDER BY m.id`

const BILL_ERROR = {
  incomplete: 'Complete the order first',
  paid: 'Already paid',
  outdated: 'Provide the current bill version_id',
  noDispute: 'No dispute to reply to',
  noCard: 'Missing registered card'
}

async function issueBill(db, { project, body }) {
  const [order] = await db.query(SELECT_COMPLETED_ORDER, [project.id, ORDER.completed])
  check(order, BILL_ERROR.incomplete)

  const bill = await getUnpaidBill(db, { project, body })
  const billId = bill?.id ?? (await insert(db, TABLE.bills, { order_id: order.id }))
  const versionId = await insert(db, TABLE.billVersions, {
    bill_id: billId,
    amount: body.amount,
    note: body.note
  })
  return { id: versionId }
}

async function addBillMessage(db, { project, user, body }) {
  const bill = await getUnpaidBill(db, { project, body })
  const isClient = user.role === ROLE.client
  check(isClient || bill.status === BILL.disputed, BILL_ERROR.noDispute)

  const id = await insert(db, TABLE.billMessages, {
    ...body,
    author_id: user.id,
    action: isClient ? MESSAGE.dispute : MESSAGE.reply
  })
  return { id }
}

async function payBill(db, { project, body, user }) {
  const bill = await getUnpaidBill(db, { project, body })
  const [client] = await db.query(SELECT_CARD, [user.id])
  check(client.card_token, BILL_ERROR.noCard)

  await insert(db, TABLE.payments, { bill_id: bill.id, version_id: bill.version_id })
  return { id: bill.id }
}

async function getUnpaidBill(db, { project, body }) {
  const [bill] = await db.query(SELECT_BILL, [project.id])
  check(!bill?.paid_at, BILL_ERROR.paid)
  // The first issue is the only case where both version IDs are absent.
  check(bill?.version_id === body.version_id, BILL_ERROR.outdated)
  return bill
}

export async function getBillingHistory(db, projectId) {
  const [bill] = await db.query(SELECT_BILL, [projectId])
  if (!bill) return { bill: null, versions: [], messages: [] }

  return {
    bill,
    versions: await db.query(SELECT_VERSIONS, [bill.id]),
    messages: await db.query(SELECT_MESSAGES, [bill.id])
  }
}
