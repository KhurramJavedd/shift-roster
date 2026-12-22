# Shift Roster · Self-hosted employee scheduling

Plan recurring shifts, track attendance and export timesheets across branches. Shift Roster is a white-label React and Node.js application that stores operational data in SQLite. Each company gets a focused roster. Managers review returning workers and decide how to fill shortages.

**[Download the interactive planner](docs/shift-roster-demo.html?raw=true)** · [Install locally](#run-locally) · [Customize the branding](#make-it-your-own) · [Contribute](CONTRIBUTING.md)

Open the downloaded HTML file in a browser. No installation, account or network connection is needed. Choose **Two Mondays** to see why a returning worker becomes unavailable, then select someone from standby and preview the roster. The demo uses the same [shift planner](roster.mjs) as the full app, with fictional data and no persistent storage.

![Weekly schedule with fictional companies, colour-coded attendance and open positions](docs/schedule.png)

## How a shift gets filled

Suppose a warehouse asks for 12 people on Monday morning. The last morning crew had ten people. One is now inactive and another is booked on an overlapping shift. The planner suggests the eight eligible returners. A manager can add two standby workers and save the remaining two positions as open.

1. Add a company and assign workers to it under **Employees**. A profile can belong to several companies.
2. Choose **Bulk schedule**, the company, the date and the shift period. Set the total headcount and review the suggestions. The planner uses the latest earlier roster for that company and period in the current branch. It never picks random workers.
3. Save one date or repeat weekly for up to 12 weeks. The server checks the roster again and saves the batch in one database transaction. An overlap on any selected date disqualifies that person from the series. Schedule exceptions separately.
4. Open **Staffing by company** to fill gaps. The weekly grid shows scheduled workers by default. **Show company roster** expands the list for the selected company.
5. Mark attendance and record clock times and unpaid breaks. Export the filtered week as CSV. The owner can compare recorded wages and billing using effective-dated rates.

Attendance labels appear alongside colours. Scheduled is gray, confirmed is green, late is yellow, no-show is red, and present is blue. A no-show counts as a vacancy. Reassigning that position preserves the earlier entry in **History**.

## Run locally

Use Node.js 24 LTS with npm. From the repository root, run

```sh
npm ci
npm run build
npm test
npm start
```

Open **http://127.0.0.1:3210**. Use the one-time code in `owner-setup.txt` in your working directory to create the first owner account. The file is removed on activation. Use a unique password of at least 14 characters and enable two-step sign-in from the account menu. Store the recovery code privately.

Start with fictional records. The screenshot is illustrative and no sample accounts are installed. The app is a pilot and has not had an independent production security review.

## Make it your own

Edit [brand.mjs](brand.mjs) before building. All values in that file are public.

| Setting | Effect |
| --- | --- |
| `name` | Browser title, sign-in screen, navigation and CSV filenames |
| `logo` | Set to `/logo.svg` after adding `public/logo.svg`, or leave empty for a calendar icon |
| `accent` | Primary interface colour. Choose a dark colour with good contrast against white text |
| `employeePrefix` | Display prefix on employee IDs. Choose it before issuing IDs |
| `currency`, `locale` | Monetary display. Amounts use two decimal places. Changing currency does not convert saved rates |

Run `npm run build` and restart the server after editing settings. Deploy a separate instance and data directory for each independent organization.

## Access and operations

The owner switches branches, creates staff accounts and manages financial rates. Branch Managers and HR Managers have the same operational permissions within their assigned branch. Employee and company records have no login privileges. Activation codes are single-use and expire in 24 hours. Deliver them privately. The app does not send email.

The server binds to loopback. For a shared deployment, use an HTTPS reverse proxy on the same host. Set `PUBLIC_ORIGIN` to the exact external origin without a trailing slash. Preserve the original Host header and have the trusted proxy set X-Forwarded-Proto to https. The `PORT` variable changes the local port. Serve only the application, never the project directory.

SQLite data defaults to `roster.sqlite`. Set `DB` to override that path. Setup codes, snapshots and archive settings still use the process working directory. See [security and recovery](SECURITY.md) before deployment.

### Limits to plan around

- One server process owns a local database. The browser refreshes every 30 seconds when idle. A stale save requires a reload.
- Conflicts are checked within a branch and employee profile. Separate records for the same person in different branches are not linked.
- Times are local wall-clock times. Overnight shifts roll into the following day. Daylight-saving adjustments, overtime premiums, taxes and employer costs are outside the calculation. Gross spread is an estimate.
- Availability notes are for human review. No-shows are excluded from automatic suggestions.

## Rebuild the offline demo

Run `npm run demo` to generate `release/shift-roster-demo.html`. The build combines [the demo interface](demo/index.html) with the scheduling function in [roster.mjs](roster.mjs). The example runs entirely in the browser and contains no server settings or database.

## Code map

| File | Responsibility |
| --- | --- |
| [roster.mjs](roster.mjs) | Shared browser and server planning logic |
| [server.mjs](server.mjs) | SQLite records, validation, overlaps and history |
| [access.mjs](access.mjs) | Express routes, authentication, branch permissions and rate storage |
| [portal.jsx](portal.jsx) and [src.jsx](src.jsx) | React sign-in, administration and scheduling |
| [backups.mjs](backups.mjs) and [archive.mjs](archive.mjs) | Local snapshots and optional encrypted copies |

See [contributing](CONTRIBUTING.md) for test coverage and ways to help. Released under the [ISC license](LICENSE).
