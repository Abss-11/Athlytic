# Athlytic operations: indexes, backups, invite hardening

## MongoDB indexes
Indexes are declared on the Mongoose models. On startup the API calls
`createIndexes()` for every model, which is additive only (it never drops
indexes absent from the schemas, unlike `syncIndexes()`). Failures are logged
with the model name and do not block requests. Verify what production actually
has, read-only, with:

```bash
cd backend && npm run db:inspect-indexes
```

This prints collection names, document counts and index definitions only —
never document contents, emails or invite codes.

## Backup plan — free route (Atlas M0, no paid cloud backup)
Atlas cloud/continuous backup needs a paid tier (M10+), so on free M0 use
scheduled `mongodump` exports from the operator's own machine. No credentials
are stored in this repo; the URI comes from the shell environment only.

One-time setup (operator, ~10 minutes):
1. Sign in at https://cloud.mongodb.com with the account that owns the
   Athlytic cluster. Confirm the cluster tier (M0 = free) and region.
2. Database Access: confirm the app database user exists; do not share its
   password in chat. If it must be rotated, do it here and update
   `MONGODB_URI` in Vercel env vars in the same sitting.
3. Network Access: note which IPs are allowlisted. To run a backup from a
   laptop, add only that laptop's current IP (temporary entry, e.g. 6 hours),
   never `0.0.0.0/0` permanently.
4. Clusters → Connect → Drivers: copy the connection string template; fill in
   the database user password locally only.
5. Install MongoDB Database Tools (`mongodump`/`mongorestore`):
   macOS `brew tap mongodb/brew && brew install mongodb-database-tools`.

Take a backup (weekly, and before any data repair/migration):
```bash
export MONGODB_URI='mongodb+srv://<user>:<password>@<cluster>/<db>'  # local shell only
./scripts/backup-mongodb.sh        # writes ~/athlytic-backups/*.archive.gz + .sha256
```
Only after a fresh archive exists set `BACKUP_CONFIRMED=1` for scripts such
as `coach:repair-invites -- --apply`.

Restore test (monthly; an untested backup is not a backup):
```bash
export SCRATCH_MONGODB_URI='mongodb+srv://<user>:<password>@<cluster>/athlytic_scratch'
RESTORE_TEST_CONFIRMED=1 ./scripts/restore-test-mongodb.sh ~/athlytic-backups/<archive>
```
The script refuses non-scratch/test database names. Boot the API locally
against the scratch DB, check health + one login, then delete the scratch DB.

Retention: keep 7 daily + 4 weekly archives, one copy outside the laptop,
encrypted at rest. Archives contain user/health data — never commit them
(`.gitignore` blocks `*.archive*` and `athlytic-backups/`).

## Invite-code storage
New writes store only `inviteCodeHash` (SHA-256, lookup) and
`inviteCodeCiphertext` (AES-256-GCM keyed from the JWT secret, so the coach
can re-copy a pending link after reload). Plaintext `inviteCode` is legacy:
it is read only to recover already-shared links, and every repair, duplicate
create, rotation, accept and revoke now unsets it. To purge remaining legacy
plaintext in bulk, run the dry-run first, back up, then apply:

```bash
cd backend && npm run coach:repair-invites            # dry-run, counts only
BACKUP_CONFIRMED=1 npm run coach:repair-invites -- --apply
```

Note: rotating `JWT_SECRET` makes existing ciphertext undecryptable; pending
invites then rotate to fresh codes on next read, invalidating shared links.
Rotate only with a maintenance window and coach communication.
