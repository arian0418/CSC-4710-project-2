import { sendError } from './errors.js'
import { dashboard } from './dashboard.js'
import { projects } from './projects.js'
import Fastify from 'fastify'
import swagger from '@fastify/swagger'
import swaggerUI from '@fastify/swagger-ui'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { createPool } from './db.js'
import { object, pathId, result, text } from './schema.js'
import { authenticate, auth } from './auth.js'
import { catalog } from './catalog.js'

export async function build(db = createPool()) {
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
      description: 'CSC4710 Project 2 Backend API Spec' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } }
  } })
  await app.register(swaggerUI, { routePrefix: '/docs' })
  app.setErrorHandler(sendError)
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
