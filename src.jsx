import { brand, employeeId } from './brand.mjs'
import { plan } from './roster.mjs'
import { Brand, Portal, Admin, api, logout, switchTo } from './portal.jsx'
import React, { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import './style.css'
import {
  CalendarDays,
  Users,
  Building2,
  Clock3,
  History,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Download,
  Sunrise,
  Sun,
  Moon,
  Search,
  X,
  SlidersHorizontal,
  UserRoundPlus,
  Check,
  ArrowRight,
  ArrowLeftRight,
} from 'lucide-react'
const pages = ['Schedule', 'Employees', 'Companies', 'Timesheets', 'History'],
  icons = [CalendarDays, Users, Building2, Clock3, History]
const types = ['Morning', 'Afternoon', 'Night'],
  lights = [Sunrise, Sun, Moon],
  times = [
    ['06:00', '14:00'],
    ['14:00', '22:00'],
    ['22:00', '06:00'],
  ]
const iso = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, 0),
    String(d.getDate()).padStart(2, 0),
  ].join('-')
const date = (d) => new Date(d + 'T12:00:00'),
  add = (d, i) => {
    let x = date(d)
    x.setDate(x.getDate() + i)
    return iso(x)
  }
const today = iso(new Date()),
  monday = (d) => add(d, -((date(d).getDay() + 6) % 7)),
  fmt = (d, o = { month: 'short', day: 'numeric' }) =>
    date(d).toLocaleDateString('en-US', o)
const empId = (e) => employeeId(e.id)
const time = (t) =>
  (+t.slice(0, 2) % 12 || 12) +
  (t.endsWith(':00') ? '' : t.slice(2)) +
  (+t.slice(0, 2) < 12 ? ' AM' : ' PM')
const duration = (a, b) =>
  ((Date.parse('2000-01-01T' + b + 'Z') - Date.parse('2000-01-01T' + a + 'Z')) /
    60000 +
    1440) %
  1440
const worked = (s) =>
  s.clockIn ? duration(s.clockIn, s.clockOut) - s.pause : 0
function Person({ e }) {
  return (
    <div className="person">
      <span className={'avatar a' + (e.id % 6)}>
        {e.name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase()}
      </span>
      <div>
        <strong>{e.name}</strong>
        <small>{empId(e)}</small>
      </div>
    </div>
  )
}
function Filter({ icon: Icon, value, set, options, label }) {
  return (
    <label className="filter">
      <Icon />
      {options.find(([id]) => id == value)?.[1]}
      <ChevronDown size={14} />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
function App({ user, branch, branches }) {
  const owner = user.role === 'Owner',
    manager = true
  const [expanded, expand] = useState(false)
  const [admin, manage] = useState(false)
  const allowed = [0, 1, 2, 3, 4]
  const [db, data] = useState(),
    [page, go] = useState(allowed[0]),
    [week, move] = useState(monday(today)),
    [company, co] = useState(''),
    [type, ty] = useState(''),
    [query, search] = useState(''),
    [dialog, show] = useState(null),
    [error, err] = useState(''),
    [busy, wait] = useState(false),
    [menu, toggle] = useState(false),
    [toast, tell] = useState('')

  async function request(body) {
    wait(true)
    err('')
    try {
      let result = await api('branch/' + branch.id, body)
      data(result)
      show(null)
      if (body?.kind) {
        tell('Changes saved')
        setTimeout(() => tell(''), 2400)
      }
    } catch (e) {
      err(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    request()
  }, [])
  useEffect(() => {
    if (dialog || busy || admin) return
    let active = true
    const id = setInterval(async () => {
      if (document.hidden) return
      try {
        const next = await api('branch/' + branch.id)
        if (active)
          data((old) => (!old || old.version !== next.version ? next : old))
      } catch {}
    }, 30000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [dialog, busy, admin])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        show(null)
        toggle(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  if (!db) return <main>{error || 'Loading schedule…'}</main>
  const { employees, companies, shifts, events } = db
  if (admin)
    return (
      <Admin
        employees={employees}
        branch={branch}
        back={() => location.reload()}
      />
    )
  const C = (s) => companies.find((c) => c.id === s.company)?.name,
    E = (s) => employees.find((e) => e.id === s.employee)
  const dates = Array.from({ length: 7 }, (_, i) => add(week, i)),
    end = dates[6]
  const range =
    fmt(week) +
    (week.slice(0, 4) !== end.slice(0, 4) ? ', ' + week.slice(0, 4) : '') +
    ' – ' +
    (week.slice(0, 7) === end.slice(0, 7) ? +end.slice(-2) : fmt(end)) +
    ', ' +
    end.slice(0, 4)
  const matches = (...a) =>
    a.join(' ').toLowerCase().includes(query.toLowerCase())
  const companyNames = (e) =>
    companies
      .filter((c) => e.companies.includes(c.id))
      .map((c) => c.name)
      .join(', ')
  const staff = employees.filter(
    (e) =>
      (page !== 1 || !company || e.companies.includes(+company)) &&
      matches(
        companyNames(e),
        e.name,
        empId(e),
        e.role,
        e.email,
        e.phone,
        e.skills,
        e.status,
      ),
  )
  const weekly = shifts
    .filter(
      (s) =>
        !s.cancelled &&
        dates.includes(s.date) &&
        (!company || company == s.company) &&
        (!type || type === s.type) &&
        (!query || staff.includes(E(s))),
    )
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const assigned = new Set(weekly.map((s) => s.employee))
  const roster = staff.filter(
    (e) =>
      assigned.has(e.id) ||
      (expanded &&
        company &&
        e.status !== 'Inactive' &&
        e.companies.includes(+company)),
  )
  const sheets = weekly.filter((s) => s.employee)
  function open(kind, item = {}, timesheet = false) {
    err('')
    show({ kind, item, timesheet })
  }
  function newShift(
    employee = 0,
    d = dates.includes(today) ? today : week,
    kind = 'shifts',
  ) {
    let n = type || types[0],
      [start, end] = times[types.indexOf(n)]
    open(kind, {
      employee,
      date: d,
      type: n,
      start,
      end,
      company:
        +company ||
        employees.find((e) => e.id === employee)?.companies[0] ||
        companies[0]?.id ||
        0,
    })
  }
  function navigate(i) {
    expand(false)
    go(i)
    search('')
    co('')
    ty('')
    toggle(false)
  }
  function download() {
    const rows = [
      [
        'Shift date',
        'Company',
        'Employee ID',
        'Name',
        'Shift',
        'Start',
        'End',
        'Clock in',
        'Clock out',
        'Break minutes',
        'Worked hours',
        'Attendance',
        'Notes',
      ],
      ...(page === 3 ? sheets : weekly).map((s) => [
        s.date,
        C(s),
        s.employee ? empId(E(s)) : '',
        E(s)?.name || 'Open',
        s.type,
        s.start,
        s.end,
        s.clockIn,
        s.clockOut,
        s.clockIn ? s.pause : '',
        s.clockIn ? (worked(s) / 60).toFixed(2) : '',
        s.attendance || 'Scheduled',
        s.notes,
      ]),
    ]
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob(
        [
          '\uFEFF' +
            rows
              .map((r) =>
                r
                  .map(
                    (v) =>
                      '"' +
                      String(v)
                        .replace(/^[=+@\-\t\r]/, "'$&")
                        .replaceAll('"', '""') +
                      '"',
                  )
                  .join(','),
              )
              .join('\r\n'),
        ],
        { type: 'text/csv' },
      ),
    )
    link.download = brand.name + '-' + pages[page] + '-' + week + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  const calendar = page === 0 || page === 3
  const searchbox = (
    <label className="search">
      <Search />
      <input
        placeholder={
          [
            'Search employees',
            'Search employees',
            'Search companies',
            'Search employees',
            'Search history',
          ][page]
        }
        value={query}
        onChange={(e) => search(e.target.value)}
      />
    </label>
  )
  const legend = (
    <div className="legend">
      {['Scheduled', 'Confirmed', 'No-show', 'Late', 'Present'].map((t) => (
        <span key={t}>
          <i data-status={t} />
          {t}
        </span>
      ))}
    </div>
  )
  const companyFilter = (
    <Filter
      icon={Building2}
      label="Company"
      value={company}
      set={(v) => {
        expand(false)
        co(v)
      }}
      options={[['', 'All companies'], ...companies.map((c) => [c.id, c.name])]}
    />
  )
  return (
    <>
      <header>
        <section>
          <Brand />
          <nav>
            {pages.map((p, i) => {
              if (!allowed.includes(i)) return null
              let Icon = icons[i]
              return (
                <button
                  key={p}
                  className={i === page ? 'active' : ''}
                  onClick={() => navigate(i)}
                >
                  <Icon />
                  {p}
                </button>
              )
            })}
          </nav>
          <button
            className="profile"
            aria-label="Workspace menu"
            onClick={() => toggle(!menu)}
          >
            <b>{user.email.slice(0, 2).toUpperCase()}</b>
            <ChevronDown />
          </button>
          {menu && (
            <>
              <div className="dismiss" onClick={() => toggle(false)} />
              <aside>
                <strong>{user.email}</strong>
                <p>
                  {user.role} · {branch.name}
                </p>
                {owner && (
                  <button onClick={() => manage(true)}>
                    Branches & access
                  </button>
                )}
                {user.mfa ? (
                  <p>Two-step sign-in enabled</p>
                ) : (
                  <button
                    onClick={() => {
                      toggle(false)
                      open('factor')
                    }}
                  >
                    Two-step sign-in
                  </button>
                )}
                <button onClick={logout}>Sign out</button>
              </aside>
            </>
          )}
        </section>
      </header>
      <main>
        <div className="identity">
          <Building2 />
          {owner ? (
            <select
              aria-label="Current branch"
              value={branch.id}
              onChange={(e) => switchTo(e.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            branch.name
          )}{' '}
          · {user.role}
          {owner && (
            <button onClick={() => manage(true)}>Branches & access</button>
          )}
        </div>
        <div className="title">
          <h1>{pages[page]}</h1>
          <div className="actions">
            {owner && calendar && (
              <button onClick={() => open('finance')}>Rates & profit</button>
            )}
            {calendar && (
              <button onClick={download}>
                <Download />
                Export
              </button>
            )}
            {page === 0 && (
              <button onClick={() => newShift(0, undefined, 'bulk')}>
                <Users />
                Bulk schedule
              </button>
            )}
            {page < 3 && (
              <button
                className="primary"
                onClick={() =>
                  page === 0
                    ? newShift()
                    : open(
                        page === 1 ? 'employees' : 'companies',
                        page === 1 && company ? { companies: [+company] } : {},
                      )
                }
              >
                <Plus />
                Add {['shift', 'employee', 'company'][page]}
              </button>
            )}
          </div>
        </div>
        <div className="panel">
          {calendar ? (
            <div className="bar">
              <div className="period">
                <button onClick={() => move(monday(today))}>Today</button>
                <div className="arrows">
                  {[-1, 1].map((i) => (
                    <button
                      key={i}
                      aria-label={i < 0 ? 'Previous week' : 'Next week'}
                      onClick={() => move(add(week, i * 7))}
                    >
                      {i < 0 ? <ChevronLeft /> : <ChevronRight />}
                    </button>
                  ))}
                </div>
                <label className="date">
                  {range}
                  <ChevronDown />
                  <input
                    type="date"
                    aria-label="Go to date"
                    value={week}
                    onClick={(e) => e.target.showPicker?.()}
                    onChange={(e) =>
                      e.target.value && move(monday(e.target.value))
                    }
                  />
                </label>
              </div>
              <div className="actions">
                <Filter
                  icon={Building2}
                  label="Company"
                  value={company}
                  set={(v) => {
                    expand(false)
                    co(v)
                  }}
                  options={[
                    ['', 'All companies'],
                    ...companies.map((c) => [c.id, c.name]),
                  ]}
                />
                <Filter
                  label="Shift type"
                  icon={SlidersHorizontal}
                  value={type}
                  set={(v) => {
                    expand(false)
                    ty(v)
                  }}
                  options={[['', 'All shifts'], ...types.map((t) => [t, t])]}
                />
              </div>
            </div>
          ) : (
            <div className="bar">
              {searchbox}
              {page === 1 && companyFilter}
              <small>
                {page === 4
                  ? 'Newest first'
                  : (page === 1
                      ? staff
                      : companies.filter((c) => matches(...Object.values(c)))
                    ).length + ' records'}
              </small>
            </div>
          )}
          {page === 0 ? (
            <>
              <Coverage {...{ weekly, companies, co, ty, search, open }} />
              <div className="bar rosterBar">
                {legend}
                {company && (
                  <button onClick={() => expand(!expanded)}>
                    {expanded ? 'Scheduled only' : 'Show company roster'}
                  </button>
                )}
              </div>
              <div className="scroll schedule">
                <div className="grid">
                  <div className="head first">
                    <Users />
                    {query ? (
                      <button className="clear" onClick={() => search('')}>
                        Clear search <X />
                      </button>
                    ) : (
                      <>
                        Employees <span>{roster.length}</span>
                      </>
                    )}
                    <button
                      title="Search employees"
                      onClick={() => open('search')}
                    >
                      <Search />
                    </button>
                  </div>
                  {dates.map((d) => (
                    <div
                      key={d}
                      className={'head ' + (today === d ? 'today' : '')}
                    >
                      {fmt(d, { weekday: 'short' })}
                      <b>{+d.slice(-2)}</b>
                    </div>
                  ))}
                  {[{ id: 0 }, ...roster].map((e) => (
                    <React.Fragment key={e.id}>
                      <button
                        className="first name"
                        onClick={() =>
                          e.id ? open('employees', e) : newShift()
                        }
                      >
                        {e.id ? (
                          <Person e={e} />
                        ) : (
                          <>
                            <span className="openIcon">
                              <UserRoundPlus />
                            </span>
                            Open shifts
                          </>
                        )}
                      </button>
                      {dates.map((d) => {
                        let list = weekly.filter(
                          (s) => s.employee === e.id && s.date === d,
                        )
                        return (
                          <div
                            className={'cell ' + (today === d ? 'current' : '')}
                            key={d}
                          >
                            {list.map((s) => {
                              let L = lights[types.indexOf(s.type)]
                              return (
                                <button
                                  key={s.id}
                                  data-status={
                                    s.employee
                                      ? s.attendance || 'Scheduled'
                                      : 'Open'
                                  }
                                  className={
                                    'shift ' +
                                    (s.attendance === 'No-show'
                                      ? 'absent '
                                      : '') +
                                    s.type +
                                    (!e.id ? ' open' : '')
                                  }
                                  title={s.type + ' · ' + C(s)}
                                  onClick={() => open('shifts', s)}
                                >
                                  <strong>
                                    <L />
                                    <span>{C(s)}</span>
                                  </strong>
                                  <small>
                                    {time(s.start)} – {time(s.end)}
                                  </small>
                                  <small className="statusText">
                                    {s.employee
                                      ? s.attendance || 'Scheduled'
                                      : 'Open'}
                                  </small>
                                </button>
                              )
                            })}
                            {
                              <button
                                aria-label={
                                  'Add shift ' + (e.name || 'open') + ' ' + d
                                }
                                className={'add ' + (list.length ? 'mini' : '')}
                                onClick={() => newShift(e.id, d)}
                              >
                                <Plus />
                              </button>
                            }
                          </div>
                        )
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <div className="bar">
                <small>Updated every 30 seconds</small>
                <small>
                  {weekly.length} shifts ·{' '}
                  {weekly.filter((s) => !s.employee).length} open
                </small>
              </div>
            </>
          ) : null}
          {page === 1 && (
            <Table
              headers={[
                'Employee',
                'Companies',
                'Role',
                'Skills',
                'Availability',
                'Status',
                'Phone',
                'Email',
              ]}
              rows={staff.map((e) => [
                <Person e={e} />,
                companyNames(e),
                e.role,
                e.skills,
                e.availability,
                e.status || 'Active',
                e.phone,
                e.email,
              ])}
              click={(i) => open('employees', staff[i])}
            />
          )}
          {page === 2 &&
            (() => {
              const list = companies.filter((c) => matches(...Object.values(c)))
              return (
                <Table
                  headers={['Company', 'Address', 'Contact', 'Phone', 'Email']}
                  rows={list.map((c) => [
                    c.name,
                    c.address,
                    c.contact,
                    c.phone,
                    c.email,
                  ])}
                  click={(i) => open('companies', list[i])}
                />
              )
            })()}
          {page === 3 && (
            <>
              <div className="bar">
                {searchbox}
                <strong>
                  {(sheets.reduce((n, s) => n + worked(s), 0) / 60).toFixed(2)}{' '}
                  hours recorded
                </strong>
              </div>
              <Table
                headers={[
                  'Employee',
                  'Date',
                  'Company',
                  'Scheduled',
                  'Clock in',
                  'Clock out',
                  'Break',
                  'Hours',
                ]}
                rows={sheets.map((s) => [
                  <Person e={E(s)} />,
                  fmt(s.date),
                  C(s),
                  time(s.start) + ' – ' + time(s.end),
                  s.clockIn
                    ? time(s.clockIn)
                    : manager
                      ? 'Log time'
                      : 'Pending',
                  s.clockOut && time(s.clockOut),
                  s.clockIn && s.pause + ' min',
                  s.clockIn && (worked(s) / 60).toFixed(2),
                ])}
                click={(i) => open('shifts', sheets[i], true)}
              />
            </>
          )}
          {page === 4 &&
            (() => {
              const list = events
                .filter((x) =>
                  matches(
                    x.detail,
                    x.actor,
                    x.action,
                    x.kind,
                    x.before?.name,
                    x.before?.date,
                  ),
                )
                .reverse()
              return (
                <Table
                  headers={['Recorded', 'By', 'Action', 'Details']}
                  rows={list.map((x) => [
                    new Date(x.time).toLocaleString(),
                    x.actor,
                    x.action + ' · ' + x.kind,
                    x.detail,
                  ])}
                  click={(i) => open('history', list[i])}
                />
              )
            })()}
        </div>
        <footer>
          {branch.name} · {user.email}{' '}
          <button onClick={logout}>
            Sign out <ArrowRight />
          </button>
        </footer>
      </main>
      {dialog && (
        <div
          className="overlay"
          onMouseDown={(e) => e.target === e.currentTarget && show(null)}
        >
          <section
            role="dialog"
            className={['finance', 'bulk'].includes(dialog.kind) ? 'wide' : ''}
          >
            <button
              aria-label="Close"
              className="close"
              onClick={() => show(null)}
            >
              <X />
            </button>
            {dialog.kind === 'finance' ? (
              <Finance {...{ branch, companies, employees, sheets, range }} />
            ) : dialog.kind === 'factor' ? (
              <Factor />
            ) : dialog.kind === 'bulk' ? (
              <Bulk
                {...{
                  db,
                  item: dialog.item,
                  error,
                  busy,
                  open,
                  save: (item) => {
                    request({ kind: 'bulk', item, version: db.version })
                    move(monday(item.date))
                    expand(false)
                    co(String(item.company))
                    ty(item.type)
                    search('')
                  },
                }}
              />
            ) : dialog.kind === 'search' ? (
              <>
                <h2>Find an employee</h2>
                {searchbox}
                <div className="bottom">
                  <button
                    onClick={() => {
                      search('')
                      show(null)
                    }}
                  >
                    Clear
                  </button>
                  <button className="primary" onClick={() => show(null)}>
                    Show {staff.length} employees
                  </button>
                </div>
              </>
            ) : dialog.kind === 'history' ? (
              <>
                <h2>Change history</h2>
                {['before', 'after'].map(
                  (k) =>
                    dialog.item[k] && (
                      <div key={k}>
                        <h3>{k === 'before' ? 'Before' : 'After'}</h3>
                        {Object.entries(dialog.item[k]).map(([key, v]) => (
                          <p key={key}>
                            {key} ·{' '}
                            {key === 'employee'
                              ? E(dialog.item[k])?.name || 'Open'
                              : key === 'company'
                                ? C(dialog.item[k])
                                : String(v) || '—'}
                          </p>
                        ))}
                      </div>
                    ),
                )}
              </>
            ) : (
              <Editor
                {...{
                  ...dialog,
                  manager,
                  db,
                  open,
                  error,
                  busy,
                  close: () => show(null),
                  save: (item, action) => {
                    request({
                      item,
                      kind: dialog.kind,
                      action,
                      version: db.version,
                    })
                    if (item.date) move(monday(item.date))
                  },
                }}
              />
            )}
          </section>
        </div>
      )}
      {toast && (
        <div className="toast">
          <Check />
          {toast}
        </div>
      )}
    </>
  )
}
function Table({ headers, rows, click }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              tabIndex="0"
              onKeyDown={(e) => e.key === 'Enter' && click(i)}
              onClick={() => click(i)}
            >
              {row.map((v, j) => (
                <td key={j}>{v || '—'}</td>
              ))}
              <td>
                <ChevronRight />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="empty">No matching records</p>}
    </div>
  )
}
function Editor({
  manager,
  kind,
  item,
  timesheet,
  db,
  open,
  error,
  busy,
  close,
  save,
}) {
  const [x, set] = useState(item),
    [log, logging] = useState(timesheet),
    [cancel, confirm] = useState(false)
  const employee = kind === 'employees',
    shift = kind === 'shifts',
    title = employee ? 'employee' : shift ? 'shift' : 'company'
  const update = (changes) =>
    set({
      ...x,
      ...changes,
      ...(changes.company !== undefined
        ? { employee: 0, attendance: '' }
        : changes.employee !== undefined
          ? { attendance: 'Scheduled' }
          : {}),
    })
  const options = db.employees
    .filter(
      (e) =>
        (e.companies.includes(x.company) && e.status !== 'Inactive') ||
        (item.employee === e.id && item.company === x.company),
    )
    .sort(
      (a, b) =>
        Number(!!b.standby) - Number(!!a.standby) ||
        a.name.localeCompare(b.name),
    )
  const field = (key, label, type = 'text', required = false, options) => {
    const props = {
      value: x[key] ?? '',
      required,
      onChange: (e) =>
        update({
          [key]: ['company', 'employee'].includes(key)
            ? +e.target.value
            : e.target.value,
        }),
    }
    return (
      <label key={key}>
        {label}
        {options ? (
          <select {...props}>
            {options.map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={type}
            min={type === 'number' ? 0 : undefined}
            maxLength={key === 'notes' ? 500 : 100}
            {...props}
          />
        )}
      </label>
    )
  }
  if (shift && !db.companies.length)
    return (
      <>
        <h2>Add a company first</h2>
        <button className="primary" onClick={() => open('companies')}>
          Add company
        </button>
      </>
    )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(x)
      }}
    >
      <h2>
        {item.id ? 'Edit' : 'Add'} {title}
      </h2>
      {shift ? (
        <>
          {manager && item.id && x.employee > 0 && (
            <div className="tabs">
              {['Shift information', 'Timesheet'].map((t, i) => (
                <button
                  key={i}
                  type="button"
                  className={log === !!i ? 'active' : ''}
                  onClick={() => logging(!!i)}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {log ? (
            <>
              <p>
                {db.employees.find((e) => e.id === x.employee)?.name} ·{' '}
                {db.companies.find((c) => c.id === x.company)?.name}
              </p>
              <p>
                {x.date} · {time(x.start)} – {time(x.end)}
              </p>
              <div className="row">
                {field('clockIn', 'Clock in', 'time', !!x.clockOut)}
                {field('clockOut', 'Clock out', 'time', !!x.clockIn)}
              </div>
              {field('pause', 'Unpaid break (minutes)', 'number')}
              <p>
                {x.clockIn && x.clockOut
                  ? (
                      (duration(x.clockIn, x.clockOut) - (x.pause || 0)) /
                      60
                    ).toFixed(2) +
                    ' hours worked' +
                    (x.clockOut < x.clockIn ? ' · Ends next day' : '')
                  : 'No hours entered'}
              </p>
              <div className="row">
                <button
                  type="button"
                  onClick={() => update({ clockIn: x.start, clockOut: x.end })}
                >
                  Use scheduled times
                </button>
                <button
                  type="button"
                  onClick={() =>
                    update({ clockIn: '', clockOut: '', pause: 0 })
                  }
                >
                  Clear time
                </button>
              </div>
            </>
          ) : (
            <>
              {field(
                'company',
                'Company',
                '',
                true,
                db.companies.map((c) => [c.id, c.name]),
              )}
              {field('employee', 'Employee', '', true, [
                [0, 'Open shift'],
                ...options.map((e) => [
                  e.id,
                  e.name + ' · ' + empId(e) + (e.standby ? ' · Standby' : ''),
                ]),
              ])}
              {!options.length && (
                <p>Assign workers to this company under Employees first.</p>
              )}
              {item.employee > 0 && x.employee !== item.employee && (
                <p>
                  Saving replaces the original assignment. Its previous status
                  remains in History.
                </p>
              )}
              {field('date', 'Shift date', 'date', true)}
              <div className="choices">
                {types.map((t, i) => {
                  let L = lights[i]
                  return (
                    <button
                      type="button"
                      key={t}
                      className={x.type === t ? t : ''}
                      onClick={() =>
                        update({
                          type: t,
                          start: times[i][0],
                          end: times[i][1],
                        })
                      }
                    >
                      <L />
                      {t}
                    </button>
                  )
                })}
              </div>
              <div className="row">
                {field('start', 'Start', 'time', true)}
                {field(
                  'end',
                  'End' + (x.end < x.start ? ' (next day)' : ''),
                  'time',
                  true,
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          {employee && (
            <p>
              Employee ID ·{' '}
              {item.id ? empId(x) : 'Assigned automatically on save'}
            </p>
          )}
          {field('name', employee ? 'Full name' : 'Company name', 'text', true)}
          {employee && (
            <fieldset>
              <legend>Company assignments</legend>
              {!db.companies.length && (
                <p>Add companies in Companies to enable scheduling.</p>
              )}
              {db.companies.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={x.companies?.includes(c.id) || false}
                    onChange={(ev) =>
                      update({
                        companies: ev.target.checked
                          ? [...(x.companies || []), c.id]
                          : x.companies.filter((id) => id !== c.id),
                      })
                    }
                  />
                  {c.name}
                </label>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={x.standby || false}
                  onChange={(e) => update({ standby: e.target.checked })}
                />
                Standby for replacements
              </label>
            </fieldset>
          )}
          {employee ? (
            field('role', 'Job title')
          ) : (
            <>
              {field('address', 'Work address')}
              {field('contact', 'Contact person')}
            </>
          )}
          <div className="row">
            {field('phone', 'Phone', 'tel')}
            {field('email', 'Email', 'email')}
          </div>
        </>
      )}
      {shift ? (
        x.employee > 0 &&
        field(
          'attendance',
          'Attendance',
          '',
          false,
          ['Scheduled', 'Confirmed', 'Present', 'Late', 'No-show'].map((t) => [
            t,
            t,
          ]),
        )
      ) : employee ? (
        <>
          {field('status', 'Status', '', false, [
            ['Active', 'Active'],
            ['Inactive', 'Inactive'],
          ])}
          {field('skills', 'Skills and certifications')}
          {field('availability', 'Availability notes')}
        </>
      ) : (
        field('instructions', 'Site instructions')
      )}
      {field('notes', 'Notes')}
      {error && <p role="alert">{error}</p>}
      <div className="bottom">
        {shift && item.id && !item.clockIn && (
          <button
            className="danger"
            type="button"
            disabled={busy}
            onClick={() => (cancel ? save(item, 'Cancel') : confirm(true))}
          >
            {cancel ? 'Confirm cancellation' : 'Cancel shift'}
          </button>
        )}
        <button type="button" onClick={close}>
          Close
        </button>
        <button className="primary" disabled={busy}>
          {item.id ? 'Save changes' : 'Add ' + title}
        </button>
      </div>
    </form>
  )
}
document.title = brand.name
document.documentElement.style.setProperty('--accent', brand.accent)
createRoot(document.getElementById('root')).render(<Portal App={App} />)

function Factor() {
  const [state, set] = useState({}),
    [error, err] = useState('')
  async function send(body) {
    try {
      set(await api('factor', body))
      err('')
    } catch (e) {
      err(e.message)
    }
  }
  return (
    <>
      <h2>Two-step sign-in</h2>
      {state.recovery ? (
        <>
          <p>
            Enabled. Save this one-time recovery code in a password manager.
            Using it with your password resets two-step sign-in.
          </p>
          <code>{state.recovery}</code>
          <button className="primary" onClick={() => location.reload()}>
            I saved my code
          </button>
        </>
      ) : state.secret ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send({ otp: e.target.elements.otp.value })
          }}
        >
          <p>
            In your authenticator, add a time-based account named {brand.name}{' '}
            with this setup key.
          </p>
          <code>{state.secret}</code>
          <label>
            Six-digit code
            <input name="otp" required pattern="[0-9]{6}" inputMode="numeric" />
          </label>
          <button className="primary">Enable two-step sign-in</button>
        </form>
      ) : (
        <>
          <p>Use a time-based authenticator app for a second check at login.</p>
          <button className="primary" onClick={() => send({ start: true })}>
            Get setup key
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function Bulk({ db, item, save, error, busy, open }) {
  const [x, set] = useState({ ...item, weeks: 1 }),
    [search, find] = useState('')
  const info = plan(db, { ...x, ids: [], needed: 1 })
  const { previous, team, prior, conflicts, days } = info
  const available = team
    .filter((e) => prior.has(e.id) && !conflicts.has(e.id))
    .map((e) => e.id)
  const ids = x.ids ?? available
  const needed =
    x.needed ??
    Math.max(
      1,
      prior.size,
      ...days.map((day) => day.assigned + Math.max(available.length, day.open)),
    )
  const body = { ...x, needed, ids }
  const preview = plan(db, body)
  const filtered = team.filter((e) =>
    [e.name, e.role, e.skills, empId(e)]
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase()),
  )
  function update(values) {
    set({ ...x, ids: undefined, needed: undefined, ...values })
  }
  if (!db.companies.length)
    return (
      <>
        <h2>Add a company first</h2>
        <button onClick={() => open('companies')}>Add company</button>
      </>
    )
  return (
    <form
      className="bulk"
      onSubmit={(e) => {
        e.preventDefault()
        if (!preview.issue) save(body)
      }}
    >
      <h2>Bulk scheduling</h2>
      <div className="row">
        <label>
          Company
          <select
            value={x.company}
            onChange={(e) => update({ company: +e.target.value })}
          >
            {db.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          First shift date
          <input
            type="date"
            required
            value={x.date}
            onChange={(e) => update({ date: e.target.value })}
          />
        </label>
      </div>
      <div className="choices">
        {types.map((t, i) => (
          <button
            key={t}
            type="button"
            className={t === x.type ? t : ''}
            onClick={() =>
              update({ type: t, start: times[i][0], end: times[i][1] })
            }
          >
            {t}
          </button>
        ))}
      </div>
      <div className="row">
        {['start', 'end'].map((k) => (
          <label key={k}>
            {k === 'start' ? 'Start' : x.end < x.start ? 'End (+1 day)' : 'End'}
            <input
              type="time"
              required
              value={x[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Weeks
          <input
            type="number"
            min="1"
            max="12"
            required
            value={x.weeks || ''}
            onChange={(e) => update({ weeks: +e.target.value })}
          />
        </label>
        <label>
          Total per date
          <input
            type="number"
            min="1"
            max="500"
            required
            value={needed || ''}
            onChange={(e) => set({ ...x, needed: +e.target.value })}
          />
        </label>
      </div>
      <div className="rosterNote">
        {previous ? (
          <>
            <strong>
              Previous {x.type.toLowerCase()} shift · {previous}
            </strong>
            <p>
              {available.length} returning workers available across all dates.
              No-shows are excluded from suggestions.
            </p>
          </>
        ) : (
          <strong>No previous roster. Choose workers manually.</strong>
        )}
      </div>
      <div className="row">
        <input
          aria-label="Find workers"
          placeholder="Search name, ID or skill"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <button type="button" onClick={() => set({ ...x, ids: available })}>
          Returning only
        </button>
        <button type="button" onClick={() => set({ ...x, ids: [] })}>
          Clear
        </button>
      </div>
      <div className="people">
        {filtered.map((e) => (
          <label key={e.id}>
            <input
              type="checkbox"
              disabled={conflicts.has(e.id)}
              checked={ids.includes(e.id)}
              onChange={(ev) =>
                set({
                  ...x,
                  ids: ev.target.checked
                    ? [...ids, e.id]
                    : ids.filter((id) => id !== e.id),
                })
              }
            />
            <Person e={e} />
            <small>
              {conflicts.get(e.id) ||
                [
                  prior.has(e.id) ? 'Returning' : '',
                  e.standby ? 'Standby' : '',
                  e.availability,
                  e.skills,
                ]
                  .filter(Boolean)
                  .join(' · ')}
            </small>
          </label>
        ))}
        {!filtered.length && (
          <p>No matching workers. Check company assignments in Employees.</p>
        )}
      </div>
      <strong>{ids.length} selected per date</strong>
      {days.map((v) => (
        <p key={v.d}>
          {v.d} · {v.assigned} already assigned ·{' '}
          {Math.max(0, needed - v.assigned - ids.length)} open after save
        </p>
      ))}
      {(error || preview.issue) && <p role="alert">{error || preview.issue}</p>}
      <button className="primary" disabled={busy || !!preview.issue}>
        Save roster
      </button>
    </form>
  )
}

function Coverage({ weekly, companies, co, ty, search, open }) {
  const groups = new Map()
  for (const s of weekly) {
    const k = [s.company, s.date, s.type, s.start, s.end].join('/')
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(s)
  }
  const gap = (s) => !s.employee || s.attendance === 'No-show'
  const gaps = weekly.filter(gap)
  const pending = weekly.filter(
    (s) => s.employee && (!s.attendance || s.attendance === 'Scheduled'),
  )
  return (
    <details className="coverage">
      <summary>
        Staffing by company <span>{weekly.length} positions</span>
        <span>{pending.length} awaiting confirmation</span>
        <b>{gaps.length} to fill</b>
      </summary>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {['Company', 'Shift', 'Assigned', 'Needed', 'Shortage'].map(
                (t) => (
                  <th key={t}>{t}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {[...groups].map(([key, list]) => {
              const s = list[0],
                missing = list.filter(gap)
              return (
                <tr key={key}>
                  <td>
                    <button
                      onClick={() => {
                        co(String(s.company))
                        ty(s.type)
                        search('')
                      }}
                    >
                      {companies.find((c) => c.id === s.company)?.name}
                    </button>
                  </td>
                  <td>
                    {fmt(s.date)} · {s.type} · {time(s.start)} – {time(s.end)}
                  </td>
                  <td>{list.length - missing.length}</td>
                  <td>{list.length}</td>
                  <td>
                    {missing.length ? (
                      <button onClick={() => open('shifts', missing[0])}>
                        Fill position · {missing.length}
                      </button>
                    ) : (
                      'Staffed'
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!weekly.length && (
          <p className="empty">
            Use Bulk schedule to request positions for a company.
          </p>
        )}
      </div>
    </details>
  )
}
function Finance({ branch, employees, companies, sheets, range }) {
  const [rates, set] = useState([]),
    [kind, choose] = useState('employees'),
    [notice, msg] = useState(''),
    [busy, wait] = useState(false)
  async function load(body) {
    wait(true)
    try {
      set((await api('rates/' + branch.id, body)).rates)
      msg(body ? 'Rate saved.' : '')
    } catch (e) {
      msg(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  const money = (c) =>
    (c / 100).toLocaleString(brand.locale, {
      style: 'currency',
      currency: brand.currency,
    })
  const rate = (k, id, d) =>
    rates.find((r) => r.kind === k && r.ref === id && r.since <= d)?.cents
  const rows = sheets
    .filter((s) => s.clockIn)
    .map((s) => {
      const hours = worked(s) / 60
      const pay = Math.round(rate('employees', s.employee, s.date) * hours),
        bill = Math.round(rate('companies', s.company, s.date) * hours)
      return { hours, s, pay, bill }
    })
  const complete = rows.filter((r) => Number.isFinite(r.pay + r.bill))
  const wages = complete.reduce((a, r) => a + r.pay, 0),
    billing = complete.reduce((a, r) => a + r.bill, 0)
  const name = (k, id) =>
    (k === 'employees' ? employees : companies).find((e) => e.id === id)?.name
  return (
    <>
      <h2>Rates & profit</h2>
      <strong>
        {range} · {branch.name}
      </strong>
      <p>
        Filtered timesheets with recorded hours. Gross spread excludes overtime
        premiums, taxes and employer costs.
      </p>
      <div className="rosterNote">
        Billing {money(billing)} · Wages {money(wages)} ·{' '}
        <strong>Spread {money(billing - wages)}</strong>
      </div>
      {rows.length !== complete.length && (
        <p role="alert">
          {rows.length - complete.length} shifts excluded from totals due to
          missing rates.
        </p>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Worker / company</th>
              <th>Hours</th>
              <th>Wages</th>
              <th>Billing</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, hours, pay, bill }) => (
              <tr key={s.id}>
                <td>
                  {name('employees', s.employee)}
                  <small>
                    {name('companies', s.company)} · {fmt(s.date)}
                  </small>
                </td>
                <td>{hours.toFixed(2)}</td>
                <td>{isNaN(pay) ? 'Missing' : money(pay)}</td>
                <td>{isNaN(bill) ? 'Missing' : money(bill)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const x = Object.fromEntries(new FormData(e.target))
          if (
            rates.some(
              (r) => r.kind === kind && r.ref === +x.ref && r.since === x.since,
            ) &&
            !confirm('Replace the rate for this effective date?')
          )
            return
          load({
            kind,
            ref: +x.ref,
            since: x.since,
            cents: Math.round(+x.rate * 100),
          })
        }}
      >
        <div className="row">
          <label>
            Rate type
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              <option value="employees">Employee pay</option>
              <option value="companies">Company billing</option>
            </select>
          </label>
          <label>
            Applies to
            <select key={kind} required name="ref">
              <option value="">Choose…</option>
              {(kind === 'employees' ? employees : companies).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {kind === 'employees' ? ' · ' + empId(r) : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            Effective from
            <input type="date" defaultValue={today} required name="since" />
          </label>
          <label>
            {brand.currency} per hour
            <input type="number" step="0.01" min="0" name="rate" required />
          </label>
        </div>
        <button className="primary" disabled={busy}>
          Save rate
        </button>
        <p>{notice}</p>
      </form>
      <details>
        <summary>Rate history</summary>
        {rates.map((r) => (
          <p key={r.kind + r.ref + r.since}>
            {r.since} · {r.kind === 'companies' ? 'Bill' : 'Pay'} ·{' '}
            {name(r.kind, r.ref)} · {money(r.cents)}
          </p>
        ))}
      </details>
    </>
  )
}
