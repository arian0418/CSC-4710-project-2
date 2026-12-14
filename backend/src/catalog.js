import { insert } from './db.js'
import { T, object, text, choice, amount, decimal, nullable, id, check } from './schema.js'

const fields = {
  name: text(120), category: text(80), brand: text(80), material: text(80), color: text(80),
  unit_price: amount(0.01, 99999999.99), unit: choice('sqft','box','piece'),
  dimensions: nullable(text(100)), coverage: nullable(T.Number({ minimum: 0.0001, maximum: 999999.9999, multipleOf: 0.0001 })),
  description: nullable(text()), active: T.Boolean()
}
const body = object({ ...fields, dimensions: T.Optional(fields.dimensions),
  coverage: T.Optional(fields.coverage), description: T.Optional(fields.description),
  active: T.Optional(T.Boolean({ default: true })) })
export const product = object({ ...fields, id, unit_price: decimal, coverage: nullable(decimal), active: T.Integer() })

export function catalog({ api, db }) {
  api('GET', '/products', 'List products (includes retired products for Anna)', {
    response: T.Array(product)
  }, async ({ user }) => db.query("SELECT * FROM products WHERE active OR ?='contractor' ORDER BY id", [user.role]))

  function validate(row) {
    check(row.unit === 'sqft' || row.coverage, 'Provide square feet per box or piece', 400)
  }
  api('POST', '/products', 'Add product', { role: 'contractor', body }, async ({ body }) => {
    validate(body)
    return { id: await insert(db, 'products', body) }
  })
  api('PUT', '/products/:id', 'Replace product or retire with active=false', {
    role: 'contractor', body
  }, async ({ params, body }) => {
    validate(body)
    const updated = await db.query(`UPDATE products SET name=?,category=?,brand=?,material=?,color=?,
      unit_price=?,unit=?,dimensions=?,coverage=?,description=?,active=? WHERE id=?`,
      [...Object.keys(fields).map(key => body[key] ?? null), params.id])
    check(updated.affectedRows, 'Unknown product', 404)
    return params
  })
}
