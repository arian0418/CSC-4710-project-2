import { build } from './app.js'

const app = await build()
await app.db.query('SELECT 1 FROM users LIMIT 1')
const address = await app.listen({ host: process.env.APP_HOST || '127.0.0.1', port: Number(process.env.PORT || 5050) })
console.log(`Swagger UI: ${address}/docs`)
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close())
