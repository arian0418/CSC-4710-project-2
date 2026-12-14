import { check } from './errors.js'
import { insert, runInTransaction, TABLE } from './db.js'
import {
  object,
  Type,
  id,
  amount,
  decimal,
  date,
  text,
  list,
  choice,
  nullable,
  timestamp
} from './schema.js'
import { profile, getProfile } from './auth.js'
import { quoteHistoryFields, getQuoteHistory, quoteRoutes } from './quotes.js'
import { orderSchema, getOrder, orderRoutes } from './orders.js'
import { billingFields, getBillingHistory, billingRoutes } from './billing.js'
import { getActiveProduct } from './catalog.js'
import { photoRoutes } from './photos.js'
import { ROLE, PROJECT } from './workflow.js'

const roomFields = {
  name: text(100),
  product_id: id,
  removal: Type.Boolean(),
  pattern: Type.Optional(text(100)),
  current_floor: Type.Optional(text(100))
}

const dimension = amount(0.01, 99999.99)
const roomInput = Type.Union([
  object({ ...roomFields, area: amount(0.01, 99999999.99) }),
  object({ ...roomFields, length_ft: dimension, width_ft: dimension })
])

const roomOutput = object({
  ...roomFields,
  id,
  project_id: id,
  area: decimal,
  length_ft: nullable(decimal),
  width_ft: nullable(decimal),
  pattern: nullable(text()),
  current_floor: nullable(text())
})

const projectFields = {
  service_address: text(300),
  preferred_start: date,
  preferred_end: Type.Optional(date),
  budget: amount(),
  notes: Type.Optional(text())
}

const summaryFields = {
  ...projectFields,
  id,
  client_id: id,
  first_name: text(),
  last_name: text(),
  status: choice(...Object.values(PROJECT)),
  preferred_end: nullable(date),
  notes: nullable(text()),
  budget: decimal,
  created_at: timestamp,
  total_area: decimal,
  order_status: nullable(text()),
  bill_status: nullable(text())
}

const PROJECT_OVERVIEW = `
  SELECT p.*, u.first_name, u.last_name, o.status order_status, b.status bill_status,
         (SELECT SUM(area) FROM rooms WHERE project_id=p.id) total_area
  FROM projects p
  JOIN users u ON u.id=p.client_id
  LEFT JOIN orders o ON o.project_id=p.id
  LEFT JOIN billing b ON b.order_id=o.id`

const PROJECTS = '/projects'
const PROJECT_BY_ID = PROJECTS + '/:id'
const READ = 'GET'
const WRITE = 'POST'
const INVALID_RANGE = 'Invalid date range'
const UNKNOWN_PROJECT = 'Unknown project'

const SELECT_PROJECT = 'SELECT * FROM projects WHERE id=?'
const LOCK_PROJECT = SELECT_PROJECT + ' FOR UPDATE'
const SELECT_DETAILS = PROJECT_OVERVIEW + ' WHERE p.id=?'
const LIST_PROJECTS = PROJECT_OVERVIEW + ' WHERE ? OR p.client_id=? ORDER BY p.id DESC'
const SELECT_ROOMS = 'SELECT * FROM rooms WHERE project_id=? ORDER BY id'
const SELECT_PHOTOS = 'SELECT id,mime FROM photos WHERE project_id=? ORDER BY slot'

const projectDetails = {
  method: READ,
  path: '',
  summary: 'Get project, agreement and complete history',
  response: object({
    ...summaryFields,
    client: profile,
    rooms: Type.Array(roomOutput),
    photos: Type.Array(object({ id, mime: text() })),
    ...quoteHistoryFields,
    order: orderSchema,
    ...billingFields
  }),
  handler: getProjectDetails
}

const scopedRoutes = [
  projectDetails,
  ...photoRoutes,
  ...quoteRoutes,
  ...orderRoutes,
  ...billingRoutes
]

export const projectRoutes = [
  {
    method: WRITE,
    url: PROJECTS,
    summary: 'Request flooring for one or more rooms',
    role: ROLE.client,
    description:
      'Each room needs area in square feet OR length_ft and width_ft. Dates use YYYY-MM-DD.',
    body: object({ ...projectFields, rooms: list(roomInput) }),
    handler: (request) => runInTransaction(request.server.db, (db) => createProject(db, request))
  },
  {
    method: READ,
    url: PROJECTS,
    summary: 'List visible projects, newest first',
    response: Type.Array(object(summaryFields)),
    handler: listProjects
  },
  ...scopedRoutes.map(scopeToProject)
]

function scopeToProject({ path, handler, ...route }) {
  // Serialize changes on the project row before checking quote and bill versions.
  const selectProject = route.method === WRITE ? LOCK_PROJECT : SELECT_PROJECT
  return {
    ...route,
    url: PROJECT_BY_ID + path,
    handler({ server, params, user, body, query }) {
      return runInTransaction(server.db, async (db) => {
        const [project] = await db.query(selectProject, [params.id])
        const canView = user.role === ROLE.contractor || project?.client_id === user.id
        check(project && canView, UNKNOWN_PROJECT, 404)
        return handler(db, { project, user, body, query })
      })
    }
  }
}

function listProjects({ server, user }) {
  return server.db.query(LIST_PROJECTS, [user.role === ROLE.contractor, user.id])
}

async function getProjectDetails(db, { project }) {
  const { id, client_id } = project
  const [details] = await db.query(SELECT_DETAILS, [id])
  return {
    ...details,
    client: await getProfile(db, client_id),
    rooms: await db.query(SELECT_ROOMS, [id]),
    photos: await db.query(SELECT_PHOTOS, [id]),
    ...(await getQuoteHistory(db, id)),
    order: (await getOrder(db, id)) ?? null,
    ...(await getBillingHistory(db, id))
  }
}

async function createProject(db, { user, body }) {
  const { rooms, ...request } = body
  const { preferred_start, preferred_end } = request
  check(!preferred_end || preferred_start <= preferred_end, INVALID_RANGE, 400)

  const projectId = await insert(db, TABLE.projects, { ...request, client_id: user.id })
  for (const room of rooms) {
    await getActiveProduct(db, room.product_id)
    await insert(db, TABLE.rooms, { ...room, area: calculateArea(room), project_id: projectId })
  }
  return { id: projectId }
}

function calculateArea({ area, length_ft, width_ft }) {
  if (area !== undefined) return area

  // Integer hundredths keep decimal feet exact until the final area rounding.
  const length = Math.round(length_ft * 100)
  const width = Math.round(width_ft * 100)
  return Math.round((length * width) / 100) / 100
}
