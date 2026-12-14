import { Type } from '@sinclair/typebox'

export { Type }

export const object = (fields) => Type.Object(fields, { additionalProperties: false })
export const text = (maxLength = 4000) => Type.String({ pattern: '\\S', maxLength })
export const choice = (...values) => Type.String({ enum: values })

export const id = Type.Integer({ minimum: 1, maximum: 4294967295 })
export const pathId = Type.String({ pattern: '^[1-9][0-9]{0,9}$' })
export const date = Type.String({ format: 'date', pattern: '^[1-9]' })

export const amount = (minimum = 0, maximum = 999999999.99) =>
  Type.Number({ minimum, maximum, multipleOf: 0.01 })
export const decimal = Type.String({ example: '12.50' })
export const timestamp = Type.String({ example: '2026-03-12 10:00:00.000' })

export const nullable = (schema) => ({ ...schema, nullable: true })
export const result = object({ id })
export const list = (schema) => Type.Array(schema, { minItems: 1, maxItems: 100 })
