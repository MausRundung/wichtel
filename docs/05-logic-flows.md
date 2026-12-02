# 05 — Logic Flows

Notation: `W` = web client, `A` = API (Fastify), `DB` = MySQL, `RT` = Socket.IO, `Q` = outbox worker.
All mutating services run in a transaction and emit events **after commit**.

---

## F1 — Passwordless login

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web
    participant A as API
    participant DB as MySQL
    participant Q as Outbox worker
    U->>W: enter email
    W->>A: POST /api/auth/request-code {email}
    A->>DB: INSERT login_codes (sha256(code), 10 min, attempts=0)
    A->>DB: INSERT email_outbox (LOGIN_CODE)
    A-->>W: 204 (always, no account enumeration)
    Q->>DB: pick QUEUED row
    Q->>U: email with 6-digit code
    U->>W: enter code
    W->>A: POST /api/auth/verify {email, code}
    A->>DB: latest unconsumed code, attempts++, constant-time compare
    alt code ok
        A->>DB: upsert user, mark consumed, create session (cookie)
        A->>DB: link INVITED participants with same email → ACTIVE
        A-->>W: 200 {user} + Set-Cookie wid_sid
        W->>A: GET /api/me/groups
    else wrong/expired
        A-->>W: 400 CODE_INVALID (attempts left in details)
    end
```

Rules: max 5 attempts per code, max 3 code requests per email per 15 min; codes single-use.

## F2 — Create group

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant W as Web
    participant A as API
    participant DB as MySQL
    O->>W: "Gruppe erstellen" (name, budget, date)
    W->>A: POST /api/groups (session)
    A->>DB: BEGIN
    A->>DB: INSERT groups (status=OPEN, settings defaults)
    A->>DB: INSERT participants (role=ORGANIZER, status=ACTIVE, user_id=me)
    A->>DB: INSERT audit_log 'group.created'
    A->>DB: COMMIT
    A-->>W: 201 group (with my participant)
    W->>W: navigate /g/:id (onboarding checklist)
```

The organizer is in the draw pool by default. Self opt-out (`DECLINED`) is reserved
in the enum but has no endpoint yet.

## F3 — Add participant by email (invite)

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    participant Q as Outbox worker
    actor P as Invitee
    O->>A: POST /groups/:id/participants {displayName, email}
    A->>DB: INSERT participants (status=INVITED, role=MEMBER)
    A->>DB: INSERT email_outbox (GROUP_INVITE)
    A-->>O: 201 participant
    Q->>P: email "Du bist eingeladen" + login button
    P->>A: login flow (F1)
    A->>DB: participant INVITED → ACTIVE, joined_at=now
    A-->>RT: emit participants.changed (group room)
```

Re-invite endpoint re-queues the mail; rate-limited per group.

## F4 — Add guest without email

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    O->>A: POST /groups/:id/participants {displayName} (no email)
    A->>A: secure-tokens.generate() → raw, lookupHash, ciphertext
    A->>DB: INSERT participants (ACTIVE, user_id NULL, access_*)
    A-->>O: 201 participant
    O->>A: GET /groups/:id/access-links
    A->>DB: SELECT guests (participants without user_id)
    A->>A: decrypt ciphertext → link https://…/s/<raw>
    A-->>O: [{name, url}]  (also logged in audit)
    O->>O: copy / share via WhatsApp
```

## F5 — Join via group link (WhatsApp)

```mermaid
sequenceDiagram
    autonumber
    actor G as Guest
    participant W as Web (/j/:code)
    participant A as API
    participant DB as MySQL
    G->>W: opens /j/:code
    W->>A: GET /api/join/:code
    A->>DB: join_links by lookup hash (ACTIVE, not expired, uses<max)
    A-->>W: {groupName, memberCount, status}
    G->>W: enters display name (+ optional email)
    W->>A: POST /api/join/:code {displayName, email?}
    A->>DB: BEGIN, lock link row FOR UPDATE, uses++
    A->>DB: INSERT participant (ACTIVE if no email and not logged in, else INVITED/ACTIVE)
    A->>DB: generate access token for guest
    A->>DB: COMMIT
    A-->>W: {token, redirect: "/s/<token>"}  (raw token once)
    A-->>RT: emit participants.changed
    W->>W: navigate /s/:token
```

Guards: group must be `OPEN`; link `ACTIVE`; IP rate limit 10 joins/h. Logged-in joiners are
linked by `user_id` and skip the access token. Join links are revoked when the group moves to `DRAWN`.

## F6 — Secret-link access (guest)

```mermaid
sequenceDiagram
    autonumber
    actor G as Guest
    participant W as Web (/s/:token)
    participant A as API
    participant DB as MySQL
    G->>W: opens personal link
    W->>A: GET /api/s/:token
    A->>DB: participant by sha256(token) in access_lookup_hash
    A-->>W: scoped view {groupName, me, assignmentStatus, wishlist}
    Note over A: never includes receiver unless revealed_at set
    G->>W: tap "Aufdecken"
    W->>A: POST /api/s/:token/reveal
    A->>DB: set revealed_at (if NULL), load receiver + wishlist
    A-->>W: {receiver:{displayName,wishlist}}
    A-->>RT: emit assignment.revealed (group room)
```

Token rotation (`POST /participants/:id/rotate-link`) invalidates the old link immediately.

## F7 — Claim guest link into an account

```mermaid
sequenceDiagram
    autonumber
    actor G as Guest
    participant W as Web
    participant A as API
    participant DB as MySQL
    G->>W: banner "Konto anlegen" → /login?claim=token
    G->>A: login flow (F1) → session
    W->>A: POST /api/s/:token/claim (session)
    A->>DB: participant by token hash, user_id IS NULL
    A->>DB: user_id=me, joined_at=now (status stays ACTIVE)
    A->>DB: audit 'participant.claimed'
    A-->>W: 200 → dashboard shows the group
```

Conflict rule: if the logged-in user already has a participant row in that group → 409.

## F8 — Exclusions

**Organizer direct:**

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    O->>A: POST /groups/:id/exclusions {participantA, participantB}
    A->>A: validate members ACTIVE, distinct; canonical low<high
    A->>DB: INSERT IGNORE exclusions
    A->>DB: audit 'exclusion.added'
    A-->>RT: emit exclusions.changed
```

**Member request (if `memberExclusionRequests`):**

```mermaid
sequenceDiagram
    autonumber
    actor M as Member
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    M->>A: POST /groups/:id/exclusion-requests {target, reason}
    A->>DB: INSERT exclusion_requests (PENDING)
    A-->>RT: emit requests.changed (group room, count only)
    O->>A: POST /exclusion-requests/:id/decide {approve}
    A->>DB: status=APPROVED + INSERT exclusions
    A->>DB: audit 'exclusion.approved'
    A-->>RT: emit exclusions.changed + request.decided
```

Requests are refused when group ≠ `OPEN`. Duplicates and self-pairs rejected (400).

## F9 — Validate draw (dry run)

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    participant E as Draw engine
    O->>A: POST /groups/:id/draw/validate
    A->>DB: load ACTIVE participants, exclusions, previous round pairs*
    A->>E: validate(input)
    E-->>A: {ok, problems[], warnings[], counts}
    A-->>O: 200 report (never the solution)
```

`*` previous pairs included only if `settings.excludePreviousRound` and same group lineage exists.
Stateless — nothing is written.

## F10 — Run the draw

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    participant E as Draw engine
    participant Q as Outbox worker
    participant RT as Socket.IO
    O->>A: POST /groups/:id/draw {confirm:true}
    A->>DB: BEGIN, SELECT group FOR UPDATE
    A->>A: guard status=OPEN, load ACTIVE roster
    A->>E: solve(input)
    alt solvable
        A->>DB: INSERT draw_rounds (COMPLETED, round_no+1, stats)
        A->>DB: INSERT assignments (n rows)
        A->>DB: UPDATE group DRAWN, current_round_id
        A->>DB: UPDATE join_links ACTIVE/PAUSED -> REVOKED
        A->>DB: UPDATE email_outbox pending draw mails -> CANCELLED
        A->>DB: INSERT audit 'draw.completed'
        A->>DB: COMMIT
        A->>A: enqueue DRAW_DONE mails (after commit)
        A->>RT: emit draw.completed {counts}
        Q->>Q: send mails
        A-->>O: 200 {round, notified, guestLinksNeeded}
    else impossible
        A->>DB: ROLLBACK (no round row, no audit row)
        A-->>O: 422 DRAW_IMPOSSIBLE {problems}
    end
```

There is no `Idempotency-Key` and no persisted `RUNNING` round. The group row lock plus
the `status = OPEN` guard means a second draw request returns `409 GROUP_LOCKED`.

## F11 — Reveal

```mermaid
sequenceDiagram
    autonumber
    actor P as Giver
    participant W as Web
    participant A as API
    participant DB as MySQL
    P->>W: open group → "Aufdecken"
    W->>A: POST /api/groups/:id/my-assignment/reveal
    A->>DB: participant by (group,user) / guest token → ACTIVE
    A->>DB: assignment in current_round for giver
    A->>DB: revealed_at = COALESCE(revealed_at, now)
    A->>DB: SELECT receiver + wishlist (visibility rules)
    A-->>W: 200 {receiver:{displayName, wishlist}}
    A-->>RT: emit assignment.revealed (group room: progress only)
```

Repeated reveals return the same payload (idempotent) but do not re-stamp. Wishlist content
inside the response is resolved at read time — later edits by the receiver show up on refetch.

## F12 — Wishlist edit → live update

```mermaid
sequenceDiagram
    autonumber
    actor R as Receiver
    participant A as API
    participant DB as MySQL
    participant RT as Socket.IO
    actor S as Santa
    R->>A: PUT /api/groups/:id/my-wishlist {text, links[]}
    A->>DB: UPDATE participants.wishlist_*, updated_at
    A-->>RT: emit wishlist.updated {groupId, ofParticipantId}
    RT-->>S: event (if S is the santa → participant room / user room)
```

If `wishlistVisibility=GROUP`, the event goes to the group room instead.
Links: max 10, `https?://` only, length-capped labels.

## F13 — Reset draw (new round)

```mermaid
sequenceDiagram
    autonumber
    actor O as Organizer
    participant A as API
    participant DB as MySQL
    O->>A: POST /groups/:id/draw/reset {confirm:"RESET", reason}
    A->>DB: BEGIN, SELECT group FOR UPDATE (status=DRAWN)
    A->>DB: count revealed_at in current round
    alt reveals > 0 and force != true
        A-->>O: 409 DRAW_ALREADY_REVEALED {revealedCount}
    else allowed
        A->>DB: round → SUPERSEDED
        A->>DB: group → OPEN, current_round_id=NULL
        A->>DB: audit 'draw.reset' {reason, revealedCount}
        A->>DB: COMMIT
        A->>Q: queue DRAW_RESET mails
        A-->>RT: emit group.updated + draw.reset
        A-->>O: 200
    end
```

## F14 — Complete / archive / cancel

| Action | Endpoint | Guard | Effect |
|---|---|---|---|
| Complete | `POST /groups/:id/status {COMPLETED}` | organizer, `DRAWN` | read-only-ish; Later unlocks mutual reveal |
| Archive | `POST /groups/:id/status {ARCHIVED}` | organizer, `COMPLETED` | hidden from active lists, read-only |
| Cancel | `POST /groups/:id/status {CANCELLED}` | organizer, `OPEN`/`DRAWN` + confirm | terminal; assignments kept for audit, links revoked |

## F15 — Realtime connection

```mermaid
sequenceDiagram
    autonumber
    participant W as Web
    participant RT as Socket.IO
    participant A as API
    participant DB as MySQL
    W->>RT: connect (same-origin; cookie wid_sid or auth.token)
    RT->>DB: session by cookie hash | participant by token hash
    alt authenticated
        RT->>RT: join user:<id>, group:<gid>… / participant:<pid>, group:<gid>
        RT-->>W: connect (rooms echoed for debug)
    else invalid
        RT-->>W: connect_error UNAUTHORIZED
        W->>W: show OfflineBanner, retry with backoff
    end
    W->>W: on (re)connect → invalidate all queries
```

Server→client events are **signals**; the client refetches via REST. This keeps REST the
single source of truth and makes reconnect logic trivial.
