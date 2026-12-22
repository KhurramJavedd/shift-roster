import { employeeId } from './brand.mjs'
import express from 'express'
import { DatabaseSync } from 'node:sqlite'
const app = express(),
  db = new DatabaseSync(process.env.DB || 'roster.sqlite')
db.exec(
  'CREATE TABLE IF NOT EXISTS records (space TEXT, kind TEXT, id INTEGER, data TEXT, PRIMARY KEY(space,kind,id))',
)
const all = db.prepare(
  'SELECT kind,data FROM records WHERE space=? ORDER BY id',
)
function read(space) {
  const state = { employees: [], companies: [], shifts: [], events: [] }
  for (const row of all.iterate(space))
    state[row.kind].push(JSON.parse(row.data))
  for (const e of state.employees)
    e.companies ??= [
      ...new Set(
        state.shifts
          .filter((s) => !s.cancelled && s.employee === e.id)
          .map((s) => s.company),
      ),
    ]
  return state
}
const save = (space, kind, obj) =>
  db
    .prepare('INSERT OR REPLACE INTO records VALUES(?,?,?,?)')
    .run(space, kind, obj.id, JSON.stringify(obj))
function check(ok, msg = 'Invalid record') {
  if (!ok) throw Error(msg)
}
const minute = (t) => {
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), 'Check the time')
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
}
function interval(s, actual = false) {
  const a = minute(actual ? s.clockIn : s.start),
    b = minute(actual ? s.clockOut : s.end)
  check(a !== b, 'Start and end must differ')
  const offset = Date.parse(s.date) / 60000
  return [offset + a, offset + b + (a > b ? 1440 : 0)]
}
const label = employeeId
function change(
  space,
  { kind, item, version, action },
  actor,
  state = read(space),
) {
  check(
    state.events.length === version,
    'Records changed. Reload before saving.',
  )
  check(['employees', 'companies', 'shifts'].includes(kind))
  const list = state[kind],
    old = list.find((x) => x.id === item.id)
  check(!item.id || old)
  const id =
    old?.id ||
    (kind === 'employees'
      ? db
          .prepare(
            "SELECT coalesce(max(id),0)+1 id FROM records WHERE kind='employees' AND space!='demo'",
          )
          .get().id
      : list.length + 1)
  const rec = { id }
  const fields = (names) =>
    names.split(' ').forEach((k) => {
      check(typeof (item[k] ?? '') === 'string')
      rec[k] = (item[k] || '').trim().slice(0, 500)
    })
  let detail
  if (kind === 'shifts') {
    fields('date type start end notes clockIn clockOut attendance')
    check(
      ['', 'Scheduled', 'Confirmed', 'Present', 'Late', 'No-show'].includes(
        rec.attendance,
      ),
    )
    check(
      rec.attendance !== 'No-show' || !rec.clockIn,
      'Remove worked hours before marking a no-show.',
    )
    const company = state.companies.find((c) => c.id === item.company)
    const emp = state.employees.find((e) => e.id === item.employee)
    check(
      company && (emp || item.employee === 0),
      'Select a company and a valid employee or open shift.',
    )
    check(
      !emp ||
        emp.status !== 'Inactive' ||
        (old?.employee === emp.id && old.date === rec.date),
      'Employee is inactive.',
    )
    check(
      !emp ||
        emp.companies.includes(company.id) ||
        (old?.employee === emp.id &&
          old.company === company.id &&
          old.date === rec.date),
      'Assign this employee to the company first.',
    )
    if (!emp) rec.attendance = ''
    if (old?.employee && old.employee !== item.employee) {
      check(!old.clockIn, 'Clear recorded hours first.')
      rec.attendance = item.employee ? 'Scheduled' : ''
    }
    check(['Morning', 'Afternoon', 'Night'].includes(rec.type))
    check(
      /^\d{4}-\d\d-\d\d$/.test(rec.date) &&
        new Date(rec.date).toISOString().startsWith(rec.date),
    )
    Object.assign(rec, {
      company: item.company,
      employee: item.employee,
      cancelled: action === 'Cancel',
      pause: Number(item.pause || 0),
    })
    check(!old?.cancelled)
    if (old?.clockIn)
      check(
        !rec.cancelled &&
          old.employee === rec.employee &&
          old.company === rec.company &&
          old.date === rec.date,
        'Clear the timesheet before cancelling or changing this assignment.',
      )
    const times = interval(rec)
    if (rec.clockIn || rec.clockOut) {
      check(
        emp && rec.clockIn && rec.clockOut,
        'Assign an employee and enter both clock times.',
      )
      const [a, b] = interval(rec, true)
      check(
        Number.isInteger(rec.pause) && rec.pause >= 0 && rec.pause < b - a,
        'Check break minutes.',
      )
    } else rec.pause = 0
    if (emp && !rec.cancelled)
      for (const s of state.shifts) {
        if (s.id === id || s.cancelled || s.employee !== emp.id) continue
        for (const actual of rec.clockIn && s.clockIn
          ? [false, true]
          : [false]) {
          const [a, b] = actual ? interval(rec, true) : times,
            [c, d] = interval(s, actual)
          check(
            b <= c || a >= d,
            'Overlapping ' +
              (actual ? 'timesheet' : 'shift') +
              ' for ' +
              emp.name +
              ' on ' +
              s.date,
          )
        }
      }
    detail = [
      rec.date,
      company.name,
      emp ? emp.name + ' ' + label(emp.id) : 'Open',
      rec.type,
      rec.start + '–' + rec.end,
      rec.clockIn &&
        'Worked ' +
          rec.clockIn +
          '–' +
          rec.clockOut +
          ' (' +
          rec.pause +
          ' min break)',
    ]
      .filter(Boolean)
      .join(' · ')
  } else {
    fields(
      'name phone email notes ' +
        (kind === 'employees'
          ? 'role status skills availability'
          : 'address contact instructions'),
    )
    if (kind === 'employees') {
      const ids = item.companies ?? old?.companies ?? []
      check(
        Array.isArray(ids) &&
          ids.every((i) => state.companies.some((c) => c.id === i)),
        'Select valid branch companies.',
      )
      rec.companies = [...new Set(ids)]
      rec.standby = !!item.standby
    }
    check(rec.name, 'Name is required')
    if (kind === 'companies')
      check(
        !list.some(
          (x) => x.id !== id && x.name.toLowerCase() === rec.name.toLowerCase(),
        ),
        'Company already exists.',
      )
    detail = rec.name + (kind === 'employees' ? ' · ' + label(id) : '')
  }
  if (old) state[kind][list.indexOf(old)] = rec
  else list.push(rec)
  save(space, kind, rec)
  const event = {
    id: version + 1,
    actor,
    time: new Date().toISOString(),
    kind,
    detail,
    before: old,
    after: rec,
    action: rec.cancelled
      ? 'Cancelled'
      : !old
        ? 'Added'
        : old.clockIn !== rec.clockIn ||
            old.clockOut !== rec.clockOut ||
            old.pause !== rec.pause
          ? 'Timesheet updated'
          : 'Edited',
  }
  save(space, 'events', event)
  state.events.push(event)
}
import { install } from './access.mjs'
install(app, db, { read, change, check })
