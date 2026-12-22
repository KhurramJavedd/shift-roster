# Security and recovery

Use synthetic records for evaluation. Before using personnel data, review account recovery, access controls, retention requirements, backups, and host security with the organization responsible for the data.

- Run under a dedicated OS account with a private working directory and encrypted storage. Keep the working directory outside any web root. Never commit a database, setup code, archive key or production configuration.
- Activate the owner locally before sharing access. Enable authenticator-based sign-in for each staff account. A recovery code used with the password removes the second factor. Enroll again immediately. There is no automated owner password recovery.
- Use HTTPS at a trusted proxy. Restrict administrative access and disable accounts promptly when staff leave. Review branch access and history periodically.

## Backups

Once an account exists, the server checks at startup and hourly for a daily SQLite snapshot under `backups/`. It retains up to 14 dated snapshots. The snapshots omit sessions and pending invitations. Local snapshots are unencrypted and contain private records and authenticator data.

For an additional encrypted copy, create `backup-folder.txt` in the working directory. Put the absolute path of a separate, private, existing folder on the first line. Restart the server. The job writes an AES-256-GCM archive there. Save `archive-key.txt` securely and separately from the archive. Check the destination and arrange offsite synchronization and retention independently. Losing the key can make archives unrecoverable.

Test recovery to a new file on an isolated host using

```sh
node archive.mjs /path/to/snapshot.enc /path/to/archive-key.txt restored.sqlite
```

Check the restored database with SQLite's `PRAGMA integrity_check` and verify expected records. Stop the server before replacing its database, preserve the current database first, and review restored account permissions before reopening access. Reissue any pending activation codes.

## Reporting a concern

Use GitHub private vulnerability reporting if available. Otherwise, request a private contact channel without disclosing details in a public issue. Never post credentials, employee information or live database files.
