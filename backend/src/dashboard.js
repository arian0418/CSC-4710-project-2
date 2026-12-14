import { readFileSync } from 'node:fs'
import { Type, id, object, text, decimal, timestamp, date, nullable } from './schema.js'
import { ROLE } from './workflow.js'

const QUERY_FILE = new URL('../../sql.txt', import.meta.url)
const INVALID_NUMBERING = 'Check dashboard query numbering in sql.txt'
const SALES = 'sales'
const POPULAR = 'popular'
const monthFilter = object({
  month: Type.String({ pattern: '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$', examples: ['2026-03'] })
})

const reports = {
  'best-customers': { completed_projects: id, total_paid: decimal },
  'window-shoppers': { requests: id },
  [SALES]: {
    project_id: id,
    service_address: text(),
    quote_id: id,
    accepted_at: timestamp,
    quoted_amount: decimal,
    scheduled_start: date,
    scheduled_end: nullable(date)
  },
  inactive: { email: text() },
  largest: {
    order_id: id,
    project_id: id,
    completed_on: date,
    total_area: decimal,
    total_price: decimal
  },
  [POPULAR]: { product_id: id, name: text(), installed_area: decimal },
  overruns: {
    project_id: id,
    product_id: id,
    product: text(),
    unit: text(),
    estimated: decimal,
    actual: decimal,
    percentage_difference: decimal,
    additional_cost: decimal
  },
  overdue: { bill_id: id, bill_date: timestamp, amount_due: decimal, days_outstanding: id },
  'problem-customers': { overdue_bills: id },
  'excellent-customers': { bills: id, total_paid: decimal, average_hours: decimal }
}
const client = { client_id: id, first_name: text(), last_name: text() }

const statements = readFileSync(QUERY_FILE, 'utf8').trim().split(/;\s*/).filter(Boolean)
export const dashboardRoutes = Object.entries(reports).map(buildReportRoute)

function buildReportRoute([path, fields], index) {
  const sql = statements[index]
  if (!sql?.startsWith(`-- ${index + 1}. `)) throw new Error(INVALID_NUMBERING)

  const reportFields = path === POPULAR ? fields : { ...client, ...fields }
  return {
    method: 'GET',
    url: '/dashboard/' + path,
    summary: sql.split('\n')[0].slice(3),
    role: ROLE.contractor,
    querystring: path === SALES ? monthFilter : undefined,
    response: Type.Array(object(reportFields)),
    handler: ({ server, query }) => server.db.query(sql, reportParameters(path, query))
  }
}

function reportParameters(path, { month }) {
  if (path !== SALES) return []

  const start = `${month}-01`
  return [start, start]
}
