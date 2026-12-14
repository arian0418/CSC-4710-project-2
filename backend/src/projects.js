import { check } from './errors.js'
import { insert, runInTransaction } from './db.js'
import { object, T, id, pathId, amount, decimal, date, text, list, choice, nullable, timestamp } from './schema.js'
import { profile, profileFields } from './auth.js'
import { quoteHistory, quotes } from './quotes.js'
import { orderHistory, orders } from './orders.js'

const room = {
  name: text(100), product_id: id, removal: T.Boolean(),
  pattern: T.Optional(text(100)), current_floor: T.Optional(text(100))
}
const dimension = amount(0.01, 99999.99)
const roomInput = T.Union([
  object({ ...room, area: amount(0.01, 99999999.99) }),
  object({ ...room, length_ft: dimension, width_ft: dimension })
])
const roomOutput = object({ ...room, id, project_id: id,
  area: decimal, length_ft: nullable(decimal), width_ft: nullable(decimal),
  pattern: nullable(text()), current_floor: nullable(text()) })
const project = { service_address: text(300), preferred_start: date,
  preferred_end: T.Optional(date), budget: amount(), notes: T.Optional(text()) }
const summary = { ...project, id, client_id: id, first_name: text(), last_name: text(),
  status: choice('requested','quoted','countered','accepted','canceled','rejected'),
  preferred_end: nullable(date), notes: nullable(text()), budget: decimal,
  created_at: timestamp, total_area: decimal, order_status: nullable(text()), bill_status: nullable(text()) }
const overview = `SELECT p.*, u.first_name, u.last_name, o.status order_status, b.status bill_status,
  (SELECT SUM(area) FROM rooms WHERE project_id=p.id) total_area
  FROM projects p JOIN users u ON u.id=p.client_id
  LEFT JOIN orders o ON o.project_id=p.id LEFT JOIN billing b ON b.order_id=o.id`
const photo = object({ mime: choice('image/jpeg','image/png'), data: T.String({
  description: 'Base64 image without data URL prefix, up to 2 MiB', maxLength: 2796204
}) })

async function create(db, { user, body: { rooms, ...body } }) {
  check(!body.preferred_end || body.preferred_start <= body.preferred_end, 'Invalid date range', 400)
  const project_id = await insert(db, 'projects', { ...body, client_id: user.id })
  for (const row of rooms) {
    const [product] = await db.query('SELECT id FROM products WHERE id=? AND active', [row.product_id])
    check(product, 'Unknown or retired product', 400)
    // Multiply integer hundredths of a foot before rounding to hundredths of a square foot.
    const area = row.area ?? Math.round(Math.round(row.length_ft * 100) * Math.round(row.width_ft * 100) / 100) / 100
    await insert(db, 'rooms', { ...row, area, project_id })
  }
  return { id: project_id }
}

export function projects({ api, db }) {
  api('POST', '/projects', 'Request flooring for one or more rooms', {
    role: 'client', description: 'Each room needs area in square feet OR length_ft and width_ft. Dates use YYYY-MM-DD.',
    body: object({ ...project, rooms: list(roomInput) })
  }, req => runInTransaction(db, conn => create(conn, req)))

  api('GET', '/projects', 'List visible projects, newest first', { response: T.Array(object(summary)) },
    async ({ user }) => db.query(overview + " WHERE ?='contractor' OR p.client_id=? ORDER BY p.id DESC", [user.role, user.id]))

  function scoped(handler, lock = false) {
    return req => runInTransaction(db, async conn => {
      const [row] = await conn.query(`SELECT * FROM projects WHERE id=? ${lock ? 'FOR UPDATE' : ''}`, [req.params.id])
      check(row && (req.user.role === 'contractor' || row.client_id === req.user.id), 'Unknown project', 404)
      return handler(conn, row, req)
    })
  }
  function action(path, title, options, handler) {
    api('POST', '/projects/:id/' + path, title, options, scoped(handler, true))
  }
  api('GET', '/projects/:id', 'Get project, agreement and complete history', {
    response: object({ ...summary, client: profile, rooms: T.Array(roomOutput), photos: T.Array(object({ id, mime: text() })),
      ...quoteHistory.schema, ...orderHistory.schema })
  }, scoped(async (conn, { id, client_id }) => {
    const [row] = await conn.query(overview + ' WHERE p.id=?', [id])
    const [client] = await conn.query(`SELECT ${profileFields} FROM users WHERE id=?`, [client_id])
    return { ...row, client,
      rooms: await conn.query('SELECT * FROM rooms WHERE project_id=? ORDER BY id', [id]),
      photos: await conn.query('SELECT id,mime FROM photos WHERE project_id=? ORDER BY slot', [id]),
      ...await quoteHistory.read(conn, id), ...await orderHistory.read(conn, id) }
  }))

  action('photos', 'Attach one of up to five images', {
    role: 'client', body: photo, bodyLimit: 3 * 1024 * 1024
  }, async (conn, project, { body }) => {
    check(['requested','countered','quoted'].includes(project.status), 'Project closed')
    const data = Buffer.from(body.data, 'base64')
    const signature = Buffer.from(body.mime === 'image/png' ? '89504e470d0a1a0a' : 'ffd8ff', 'hex')
    check(data.length <= 2097152 && data.toString('base64') === body.data &&
      data.subarray(0, signature.length).equals(signature), 'Invalid image', 400)
    const rows = await conn.query('SELECT slot FROM photos WHERE project_id=?', [project.id])
    check(rows.length < 5, 'Photo limit reached')
    return { id: await insert(conn, 'photos', { project_id: project.id, slot: rows.length + 1, mime: body.mime, data }) }
  })

  api('GET', '/projects/:id/photos', 'Read a project photo by photo_id', {
    querystring: object({ photo_id: pathId }), response: photo
  }, scoped(async (conn, project, { query }) => {
    const [row] = await conn.query('SELECT mime,data FROM photos WHERE project_id=? AND id=?', [project.id, query.photo_id])
    check(row, 'Unknown photo', 404)
    return { mime: row.mime, data: row.data.toString('base64') }
  }))
  quotes(action)
  orders(action)
}
