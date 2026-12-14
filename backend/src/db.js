import mariadb from 'mariadb'

export function database() {
  const { HOST, DB_PORT, DB_USER, PASSWORD, DATABASE, DB_SOCKET } = process.env
  if (!DATABASE || !DB_USER) throw Error('Set DATABASE and DB_USER')
  return mariadb.createPool({
    host: HOST, port: Number(DB_PORT || 3306), socketPath: DB_SOCKET,
    user: DB_USER, password: PASSWORD, database: DATABASE,
    connectionLimit: 5, insertIdAsNumber: true, dateStrings: true, autoJsonMap: false,
    initSql: "SET time_zone = '+00:00'"
  })
}

export async function transaction(pool, work) {
  const db = await pool.getConnection()
  try {
    await db.beginTransaction()
    const result = await work(db)
    await db.commit()
    return result
  } catch (error) {
    await db.rollback()
    throw error
  } finally {
    db.release()
  }
}

// Only closed schemas and internally defined fields may supply column names.
export async function insert(db, table, row) {
  const columns = Object.keys(row).map(key => db.escapeId(key))
  const result = await db.query(
    `INSERT INTO ${table} (${columns}) VALUES (${columns.map(() => '?')})`, Object.values(row))
  return result.insertId
}
