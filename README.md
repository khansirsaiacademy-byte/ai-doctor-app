# AI Doctor Management, Patient Tracking & 3D AI Doctor Avatar Consultation

Lightweight, self-hosted, **100% CPU** clinic web app. No GPU libraries.

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router) + Tailwind CSS, `met4citizen/TalkingHead` 1.8 (WebGL, client-side lip-sync) |
| Backend | Python 3.12 FastAPI + SQLAlchemy |
| Database | PostgreSQL 16 (persistent Docker volume) |
| AI brain + STT | Groq free API — `llama-3.3-70b-versatile` (triage chat), `whisper-large-v3-turbo` (Hindi/Hinglish voice) |
| Doctor voice | `edge-tts` (hi-IN / en-IN neural voices, zero cost) |
| Alerts | Red-flag webhook → your n8n + Evolution API (WhatsApp) |

## Features

- **`/dashboard`** (login) — doctor profile + OPD slots, appointment calendar/list with status,
  patient EMR (add/view, visit history, printable/PDF prescriptions, lab notes), red-flag highlights.
- **`/tracker`** (login) — post-visit medicine schedule + Better / Same / Worse daily status.
  `Worse`, severe severity, or red-flag symptoms → red-flag alert on dashboard + JSON POST to `N8N_WEBHOOK_URL`.
- **`/consult`** (public) — 3D Ready Player Me doctor avatar with real-time lip-sync
  (TalkingHead `speakAudio` + estimated word timings), mic voice (Hindi/Hinglish) and text chat,
  visible medical disclaimer, 1-click **Book Real Doctor Appointment** (saved to PostgreSQL).
- **Medical safety** — strict system prompt: initial triage only, no confirmed diagnosis,
  never prescribes restricted medicines/dosages, red-flag escalation to hospital/emergency,
  always encourages a real doctor appointment.
- **Graceful degradation** — no `GROQ_API_KEY`: app still runs, consult returns clearly-labelled
  demo-fallback triage + edge-tts audio (if network allows), voice endpoint returns a clear 503.
  No `AVATAR_GLB_URL`: `/consult` shows a placeholder state, everything else works.

## Architecture / networking

```
Browser ──HTTPS──> frontend (Next.js :3000, only public domain in Coolify)
                     └─ /api/* rewrite ──> backend (FastAPI :8000, internal only)
                                              └─> postgres (:5432, internal only, volume)
Backend ──> Groq API (LLM + Whisper) · edge-tts · N8N_WEBHOOK_URL (red flags)
Browser ──> TalkingHead + three.js CDN, Ready Player Me .glb
```

## Environment variables

See [`.env.example`](.env.example). Required in Coolify:

| Variable | Notes |
|---|---|
| `GROQ_API_KEY` | From console.groq.com. Empty = demo fallback, voice disabled |
| `AVATAR_GLB_URL` | Ready Player Me `.glb?morphTargets=ARKit,Oculus Visemes`. Empty = placeholder |
| `N8N_WEBHOOK_URL` | Optional red-flag webhook (n8n). Empty = disabled |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Strong password, letters+digits only |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Doctor dashboard login |
| `SECRET_KEY` | Long random string (login token signing) |
| `CLINIC_NAME`, `DOCTOR_NAME`, `DOCTOR_SPECIALIZATION` | Optional seed/branding |

## Deploy on Coolify (existing server)

1. Coolify → your Project → **+ New Resource → Docker Compose** → connect this GitHub repo
   (private repo: connect via Coolify's GitHub App / deploy key), branch `main`,
   Docker Compose file `/docker-compose.yml`.
   *Alternative:* choose "Docker Compose (empty)" and paste the contents of `docker-compose.yml`
   — but then `build: ./frontend` / `./backend` contexts are unavailable, so the Git repo route is recommended.
2. **Environment Variables**: add every variable from the table above with real values.
   Never paste secrets into code or chat — only into Coolify env.
3. **Domain**: open the `frontend` service → set your domain
   (e.g. `https://doctor.khansirai.cloud`) with port **3000**. Backend/Postgres need no domain.
   Point the domain's DNS A record to your Coolify server first; Coolify issues HTTPS automatically.
4. Click **Deploy** and watch build logs. All three services should reach **Running (Healthy)**:
   `postgres` → `backend` (`/health`) → `frontend`.
5. Verify: open `https://<your-domain>/`, `/consult`, `/dashboard`, `/tracker`.
   Login at `/login` with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
6. Optional n8n: create a Webhook node (POST) in n8n, put its production URL in
   `N8N_WEBHOOK_URL`, redeploy. Red-flag payload:
   ```json
   {"event":"red_flag_alert","timestamp":"...","patient":{"id":1,"name":"...","phone":"..."},
    "tracker":{...},"message":"RED FLAG: ..."}
   ```
   Connect it to your Evolution API WhatsApp send node for doctor alerts.

### Updating
Push to GitHub `main`, then Coolify → **Redeploy**. PostgreSQL data persists in the
`postgres_data` volume. Changing `POSTGRES_PASSWORD` after first deploy does **not** change the
existing DB password — set it correctly before first deploy, or reset the volume (data loss).

## Local development

```bash
# Backend (SQLite by default for quick local test)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=admin123 SECRET_KEY=dev-secret \
  .venv/bin/uvicorn app.main:app --port 8000

# Frontend (separate terminal)
cd frontend
npm install
npm run dev   # http://localhost:3000, /api proxied to localhost:8000
```

Or full stack with Docker (if Docker is available): `docker compose up --build`.

## API summary

Public: `GET /health`, `GET /api/config`, `GET /api/doctors`,
`POST /api/auth/login`, `POST /api/appointments` (booking),
`POST /api/consult/chat`, `POST /api/consult/voice` (multipart audio).
Admin (Bearer token): patients/EMR CRUD, visits, prescriptions,
appointments list/status, tracker list/create/red-flags, doctor update.

## Safety note

This is a triage and clinic-management tool, **not** a medical device and not a replacement
for a qualified doctor. Review the system prompt in `backend/app/services.py` before
patient-facing use, and keep the disclaimer visible.
