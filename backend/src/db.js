import mariadb from 'mariadb'

export const TABLE = {
  users: 'users',
  products: 'products',
  projects: 'projects',
  rooms: 'rooms',
  photos: 'photos',
  quotes: 'quotes',
  materials: 'materials',
  charges: 'charges',
  negotiations: 'negotiations',
  orders: 'orders',
  installations: 'installations',
  bills: 'bills',
  billVersions: 'bill_versions',
  billMessages: 'bill_messages',
  payments: 'payments'
}

const REQUIRED_SETTINGS = 'Set DATABASE and DB_USER'
const UTC_SESSION = "SET time_zone = '+00:00'"

export function createPool() {
  const { HOST, DB_PORT, DB_USER, PASSWORD, DATABASE, DB_SOCKET } = process.env
  if (!DATABASE || !DB_USER) throw new Error(REQUIRED_SETTINGS)

  return mariadb.createPool({
    host: HOST,
    port: Number(DB_PORT || 3306),
    socketPath: DB_SOCKET,
    user: DB_USER,
    password: PASSWORD,
    database: DATABASE,
    connectionLimit: 5,
    insertIdAsNumber: true,
    dateStrings: true,
    autoJsonMap: false,
    initSql: UTC_SESSION
  })
}

export async function runInTransaction(pool, work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

// Only closed schemas and internally defined fields may supply column names.
export async function insert(db, table, row) {
  const columns = Object.keys(row).map((column) => db.escapeId(column))
  const placeholders = columns.map(() => '?')
  const sql = `INSERT INTO ${table} (${columns}) VALUES (${placeholders})`
  const { insertId } = await db.query(sql, Object.values(row))
  return insertId
}
