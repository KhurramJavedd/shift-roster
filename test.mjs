import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const cwd = mkdtempSync(join(tmpdir(), 'roster-'))
const port = 31863,
  origin = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, [resolve('server.mjs')], {
  cwd,
  env: {
    ...process.env,
    DB: ':memory:',
    PORT: String(port),
    PUBLIC_ORIGIN: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve)
    child.once('exit', () => reject(Error('Startup failed')))
  })
  function client() {
    let cookie = ''
    return async (path, body, status = 200) => {
      const r = await fetch(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { origin, cookie, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await r.json()
      assert.equal(
        r.status,
        status,
        path + ' ' + (json.error || 'unexpected response'),
      )
      if (r.headers.has('set-cookie'))
        cookie = r.headers.get('set-cookie').split(';')[0]
      return json
    }
  }
  const owner = client(),
    password = randomUUID()
  const login = {
    email: 'owner@example.org',
    password,
    code: readFileSync(join(cwd, 'owner-setup.txt'), 'utf8').trim(),
  }
  const home = 'branch/agency'
  await owner(home, null, 401)
  await owner('login', login)
  assert.equal((await owner('session')).account.role, 'Owner')
  const other = (await owner('admin', { action: 'branch', name: 'Other' }))
    .branches[1].id
  async function invite(role, email, employee = null) {
    const { code } = await owner('admin', {
      action: 'invite',
      branch: 'agency',
      role,
      email,
      employee,
    })
    const user = client()
    await user('login', { email, password, code })
    assert.equal((await user('session')).account.role, role)
    return user
  }
  const manager = await invite('Branch Manager', 'manager@example.org')
  await manager('branch/' + other, null, 403)
  await manager('admin', null, 403)
  await manager(home, {
    kind: 'companies',
    version: 0,
    item: { name: 'Warehouse' },
  })
  await manager(home, {
    kind: 'employees',
    version: 1,
    item: { name: 'Test', companies: [1], notes: 'private' },
  })
  await manager(home, {
    kind: 'employees',
    version: 2,
    item: { name: 'Other', companies: [1], standby: true },
  })
  await manager('rates/agency', null, 403)
  const report = await owner('rates/agency', {
    kind: 'employees',
    ref: 1,
    since: '2026-01-01',
    cents: 2500,
  })
  assert.equal(report.rates[0].cents, 2500)
  const hr = await invite('HR Manager', 'hr@example.org')
  await hr('admin', null, 403)
  await hr('branch/' + other, null, 403)
  for (const role of ['Employee', 'Client', 'Payroll', 'Dispatcher', 'Owner'])
    await owner(
      'admin',
      {
        action: 'invite',
        role,
        email: 'blocked@example.org',
        branch: 'agency',
      },
      400,
    )
  const item = {
    date: '2027-01-01',
    type: 'Night',
    start: '22:00',
    end: '06:00',
    employee: 1,
    company: 1,
  }
  await hr(home, { kind: 'shifts', version: 3, item })
  await hr(home, {
    kind: 'shifts',
    version: 4,
    item: { ...item, employee: 2, attendance: 'No-show' },
  })
  const bulk = { ...item, date: '2027-01-02', ids: [1], needed: 2, weeks: 2 }
  const { plan } = await import('./roster.mjs')
  const p = plan(await hr(home), bulk)
  assert.deepEqual([...p.prior], [1])
  assert.equal(p.previous, item.date)
  assert.equal(p.ops.length, 4)
  assert.equal(plan(await hr(home), { ...bulk, type: 'Morning' }).previous, '')
  assert.equal(plan(await hr(home), { ...bulk, company: 2 }).previous, '')
  const result = await hr(home, { kind: 'bulk', version: 5, item: bulk })
  assert.equal(result.version, 9)
  assert.equal(result.shifts.filter((s) => !s.employee).length, 2)
  await hr(home, { kind: 'bulk', version: 9, item: bulk }, 400)
  const filled = await hr(home, {
    kind: 'bulk',
    version: 9,
    item: { ...bulk, ids: [2] },
  })
  assert.equal(filled.shifts.length, 6)
  assert.equal(filled.shifts.filter((s) => !s.employee).length, 0)
  await hr(
    home,
    {
      kind: 'bulk',
      version: 11,
      item: { ...bulk, date: '2027-01-03', start: '04:00' },
    },
    400,
  )
  await hr(home, {
    kind: 'companies',
    version: 11,
    item: { name: 'Other Company' },
  })
  await hr(
    home,
    {
      kind: 'shifts',
      version: 12,
      item: { ...item, date: '2027-01-10', company: 2 },
    },
    400,
  )
  assert.equal(plan(await hr(home), { ...bulk, company: 2 }).team.length, 0)
  await hr('rates/agency', null, 403)
  const id = (await hr('session')).account.id
  await owner('admin', { action: 'disable', id })
  await hr(home, null, 401)
  const { TOTP } = await import('otpauth')
  const { secret } = await owner('factor', { start: true })
  const { recovery } = await owner('factor', {
    otp: new TOTP({ secret }).generate(),
  })
  await owner('logout', {})
  await owner(home, null, 401)
  await owner('login', { email: login.email, password }, 401)
  await owner('login', { email: login.email, password, otp: recovery })
  console.log(
    'Roles, branch isolation, shift copying, repeat, open positions, conflict, deactivation and MFA passed.',
  )
} finally {
  child.kill()
}
