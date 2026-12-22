import { plan } from './roster.mjs'
import { snapshots } from './backups.mjs'
import { TOTP, Secret } from 'otpauth'
import { join } from 'node:path'
import express from 'express'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { writeFileSync, readFileSync, existsSync, unlinkSync } from 'node:fs'
const token = () => randomBytes(24).toString('base64url')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 160 * 1024 * 1024,
  })
const hour = 3600000
export function install(app, db, { read, change, check }) {
  const port = Number(process.env.PORT || 3210)
  const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port
  const secure = origin.startsWith('https://')
  check(secure || origin === 'http://127.0.0.1:' + port, 'Use an HTTPS origin')
  const cookie = secure ? '__Host-roster' : 'roster-local'
  const flags = { secure, httpOnly: true, sameSite: 'lax', path: '/' }
  const keyfile = 'owner-setup.txt'
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const list = (sql, ...args) => db.prepare(sql).all(...args)
  db.exec(`CREATE TABLE IF NOT EXISTS branches(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE);
 INSERT OR IGNORE INTO branches VALUES('agency','Head Office');
 CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,email TEXT UNIQUE,role TEXT,branch TEXT,employee INTEGER,hash TEXT,salt TEXT,active INTEGER DEFAULT 1,invite TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,account INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor TEXT,event TEXT,at TEXT);`)
  const log = (a, event) =>
    run(
      'INSERT INTO audit(actor,event,at) VALUES(?,?,?)',
      a,
      event,
      new Date().toISOString(),
    )
  const empty = () => !one('SELECT id FROM accounts LIMIT 1')
  if (empty() && !existsSync(keyfile))
    writeFileSync(keyfile, token() + '\n', { flag: 'wx', mode: 0o600 })
  db.exec(
    'CREATE TABLE IF NOT EXISTS factors(account INTEGER PRIMARY KEY,secret TEXT,recovery TEXT,last INTEGER)',
  )
  const backup = snapshots(db)
  const roles = ['Branch Manager', 'HR Manager']
  const allowed = "role IN ('Owner','Branch Manager','HR Manager')"
  for (const a of list(
    'SELECT id,email,role FROM accounts WHERE active=1 AND NOT (' +
      allowed +
      ')',
  )) {
    run(
      'UPDATE accounts SET active=0,invite=NULL,expires=NULL WHERE id=?',
      a.id,
    )
    run('DELETE FROM sessions WHERE account=?', a.id)
    log('System', 'Retired ' + a.role + ' access for ' + a.email)
  }
  const verify = (secret, value) =>
    typeof value === 'string' && /^\d{6}$/.test(value)
      ? new TOTP({ secret }).validate({ token: value, window: 1 })
      : null
  const pending = new Map()
  setInterval(() => {
    for (const [id, p] of pending)
      if (p.expires < Date.now()) pending.delete(id)
  }, 60000).unref()
  const details =
    'id,email,role,branch,employee,active,hash IS NOT NULL AS ready,expires'
  const access = (u) => ({
    account: {
      ...u,
      mfa: !!one('SELECT account FROM factors WHERE account=?', u.id),
    },
    branches:
      u.role === 'Owner'
        ? list('SELECT * FROM branches ORDER BY rowid')
        : list('SELECT * FROM branches WHERE id=?', u.branch),
  })
  const admin = () => ({
    backup: backup(),
    users: list('SELECT ' + details + ' FROM accounts WHERE ' + allowed),
    roles,
    audit: list('SELECT * FROM audit ORDER BY id DESC LIMIT 40'),
    branches: list('SELECT * FROM branches ORDER BY rowid'),
  })
  const begin = (id, res) => {
    const sid = token()
    run('DELETE FROM sessions WHERE expires<=?', Date.now())
    run(
      'INSERT INTO sessions VALUES(?,?,?)',
      digest(sid),
      id,
      Date.now() + 8 * hour,
    )
    res.cookie(cookie, sid, { ...flags, maxAge: 8 * hour })
  }
  app.disable('x-powered-by')
  app.use(
    (req, res, next) => {
      res.set({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      })
      if (secure) {
        if (req.get('host') !== new URL(origin).host) return res.sendStatus(403)
        if (req.get('x-forwarded-proto') !== 'https') {
          if (req.method === 'GET') return res.redirect(308, origin + '/')
          return res.sendStatus(403)
        }
        res.set('Strict-Transport-Security', 'max-age=86400')
      }
      if (
        !['GET', 'HEAD'].includes(req.method) &&
        (req.method !== 'POST' ||
          !req.is('application/json') ||
          req.get('origin') !== origin)
      )
        return res
          .status(403)
          .json({ error: 'Open the configured site address to continue.' })
      next()
    },
    express.json({ limit: '24kb' }),
    express.static(join(import.meta.dirname, 'dist')),
  )
  app.use('/api', (req, res, next) => {
    const value = req.headers.cookie
      ?.split(/; */)
      .find((c) => c.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    req.sid = digest(value || '')
    req.user = one(
      'SELECT ' +
        details +
        ' FROM accounts WHERE ' +
        allowed +
        ' AND active=1 AND id=(SELECT account FROM sessions WHERE id=? AND expires>?)',
      req.sid,
      Date.now(),
    )
    next()
  })
  app.get('/api/session', (req, res) =>
    res.json(req.user ? access(req.user) : { setup: empty() }),
  )
  app.post('/api/logout', (req, res) => {
    run('DELETE FROM sessions WHERE id=?', req.sid)
    res.clearCookie(cookie, flags).json({})
  })
  let hashing = 0
  const limits = new Map()
  setInterval(() => {
    for (const [k, v] of limits) if (v.until < Date.now()) limits.delete(k)
  }, 60000).unref()
  app.post('/api/login', async (req, res) => {
    const { email, password, code } = req.body
    const fail = () =>
      res
        .status(401)
        .json({ error: 'Check your email, password or activation code.' })
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      password.length > 256 ||
      !/^\S+@[^@\s]+\.\S+$/.test(email) ||
      email.length > 254
    )
      return fail()
    const name = email.toLowerCase()
    for (const [key, max] of [
      [name, 8],
      ['all', 100],
    ]) {
      const v = limits.get(key)
      if (!v || v.until < Date.now())
        limits.set(key, { until: Date.now() + 600000, count: 1 })
      else if (++v.count > max)
        return res
          .status(429)
          .json({ error: 'Sign-in limit reached. Try again in ten minutes.' })
    }
    if (hashing >= 2)
      return res.status(429).json({ error: 'Server busy. Try again shortly.' })
    const lookup = () =>
      one(
        'SELECT * FROM accounts WHERE email=? AND active=1 AND ' + allowed,
        name,
      )
    const user = lookup()
    const setup = empty()
    if (code) {
      check(password.length >= 14, 'Use at least 14 characters.')
      if (
        typeof code !== 'string' ||
        (setup
          ? digest(code) !== digest(readFileSync(keyfile, 'utf8').trim())
          : !user || user.invite !== digest(code) || user.expires <= Date.now())
      )
        return fail()
    }
    const salt = code ? token() : user?.salt || token()
    hashing++
    let hash
    try {
      hash = await derive(password, salt)
    } finally {
      hashing--
    }
    let id = user?.id
    if (code && setup) {
      if (!empty()) return fail()
      id = run(
        "INSERT INTO accounts(email,role,branch,hash,salt) VALUES(?,'Owner','agency',?,?)",
        name,
        hash.toString('hex'),
        salt,
      ).lastInsertRowid
      unlinkSync(keyfile)
      log(name, 'Owner activated')
    } else if (code) {
      if (
        !run(
          'UPDATE accounts SET hash=?,salt=?,invite=NULL,expires=NULL WHERE id=? AND active=1 AND invite=? AND expires>?',
          hash.toString('hex'),
          salt,
          id,
          digest(code),
          Date.now(),
        ).changes
      )
        return fail()
      log(name, 'Account activated')
    } else if (
      !user?.hash ||
      lookup()?.hash !== user.hash ||
      !timingSafeEqual(hash, Buffer.from(user.hash, 'hex'))
    )
      return fail()
    const factor = one('SELECT * FROM factors WHERE account=?', id)
    if (factor) {
      const otp = req.body.otp
      if (!otp)
        return res
          .status(401)
          .json({ error: 'Enter your authenticator or recovery code.' })
      const delta = verify(factor.secret, otp)
      if (typeof otp === 'string' && factor.recovery === digest(otp)) {
        run('DELETE FROM factors WHERE account=?', id)
        run('DELETE FROM sessions WHERE account=?', id)
        log(name, 'Recovery code used. Two-step sign-in must be set up again.')
      } else if (
        delta === null ||
        !run(
          'UPDATE factors SET last=? WHERE account=? AND last<?',
          Math.floor(Date.now() / 30000) + delta,
          id,
          Math.floor(Date.now() / 30000) + delta,
        ).changes
      )
        return fail()
    }
    log(name, 'Signed in')
    limits.delete(name)
    begin(id, res)
    res.json({})
  })
  app.use('/api', (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: 'Sign in again.' }),
  )
  app.post('/api/factor', (req, res) => {
    const id = req.user.id
    check(
      !one('SELECT account FROM factors WHERE account=?', id),
      'Already enabled.',
    )
    if (req.body.start) {
      const secret = new Secret({ size: 20 }).base32
      pending.set(req.sid, { secret, expires: Date.now() + 600000, tries: 0 })
      return res.json({ secret })
    }
    const p = pending.get(req.sid)
    check(p && p.expires > Date.now() && ++p.tries <= 6, 'Start setup again.')
    const delta = verify(p.secret, req.body.otp)
    check(delta !== null, 'Check the six-digit code.')
    const recovery = token()
    run(
      'INSERT INTO factors VALUES(?,?,?,?)',
      id,
      p.secret,
      digest(recovery),
      Math.floor(Date.now() / 30000) + delta,
    )
    pending.delete(req.sid)
    run('DELETE FROM sessions WHERE account=? AND id!=?', id, req.sid)
    log(req.user.email, 'Enabled two-step sign-in')
    res.json({ recovery })
  })
  app.all('/api/admin', (req, res) => {
    if (req.user.role !== 'Owner')
      return res.status(403).json({ error: 'Owner access required.' })
    let code
    if (req.method === 'POST') {
      const { action, id, email, role, branch, employee, name } = req.body
      const actor = req.user.email
      if (action === 'branch') {
        check(
          typeof name === 'string' && name.trim() && name.length < 70,
          'Provide a branch name.',
        )
        check(
          !one('SELECT id FROM branches WHERE name=?', name.trim()),
          'Branch already exists.',
        )
        run('INSERT INTO branches VALUES(?,?)', token(), name.trim())
        log(actor, 'Created branch ' + name.trim())
      } else if (action === 'invite') {
        check(
          roles.includes(role) &&
            one('SELECT id FROM branches WHERE id=?', branch),
          'Choose a role and branch.',
        )
        check(
          typeof email === 'string' &&
            /^\S+@[^@\s]+\.\S+$/.test(email) &&
            email.length <= 254,
          'Enter an email address.',
        )
        const previous = one(
          'SELECT id,role,active FROM accounts WHERE email=?',
          email.toLowerCase(),
        )
        check(
          !previous ||
            (!previous.active &&
              ['Payroll', 'Dispatcher'].includes(previous.role)),
          'Account already exists.',
        )
        code = token()
        if (previous)
          run(
            'UPDATE accounts SET active=1,role=?,branch=?,employee=NULL,hash=NULL,salt=NULL,invite=?,expires=? WHERE id=?',
            role,
            branch,
            digest(code),
            Date.now() + 24 * hour,
            previous.id,
          )
        else
          run(
            'INSERT INTO accounts(email,role,branch,employee,invite,expires) VALUES(?,?,?,?,?,?)',
            email.toLowerCase(),
            role,
            branch,
            null,
            digest(code),
            Date.now() + 24 * hour,
          )
        log(
          actor,
          'Invited ' +
            email +
            ' as ' +
            role +
            ' · ' +
            one('SELECT name FROM branches WHERE id=?', branch).name,
        )
      } else {
        const u = one("SELECT * FROM accounts WHERE id=? AND role!='Owner'", id)
        check(u && roles.includes(u.role), 'Select a staff account.')
        check(['disable', 'reset', 'role'].includes(action))
        if (action === 'role') {
          check(roles.includes(role))
          run('UPDATE accounts SET role=? WHERE id=?', role, id)
        } else if (action === 'disable')
          run(
            'UPDATE accounts SET active=0,invite=NULL,expires=NULL WHERE id=?',
            id,
          )
        else {
          code = token()
          run(
            'UPDATE accounts SET active=1,hash=NULL,salt=NULL,invite=?,expires=? WHERE id=?',
            digest(code),
            Date.now() + 24 * hour,
            id,
          )
        }
        run('DELETE FROM sessions WHERE account=?', id)
        log(
          actor,
          action + ' · ' + u.email + (action === 'role' ? ' · ' + role : ''),
        )
      }
    }
    res.json({ ...admin(), code })
  })
  db.exec(
    'CREATE TABLE IF NOT EXISTS rates(branch TEXT,kind TEXT,ref INTEGER,since TEXT,cents INTEGER,PRIMARY KEY(branch,kind,ref,since))',
  )
  app.all('/api/rates/:id', (req, res) => {
    if (req.user.role !== 'Owner')
      return res.status(403).json({ error: 'Owner access required.' })
    const space = req.params.id
    if (req.method === 'POST') {
      const { kind, ref, since, cents } = req.body
      check(
        ['companies', 'employees'].includes(kind) &&
          read(space)[kind].some((r) => r.id === ref),
      )
      check(
        Number.isSafeInteger(cents) && cents >= 0 && cents <= 10000000,
        'Check hourly amount.',
      )
      check(
        /^\d{4}-\d{2}-\d{2}$/.test(since) &&
          new Date(since).toISOString().startsWith(since),
      )
      run(
        'INSERT OR REPLACE INTO rates VALUES(?,?,?,?,?)',
        space,
        kind,
        ref,
        since,
        cents,
      )
      log(
        req.user.email,
        'Updated ' + kind + ' rate for #' + ref + ' effective ' + since,
      )
    }
    res.json({
      rates: list(
        'SELECT * FROM rates WHERE branch=? ORDER BY since DESC',
        space,
      ),
    })
  })
  app.all('/api/branch/:id', (req, res) => {
    const u = req.user,
      space = req.params.id
    const deny = () =>
      res
        .status(403)
        .json({ error: 'This action is outside your role or branch.' })
    if (
      (u.role !== 'Owner' && space !== u.branch) ||
      !one('SELECT id FROM branches WHERE id=?', space)
    )
      return deny()
    if (req.method === 'POST') {
      const b = req.body
      db.exec('BEGIN IMMEDIATE')
      try {
        if (b.kind === 'bulk') {
          const state = read(space)
          check(
            b.version === state.events.length,
            'Schedule changed. Reload and review again.',
          )
          check(
            Array.isArray(b.item.ids) &&
              b.item.ids.length <= 500 &&
              Number.isInteger(b.item.weeks) &&
              b.item.weeks * b.item.needed <= 1500,
            'Check roster size.',
          )
          const preview = plan(state, b.item)
          check(!preview.issue, preview.issue)
          for (const item of preview.ops)
            change(
              space,
              { kind: 'shifts', item, version: state.events.length },
              u.email,
              state,
            )
        } else change(space, b, u.email)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
    const data = read(space)
    data.version = data.events.length
    res.json(data)
  })
  app.use((err, req, res, next) =>
    res
      .status(400)
      .json({
        error:
          err.code || err instanceof TypeError
            ? 'Check your entries and try again.'
            : err.message,
      }),
  )
  app.listen(port, '127.0.0.1', () =>
    console.log('Shift Roster available at ' + origin),
  )
}
