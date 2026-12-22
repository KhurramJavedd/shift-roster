import { archive } from './archive.mjs'
import {
  mkdirSync,
  existsSync,
  renameSync,
  readdirSync,
  unlinkSync,
} from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
export function snapshots(db) {
  if (process.env.DB === ':memory:') return () => 'Test database'
  let status = 'Pending'
  function snapshot() {
    try {
      if (!db.prepare('SELECT id FROM accounts LIMIT 1').get()) {
        status = 'Waiting for first owner'
        return
      }
      const day = new Date().toISOString().slice(0, 10)
      mkdirSync('backups', { recursive: true, mode: 0o700 })
      const target = 'backups/' + day + '.sqlite'
      if (!existsSync(target)) {
        const file = target + '.' + Date.now() + '.tmp'
        db.prepare('VACUUM INTO ?').run(file)
        const copy = new DatabaseSync(file)
        try {
          copy.exec(
            'DELETE FROM sessions; UPDATE accounts SET invite=NULL,expires=NULL',
          )
          if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
            throw Error('Invalid snapshot')
        } finally {
          copy.close()
        }
        renameSync(file, target)
        const files = readdirSync('backups')
          .filter((f) => /^\d{4}-\d\d-\d\d\.sqlite$/.test(f))
          .sort()
        for (const old of files.slice(0, -14)) unlinkSync('backups/' + old)
      }
      status = day + archive(target, day)
    } catch (e) {
      status = 'Failed — check backup folder and storage'
      console.error('Snapshot failed', e.message)
    }
  }
  snapshot()
  setInterval(snapshot, 3600000).unref()
  return () => status
}
