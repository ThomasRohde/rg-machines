// No packages or shell steps in the signing path. The detached signature covers
// the checksum file verbatim, including the versioned filename and line ending.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

const [mode, file] = process.argv.slice(2)
if (!['--sign', '--verify'].includes(mode) || !file) {
  throw new Error('Expected --sign or --verify followed by the Windows installer path.')
}
const name = basename(file)
const version = /^RG-Render-(\d+\.\d+\.\d+)-Windows-x64-Setup\.exe$/.exec(name)?.[1]
if (!version || version.split('.').some(s => Number(s) > 65535 || String(Number(s)) !== s)) {
  throw new Error('Unexpected RG Render installer name.')
}
const hash = createHash('sha256')
for await (const chunk of createReadStream(file)) hash.update(chunk)
const digest = hash.digest('hex')
const checksum = readFileSync(file + '.sha256')
if (!['\r\n', '\n'].some(eol => checksum.equals(Buffer.from(digest + '  ' + name + eol)))) {
  throw new Error('The checksum does not match the installer and filename.')
}
const raw = readFileSync(new URL('../desktop/rg-render/update.pub', import.meta.url))
if (raw.length !== 32) throw new Error('Invalid public update key.')
const publicKey = createPublicKey({
  format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') },
})

const destination = file + '.sha256.sig'
function verifyUpdate(signature) {
  if (signature.length !== 64 || !verify(null, checksum, publicKey, signature)) {
    throw new Error('Invalid signature for this RG Render update.')
  }
}
if (mode === '--sign') {
  if (process.env.GITHUB_REF_NAME !== 'rg-render-v' + version || process.env.DIGEST !== digest) {
    throw new Error('Release tag or tested Windows build digest mismatch.')
  }
  if (!process.env.RG_RENDER_UPDATE_KEY) throw new Error('The release signing key is unavailable.')
  const privateKey = createPrivateKey({
    format: 'der', type: 'pkcs8', key: Buffer.from(process.env.RG_RENDER_UPDATE_KEY, 'base64'),
  })
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Invalid signing key type.')
  const signature = sign(null, checksum, privateKey)
  verifyUpdate(signature)
  writeFileSync(destination, signature, { flag: 'wx' })
}
verifyUpdate(readFileSync(destination))
console.log('Verified RG Render ' + version + ' update signature and installer SHA-256 ' + digest)
