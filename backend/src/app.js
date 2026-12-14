import Fastify from 'fastify'
import swagger from '@fastify/swagger'
import swaggerUI from '@fastify/swagger-ui'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { createPool } from './db.js'
import { sendError } from './errors.js'
import { object, pathId, result, text } from './schema.js'
import { authenticate, accountRoutes } from './auth.js'
import { catalogRoutes } from './catalog.js'
import { projectRoutes } from './projects.js'
import { dashboardRoutes } from './dashboard.js'

const validation = {
  removeAdditional: false,
  multipleOfPrecision: 8,
  coerceTypes: false
}

const openapi = {
  info: {
    title: 'Anna Johnson Flooring',
    version: '1.0.0',
    description: 'CSC4710 Project 2 Backend API Spec'
  },
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } }
}

const DEFAULT_ORIGIN = 'http://localhost:5173'
const HTTP_METHODS = ['GET', 'POST', 'PUT']
const DOCS_PATH = '/docs'
const ID_PARAMETER = ':id'
const routes = [...accountRoutes, ...catalogRoutes, ...projectRoutes, ...dashboardRoutes]

export async function build(db = createPool()) {
  const app = Fastify({ ajv: { customOptions: validation } })
  app.decorate('db', db)
  app.decorateRequest('user', null)
  app.addHook('onClose', () => db.end())

  await registerPlugins(app)
  app.setErrorHandler(sendError)
  for (const route of routes) {
    registerRoute(app, route)
  }
  return app
}

async function registerPlugins(app) {
  const origin = process.env.FRONTEND_ORIGIN || DEFAULT_ORIGIN
  await app.register(cors, { origin, methods: HTTP_METHODS })
  await app.register(rateLimit, { global: false })
  await app.register(swagger, { openapi })
  await app.register(swaggerUI, { routePrefix: DOCS_PATH })
}

function registerRoute(app, route) {
  const { method, url, handler, role, config, bodyLimit } = route
  app.route({
    method,
    url,
    handler,
    config: { ...config, role },
    bodyLimit,
    onRequest: route.public ? [] : [authenticate],
    schema: buildRouteSchema(route)
  })
}

function buildRouteSchema(route) {
  const { url, summary, role, body, querystring, response = result } = route
  const schema = {
    description: route.description,
    summary: role ? `[${role}] ${summary}` : summary,
    tags: [url.split('/')[1]],
    security: route.public ? [] : [{ bearer: [] }],
    response: { 200: response, default: object({ message: text() }) }
  }

  if (url.includes(ID_PARAMETER)) schema.params = object({ id: pathId })
  if (body) schema.body = body
  if (querystring) schema.querystring = querystring
  return schema
}
