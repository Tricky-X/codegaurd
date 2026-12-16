# CodeGuard AI

CodeGuard AI is a React + TypeScript coding workspace backed by FastAPI and a local SQLite database. The public welcome page leads into local email/password accounts; passwords are salted and hashed before storage. AI-powered tools use a configurable Google, Groq, or OpenAI-compatible API. The Error Detector also includes basic static checks that work without AI credentials. Static checks are intentionally limited and cannot guarantee that every bug is found.

## Run locally

Requirements: Node.js, Python 3.10+, and optionally Docker for PostgreSQL.

After setup, Windows users can start the API and frontend together from the project folder with `py launch_codeguard.py`. It opens the app in the browser and reuses services that are already running.

1. Install frontend dependencies:

   ```powershell
   npm.cmd install
   ```

2. Set up the backend from the `backend` folder:

   ```powershell
   cd backend
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   Copy-Item .env.example .env
   ```

3. Use `AUTH_PROVIDER=local` and `DATABASE_URL=sqlite:///./codeguard.db` in `backend/.env` for local sign-in and database storage. The database and tables are created automatically when the API starts.

   - Create a local account from the login page; signup signs you in immediately. Password hashes and expiring sessions are stored in SQLite. No Supabase Auth credentials are needed.
   - To switch to Supabase Auth, set `AUTH_PROVIDER=supabase` and configure `SUPABASE_URL` and `SUPABASE_ANON_KEY`. To use Supabase for database storage, set `SUPABASE_DB_URL` to its PostgreSQL connection string.
   - Add `GROQ_API_KEY` and `GOOGLE_API_KEY` in `backend/.env`. Small code explanations route to Groq; code generation, debugging, reviews, and test generation route to Google Gemini. Optional model overrides are `GROQ_AI_MODEL` and `GOOGLE_AI_MODEL`. Provider credentials remain on the backend. If the key for a routed provider is missing, the tool shows which key to configure.
   - Provider rate limits are controlled by Google/Groq and vary by project, organization, tier, model, and time window. CodeGuard does not add a separate per-user request quota. Groq's latest request/token limits are read from response headers. Google Gemini does not return the project's full RPM/TPM/RPD limits in normal API responses; view the live project limits at https://aistudio.google.com/rate-limit?timeRange=last-28-days. Groq's limits page is https://console.groq.com/settings/limits.
   - `AI_PROVIDER`, `AI_MODEL`, and `AI_BASE_URL` remain available for the optional OpenAI-compatible single-provider setup. Keep provider keys in `backend/.env`.
   - Never put real API keys in `.env.example`.
   - To enable IDE execution for Python, C/C++, TypeScript, Java, Go, Rust, C#, and PHP, run a self-hosted Piston service locally and set `CODE_RUNNER_URL=http://127.0.0.1:2000` in `backend/.env`. The backend rejects public runner URLs; code is sent only to the configured local/private runner. In the Code Playground, Python runs locally in the browser using Pyodide, JavaScript runs in an isolated browser worker, JSON is validated in the browser, and HTML/CSS render in a sandboxed preview. SQL needs a database runtime. The Python (Flask) template requires Flask to be installed in the selected Piston runtime.

4. Start the API in the backend terminal:

   ```powershell
   uvicorn app.main:app --reload
   ```

5. From the project root, start the frontend:

   ```powershell
   npm.cmd run dev
   ```

Open the Vite URL (usually `http://localhost:5173`). FastAPI's interactive API documentation is at `http://localhost:8000/docs`.

The API creates the `users`, `user_profiles`, `local_credentials`, `local_sessions`, `code_history`, `analysis_history`, and `usage_tracking` tables on startup. Code history is scoped to the signed-in user. Local session tokens are random, stored as hashes, and expire after seven days. Keep database and provider secrets on the backend; do not put them in frontend variables.

The schema includes `subscription_plans` and `user_subscriptions` as subscription-ready placeholders. API request limits come from the configured Google/Groq provider accounts; CodeGuard does not impose a separate daily/monthly quota. `GET /api/v1/provider-limits` returns the latest observed provider response headers and links to the providers' live limits pages.

The Error Finder uses Python's AST parser for Python and Node.js syntax checking for JavaScript when Node.js is installed. C and C++ checks are lightweight static checks, not compiler diagnostics; no static checker guarantees finding every bug.

The signed-in workspace includes a Code Playground with Monaco syntax support for Python, Flask templates, JavaScript, TypeScript, C, C++, Java, Go, Rust, C#, PHP, HTML, CSS, SQL, and JSON. Python runs in a browser worker using locally bundled Pyodide assets; JavaScript runs in a temporary sandboxed browser worker with a three-second timeout; JSON can be validated locally. HTML and CSS render in an isolated preview that disables scripts and network access. SQL needs a database runtime. Other compiled/interpreted languages run only when the optional self-hosted Piston service is configured.

## API

- `POST /api/v1/generate`
- `POST /api/v1/analyze` (static checks; no LLM required)
- `POST /api/v1/debug`
- `POST /api/v1/review`
- `POST /api/v1/explain`
- `POST /api/v1/tests`
- `POST /api/v1/execute` (authenticated; forwards supported languages only to configured local Piston)
- `GET /api/v1/history`
- `DELETE /api/v1/history/{id}` (only deletes the signed-in user's session)
- `GET /api/v1/status` (reports database connectivity and whether an AI key is configured)
- `GET /api/v1/provider-limits` (authenticated; reports observed provider limit headers and links to live provider quotas)
- `GET /api/v1/billing/usage` (compatibility alias for provider limit information)
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/signup`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `GET /health`

AI tools and static checks support `python`, `javascript`, `c`, and `cpp`. The IDE adds syntax highlighting for TypeScript, Java, Go, Rust, C#, PHP, HTML, CSS, SQL, and JSON; execution is limited to the configured local runtimes described above.
