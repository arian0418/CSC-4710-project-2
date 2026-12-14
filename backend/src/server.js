import { build } from './app.js'

const CHECK_DATABASE = 'SELECT 1 FROM users LIMIT 1'
const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM']
const listener = {
  host: process.env.APP_HOST || '127.0.0.1',
  port: Number(process.env.PORT || 5050)
}

const app = await build()
await app.db.query(CHECK_DATABASE)
const address = await app.listen(listener)
console.log(`Swagger UI: ${address}/docs`)

for (const signal of SHUTDOWN_SIGNALS) {
  process.once(signal, () => app.close())
}
