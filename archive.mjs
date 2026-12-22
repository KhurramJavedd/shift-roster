import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  statSync,
  realpathSync,
} from 'node:fs'
import { join, isAbsolute, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function archive(snapshot, day) {
  if (!existsSync('backup-folder.txt')) return ''
  const folder = readFileSync('backup-folder.txt', 'utf8').trim()
  if (
    !isAbsolute(folder) ||
    !statSync(folder).isDirectory() ||
    realpathSync(folder) === realpathSync('.')
  )
    throw Error('Choose a separate backup folder')
  const target = join(folder, 'roster-' + day + '.enc')
  const keyfile = 'archive-key.txt'
  if (!existsSync(keyfile)) {
    if (existsSync('archive-enabled')) throw Error('Missing archive key')
    writeFileSync(keyfile, randomBytes(32).toString('hex'), {
      flag: 'wx',
      mode: 0o600,
    })
  }
  const key = Buffer.from(readFileSync(keyfile, 'utf8').trim(), 'hex')
  if (key.length !== 32) throw Error('Invalid archive key')
  if (!existsSync('archive-enabled'))
    writeFileSync('archive-enabled', 'configured')
  if (!existsSync(target)) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    const encrypted = Buffer.concat([
      cipher.update(readFileSync(snapshot)),
      cipher.final(),
    ])
    const tmp = target + '.' + Date.now() + '.part'
    writeFileSync(tmp, Buffer.concat([nonce, cipher.getAuthTag(), encrypted]), {
      flag: 'wx',
    })
    renameSync(tmp, target)
  }
  return ' · Encrypted file saved'
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [, , file, keyfile, destination] = process.argv
  if (!destination)
    throw Error(
      'Usage: node archive.mjs archive.enc archive-key.txt restored.sqlite',
    )
  const bytes = readFileSync(file)
  const cipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(readFileSync(keyfile, 'utf8').trim(), 'hex'),
    bytes.subarray(0, 12),
  )
  cipher.setAuthTag(bytes.subarray(12, 28))
  writeFileSync(
    destination,
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]),
    { flag: 'wx', mode: 0o600 },
  )
}
