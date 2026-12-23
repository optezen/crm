# Files & photos on Cloudflare R2

Flow (bytes never pass through the app):
1. `POST /api/files` `{name, contentType, size, recordType?, recordId?}` → reserves a row (`file_begin_upload`) and returns a signed PUT URL (10 min).
2. Browser `PUT`s the file to that URL with exactly the returned `content-type` header.
3. `POST /api/files/:id/complete` → server HEADs the object, checks size + type, then `file_mark_ready`.
4. `GET /api/files/:id` → RLS check, then 302 to a 5-minute signed GET (images inline, everything else as attachment).
5. `DELETE /api/files/:id` → soft delete; the minute cron (maintenance) removes the R2 object after 1 h, and unconfirmed uploads after 1 day.

Limits (migration 0055): 25 MB per file, 2 GB per workspace, 60 uploads per user per hour; images (no SVG), PDF, CSV, TXT, DOCX, XLSX, audio.

Setup (when ready, on the Optezen Cloudflare account):
- Create bucket `optezen-files` (keep it private, no public URL).
- R2 API token with Object Read & Write on that bucket only → `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` as Worker secrets.
- Bucket CORS: allow `PUT`, `GET` from the app origin, allowed header `content-type`.

# Nightly database backup

`.github/workflows/db-backup.yml` runs `scripts/db-backup.mjs` every night at 03:30 IST: `pg_dump` (custom format) → private bucket `optezen-backups`, keeps 14 days.
Use a **separate** R2 token limited to the backup bucket. Restore: `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" file.dump`.
Supabase Pro also keeps its own daily backups; this copy is ours, outside Supabase.
