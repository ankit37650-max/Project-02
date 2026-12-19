# KGITIM Student Portal (frontend + backend)

One Node app: serves the web page (`public/index.html`) and the API (`/api/*`) from the same public URL.

## API
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | /api/health | – | uptime check |
| POST | /api/signup | – | `{name,email,program,password}` → `201 {user,token}` |
| POST | /api/login | – | `{email,password}` → `{user,token}` |
| GET | /api/me | Bearer | current student |
| GET / PUT | /api/progress | Bearer | study tracker (`{key,done}`) |

Data is stored in SQLite (Node's built-in `node:sqlite`, needs Node 22.13+). Passwords are bcrypt-hashed; tokens are 7-day JWTs; sign-up/login are rate-limited.

## Run & test
    npm install
    npm test          # 11 API tests
    npm start         # http://localhost:3000

## Environment variables
- `JWT_SECRET` (required in production) – long random string
- `ALLOWED_DOMAINS` – e.g. `kallingaglobalodisha.org` to accept only college emails
- `DATA_DIR` – folder for the SQLite file (point at a persistent disk)
- `PORT` – set automatically by most hosts

## Deploy publicly on Render (free)
1. Create a GitHub repo and push this folder.
2. render.com → New → Blueprint (uses `render.yaml`) → pick the repo → Apply.
3. In ~3 minutes you get `https://kgitim-portal.onrender.com` (or similar).

**Important:** free hosts wipe local files on redeploy/sleep, so SQLite data is lost.
For real student data, add a Render persistent disk (paid) and set `DATA_DIR` to its mount path,
or move the two tables to a hosted Postgres (Neon / Supabase / Render Postgres).
