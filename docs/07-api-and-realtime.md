# 07 — API & Realtime Contract

Base path `/api`. JSON only. Session = httpOnly cookie `wid_sid`.
All bodies are validated with Zod schemas from `packages/shared/src/contracts.ts`.

Auth legend: **P** public · **S** session user · **O** organizer of that group (implies S).

---

## 1. Auth

| Method | Path | Auth | Body / Notes |
|---|---|---|---|
| POST | `/auth/request-code` | P | `{email}` → `{ok, devCode?}` (dev only) |
| POST | `/auth/verify` | P | `{email, code}` → `{user}`, sets cookie; links unclaimed roster rows with the same email |
| POST | `/auth/logout` | S | revokes session → 204 |
| GET | `/auth/me` | S | `{user}` or 401 |

Code: 6 digits, 10 min, single-use, 5 attempts. Requests: 3/15 min per email, 10/h per IP.

## 2. Groups

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/me/groups` | S | group cards for every membership |
| POST | `/groups` | S | `{name, budgetCents?, currency?, eventDate?, participants?}`; creates organizer plus roster rows |
| GET | `/groups/:id` | S | role-aware projection; marks `last_seen_at` once |
| PATCH | `/groups/:id` | O | details in OPEN/DRAWN; `settings` + `maxParticipants` only in OPEN |
| POST | `/groups/:id/status` | O | `{status: ARCHIVED\|CANCELLED, confirm?}` |
| POST | `/groups/:id/clone` | O | `{name?, excludePreviousRound?}` from DRAWN/ARCHIVED → `{id}` |
| POST | `/groups/:id/leave` | S | non-organizer, OPEN only, `{confirm:"LEAVE"}` |
| DELETE | `/groups/:id` | O | OPEN or ARCHIVED/CANCELLED |
| PATCH | `/groups/:id/join` | O | `{enabled}` toggle joining, OPEN only |
| POST | `/groups/:id/join/regenerate` | O | new 6-character join code → `{url}`, OPEN only |

New group creation accepts `participants: [{displayName, email?}]`. Each row gets a personal
access link. Rows with an email receive the invite by mail; other links are shown to the organizer.

Group states: `OPEN → DRAWN → ARCHIVED`, plus `CANCELLED` from OPEN/DRAWN.
Cancel requires `confirm: "CANCEL"` and clears the current round.

Group projection (member):
```json
{
  "id": "01J...", "name": "Familie Müller", "status": "DRAWN",
  "budgetCents": 2000, "currency": "EUR", "eventDate": "2026-12-24",
  "participantCount": 11, "maxParticipants": 12,
  "me": {
    "participantId": "01J...", "displayName": "Anna", "role": "MEMBER",
    "assignmentState": "REVEALED", "wishlist": { "items": ["Socken"] }
  },
  "joinLink": { "url": "https://host/j/ABC234", "code": "ABC234", "enabled": false },
  "signals": { "receiverWishlistFilled": true, "nudgedAt": null }
}
```
Organizer adds `settings` and
`organizer: {revealedCount, exclusionCount, unclaimedCount}`.

## 3. Participants & links

Every roster row is draw-eligible once it is claimed (`user_id` set).

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/groups/:id/participants` | S | `{id, displayName, role, claimed, joinedAt, email?}`; email only for organizer |
| POST | `/groups/:id/participants` | O | `{displayName, email?}`; email → personal link mailed; no email → `accessUrl` returned |
| PATCH | `/groups/:id/participants/:pid` | O | `{displayName}`, unique per group, OPEN only |
| DELETE | `/groups/:id/participants/:pid` | O | OPEN only; removes the person and their exclusions |
| POST | `/groups/:id/participants/:pid/reinvite` | O | re-queues the invite with a personal link |
| GET | `/groups/:id/access-links` | O | unclaimed no-email rows: `[{participantId, name, url}]` |
| POST | `/groups/:id/participants/:pid/rotate-link` | O | unclaimed only; emailed rows get the new link by mail, others get `{url}` |

Names are unique per group, case-insensitive. Claimed rows cannot be rotated.

## 4. Join links

A group owns one `joinCode`, `joinEnabled`, and an optional `maxParticipants`.
Joining is allowed only when the group is OPEN, joining is enabled, and the cap is not reached.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/join/:code` | P | `{groupId, groupName, memberCount, status, joinEnabled, full, unclaimed:[{id,displayName}]}` |
| POST | `/join/:code` | S | `{participantId}` or `{displayName}` → `{redirect: "/g/<id>"}` |

The join page requires login. A user either claims one of the listed unclaimed names or adds
a new name. Email matching at login also claims matching unclaimed rows automatically.
Errors: not OPEN or disabled → 410 `LINK_INACTIVE`; cap reached → 409 `GROUP_FULL`;
taken name → 409 `NAME_TAKEN`; already a member → 409 `ALREADY_MEMBER`.

## 5. Exclusions

Exclusions are directed: giver may not draw receiver. Mutual couples are stored as two rows.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/groups/:id/exclusions` | O | `[{id, giver:{id,displayName}, receiver:{id,displayName}}]` |
| POST | `/groups/:id/exclusions` | O | `{giverParticipantId, receiverParticipantId, mutual}` (default true) |
| DELETE | `/groups/:id/exclusions/:eid` | O | OPEN only |

Only the organizer manages exclusions. There are no member proposals.

## 6. Draw

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/groups/:id/draw/validate` | O | stateless feasibility report |
| POST | `/groups/:id/draw` | O | `{confirm:true}`; sets DRAWN, disables joining |
| POST | `/groups/:id/draw/reset` | O | `{confirm:"RESET", reason, force?}`; OPEN again, joining re-enabled |
| GET | `/groups/:id/draw` | O | current round summary + reveal progress |

Minimum is always 3 participants, and every participant must be claimed. Archived groups
cannot reveal new assignments. Reset deletes the old round and assignments; when anyone already
revealed, `force` is required and a reset notice is mailed to every participant with an email.

Validation response:
```json
{
  "ok": true,
  "counts": { "participants": 11, "exclusions": 4 },
  "unclaimed": [],
  "problems": [],
  "warnings": [{ "code": "MANY_CONSTRAINTS", "message": "Viele Ausschließungen. Prüfe, ob alle wirklich nötig sind." }]
}
```

If any row is unclaimed, validation returns `UNCLAIMED_PARTICIPANTS` and the draw is blocked.

## 7. Assignment, reveal, wishlist, nudge

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/groups/:id/my-assignment` | S | `REVEALED` immediately after a draw; `LOCKED` only for legacy rows |
| POST | `/groups/:id/my-assignment/reveal` | S | legacy unlock; idempotent while DRAWN |
| PUT | `/groups/:id/my-wishlist` | S | `{items: string[]}` max 3 items, while OPEN/DRAWN |
| POST | `/groups/:id/nudge` | S | DRAWN, 24 h after reveal, empty receiver list, 24 h per assignment |
| GET | `/s/:token/preview` | P | `{displayName, groupName, groupId, groupStatus, claimed}` |
| POST | `/s/:token/claim` | S | attach the roster row to an account; owner reopens the group |
| GET | `/api/health` | P | DB ping + socket ready |

Wishlists are private to the giver's Santa. When a receiver saves a non-empty list for the first
time after the draw, the Santa gets a `wishlist.filled` socket event and a `WISHLIST_FILLED`
email. Nudging is anonymous: the receiver gets a `NUDGE` email and `nudge.received` socket event,
never the giver's identity.

## 8. Socket.IO

Path `/socket.io`. Browser origins must equal `PUBLIC_BASE_URL` origin. Requests without an
`Origin` header are allowed for non-browser clients but still require authentication.

Authentication is the session cookie only. Maximum payload size is 10 KB.

Rooms joined on connect:

| Room | Who |
|---|---|
| `user:<userId>` | all sessions of an account |
| `session:<sessionId>` | one login session, used for logout teardown |
| `group:<groupId>` | every participant of the group |

Server → client events (signals only; clients refetch over REST):

| Event | Room | Payload |
|---|---|---|
| `group.updated` | group | `{groupId}` |
| `participants.changed` | group | `{groupId, count}` |
| `exclusions.changed` | group | `{groupId}` |
| `draw.completed` | group | `{groupId, roundId, participantCount}` |
| `draw.reset` | group | `{groupId}` |
| `assignment.revealed` | group | `{groupId, participantId, revealedAt, progress:{revealed,total}}` |
| `wishlist.filled` | Santa user | `{groupId, participantId}` |
| `nudge.received` | receiver user | `{groupId}` |
| `memberships.changed` | user | `{userId}` |

Client → server: none. Clients invalidate queries on events and after reconnect.

## 9. Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION` | 400 | Zod/body/params rejected |
| `CODE_INVALID` | 400 | wrong/expired login code |
| `UNAUTHORIZED` | 401 | no/invalid session |
| `FORBIDDEN` | 403 | role/ownership violation |
| `NOT_FOUND` | 404 | unknown group/participant/link |
| `GROUP_LOCKED` | 409 | group not in a writable state |
| `ALREADY_MEMBER` | 409 | user already in group |
| `LINK_CLAIMED` | 403/409 | personal link or chosen name already claimed |
| `GROUP_FULL` | 409 | join cap reached |
| `NAME_TAKEN` | 409 | display name already used in the group |
| `DRAW_ALREADY_REVEALED` | 409 | reset blocked by reveals |
| `NOT_DRAWN` | 409 | reveal before draw |
| `REVEAL_FIRST` | 409 | nudge before reveal |
| `NUDGE_COOLDOWN` | 409 | nudge sent recently |
| `WISHLIST_FILLED` | 409 | nudge blocked because the list is filled |
| `LINK_INACTIVE` | 410 | joining paused or group no longer open |
| `DRAW_IMPOSSIBLE` | 422 | constraints unsatisfiable (see problems) |
| `DRAW_TOO_FEW` | 422 | fewer than 3 participants |
| `RATE_LIMITED` | 429 | bucket exceeded |
| `INTERNAL` | 500 | logged with request id |

## 10. Limits & concurrency

| Bucket | Limit |
|---|---|
| `request-code` | 3 / 15 min per email, 10 / h per IP |
| `verify` | 10 / 15 min per email+IP |
| `join` | 10 / h per IP |
| `reveal` | 30 / h per participant |
| `nudge` | 5 / h per user, plus 24 h per assignment |
| global | 300 / min per IP |

Concurrency:
- Draw: `SELECT … FOR UPDATE` on the group row + OPEN guard; inserts assignments with
  `revealed_at` already set.
- Join: group row locked while checking the cap and claiming a row.
- Claim: unique `(group_id, user_id)` resolves races with 409.
- Reveal: legacy rows write `revealed_at` once; new draws never need it.
- Nudge: checks assignment state and wishlist under a single update path; duplicate sends fall
  back to the cooldown conflict.
