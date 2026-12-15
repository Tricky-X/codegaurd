# CodeGuard AI

CodeGuard AI is a React + TypeScript coding workspace backed by FastAPI and a local SQLite database. The public welcome page leads into local email/password accounts; passwords are salted and hashed before storage. AI-powered tools use a configurable Google, Groq, or OpenAI-compatible API. The Error Detector also includes basic static checks that work without AI credentials. Static checks are intentionally limited and cannot guarantee that every bug is found.

## Run locally

Requirements: Node.js, Python 3.10+, and optionally Docker for PostgreSQL.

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
   - Choose `AI_PROVIDER=google` and set `GOOGLE_API_KEY`, or choose `AI_PROVIDER=groq` and set `GROQ_API_KEY`. Gemini uses Google's native generate-content API; Groq uses its OpenAI-compatible endpoint. `AI_MODEL` and (if needed) `AI_BASE_URL` can override defaults. For another compatible service, use `AI_PROVIDER=openai_compatible` with `AI_API_KEY` and `AI_BASE_URL`. Keep provider keys in `backend/.env`. Without an AI provider key, AI tools show an explicit setup message while local sign-in and static analysis continue to work.
   - Never put real API keys in `.env.example`.
   - To enable IDE execution for Python, C/C++, TypeScript, Java, Go, Rust, C#, and PHP, run a self-hosted Piston service locally and set `CODE_RUNNER_URL=http://127.0.0.1:2000` in `backend/.env`. The backend rejects public runner URLs; code is sent only to the configured local/private runner. JavaScript runs in an isolated browser worker, while JSON is validated in the browser. HTML, CSS, and SQL currently have editor support but need a preview/database runtime to execute. The Python (Flask) template requires Flask to be installed in the selected Piston runtime.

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

The schema also includes `subscription_plans` and `user_subscriptions`. New accounts start on the Free plan (20 AI requests per month); Premium is seeded with a 1,000 request monthly limit as a subscription-ready placeholder. Static code analysis does not use the AI quota. `GET /api/v1/billing/usage` reports the signed-in user's current plan and remaining AI requests. This limit is enforced by the API; payment processing is not connected.

The signed-in workspace includes a Code Playground with Monaco syntax support for Python, Flask templates, JavaScript, TypeScript, C, C++, Java, Go, Rust, C#, PHP, HTML, CSS, SQL, and JSON. JavaScript runs in a temporary sandboxed browser worker with a three-second timeout; JSON can be validated locally. Compiled/interpreted languages run only when the optional self-hosted Piston service is configured. HTML, CSS, and SQL are editor-only until a preview or database runtime is added.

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
- `GET /api/v1/billing/usage` (signed-in user's plan and monthly AI usage)
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/signup`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `GET /health`

AI tools and static checks support `python`, `javascript`, `c`, and `cpp`. The IDE adds syntax highlighting for TypeScript, Java, Go, Rust, C#, PHP, HTML, CSS, SQL, and JSON; execution is limited to the configured local runtimes described above.
