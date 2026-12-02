# 03 — Repo & File Layout

pnpm workspace. Three packages: `apps/web` (React SPA), `apps/api` (Fastify + Socket.IO),
`packages/shared` (Zod contracts, enums, socket event names). No cross-imports from api → web.

```text
wichteln/
├─ PLAN.md
├─ docs/                          # 01–09 (this plan set)
├─ package.json                   # root scripts: dev, build, db:migrate, db:seed, test
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ docker-compose.yml             # caddy + api + mysql (+ mailpit profile dev)
├─ .env.example
├─ .gitignore
│
├─ apps/
│  ├─ web/
│  │  ├─ index.html
│  │  ├─ vite.config.ts           # dev proxy: /api + /socket.io → http://localhost:3001
│  │  ├─ tsconfig.json
│  │  ├─ components.json          # shadcn config (style: new-york, css vars)
│  │  ├─ public/                  # favicon, og image
│  │  └─ src/
│  │     ├─ main.tsx              # root render
│  │     ├─ router.tsx            # createBrowserRouter — route map (doc 09)
│  │     ├─ app/
│  │     │  ├─ providers.tsx      # QueryClient, SocketProvider, Toaster, ErrorBoundary
│  │     │  ├─ AppShell.tsx       # compact top bar + content slot, no page-title chrome
│  │     │  ├─ ErrorBoundary.tsx
│  │     │  └─ OfflineBanner.tsx  # socket disconnected → "Verbindung unterbrochen …"
│  │     ├─ lib/
│  │     │  ├─ api.ts             # typed fetch wrapper, error envelope mapping
│  │     │  ├─ socket.ts          # connect/auth/reconnect, room signal → query invalidation
│  │     │  ├─ query-keys.ts      # centralized keys: ['group', id], ['me','groups'], …
│  │     │  ├─ copy.ts            # German microcopy constants (short strings)
│  │     │  └─ format.ts          # de-DE dates, money, initials
│  │     ├─ components/
│  │     │  ├─ ui/                # shadcn-generated: button, card, dialog, drawer/sheet,
│  │     │  │                     #   input, otp-input, tabs, badge, avatar, tooltip, sonner,
│  │     │  │                     #   skeleton, alert, checkbox, switch, select, popover
│  │     │  └─ common/
│  │     │     ├─ StatusBadge.tsx       # OPEN / DRAWN / COMPLETED …
│  │     │     ├─ EmptyState.tsx
│  │     │     ├─ CopyButton.tsx
│  │     │     ├─ ShareLinkCard.tsx     # URL + kopieren + WhatsApp share
│  │     │     ├─ ConfirmDialog.tsx     # typed confirmation for destructive actions
│  │     │     └─ ParticipantAvatar.tsx # initials, deterministic tint
│  │     ├─ features/
│  │     │  ├─ auth/            LoginPage.tsx, CodeStep.tsx, useSession.ts
│  │     │  ├─ landing/         LandingPage.tsx
│  │     │  ├─ dashboard/       DashboardPage.tsx, GroupCard.tsx, GroupSections.tsx
│  │     │  ├─ group/           GroupPage.tsx, GroupHeader.tsx, NextActionCard.tsx,
│  │     │  │                   SettingsSheet.tsx, JoinLinkCard.tsx
│  │     │  ├─ participants/    ParticipantList.tsx, ParticipantRow.tsx,
│  │     │  │                   AddParticipantDialog.tsx, AccessLinkList.tsx
│  │     │  ├─ exclusions/      ExclusionsPage.tsx, AddExclusionDialog.tsx,
│  │     │  │                   ExclusionList.tsx, RequestInbox.tsx
│  │     │  ├─ draw/            DrawPage.tsx, DrawChecklist.tsx, ValidationPanel.tsx,
│  │     │  │                   DrawRunningDialog.tsx, DrawResultSummary.tsx, ResetDrawDialog.tsx
│  │     │  ├─ reveal/          RevealPage.tsx, GiftBox.tsx, MatchCard.tsx
│  │     │  ├─ wishlist/        WishlistEditor.tsx, WishlistPreview.tsx
│  │     │  ├─ secret-link/     SecretShell.tsx, SecretHome.tsx, SecretReveal.tsx,
│  │     │  │                   SecretWishlist.tsx, ClaimBanner.tsx
│  │     │  └─ realtime/        useGroupRealtime.ts, useAssignmentRealtime.ts
│  │     ├─ routes/             thin route wrappers (guards: RequireSession, RequireGroupRole)
│  │     └─ styles/globals.css  # tailwind v4 entry + shadcn css vars
│  │
│  └─ api/
│     ├─ package.json
│     ├─ tsconfig.json
│     ├─ drizzle.config.ts
│     ├─ vitest.config.ts
│     └─ src/
│        ├─ server.ts            # buildServer(), attach Socket.IO, listen, graceful shutdown
│        ├─ env.ts               # Zod-parsed process.env (fail fast)
│        ├─ app.ts               # Fastify instance + plugin/route registration order
│        ├─ plugins/
│        │  ├─ session.ts        # cookie → session lookup, ctx.session, requireUser hooks
│        │  ├─ origin.ts         # CSRF: Origin/Referer check on mutating requests
│        │  ├─ rate-limit.ts     # per-route buckets (auth, join, reveal)
│        │  └─ errors.ts         # domain error classes + setErrorHandler
│        ├─ db/
│        │  ├─ client.ts         # mysql2 pool + drizzle()
│        │  ├─ schema.ts         # re-exports all tables
│        │  ├─ tables/
│        │  │  ├─ users.ts, sessions.ts, login-codes.ts
│        │  │  ├─ groups.ts, join-links.ts, participants.ts
│        │  │  ├─ exclusions.ts, exclusion-requests.ts
│        │  │  ├─ draw-rounds.ts, assignments.ts
│        │  │  ├─ email-outbox.ts, audit-log.ts
│        │  │  └─ chat.ts        # reserved (Later)
│        │  ├─ migrations/       # drizzle-kit generated SQL, ordered
│        │  └─ seed.ts           # demo family group for local dev
│        ├─ realtime/
│        │  ├─ socket.ts         # Socket.IO init, handshake auth, join rooms
│        │  ├─ rooms.ts          # room name helpers + join/leave for membership changes
│        │  └─ emit.ts           # typed emit helpers: emitGroupUpdated(), emitDrawCompleted()…
│        ├─ modules/
│        │  ├─ auth/            routes.ts, service.ts, codes.ts
│        │  ├─ groups/          routes.ts, service.ts, dto.ts, status.ts
│        │  ├─ participants/    routes.ts, service.ts, access-links.ts
│        │  ├─ join/            routes.ts, service.ts
│        │  ├─ exclusions/      routes.ts, service.ts, requests.ts
│        │  ├─ draw/            routes.ts, service.ts, engine.ts, explain.ts, engine.test.ts
│        │  ├─ assignments/     routes.ts, service.ts     # reveal + gift-ready
│        │  ├─ wishlist/        routes.ts, service.ts
│        │  ├─ notifications/   outbox.ts, worker.ts, templates.ts
│        │  ├─ audit/           service.ts
│        │  └─ chat/            (reserved for Later)
│        └─ lib/
│           ├─ ulid.ts          # monotonic ULID
│           ├─ hash.ts          # sha256 + timingSafeEqual helpers
│           ├─ secure-tokens.ts # generate → {raw, lookupHash, ciphertext}; decrypt()
│           ├─ mailer.ts        # Nodemailer transport factory (smtp | console)
│           ├─ rate-limit-store.ts
│           └─ time.ts          # nowUtc(), addMinutes()
│
└─ packages/
   └─ shared/
      ├─ package.json
      └─ src/
         ├─ index.ts
         ├─ contract/
         │  ├─ auth.ts         # requestCode/verify DTOs
         │  ├─ groups.ts       # group DTOs, settings schema
         │  ├─ participants.ts
         │  ├─ join.ts
         │  ├─ exclusions.ts
         │  ├─ draw.ts         # validate request/response, draw request
         │  ├─ assignments.ts  # reveal response (receiver projection)
         │  └─ wishlist.ts
         ├─ socket-events.ts   # event names + payload types (server + client)
         ├─ enums.ts           # GroupStatus, ParticipantStatus, LinkStatus, …
         └─ errors.ts          # ErrorCode union
```

## Conventions

- **Feature folders own their UI + hooks + api calls.** Cross-feature reuse goes to
  `components/common`. No barrel files; import from concrete paths.
- **Contracts, enums, error codes, socket events live only in `packages/shared`.**
  The API validates with them; the web parses responses with them.
- **One route file per module**; route handlers ≤ 15 lines: parse → authorize → service → reply.
- **Services are the only DB writers.** All transactions live in services, never in routes.
- **Migrations:** `NNNN_snake_description.sql`, generated by drizzle-kit, never hand-edited after merge.
- **Tests:** `*.test.ts` colocated (`engine.test.ts` carries property tests); E2E in `apps/web/e2e`.
- **Naming:** DB `snake_case`, TS `camelCase`, files `kebab-case.tsx`, components `PascalCase`.
- **Copy** comes from `lib/copy.ts` / templates — no hardcoded German strings inside components
  that are reused in more than one screen.
