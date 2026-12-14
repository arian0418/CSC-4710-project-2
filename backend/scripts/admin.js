import { createPool, insert } from '../src/db.js'
import { hashPassword } from '../src/passwords.js'

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env
if (!/^\S+@\S+\.\S+$/.test(email || '') || !password?.trim() || password.length < 12 || password.length > 128)
  throw Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12–128 characters)')
const db = createPool()
try {
  await insert(db, 'users', { email, password_hash: await hashPassword(password),
    first_name: 'Anna', last_name: 'Johnson', role: 'contractor' })
} catch (error) {
  console.error(error.code)
  process.exitCode = 1
} finally {
  await db.end()
}
