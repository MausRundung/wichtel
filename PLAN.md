# Wichteln — Product & Engineering Plan

Private Secret-Santa ("Wichteln") web app for family, friends and a few other groups.
Multiple independent groups, German-first UI, mobile-first, no passwords, live updates.

---

## What it is

One small web app where an organizer creates a group, invites people (by email or by a
shareable WhatsApp link), declares who must **not** draw whom, and runs the draw. Every
participant sees exactly one thing once: who they are gifting. Nobody — not even the
organizer — can see anyone else's match.

It must work for:

- **Familien-Wichteln** — Grandma has no email; the organizer forwards her a personal link.
- **Freundeskreis** — 12 people join from a WhatsApp group in 20 seconds each.
- **Other groups** — colleagues, club, neighbours. Same app, separate lobbies.

## Product principles

1. **Frictionless join.** No passwords. Email → 6-digit code. Or one personal link, no account at all.
2. **Secrecy enforced by the server.** Match data leaves the backend only to its giver, only after "Aufdecken". There is no endpoint that returns all assignments — not for organizers, not for admins.
3. **Minimal clicks.** Organizer: create → invite → draw. That's it.
4. **Calm UI.** Compact rows, one primary action per screen, color on status chips and data, not on chrome.
5. **Live by default.** Joins, exclusions, wishlist edits and reveal progress appear in open tabs without reload (Socket.IO).

## How it works (60 seconds)

1. **Organizer creates a group** (`Familie Müller 2026`, budget 20 €, event date).
2. **Invites:** adds names + emails, and/or copies the join link into the family WhatsApp group.
3. **Guests without email** get one personal link instead of an account.
4. **Exclusions:** "Paare ziehen sich nicht" — organizer adds pairs, or members propose them for approval.
5. **Draw:** organizer validates feasibility (the app proves a valid assignment exists), then starts the draw.
6. **Everyone is notified** (email for account holders, link share for guests) and sees a gift box to unwrap.
7. **Wishlists:** each participant fills in ideas/links; only their Secret Santa sees them.
8. **Event:** organizer can mark the group complete; it becomes read-only and archives itself.

## Decisions (locked)

| Area | Decision | Why |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript + Tailwind v4 + **shadcn/ui** | SPA, full control, shadcn fits the design bar |
| Backend | Node + TypeScript, **Fastify** | Small API surface, typed, fast, easy plugins |
| Database | **MySQL 8.0** + Drizzle ORM (mysql2 driver) | User choice; relational fits the draw constraints |
| Live updates | **Socket.IO** in the same process as the API | One deployment, same-origin cookies, room fan-out |
| Auth | Passwordless email code + server sessions (opaque cookie token) | No passwords to forget; multi-group dashboard |
| Guest access | Per-participant secret link (`/s/:token`) | Works for kids / relatives without email |
| Tokens at rest | SHA-256 lookup hash + AES-256-GCM ciphertext | Organizer can re-share a guest link; DB alone can't redeem it |
| Repo | pnpm monorepo: `apps/web`, `apps/api`, `packages/shared` | Shared Zod contracts + socket event types |
| UI language | German-first (short copy), docs in English | Audience is family/friends |
| Secrecy rule | No endpoint ever returns foreign assignments | Trust is the product |

## Scope

**Core**
Multi-group dashboard · passwordless login · group creation · email invites · join links ·
add participants without email · secret links · exclusions (organizer + member requests) ·
feasibility validation · draw + reset · reveal · wishlists (santa-visible) · email outbox ·
live updates · organizer progress view · complete/archive.

**Later** (schema and contracts already make room)
Anonymous Q&A chat between santa and giftee · "who had whom" mutual reveal after the event ·
gift-ready tracking · profile/account deletion · Schrottwichteln preset · reminder emails ·
organizer role transfer · Redis socket adapter for horizontal scaling.

## Docs

| # | File | Contents |
|---|---|---|
| 01 | [docs/01-overview-and-scope.md](docs/01-overview-and-scope.md) | Personas, journeys, roles × permissions, glossary |
| 02 | [docs/02-architecture.md](docs/02-architecture.md) | System, stack, modules, secrecy model, env, deployment |
| 03 | [docs/03-file-layout.md](docs/03-file-layout.md) | Full repo tree with responsibilities |
| 04 | [docs/04-data-model.md](docs/04-data-model.md) | MySQL ERD, DDL, invariants |
| 05 | [docs/05-logic-flows.md](docs/05-logic-flows.md) | Sequence flows for every important operation |
| 06 | [docs/06-state-machines.md](docs/06-state-machines.md) | Group, draw, participant, link, request, outbox, auth, socket |
| 07 | [docs/07-api-and-realtime.md](docs/07-api-and-realtime.md) | REST endpoints, socket contract, errors, limits |
| 08 | [docs/08-draw-engine.md](docs/08-draw-engine.md) | Matching constraints, feasibility proof, algorithm, edge cases |
| 09 | [docs/09-screens-and-ux.md](docs/09-screens-and-ux.md) | Routes, screens, states, German microcopy, shadcn mapping |

## Open questions

1. **Mail transport** — any SMTP provider works (console logging locally, provider in prod). Which provider/domain will sending use?
2. **Hosting** — single VPS with Caddy + API + managed MySQL? (Docker was dropped; local XAMPP MySQL is used in dev.)
3. **Wishlist visibility** — default stays *santa-only*; group-visible lists are a per-group setting.
4. **Anonymous chat** — shape is planned (schema reserved); build it in core or later?
5. **Two-person groups** — allow A↔B mutual gifting (`allowPairExchange`) as a setting? Default off.

## Implementation status

Core is built and verified end-to-end (see `README.md` for run instructions):

- React + Vite + shadcn-style UI, Fastify API, Drizzle + MySQL (XAMPP), Socket.IO, email outbox.
- Passwordless login, multi-group dashboard, join links, secret links, claims, email invites auto-link on login.
- Exclusions (organizer + member proposals), feasibility validation with Hall explanations, draw/reset, reveal, wishlists.
- Live updates invalidate all active queries; engine tests pass; production web build succeeds.

Not built yet: anonymous chat, gift-ready tracking, mutual "who had whom" reveal, reminders,
Schrottwichteln preset, account deletion, organizer transfer.
