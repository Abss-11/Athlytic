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

## Backup plan (operator action, not automated in code)
1. Enable MongoDB Atlas continuous/cloud backup on the production cluster
   (Atlas M10+; on a free M0 cluster use scheduled `mongodump` instead).
2. Before any data repair/migration: take a manual snapshot or
   `mongodump --uri "$MONGODB_URI" --archive=athlytic-YYYYMMDD.archive --gzip`,
   store it outside the cluster, and only then set `BACKUP_CONFIRMED=1` for
   scripts such as `coach:repair-invites -- --apply`.
3. Test a restore into a scratch database monthly (`mongorestore` from the
   archive) and confirm the API boots against it. An untested backup is not
   a backup.
4. Keep at least 7 daily + 4 weekly restore points; encrypt archives at rest.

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
