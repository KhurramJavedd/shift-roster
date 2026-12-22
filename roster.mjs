// Both the preview and the transaction use this planner. Dates are local shift dates.
export function plan(db, x) {
  const { company, date, type, start, end, weeks, needed, ids } = x
  const live = db.shifts.filter((s) => !s.cancelled)
  const match = live.filter((s) => s.company === company && s.type === type)
  const past = match.filter((s) => s.date < date && s.employee)
  const previous = past.reduce((last, s) => (s.date > last ? s.date : last), '')
  const prior = new Set(
    past
      .filter(
        (s) =>
          db.employees.some(
            (e) => e.id === s.employee && e.companies.includes(company),
          ) &&
          s.date === previous &&
          s.attendance !== 'No-show',
      )
      .map((s) => s.employee),
  )
  const team = db.employees
    .filter((e) => e.companies.includes(company))
    .sort(
      (a, b) =>
        Number(prior.has(b.id)) - Number(prior.has(a.id)) ||
        Number(!!b.standby) - Number(!!a.standby) ||
        a.name.localeCompare(b.name),
    )
  const stamp = (d, t) => Date.parse(d + 'T' + t + 'Z')
  const finish = (d, a, b) => stamp(d, b) + (b < a ? 86400000 : 0)
  const conflicts = new Map(),
    ops = [],
    days = []
  const selected = new Set(ids)
  for (const e of team)
    if (e.status === 'Inactive') conflicts.set(e.id, 'Inactive')
  if (
    !date ||
    !start ||
    !end ||
    start === end ||
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > 12
  )
    return {
      previous,
      prior,
      team,
      conflicts,
      days,
      ops,
      issue: 'Check dates, times and repeat count.',
    }
  for (let i = 0; i < weeks; i++) {
    const d = new Date(stamp(date, '00:00') + 604800000 * i)
      .toISOString()
      .slice(0, 10)
    const existing = match.filter(
      (s) => s.date === d && s.start === start && s.end === end,
    )
    const assigned = existing.filter((s) => s.employee).length
    const open = existing.filter((s) => !s.employee)
    const a = stamp(d, start),
      b = finish(d, start, end)
    for (const s of live) {
      if (!s.employee || conflicts.has(s.employee)) continue
      if (stamp(s.date, s.start) < b && finish(s.date, s.start, s.end) > a)
        conflicts.set(
          s.employee,
          (existing.includes(s) ? 'Already assigned' : 'Overlap') + ' · ' + d,
        )
    }
    days.push({ d, assigned, open: open.length })
    if (
      !Number.isInteger(needed) ||
      needed < 1 ||
      needed > 500 ||
      existing.length + ops.length > 1500
    )
      continue
    const slots = Math.max(0, needed - assigned)
    const base = { company, type, start, end, date: d }
    for (const employee of selected) {
      const slot = open.shift()
      ops.push({ ...base, employee, id: slot?.id, notes: slot?.notes || '' })
    }
    for (let j = selected.size + open.length; j < slots; j++)
      ops.push({ ...base, employee: 0 })
  }
  let issue = ''
  if (
    !Number.isInteger(needed) ||
    needed < 1 ||
    needed > 500 ||
    weeks * needed > 1500
  )
    issue = 'Use 1–500 positions per date and up to 1,500 across all dates.'
  else if (days.some((v) => v.assigned + v.open > needed))
    issue =
      'Requested total is below the existing positions. No shifts will be removed.'
  else if (days.some((v) => v.assigned + selected.size > needed))
    issue = 'Too many people selected for the requested total.'
  else if (
    ids.length !== selected.size ||
    ids.some((id) => !team.some((e) => e.id === id) || conflicts.has(id))
  )
    issue = 'Remove unavailable or duplicate employees.'
  else if (!ops.length) issue = 'No new shifts or assignments to save.'
  return { previous, prior, team, conflicts, days, ops, issue }
}
