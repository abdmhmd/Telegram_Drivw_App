# LOCALHOST-MIGRATION.md

Localhost normalization for telegram-drive-web development.
All production/external domain references have been replaced with localhost values.
Original production values are preserved in `.env.production.backup` files (gitignored).

## Port map

| Service | Local URL |
|---------|-----------|
| Frontend (Vite) | http://localhost:5173 |
| Backend (Express) | http://localhost:5000 |
| MySQL | 127.0.0.1:3306 |

## Changes by file

### server/.env

| Key | Old value | New value | LOCALHOST-ONLY |
|-----|-----------|-----------|----------------|
| PORT | 3000 | 5000 | yes |
| EXPOSE_PORT | 3000 | 5000 | yes |
| JWT_SECRET | (production secret) | 7a14eb083c027bf2424a93fa4d21adc5ec541b8f55ecc30184295cbfe7b34f0b | yes |
| DB_HOST | gateway01.eu-central-1.prod.aws.tidbcloud.com | 127.0.0.1 | yes |
| DB_PORT | 4000 | 3306 | yes |
| DB_USER | 3vE6VcqeeaaKwq5.root | tdrive | yes |
| DB_PASSWORD | qQJ0aMSHPqGKxOcT | localdev | yes |
| DB_NAME | telegram_drive | telegram_drive | no (unchanged) |
| DB_SSL | true | false | yes |
| CORS_ORIGIN | https://tele-drivee.netlify.app | http://localhost:5173 | yes |

### client/.env

| Key | Old value | New value | LOCALHOST-ONLY |
|-----|-----------|-----------|----------------|
| VITE_API_BASE_URL | https://teledrivebackend.pxxlspace.cv/api | http://localhost:5000/api | yes |

### client/.env.production

| Key | Old value | New value | LOCALHOST-ONLY |
|-----|-----------|-----------|----------------|
| VITE_API_BASE_URL | https://teledrivebackend.pxxlspace.cv | (referenced .env) | n/a |

### client/.env.example

| Key | Old value | New value | LOCALHOST-ONLY |
|-----|-----------|-----------|----------------|
| VITE_API_BASE_URL (commented) | https://teledrivebackend.pxxlspace.cv | (comment removed) | yes |

### client/vite.config.js

| Line | Old value | New value | LOCALHOST-ONLY |
|------|-----------|-----------|----------------|
| proxy target | https://teledrivebackend.pxxlspace.cv | http://localhost:5000 | yes |
| server.port | 5173 | 5173 | no (unchanged) |

### client/netlify.toml

| Line | Old value | New value | LOCALHOST-ONLY |
|------|-----------|-----------|----------------|
| [build.environment] VITE_API_BASE_URL | https://teledrivebackend.pxxlspace.cv/api | http://localhost:5000/api | yes |
| (header comment added) | — | # LOCALHOST-ONLY: deploy config preserved; not used locally. | yes |

### server/src/index.js

| Line | Old value | New value | LOCALHOST-ONLY |
|------|-----------|-----------|----------------|
| 26 (PORT fallback) | 3000 | 5000 | yes |
| 30 (CORS_ORIGIN dev fallback) | '*' | 'http://localhost:5173' | yes |

### server/src/config/database.js

| Key | Old fallback | New fallback | LOCALHOST-ONLY |
|-----|-------------|--------------|----------------|
| DB_HOST | 'localhost' | '127.0.0.1' | yes |
| DB_USER | 'root' | 'tdrive' | yes |
| DB_PASSWORD | '' | 'localdev' | yes |

### client/src/api/index.js

| Line | Old fallback | New fallback | LOCALHOST-ONLY |
|------|-------------|--------------|----------------|
| BASE_URL | '/api' | 'http://localhost:5000/api' | yes |

### server/test-api.js

| Line | Old value | New value | LOCALHOST-ONLY |
|------|-----------|-----------|----------------|
| HOSTS local | http://localhost:3001 | http://localhost:5000 | yes |
| HOSTS deployed | https://tele-drive.pxxl.click | (removed) | yes |
| AUTH_TOKEN note | — | get from local login flow | yes |

### README.md

| Line | Old value | New value | LOCALHOST-ONLY |
|------|-----------|-----------|----------------|
| PORT example | 3001 | 5000 | yes |
| Server port in setup text | 3001 | 5000 | yes |
| (section added) | — | Running locally section | yes |

## Backups created

- `server/.env.production.backup` — original server/.env
- `client/.env.production.backup` — original client/.env
- Both are gitignored (see .gitignore update).

## .gitignore update

Added `*.production.backup` to prevent committing backup files.

## How to restore for deploy

Replace each `.env` with its `.env.production.backup`, revert `client/vite.config.js` proxy target, revert `client/netlify.toml` env var, and revert the source-code fallbacks marked `LOCALHOST-ONLY`.

## Remaining external dependencies (expected, not changed)

- Telegram API servers (`my.telegram.org`, Telegram MTProto endpoints) — external by nature; cannot be localhost.
- `https://my.telegram.org` in README/Sidebar — documentation link to obtain API credentials.

## LOCAL-DEV-ONLY: QR login bypass

Because Telegram now blocks `auth.sendCode` code delivery for third-party `api_id`s, SMS/app-code login often fails. A QR login path was added for local development only.

- Backend: `POST /api/auth/qr/start` `{ api_id, api_hash }` → returns `{ sessionKey, token, qrUrl, expires }`.
- Backend: `GET /api/auth/qr/status/:sessionKey` → `{ status: pending|authorized|error|expired|not_found }`; on `authorized` it persists the session to PostgreSQL and returns a JWT.
- Implemented in `server/src/services/telegram.js` (`startQrLogin`, `getQrLoginStatus`) using GramJS `client.signInUserWithQrCode` and `server/src/controllers/authController.js` (`qrStart`, `qrStatus`).
- Frontend: "Login via QR Code (local dev)" button + QR step in `client/src/pages/Setup.jsx`; API calls in `client/src/api/index.js` (`authApi.qrStart`, `authApi.qrStatus`). QR image rendered via `api.qrserver.com`.
- 2FA-protected accounts are not supported in the QR bypass (password callback returns `null`); use the code+2FA path for those.
- All QR code is marked `LOCAL-DEV-ONLY: QR Login bypass` — remove before production.

## Security fix A1/A2: mandatory JWT_SECRET

- `server/src/middleware/auth.js` no longer has the insecure `'dev-secret-do-not-use-in-production'` fallback. It now throws a startup error in **all** environments (including development) when `JWT_SECRET` is missing.
- Action required: ensure `JWT_SECRET` is set in `server/.env` (it already is for the local setup, so no change to local operation is needed).
