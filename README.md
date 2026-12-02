# Wichteln

Private Secret-Santa app for family and friends: groups, invitations, exclusions,
a provably feasible draw, reveals, wishlists and live updates — German UI, no passwords.

Stack: React 19 + Vite + shadcn-style UI · Fastify + Drizzle + **MySQL** · Socket.IO · pnpm monorepo.

## Run

1. Start MySQL (XAMPP, default `127.0.0.1:3306`, user `root`, no password — adjust `apps/api/.env` if yours differs).
2. `pnpm install`
3. `pnpm db:migrate` — creates the `wichteln` database and all tables automatically.
4. `pnpm dev` — web on http://localhost:5173, API on http://localhost:3001.

Emails are printed to the API log in development (`MAIL_TRANSPORT=console`), and login codes are
also shown on the login screen. Set `MAIL_TRANSPORT=smtp` + `SMTP_URL` for real delivery.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | API (tsx watch) + web (Vite) in parallel |
| `pnpm db:generate` | Generate a new Drizzle migration after schema changes |
| `pnpm db:migrate` | Create DB (if missing) and apply migrations |
| `pnpm test` | Draw engine tests (property tests + brute-force feasibility check) |
| `pnpm --dir apps/web build` | Production build of the SPA |

## Layout

- `apps/api` — Fastify API, Socket.IO, Drizzle schema, draw engine, email outbox
- `apps/web` — React SPA (routes, features, shadcn-style UI kit)
- `packages/shared` — Zod contracts, DTOs, enums, socket event types
- `docs/` — full plan: architecture, data model, flows, state machines, API contract, UX

Reset local data: drop the `wichteln` database and run `pnpm db:migrate` again.
