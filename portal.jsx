import { brand } from './brand.mjs'
import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  ShieldCheck,
  KeyRound,
  ChevronLeft,
  CalendarDays,
  LogOut,
  Plus,
  X,
  Copy,
  Building2,
  UserPlus,
} from 'lucide-react'

export async function api(path, body) {
  const response = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  if (response.status === 401 && path !== 'login') location.reload()
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Could not complete request')
  return data
}
export async function logout() {
  await api('logout', {})
  new BroadcastChannel('roster-auth').postMessage('signout')
  sessionStorage.removeItem('branch')
  location.reload()
}
export function Brand() {
  return (
    <div className="brand">
      {brand.logo ? (
        <img alt="" width="36" height="36" src={brand.logo} />
      ) : (
        <CalendarDays />
      )}
      {brand.name}
    </div>
  )
}
export function Portal({ App }) {
  const [session, set] = useState(),
    [error, err] = useState(''),
    [busy, wait] = useState(false),
    [activate, mode] = useState(false)
  useEffect(() => {
    api('session')
      .then(set)
      .catch((e) => err(e.message))
    const restore = (e) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    const channel = new BroadcastChannel('roster-auth')
    channel.onmessage = () => location.reload()
    return () => {
      window.removeEventListener('pageshow', restore)
      channel.close()
    }
  }, [])
  useEffect(() => {
    if (!session?.account) return
    const id = setInterval(
      () =>
        api('session')
          .then((s) => {
            if (s.account?.id !== session.account.id) location.reload()
          })
          .catch(() => {}),
      30000,
    )
    return () => clearInterval(id)
  }, [session])
  if (session?.account) {
    const branch =
      session.branches.find((b) => b.id === sessionStorage.branch) ||
      session.branches[0]
    return (
      <App user={session.account} branch={branch} branches={session.branches} />
    )
  }
  const setup = session?.setup,
    first = setup || activate
  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.target))
    if (first && body.password !== body.confirm)
      return err('Passwords do not match.')
    delete body.confirm
    err('')
    wait(true)
    try {
      await api('login', body)
      new BroadcastChannel('roster-auth').postMessage('refresh')
      location.reload()
    } catch (e) {
      err(e.message)
      wait(false)
    }
  }
  return (
    <div className="gate">
      <div className="welcome">
        <div className="intro">
          <Brand />
          <div>
            <h1>Staff portal</h1>
            <p>Schedules, timesheets and branch operations.</p>
          </div>
          <div className="miniweek" aria-hidden="true">
            <div>
              <CalendarDays /> Weekly schedule
            </div>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <b key={d}>{d}</b>
            ))}
            {[
              1, 1, 0, 1, 0, 1, 0, 0, 2, 2, 0, 2, 0, 2, 3, 0, 0, 3, 3, 3, 0,
            ].map((v, i) => (
              <i key={i} className={'v' + v} />
            ))}
          </div>
        </div>
        <form key={String(first)} onSubmit={submit}>
          <div className="openIcon">
            <KeyRound />
          </div>
          <h2>
            {setup
              ? 'Set up the owner account'
              : activate
                ? 'Activate your account'
                : 'Sign in'}
          </h2>
          <p>
            {setup
              ? 'Use the one-time code in owner-setup.txt on the server.'
              : activate
                ? 'Use the email and private code provided by your administrator.'
                : 'Enter your ' + brand.name + ' account details.'}
          </p>
          {session && (
            <>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="name@example.org"
                />
              </label>
              {first && (
                <label>
                  {setup ? 'Owner setup code' : 'Activation code'}
                  <input
                    name="code"
                    type="password"
                    autoComplete="one-time-code"
                    required
                  />
                </label>
              )}
              <label>
                {first ? 'Create password' : 'Password'}
                <input
                  name="password"
                  type="password"
                  required
                  minLength={first ? 14 : 1}
                  maxLength={256}
                  placeholder={first ? 'At least 14 characters' : ''}
                  autoComplete={first ? 'new-password' : 'current-password'}
                />
              </label>
              {!first && (
                <label>
                  Authenticator or recovery code (if enabled)
                  <input name="otp" autoComplete="one-time-code" />
                </label>
              )}
              {first && (
                <label>
                  Confirm password
                  <input
                    name="confirm"
                    type="password"
                    required
                    autoComplete="new-password"
                  />
                </label>
              )}
              <button className="primary" disabled={busy}>
                {busy ? 'Please wait…' : first ? 'Activate account' : 'Sign in'}{' '}
                <ArrowRight />
              </button>
              {!setup && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    mode(!activate)
                    err('')
                  }}
                >
                  {activate ? 'Back to sign in' : 'Use an activation code'}
                </button>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
      </div>
      <span>
        <ShieldCheck /> Authorized {brand.name} users only
      </span>
    </div>
  )
}
export function switchTo(id) {
  sessionStorage.branch = id
  location.reload()
}
export function Admin({ employees, branch, back }) {
  const [state, set] = useState(),
    [error, err] = useState(''),
    [busy, wait] = useState(false),
    [role, choose] = useState('HR Manager'),
    [copied, copy] = useState(false)
  async function update(body) {
    wait(true)
    err('')
    copy(false)
    try {
      set(await api('admin', body))
    } catch (e) {
      err(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    update()
  }, [])
  const submit = (action) => async (e) => {
    e.preventDefault()
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form))
    await update({
      ...values,
      action,
      branch: branch.id,
      employee: Number(values.employee) || null,
    })
  }
  if (!state)
    return (
      <main>
        {error || 'Loading access settings…'}
        <button onClick={back}>Return</button>
      </main>
    )
  return (
    <>
      <header>
        <section>
          <Brand />
          <button onClick={back}>
            <ChevronLeft />
            Schedule
          </button>
        </section>
      </header>
      <main className="admin">
        <div className="title">
          <h1>Branches & access</h1>
          <button onClick={logout}>
            <LogOut />
            Sign out
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="admincols">
          <div className="panel">
            <h2>
              <Building2 /> Branches
            </h2>
            {state.branches.map((b) => (
              <button
                className={b.id === branch.id ? 'primary' : ''}
                key={b.id}
                onClick={() => switchTo(b.id)}
              >
                {b.name}
                {b.id !== branch.id && <ArrowRight />}
              </button>
            ))}
            <form onSubmit={submit('branch')}>
              <label>
                New branch
                <input
                  required
                  maxLength={69}
                  name="name"
                  placeholder="Branch name"
                />
              </label>
              <button disabled={busy}>
                <Plus />
                Add branch
              </button>
            </form>
          </div>
          <div className="panel">
            <h2>
              <UserPlus /> Invite to {branch.name}
            </h2>
            <form onSubmit={submit('invite')}>
              <label>
                Email address
                <input name="email" type="email" required />
              </label>
              <label>
                Role
                <select
                  name="role"
                  value={role}
                  onChange={(e) => choose(e.target.value)}
                >
                  {state.roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
              <p>
                Managers can maintain records, schedule shifts and enter hours
                in this branch. Only the owner can manage accounts.
              </p>
              <button className="primary" disabled={busy}>
                Create activation code
              </button>
            </form>
          </div>
        </div>
        <p>Latest daily snapshot (UTC) · {state.backup}</p>
        <h2>All accounts</h2>
        <div className="panel scroll">
          <table>
            <thead>
              <tr>
                {['Email', 'Branch', 'Role', 'Status', 'Access'].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.email}</td>
                  <td>
                    {u.role === 'Owner'
                      ? 'All branches'
                      : state.branches.find((b) => b.id === u.branch)?.name}
                  </td>
                  <td>
                    {u.role === 'Owner' ? (
                      u.role
                    ) : (
                      <select
                        aria-label={'Role for ' + u.email}
                        disabled={busy}
                        value={u.role}
                        onChange={(e) => {
                          if (
                            confirm(
                              'Change ' +
                                u.email +
                                ' to ' +
                                e.target.value +
                                ' and sign them out?',
                            )
                          )
                            update({
                              action: 'role',
                              id: u.id,
                              role: e.target.value,
                            })
                        }}
                      >
                        {state.roles.slice(0, 3).map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td>
                    {!u.active
                      ? 'Disabled'
                      : u.ready
                        ? 'Active'
                        : u.expires < Date.now()
                          ? 'Expired'
                          : 'Pending'}
                  </td>
                  <td>
                    {u.role !== 'Owner' && (
                      <div className="actions">
                        <button
                          disabled={busy}
                          onClick={() =>
                            confirm(
                              'Replace access for ' +
                                u.email +
                                ' with a fresh activation code?',
                            ) && update({ id: u.id, action: 'reset' })
                          }
                        >
                          Reissue code
                        </button>
                        {!!u.active && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              confirm(
                                'Disable ' + u.email + ' and sign them out?',
                              ) && update({ id: u.id, action: 'disable' })
                            }
                          >
                            Disable
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2>Recent access changes</h2>
        <div className="panel scroll">
          <table>
            <tbody>
              {state.audit.map((a) => (
                <tr key={a.id}>
                  <td>{a.actor}</td>
                  <td>{a.event}</td>
                  <td>{new Date(a.at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {state.code && (
          <div className="overlay">
            <section role="dialog">
              <button
                className="close"
                aria-label="Close"
                onClick={() => set({ ...state, code: null })}
              >
                <X />
              </button>
              <h2>One-time activation code</h2>
              <p>
                Share privately with the intended user. No email was sent. The
                code expires in 24 hours and will only be shown here once.
              </p>
              <code>{state.code}</code>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(state.code)
                    copy(true)
                  } catch {
                    alert('Select and copy the code manually.')
                  }
                }}
              >
                <Copy />
                {copied ? 'Copied' : 'Copy code'}
              </button>
            </section>
          </div>
        )}
      </main>
    </>
  )
}
