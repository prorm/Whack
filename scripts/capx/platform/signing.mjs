import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto'
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

export const digest = (value) => createHash('sha256').update(value).digest('hex')

export function createIssuer(privateKey) {
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('The signing key must be Ed25519.')
  const der = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  const keyId = digest(der).slice(0, 20)
  const publicKey = der.toString('base64url')
  return {
    keyId, publicKey,
    sign(record) {
      const bytes = JSON.stringify(record)
      return { bytes, signature: sign(null, Buffer.from(bytes), privateKey).toString('base64url'), keyId }
    },
  }
}

export async function loadIssuer(env) {
  if (env.NODE_ENV === 'production' && !env.CAPX_SIGNING_KEY_PATH) throw new Error('Set CAPX_SIGNING_KEY_PATH for production.')
  const file = resolve(env.CAPX_SIGNING_KEY_PATH || resolve(import.meta.dirname, '../../../app/.data/capx-ed25519.pem'))
  try {
    return createIssuer(createPrivateKey(await readFile(file)))
  } catch (error) {
    if (error.code !== 'ENOENT' || env.NODE_ENV === 'production') throw error
  }
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.pem`
  const { privateKey } = generateKeyPairSync('ed25519')
  await writeFile(temp, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 })
  try {
    await link(temp, file)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  } finally {
    await unlink(temp)
  }
  return createIssuer(createPrivateKey(await readFile(file)))
}

export function openReceipt(row) {
  try {
    const der = Buffer.from(row.public_key, 'base64url')
    if (digest(der).slice(0, 20) !== row.key_id) return null
    const key = createPublicKey({ type: 'spki', format: 'der', key: der })
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(row.signed_record), key, Buffer.from(row.signature, 'base64url'))) return null
    const record = JSON.parse(row.signed_record)
    if (record.id !== row.id) return null
    return record
  } catch {
    return null
  }
}
