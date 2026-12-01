import bcrypt from 'bcryptjs'

const ROUNDS = 10

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, ROUNDS)
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

// Used when the email does not exist, so a failed login takes about the same
// time either way and does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', ROUNDS)

export async function verifyAgainstDummy(password: string): Promise<false> {
  await bcrypt.compare(password, DUMMY_HASH)
  return false
}
