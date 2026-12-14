import { Type as T } from '@sinclair/typebox'

export { T }
export const object = fields => T.Object(fields, { additionalProperties: false })
export const text = (maxLength = 4000) => T.String({ pattern: '\\S', maxLength })
export const choice = (...values) => T.String({ enum: values })
export const id = T.Integer({ minimum: 1, maximum: 4294967295 })
export const pathId = T.String({ pattern: '^[1-9][0-9]{0,9}$' })
export const date = T.String({ format: 'date', pattern: '^[1-9]' })
export const amount = (minimum = 0, maximum = 999999999.99) =>
  T.Number({ minimum, maximum, multipleOf: 0.01 })
export const decimal = T.String({ example: '12.50' })
export const timestamp = T.String({ example: '2026-03-12 10:00:00.000' })
export const nullable = schema => ({ ...schema, nullable: true })
export const result = object({ id })
export const list = schema => T.Array(schema, { minItems: 1, maxItems: 100 })

export function check(condition, message, statusCode = 409) {
  if (!condition) throw Object.assign(Error(message), { statusCode })
}
