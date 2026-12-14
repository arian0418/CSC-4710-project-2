import { createPool, insert, TABLE } from '../src/db.js'
import { hashPassword, validateSetupPassword } from '../src/passwords.js'
import { ROLE } from '../src/workflow.js'

const ADMIN_SETTINGS = 'Set ADMIN_EMAIL and ADMIN_PASSWORD (12–128 characters)'
const EMAIL_PATTERN = /^\S+@\S+\.\S+$/
const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env

if (!EMAIL_PATTERN.test(email || '')) throw new Error(ADMIN_SETTINGS)
validateSetupPassword(password, ADMIN_SETTINGS)

const db = createPool()
try {
  await insert(db, TABLE.users, {
    email,
    password_hash: await hashPassword(password),
    first_name: 'Anna',
    last_name: 'Johnson',
    role: ROLE.contractor
  })
} catch (error) {
  console.error(error.code)
  process.exitCode = 1
} finally {
  await db.end()
}
