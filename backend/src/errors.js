const DUPLICATE_ENTRY = 1062
const INVALID_DATABASE_VALUES = new Set([1264, 1292, 1452, 4025])

const ERROR_MESSAGE = {
  duplicate: 'Already exists',
  invalidValue: 'Invalid value or reference',
  internal: 'Internal error'
}

export function check(condition, message, statusCode = 409) {
  if (!condition) {
    throw Object.assign(new Error(message), { statusCode })
  }
}

export function sendError(error, request, reply) {
  if (error.statusCode >= 400 && error.statusCode < 500) {
    return reply.code(error.statusCode).send({ message: error.message })
  }

  if (error.errno === DUPLICATE_ENTRY) {
    return reply.code(409).send({ message: ERROR_MESSAGE.duplicate })
  }

  if (INVALID_DATABASE_VALUES.has(error.errno)) {
    return reply.code(400).send({ message: ERROR_MESSAGE.invalidValue })
  }

  // Driver errors can include bound values. Log only the application frame.
  const frame = error.stack?.split('\n').find((line) => line.includes('/src/'))
  console.error(request.id, error.code, frame)
  return reply.code(500).send({ message: ERROR_MESSAGE.internal })
}
