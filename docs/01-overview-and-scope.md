# 01 — Overview & Scope

## 1. Personas

### O. Organizer ("Die Tante, die das organisiert")
- Creates the group, enters budget and date, invites everyone, collects exclusions, runs the draw.
- Is usually **also a participant** (role `ORGANIZER`, status `ACTIVE`).
- Self opt-out (`status = DECLINED`) is reserved in the enum but not exposed yet.
- Expects: "3 clicks and done", proof the draw worked, shareable links for relatives.

### P. Participant with account
- Receives email invite or join link, logs in once with a 6-digit code.
- Belongs to several groups (family + friends) → one dashboard listing all of them.
- Expects: unwrap animation, clear deadline/budget, wishlist editor.

### G. Guest without email (Grandma, kid)
- Never logs in. Organizer hands them one personal link (`/s/<token>`) via WhatsApp/SMS/print.
- Sees: their match, their wishlist, group info. Nothing else. Cannot join more groups by themselves.
- Can later "claim" an account from the same page if they want.

### M. Member in multiple groups
- Same user, several participant rows (one per group). Dashboard groups them by state.

## 2. Roles × permissions

A person's rights are the **union** of *account role* (none / user) and *participant role within a group*
(`ORGANIZER` / `MEMBER` / `GUEST` via secret link).

| Action | Organizer (in own group) | Member | Guest (secret link) | Anonymous |
|---|---|---|---|---|
| Create group | ✓ | ✓ | — | — |
| View group overview | ✓ | ✓ (names only) | ✓ (own view) | — |
| Edit group settings | ✓ | ✗ | ✗ | — |
| Add / remove participants | ✓ (status `OPEN`) | ✗ | ✗ | — |
| Join via join link | — | ✓ | ✓ | ✓ |
| Create / revoke join link | ✓ | ✗ | ✗ | — |
| Add exclusions directly | ✓ | ✗ | ✗ | — |
| Propose exclusion | (direct) | ✓ (if enabled) | ✓ (if enabled) | — |
| Approve exclusion request | ✓ | ✗ | ✗ | — |
| Validate / run / reset draw | ✓ | ✗ | ✗ | — |
| See own assignment | ✓ | ✓ | ✓ | — |
| See *any* other assignment | **never** | **never** | **never** | — |
| Edit own wishlist | ✓ | ✓ | ✓ | — |
| See santa-relevant wishlist | only if assigned as santa | same | same | — |
| See everyone's wishlist | only if setting `wishlistVisibility = GROUP` | same | same | — |
| See reveal progress (X/Y) | ✓ | ✗ | ✗ | — |
| Mark group completed / archived | ✓ | ✗ | ✗ | — |
| Rotate a participant's access link | ✓ | ✗ | ✗ | — |
| Claim guest link into an account | — | ✓ (own token) | ✓ (own token) | — |

**Hard rules**
- Exactly one `ORGANIZER` participant per group.
- Assignment rows are readable **only** by the giver (plus internal services).
- Organizer actions that change the draw are audited (`audit_log`).

## 3. Feature inventory

### Core
| Area | Feature |
|---|---|
| Access | Email login code, sessions, dashboard across groups |
| Access | Join link (`/j/:code`) for WhatsApp; optional email on join |
| Access | Guest participant + personal secret link (`/s/:token`) |
| Access | Claim guest link into account |
| Group | Create, rename, settings (budget, currency, date, visibility flags), complete, archive, cancel |
| Roster | Add by email (invite), add without email (guest link), remove before draw, edit display name |
| Constraints | Organizer exclusions (symmetric), member exclusion requests + approval |
| Draw | Validate (feasibility report), run, failure handling, reset (guarded) |
| Reveal | Gift-box reveal screen, one-time `revealed_at` stamp |
| Wishlist | Text + up to 10 links, visible to santa (or group if enabled) |
| Notify | Email outbox: login code, invite, draw done, draw reset |
| Live | Socket.IO rooms: roster, exclusions, draw, reveal progress, wishlist updates |
| Ops | Audit log, rate limits, DDL migrations, seed script |

### Later
- Anonymous santa↔giftee chat (tables/contracts reserved).
- "Who had whom" mutual reveal after completion.
- Gift-ready toggle and organizer progress.
- Reminders (wishlist empty, event near).
- Schrottwichteln preset (copy + rules banner only).
- Account deletion / data export.
- Organizer transfer, multi-organizer.
- Redis socket adapter, horizontal scaling.

## 4. Key user journeys

### J1 — First-time organizer, mixed tech level
1. Lands on `/`, clicks **Gruppe erstellen**.
2. Names it "Familie Müller", sets 20 € and the date → lands on group page (status `OPEN`).
3. Adds 4 people by email; adds Grandma as "Oma Erna (kein E-Mail)".
4. Copies join link into WhatsApp for the cousins.
5. Adds exclusion: Anna ↔ Ben (couple).
6. Presses **Auslosen** → validation panel is green → confirms.
7. Sees result summary: "11 Personen ausgelost · 7 E-Mails unterwegs · 4 Links zum Teilen".
8. Copies Grandma's link, waits for reveals, watches "9 von 11 haben aufgedeckt".

### J2 — Participant via join link
1. Taps link → page shows group name + member count → enters first name → **Beitreten**.
2. Sees lobby "Du bist dabei", optional wishlist.
3. Draw day: email (or organizer message) → logs in / opens link → **Aufdecken** → sees recipient.
4. Fills wishlist, checks it twice.

### J3 — Guest via secret link
1. Organizer sends `https://…/s/<token>`.
2. Guest opens → group header + **Deine Person** card, tap to reveal.
3. Sees budget, event date, recipient's wishlist. No account, no navigation to other groups.

### J4 — Member in 3 groups
1. Logs in once → dashboard shows "Familie (ausgelost)", "Freunde (offen)", "Firma (vorbei)".
2. Each card deep-links into that group's state-appropriate screen.
3. Socket updates any open tab when an organizer changes something.

## 5. Glossary

| Term | Meaning |
|---|---|
| Wichteln | Secret Santa gift exchange |
| Auslosung | The draw that pairs givers with recipients |
| Aufdecken | Reveal action (first time the match is shown) |
| Wunschzettel | Wishlist (text + links) |
| Schrottwichteln | Gag-gift variant (copy preset later) |
| join link | Group-wide invite link (`/j/:code`) |
| secret link | Per-person bearer link (`/s/:token`) |
| exclusion | `giver` must not draw `recipient` constraint (symmetric) |
| round | One execution of the draw; resets create a new round |
| guest / claimed | Participant without account / with account linked later |
