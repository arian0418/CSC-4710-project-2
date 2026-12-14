import { dashboard } from './dashboard.js'
import { projects } from './projects.js'
import Fastify from 'fastify'
import swagger from '@fastify/swagger'
import swaggerUI from '@fastify/swagger-ui'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { database } from './db.js'
import { object, pathId, result, text } from './schema.js'
import { authenticate, auth } from './auth.js'
import { catalog } from './catalog.js'

export async function build(db = database()) {
  const app = Fastify({ ajv: { customOptions: {
    removeAdditional: false, multipleOfPrecision: 8, coerceTypes: false
  } } })
  app.decorate('db', db)
  app.decorateRequest('user', null)
  app.addHook('onClose', () => db.end())
  await app.register(cors, { origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173', methods: ['GET','POST','PUT'] })
  await app.register(rateLimit, { global: false })
  await app.register(swagger, { openapi: {
    info: { title: 'Anna Johnson Flooring', version: '1.0.0',
      description: 'Login, then paste token into Authorize. UTC timestamps. Decimal outputs are strings. Test cards only.' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } }
  } })
  await app.register(swaggerUI, { routePrefix: '/docs' })
  app.setErrorHandler((error, req, reply) => {
    if (error.statusCode >= 400 && error.statusCode < 500)
      return reply.code(error.statusCode).send({ message: error.message })
    if (error.errno === 1062) return reply.code(409).send({ message: 'Already exists' })
    if ([1264,1292,1452,4025].includes(error.errno))
      return reply.code(400).send({ message: 'Invalid value or reference' })
    console.error(req.id, error.code, error.stack?.split('\n').find(line => line.includes('/src/')))
    return reply.code(500).send({ message: 'Internal error' })
  })
  function api(method, url, summary, options, handler) {
    const { role, body, querystring, response = result, config, bodyLimit } = options
    app.route({
      method, url, handler, config: { ...config, role }, bodyLimit,
      onRequest: options.public ? [] : [authenticate],
      schema: {
        description: options.description,
        summary: role ? `[${role}] ${summary}` : summary, tags: [url.split('/')[1]],
        security: options.public ? [] : [{ bearer: [] }],
        ...(url.includes(':id') && { params: object({ id: pathId }) }),
        ...(body && { body }), ...(querystring && { querystring }),
        response: { 200: response, default: object({ message: text() }) }
      }
    })
  }
  for (const routes of [auth, catalog, projects, dashboard]) routes({ db, api })
  return app
}
