# 02 — Architecture

## 1. System context

```mermaid
flowchart LR
    subgraph Client
        SPA["React SPA<br/>Vite + shadcn/ui"]
        SC["Socket.IO client"]
    end
    subgraph Server["Node process (single container)"]
        API["Fastify REST API<br/>/api/*"]
        RT["Socket.IO server<br/>/socket.io"]
        WORKER["Email outbox worker<br/>(setInterval loop)"]
        DRAW["Draw engine<br/>(in-process module)"]
    end
    DB[("MySQL 8<br/>wichteln")]
    SMTP[("SMTP provider")]

    SPA -- "fetch (cookie session)" --> API
    SC -- "WebSocket (cookie or guest token)" --> RT
    API --> DB
    RT --> DB
    API --> DRAW
    WORKER --> DB
    WORKER --> SMTP
    API -- "domain events after commit" --> RT
```

One Node process serves REST + sockets. Single-process keeps auth, transactions and
room fan-out trivial; scaling out later = add Redis adapter + sticky sessions (documented,
not built).

## 2. Stack

| Layer | Choice | Notes |
|---|---|---|
| Web | React 19, Vite, TypeScript, Tailwind CSS v4 | SPA; Caddy/Nginx serves static build |
| UI kit | shadcn/ui + lucide-react + sonner | Copied-in components, no runtime dependency |
| Data fetching | TanStack Query v5 | Cache + socket-driven invalidation |
| Forms | react-hook-form + zod resolver | Shared schemas from `packages/shared` |
| Router | React Router v7 (`createBrowserRouter`) | Route map in doc 09 |
| API | Fastify v5 + @fastify/cookie + rate-limit | JSON only, Zod validation at boundary |
| DB | MySQL 8.0, InnoDB, utf8mb4, `DATETIME(3)`, UTC | Drizzle ORM + drizzle-kit migrations |
| IDs | ULID `CHAR(26)` | Sortable, URL-safe, no autoincrement leakage |
| Auth | Opaque session token in httpOnly cookie; hashed in DB | No JWT; sockets reuse the cookie |
| Mail | Nodemailer SMTP (Mailpit in dev) | Outbox table + polling worker |
| Realtime | Socket.IO v4 | Rooms: user / group / participant |
| Tests | Vitest (engine, services) + minimal Playwright E2E | Engine has property tests |
| Tooling | pnpm workspaces, ESLint, Prettier, tsx | Shared tsconfig |

## 3. Module boundaries (API)

```
auth          session cookies, login codes, /auth/*
groups        group CRUD, status machine, settings
participants  roster, display names, access links, claim
join-links    join tokens, preview, join flow
exclusions    constraints + member requests + approval
draw          validation + engine + persistence (transactional)
assignments   reveal + gift-ready flags
wishlist      read/write + visibility policy
notifications outbox, templates, worker
realtime      socket auth, rooms, emit helpers, event constants (shared)
audit         append-only actions log
```

Rules:
- **No module reads another module's tables for writes.** They call services.
- **Every state change** goes through a service function that (a) validates, (b) writes in a
  transaction, (c) appends audit entry, (d) returns a domain event descriptor.
- The HTTP layer only maps DTO → service → response; it never mutates DB directly.
- Socket emission happens **after commit** (a small `afterCommit(fn)` helper on the tx).

## 4. Secrecy model (the core invariant)

| Data | Who may read it | How enforced |
|---|---|---|
| `assignments` row | The giver only (via `/my-assignment/reveal`), services | Single query path; no list endpoint; organizer has no read path |
| Wishlist | The santa (+ self); whole group if `wishlistVisibility=GROUP` | `wishlist` service checks assignment + setting |
| Others' emails | Organizer only | DTO projection |
| Exclusions | Organizer (members see only what they proposed) | Policy + DTO |
| Guest access token | The organizer (re-display) + holder | AES-GCM ciphertext in DB; decrypted only for organizer endpoints |
| Login codes / join lookups | Nobody after issue | SHA-256 hash only |
| Draw inputs | Services only; never echoed with pairs | Validation response returns counts + problems, never the solution |

Threat notes:
- **Organizer cannot cheat** — there is no endpoint; impersonation aside, DB access is the trust root.
- **DevTools** shows only the caller's own reveal payload.
- **Leaked guest link** is scoped to one participant; organizer can rotate it.
- **Lost guest link** never blocks the organizer — links are re-displayable and rotatable.

## 5. Request lifecycle

```mermaid
flowchart LR
    R[HTTP request] --> P[Plugins: cookie → session<br/>origin check, rate limit]
    P --> Z[Zod parse body/params]
    Z --> S[Service call]
    S --> T[MySQL transaction]
    T --> A[audit_log insert]
    T --> E[afterCommit: emit socket events / enqueue mail]
    E --> RES[JSON response]
```

Error envelope (all endpoints):

```json
{ "error": { "code": "DRAW_IMPOSSIBLE", "message": "Beschreibung", "details": { } } }
```

Fastify `setErrorHandler` maps domain errors → HTTP: 400 `VALIDATION`, 401 `UNAUTHORIZED`,
403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `CONFLICT`/state errors, 422 `DRAW_IMPOSSIBLE`/`DRAW_TOO_FEW`,
429 `RATE_LIMITED`, 500 `INTERNAL`.

## 6. Live updates design

- One Socket.IO server, path `/socket.io`, same origin (Caddy/Vite proxy).
- Handshake authenticates **once**: session cookie → user rooms; `auth.token` = guest token →
  participant room. Unauthenticated connections are refused.
- Rooms:
  - `user:<userId>` — everything for that person (all groups).
  - `group:<groupId>` — members of that group (non-sensitive state).
  - `participant:<participantId>` — guest sockets + santa-scoped signals.
- **Events carry signals, not secrets.** Example: `draw.completed {groupId, counts}` — the
  frontend refetches. No assignment payload ever crosses a socket.
- Client strategy: on any event → invalidate matching TanStack Query keys; on reconnect →
  `queryClient.invalidateQueries()` (all) so nothing is stale.
- Delivery is best-effort; REST always returns authoritative data.

## 7. Configuration

```ini
NODE_ENV=production
PORT=3001
PUBLIC_BASE_URL=https://wichteln.example        # used in emails and links
DATABASE_URL=mysql://wichteln:secret@mysql:3306/wichteln
TOKEN_ENC_KEY=<32-byte base64>                  # AES-256-GCM for access/join tokens
COOKIE_NAME=wid_sid
COOKIE_SECURE=true
TRUST_PROXY=1
MAIL_TRANSPORT=smtp                              # smtp | console (dev)
SMTP_URL=smtp://user:pass@smtp.host:587
MAIL_FROM="Wichteln <hallo@wichteln.example>"
OUTBOX_POLL_MS=2000
```

Secrets never committed; `TOKEN_ENC_KEY` lives outside the DB so a DB dump can't redeem links.

## 8. Deployment

`docker-compose.yml` (prod profile):

| Service | Image | Role |
|---|---|---|
| `caddy` | caddy:2 | TLS, serves `apps/web/dist`, proxies `/api/*` + `/socket.io` |
| `api` | node:22-alpine (built) | Fastify + Socket.IO + outbox worker |
| `mysql` | mysql:8.0 | volume `mysql-data`, utf8mb4 |
| `mailpit` | axllent/mailpit | dev profile only |

Operations:
- Migrations run on container start (`drizzle-kit migrate`) before server listen.
- Health: `GET /api/health` (DB ping + socket ready).
- Logs: pino JSON to stdout (container logs).
- Backups: nightly `mysqldump` — the only irreplaceable state.
- Email deliverability: SPF + DKIM for the sending domain.

## 9. Rejected alternatives

| Option | Why not (for this project) |
|---|---|
| Next.js + Supabase | User explicitly chose MySQL + separate socket server; no vendor lock-in |
| Prisma | Drizzle is lighter, SQL-transparent for the transactional draw |
| JWT sessions | Revocation and socket auth are easier with DB sessions; no token rotation pain |
| Separate socket service | Extra deploy, extra auth hop; single process is enough at this scale |
| Long-polling only | Live lobby/reveal progress feels broken; Socket.IO costs ~30 lines here |
