import { check } from './errors.js'
import { ROLE } from './workflow.js'
import { insert, TABLE } from './db.js'
import { Type, object, text, choice, amount, decimal, nullable, id } from './schema.js'

const SQUARE_FOOT = 'sqft'

const productFields = {
  name: text(120),
  category: text(80),
  brand: text(80),
  material: text(80),
  color: text(80),
  unit_price: amount(0.01, 99999999.99),
  unit: choice(SQUARE_FOOT, 'box', 'piece'),
  dimensions: nullable(text(100)),
  coverage: nullable(Type.Number({ minimum: 0.0001, maximum: 999999.9999, multipleOf: 0.0001 })),
  description: nullable(text()),
  active: Type.Boolean()
}

const productInput = object({
  ...productFields,
  dimensions: Type.Optional(productFields.dimensions),
  coverage: Type.Optional(productFields.coverage),
  description: Type.Optional(productFields.description),
  active: Type.Optional(Type.Boolean({ default: true }))
})

export const productSchema = object({
  ...productFields,
  id,
  unit_price: decimal,
  coverage: nullable(decimal)
})

const PRODUCTS = '/products'
const COVERAGE_REQUIRED = 'Provide square feet per box or piece'
const UNKNOWN_PRODUCT = 'Unknown product'
const UNAVAILABLE_PRODUCT = 'Unknown or retired product'

export const catalogRoutes = [
  {
    method: 'GET',
    url: PRODUCTS,
    summary: 'List products (includes retired products for Anna)',
    response: Type.Array(productSchema),
    handler: listProducts
  },
  {
    method: 'POST',
    url: PRODUCTS,
    summary: 'Add product',
    role: ROLE.contractor,
    body: productInput,
    handler: addProduct
  },
  {
    method: 'PUT',
    url: PRODUCTS + '/:id',
    summary: 'Replace product or retire with active=false',
    role: ROLE.contractor,
    body: productInput,
    handler: replaceProduct
  }
]

const columns = Object.keys(productFields)
const assignments = columns.map((column) => `${column}=?`).join(', ')
const UPDATE_PRODUCT = `UPDATE products SET ${assignments} WHERE id=?`
const SELECT_ACTIVE = 'SELECT * FROM products WHERE id=? AND active'
const LIST_PRODUCTS = 'SELECT * FROM products WHERE active OR ? ORDER BY id'

export async function getActiveProduct(db, productId) {
  const [product] = await db.query(SELECT_ACTIVE, [productId])
  check(product, UNAVAILABLE_PRODUCT, 400)
  return product
}

function listProducts({ server, user }) {
  const includeRetired = user.role === ROLE.contractor
  return server.db.query(LIST_PRODUCTS, [includeRetired])
}

async function addProduct({ server, body }) {
  validateCoverage(body)
  const productId = await insert(server.db, TABLE.products, body)
  return { id: productId }
}

async function replaceProduct({ server, params, body }) {
  validateCoverage(body)
  const values = columns.map((column) => body[column] ?? null)
  const updated = await server.db.query(UPDATE_PRODUCT, [...values, params.id])
  check(updated.affectedRows, UNKNOWN_PRODUCT, 404)
  return { id: Number(params.id) }
}

function validateCoverage({ unit, coverage }) {
  check(unit === SQUARE_FOOT || coverage, COVERAGE_REQUIRED, 400)
}
