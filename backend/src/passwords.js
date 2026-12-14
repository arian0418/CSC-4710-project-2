import { hash, Algorithm } from '@node-rs/argon2'

export const MIN_PASSWORD_LENGTH = 12
export const MAX_PASSWORD_LENGTH = 128

const ARGON2_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1
}

export function hashPassword(password) {
  return hash(password, ARGON2_OPTIONS)
}

export function validateSetupPassword(password, message) {
  if (
    !password?.trim() ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new Error(message)
  }
}
