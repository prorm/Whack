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

export function verifySigned({ publicKey, keyId, signature, bytes }) {
  try {
    const der = Buffer.from(publicKey, 'base64url')
    if (digest(der).slice(0, 20) !== keyId) return null
    const key = createPublicKey({ type: 'spki', format: 'der', key: der })
    if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(bytes), key, Buffer.from(signature, 'base64url'))) return null
    return JSON.parse(bytes)
  } catch {
    return null
  }
}

export function openReceipt(row) {
  const record = verifySigned({ publicKey: row.public_key, keyId: row.key_id, signature: row.signature, bytes: row.signed_record })
  return record?.id === row.id ? record : null
}

export function openReview(row, receipt) {
  if (row.review_status !== 'approved' || row.review_digest !== receipt.digest || !row.attestation) return null
  const keyId = row.attestation_key_id
  const signature = row.attestation_signature
  const publicKey = row.attestation_public_key
  const record = verifySigned({ keyId, signature, publicKey, bytes: row.attestation })
  if (record?.kind !== 'mentor-review' || record.trialId !== receipt.id || record.digest !== receipt.digest || record.decision !== 'approved') return null
  return { record, keyId, signature, publicKey }
}
