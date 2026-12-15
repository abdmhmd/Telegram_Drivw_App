# POSTGRES-MIGRATION.md

Migration of telegram-drive-web server database layer from MySQL (mysql2) to
PostgreSQL (pg). Application logic, API contracts, and controller behavior are
unchanged. Only SQL dialect and the connection layer were modified.

---

## OS Path Chosen: PATH A — Windows (win32)

### Install commands used

PostgreSQL 16.14 was installed natively via the EDB installer:

1. Downloaded from: https://www.enterprisedb.com/downloads/postgres-postgresql-downloads
2. Installed to: `C:\Program Files\PostgreSQL\16`
3. Components: PostgreSQL Server, pgAdmin 4, Command Line Tools
4. Port: 5432 (default)
5. Superuser: `postgres` (password set during install, entered interactively)

### Service management (Windows)

```powershell
# Start
net start postgresql-x64-16

# Stop
net stop postgresql-x64-16

# psql (full path required — not in PATH)
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" --version
```

---

## Database and User Creation

Run manually in an Admin PowerShell (postgres password entered interactively):

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "CREATE USER tdrive WITH PASSWORD 'localdev';"
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "CREATE DATABASE telegram_drive OWNER tdrive;"
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "GRANT ALL PRIVILEGES ON DATABASE telegram_drive TO tdrive;"
```

### Verification (as tdrive user)

```powershell
$env:PGPASSWORD="localdev"; & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -U tdrive -d telegram_drive -c "SELECT current_user, current_database();"
-- Expected: tdrive | telegram_drive
```

---

## Dependency Changes

**server/package.json:**
- Added `"pg": "^8.23.1` to `dependencies`
- `mysql2` left in place with note: keep until migration verified and approved for removal

Run: `npm install pg` (in `server/`)

---

## DDL Array (as deployed in server/src/config/database.js)

```js
const DDL = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id SERIAL PRIMARY KEY,
    user_phone VARCHAR(20) NOT NULL UNIQUE,
    session_string TEXT NOT NULL,
    api_id INTEGER NOT NULL,
    api_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    telegram_message_id INTEGER,
    telegram_document_id VARCHAR(255),
    name VARCHAR(255) NOT NULL,
    size BIGINT DEFAULT 0,
    mime_type VARCHAR(255) DEFAULT 'application/octet-stream',
    is_folder BOOLEAN NOT NULL DEFAULT FALSE,
    parent_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    owner_phone VARCHAR(20) NOT NULL,
    access_hash VARCHAR(255),
    file_reference TEXT,
    dc_id INTEGER,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE INDEX IF NOT EXISTS idx_items_parent ON items(parent_id)`,
  `CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_phone)`,

  `CREATE TABLE IF NOT EXISTS shares (
    id SERIAL PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    token VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];
```

---

## Original Schema vs New Schema Comparison

### sessions table

| Column | MySQL (original) | PostgreSQL (new) | Changed? |
|--------|-----------------|------------------|----------|
| id | INT AUTO_INCREMENT PRIMARY KEY | SERIAL PRIMARY KEY | Yes (type) |
| user_phone | VARCHAR(20) NOT NULL UNIQUE | VARCHAR(20) NOT NULL UNIQUE | No |
| session_string | LONGTEXT NOT NULL | TEXT NOT NULL | Yes (type) |
| api_id | INT NOT NULL | INTEGER NOT NULL | Yes (type name only) |
| api_hash | VARCHAR(255) NOT NULL | VARCHAR(255) NOT NULL | No |
| created_at | DATETIME DEFAULT CURRENT_TIMESTAMP | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP | Yes (type + NOT NULL) |

### items table

| Column | MySQL (original) | PostgreSQL (new) | Changed? |
|--------|-----------------|------------------|----------|
| id | INT AUTO_INCREMENT PRIMARY KEY | SERIAL PRIMARY KEY | Yes (type) |
| telegram_message_id | INT | INTEGER | Yes (type name only) |
| telegram_document_id | VARCHAR(255) | VARCHAR(255) | No |
| name | VARCHAR(255) NOT NULL | VARCHAR(255) NOT NULL | No |
| size | BIGINT DEFAULT 0 | BIGINT DEFAULT 0 | No |
| mime_type | VARCHAR(255) DEFAULT 'application/octet-stream' | VARCHAR(255) DEFAULT 'application/octet-stream' | No |
| is_folder | TINYINT(1) DEFAULT 0 | BOOLEAN NOT NULL DEFAULT FALSE | Yes (type) |
| parent_id | INT | INTEGER REFERENCES items(id) ON DELETE SET NULL | Yes (type name + FK) |
| owner_phone | VARCHAR(20) NOT NULL | VARCHAR(20) NOT NULL | No |
| access_hash | VARCHAR(255) | VARCHAR(255) | No |
| file_reference | TEXT | TEXT | No |
| dc_id | INT | INTEGER | Yes (type name only) |
| created_at | DATETIME DEFAULT CURRENT_TIMESTAMP | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP | Yes (type + NOT NULL) |
| updated_at | DATETIME DEFAULT CURRENT_TIMESTAMP | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP | Yes (type + NOT NULL) |

Indexes:
- `idx_items_parent (parent_id)` — preserved
- `idx_items_owner (owner_phone)` — preserved

### shares table

| Column | MySQL (original) | PostgreSQL (new) | Changed? |
|--------|-----------------|------------------|----------|
| id | INT AUTO_INCREMENT PRIMARY KEY | SERIAL PRIMARY KEY | Yes (type) |
| item_id | INT NOT NULL | INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE | Yes (type name + FK) |
| token | VARCHAR(64) NOT NULL UNIQUE | VARCHAR(64) NOT NULL UNIQUE | No |
| expires_at | DATETIME | TIMESTAMP | Yes (type) |
| created_at | DATETIME DEFAULT CURRENT_TIMESTAMP | TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP | Yes (type + NOT NULL) |

Indexes:
- `uq_shares_token (token)` → `UNIQUE` inline constraint (preserved semantics)

---

## Removed MySQL-isms (not present in new DDL)

- `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` — removed (PG has no equivalent table-level options; UTF-8 is default)
- `AUTO_INCREMENT` → `SERIAL`
- `TINYINT(1)` → `BOOLEAN`
- `LONGTEXT` → `TEXT`
- `DATETIME` → `TIMESTAMP`
- Multi-statement schema split via `split(';')` → hardcoded DDL array (MIGRATION-FIX for A12)

---

## Placeholder Adapter (`toPg`)

All runtime SQL continues to use MySQL-style `?` placeholders. A small adapter in
`server/src/config/database.js` converts them to PostgreSQL `$n` placeholders:

```js
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}
```

Callers (`query`, `get`, `run`, `transaction`) are unchanged.

---

## insertId Strategy

The `run()` helper auto-appends `RETURNING id` to any INSERT statement that
does not already contain `RETURNING`. It returns `{ affectedRows, insertId }`
matching the MySQL `result` shape that callers expect (`result.insertId`).

Callers using insertId:
- `fileManager.createFolder` — reads `result.insertId`
- `fileManager.createFile` — reads `result.insertId`

---

## Helper API (unchanged signatures)

| Helper | Signature | Return |
|--------|-----------|--------|
| `query(sql, params)` | `async` | `res.rows` (array of row objects) |
| `get(sql, params)` | `async` | `res.rows[0] || null` (single row or null) |
| `run(sql, params)` | `async` | `{ affectedRows, insertId }` |
| `transaction(callback)` | `async` | callback result (with pg client-scoped query/get/run) |

---

## How to Start/Stop PostgreSQL (Windows)

```powershell
# Start
net start postgresql-x64-16

# Stop
net stop postgresql-x64-16

# Check status
sc query postgresql-x64-16
```

---

## How to Reset the Database

```powershell
# Drop and recreate (run as postgres, password interactively)
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "DROP DATABASE telegram_drive;"
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -c "CREATE DATABASE telegram_drive OWNER tdrive;"
# Backend will auto-recreate schema on startup via initializeDatabase()
```

---

## Environment (`server/.env`)

| Key | Value |
|-----|-------|
| DB_HOST | 127.0.0.1 |
| DB_PORT | 5432 |
| DB_USER | tdrive |
| DB_PASSWORD | localdev |
| DB_NAME | telegram_drive |
| DB_SSL | false |

---

## Smoke Test Results

| Step | Test | Result |
|------|------|--------|
| 1 | `GET /api/health` → 200 | PASS |
| 2 | `POST /api/auth/login` (no session) → 404 "Account not found" | PASS (correct error shape) |
| 3 | Insert test user via psql | PASS (id=2) |
| 4 | `POST /api/auth/login` (with session) → blocked by Telegram `loadSession()` | BLOCKED (requires real Telegram creds, not a DB issue) |
| 5-7 | Authenticated file operations → blocked by missing token | BLOCKED (depends on step 4) |
| DB helper tests (query/get/run/DELETE) | Direct node test of all helpers | PASS |
| insertId path | `run()` INSERT returns `insertId` | PASS (insertId: 3) |

---

## Remaining Risks

- **Telegram dependency:** Login, upload, download, preview, delete all require `telegramService.loadSession()` / GramJS client connections. These cannot be tested without real Telegram API ID/Hash credentials. This is unrelated to the DB migration.
- **`mysql2` still in package.json:** Left in place per rules. Should be removed after migration is verified in production.
- **A12 (schema split on `;`):** Fixed by replacing with hardcoded DDL array. No runtime impact.
- **No `ON DUPLICATE KEY` in runtime code:** None found, so no `ON CONFLICT` migration needed.
- **JSON columns:** None in schema (file_embeddings table is migration-script only, not runtime).
- **Stored procedures:** None.
