# Contributing to Shift Roster

Start with the [local setup](README.md#run-locally). Use fictional data for examples, tests and screenshots. Keep each pull request focused on one change and explain the user workflow it affects.

Run `npm test` and `npm run build` before submitting. The integration suite starts an isolated server on loopback port 31863 and uses an in-memory database. It covers branch permissions, rate access, roster copying, open positions, repeated shifts, conflicts, account deactivation and two-step sign-in.

For scheduling changes, include a test with a concrete date, headcount and expected roster. Test both the preview and the saved result. For a new permission, enforce it on the server and cover allowed and denied roles. For interface changes, include keyboard and narrow-screen checks.

Useful areas for contributions include accessible roster navigation, daylight-saving time handling, and performance testing on large synthetic schedules. See [SECURITY.md](SECURITY.md) for private reporting guidance.
