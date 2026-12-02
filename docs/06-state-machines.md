# 06 - State Machines

Every state change is guarded in a service function; illegal transitions return
`409 CONFLICT` with the current state in `details`. The diagrams and tables below
describe the implemented behavior; reserved states are called out explicitly.

---

## 1. Group lifecycle

```mermaid
stateDiagram-v2
    [*] --> OPEN : group created
    OPEN --> DRAWN : draw.completed
    DRAWN --> OPEN : draw.reset (new round)
    DRAWN --> COMPLETED : event done (organizer)
    OPEN --> CANCELLED : cancel (organizer + confirm)
    DRAWN --> CANCELLED : cancel (organizer + confirm)
    COMPLETED --> ARCHIVED : archive (organizer)
    CANCELLED --> [*]
    ARCHIVED --> [*]
```

| From | Event | Guard | Side effects -> To |
|---|---|---|---|
| - | `create` | authenticated | insert group + organizer participant + join link + audit -> `OPEN` |
| `OPEN` | `draw.completed` | organizer; engine solvable; min participants | round COMPLETED, assignments inserted, join links revoked, old draw mails cancelled, group -> `DRAWN` |
| `DRAWN` | `draw.reset` | organizer; `confirm: RESET`; reveals == 0 or `force` | round -> `SUPERSEDED`, `current_round_id=NULL`, new join link, queued draw mails cancelled, group -> `OPEN` |
| `DRAWN` | `event.done` | organizer | group -> `COMPLETED` (assignments readable, no writes) |
| `OPEN`/`DRAWN` | `cancel` | organizer + `confirm: CANCEL` | join links -> `REVOKED`, `current_round_id=NULL`, queued group mails -> `CANCELLED`, audit -> `CANCELLED` |
| `COMPLETED` | `archive` | organizer | group -> `ARCHIVED` |

Invariants while in state:
- `OPEN`: joins, roster edits, rename/remove, exclusions, settings, wishlist edits allowed.
- `DRAWN`: roster and exclusions are frozen; reveal and wishlist edits allowed; settings may still be edited.
- `COMPLETED`: assignments and wishlists are readable; group edits, roster changes, exclusions, draws and wishlist writes return `409`.
- `ARCHIVED`/`CANCELLED`: terminal and read-only. Cancelling clears `current_round_id`, so assignment endpoints resolve to `NONE`.

---

## 2. Draw round

The round is created and completed in one database transaction. A failed solve
throws before any row or assignment exists, so no `RUNNING` or `FAILED` row is
ever persisted. Those enum values are reserved.

```mermaid
stateDiagram-v2
    [*] --> COMPLETED : atomic solve + rows
    [*] --> [*] : solve fails, transaction rolls back
    COMPLETED --> SUPERSEDED : draw reset
    SUPERSEDED --> [*]
```

| From | Event | Guard | Side effects -> To |
|---|---|---|---|
| - | `solve` | organizer, group `OPEN`, engine finds a perfect matching | insert round (`COMPLETED`, max+1), stats, assignments, group `DRAWN`, links revoked -> `COMPLETED` |
| - | `solve.fail` | no feasible matching | error to caller, audit only, nothing persisted |
| `COMPLETED` | `reset` | group reset guard | -> `SUPERSEDED` (round + assignments kept as history) |

`DRAW_DONE` mails are queued after commit. The group row is locked with
`FOR UPDATE`, so two organizers cannot start concurrent draws.

---

## 3. Participant membership

Only `INVITED` and `ACTIVE` are written today. `DECLINED` exists in the shared
enum and database enum but has no transition endpoint yet. Removal deletes the
participant row; there is no `REMOVED` state.

```mermaid
stateDiagram-v2
    [*] --> INVITED : added by email
    [*] --> ACTIVE : guest created / join link / self join
    INVITED --> ACTIVE : login verified (email match)
    INVITED --> [*] : organizer removes (row deleted)
    ACTIVE --> [*] : organizer removes (row deleted, group OPEN)
```

| From | Event | Guard | -> To |
|---|---|---|---|
| - | `invite(email)` | organizer, group `OPEN` | `INVITED` + queued group invite |
| - | `add_guest` | organizer, group `OPEN` | `ACTIVE` + secret access token |
| - | `join` | link usable, group `OPEN`, no existing user membership | `ACTIVE` |
| `INVITED` | `login` | verified email matches, `user_id IS NULL` | `ACTIVE`, `joined_at=now` |
| `INVITED`/`ACTIVE` | `rename` | organizer, group `OPEN` | unchanged |
| `INVITED`/`ACTIVE` | `remove` | organizer, group `OPEN`, not organizer | row deleted; exclusions and requests removed; queued invite for that email cancelled |
| any | `remove` | group `DRAWN`+ | blocked -> reset draw first |
| `ACTIVE` | `rotate_link` | organizer | access token replaced; allowed after draw for guest links |

Removal is terminal for that row. Re-adding creates a new participant row.
The organizer cannot remove their own membership.

---

## 4. Assignment / reveal (derived)

States are derived from `groups.current_round_id`, the assignment row and
`assignments.revealed_at`. There is no assignment status column and no way back
to `LOCKED` once revealed.

```mermaid
stateDiagram-v2
    [*] --> NONE : no current round / no row
    NONE --> LOCKED : draw completed
    LOCKED --> REVEALED : giver opens the gift (revealed_at set)
    REVEALED --> REVEALED : repeated reveal (same timestamp)
    LOCKED --> NONE : draw reset (current_round_id cleared)
    REVEALED --> NONE : draw reset with force
```

| From | Event | Guard | -> To |
|---|---|---|---|
| - | `round.completed` | giver `ACTIVE` at draw time | `LOCKED` |
| `LOCKED` | `reveal` | caller owns the assignment, group `DRAWN`/`COMPLETED` | `REVEALED` (stamp only if NULL) |
| `REVEALED` | `reveal` | same caller | `REVEALED` (timestamp unchanged) |
| `LOCKED`/`REVEALED` | `round.reset` | organizer reset rules | `current_round_id=NULL`, UI state `NONE` |

`gift_ready_at` exists in the schema and DTO layer but has no endpoint yet.
Reset after reveals requires the explicit `force` flag. Old rounds keep their
assignments for history but no longer resolve through `current_round_id`.

---

## 5. Join link

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : organizer creates
    ACTIVE --> PAUSED : organizer pauses
    PAUSED --> ACTIVE : organizer resumes (group OPEN)
    ACTIVE --> REVOKED : organizer revokes / draw / cancel
    PAUSED --> REVOKED : organizer revokes / draw / cancel
    ACTIVE --> EXPIRED : expires_at passed (marked on access)
    PAUSED --> EXPIRED : expires_at passed (marked on access)
    ACTIVE --> EXHAUSTED : uses == max_uses
```

| From | Event | Guard | -> To |
|---|---|---|---|
| - | `create` | organizer, group `OPEN` | `ACTIVE` (optional `maxUses`, `expiresAt`) |
| `ACTIVE` | `pause` | organizer | `PAUSED` |
| `PAUSED` | `resume` | organizer, group `OPEN` | `ACTIVE` |
| `ACTIVE`/`PAUSED` | `revoke` | organizer | `REVOKED`, `revoked_at` set |
| `ACTIVE`/`PAUSED` | `draw`/`cancel` | system | `REVOKED` |
| `ACTIVE`/`PAUSED` | `access` | `now > expires_at` | `EXPIRED` (persisted lazily) |
| `ACTIVE` | `join` | last allowed use | `EXHAUSTED` |

`REVOKED`, `EXPIRED` and `EXHAUSTED` are terminal: the update endpoint cannot
reactivate them. A group that leaves `OPEN` revokes all active and paused links;
a fresh link can be created while `OPEN`.

---

## 6. Exclusion request

```mermaid
stateDiagram-v2
    [*] --> PENDING : member proposes
    PENDING --> APPROVED : organizer approves (inserts exclusion atomically)
    PENDING --> REJECTED : organizer rejects
    PENDING --> WITHDRAWN : requester withdraws
    APPROVED --> [*]
    REJECTED --> [*]
    WITHDRAWN --> [*]
```

| From | Event | Guard | -> To |
|---|---|---|---|
| - | `propose` | member/guest, group `OPEN`, proposals enabled, no duplicate | `PENDING` |
| `PENDING` | `approve` | organizer, group `OPEN` | `APPROVED` + exclusion inserted in the same transaction |
| `PENDING` | `reject` | organizer, group `OPEN` | `REJECTED` |
| `PENDING` | `withdraw` | requester | `WITHDRAWN` |
| decided | `decide` | request not `PENDING` | `409` |

Direct organizer exclusions skip this machine and are inserted immediately while
the group is `OPEN`.

---

## 7. Email outbox item

```mermaid
stateDiagram-v2
    [*] --> QUEUED : enqueued after commit
    QUEUED --> SENDING : worker claims atomically
    SENDING --> SENT : transport ok
    SENDING --> QUEUED : transport error (attempts < 5, backoff)
    SENDING --> FAILED : transport error (attempts = 5, terminal)
    SENDING --> QUEUED : process restarted (stale SENDING reset on boot)
    QUEUED --> CANCELLED : draw reset / draw / group cancel / invite removed
    FAILED --> CANCELLED : same transitions
```

| From | Event | Guard | -> To |
|---|---|---|---|
| - | `enqueue` | after DB commit | `QUEUED`, `next_attempt_at=now` |
| `QUEUED` | `claim` | `next_attempt_at <= now` | `SENDING` (atomic `FOR UPDATE`) |
| `SENDING` | `ok` | - | `SENT`, `sent_at=now` |
| `SENDING` | `error` | attempts < 5 | back to `QUEUED`, attempts++, backoff 1/5/15/60 min |
| `SENDING` | `error` | attempts == 5 | `FAILED` (no next attempt) |
| `QUEUED`/`FAILED` | `cancel` | group transition or invite removed | `CANCELLED`, `next_attempt_at=NULL` |

Cancellation is applied inside the draw, draw reset, group cancel and participant
removal transactions. Mails that the worker already moved to `SENDING` are not
interrupted. Payloads contain ids only; tokens are resolved at send time.

---

## 8. Auth session (passwordless)

```mermaid
stateDiagram-v2
    [*] --> ANONYMOUS
    ANONYMOUS --> CODE_REQUESTED : request-code (email)
    CODE_REQUESTED --> CODE_REQUESTED : request-code again (old code consumed)
    CODE_REQUESTED --> AUTHENTICATED : verify ok
    CODE_REQUESTED --> ANONYMOUS : code expired (10 min)
    CODE_REQUESTED --> ANONYMOUS : 5th wrong attempt consumes code
    AUTHENTICATED --> SIGNED_OUT : logout (session revoked)
    AUTHENTICATED --> EXPIRED : no valid session after 30 days
    SIGNED_OUT --> [*]
    EXPIRED --> [*]
```

| From | Event | Guard | -> To |
|---|---|---|---|
| `ANONYMOUS` | `request_code` | <=3 per email / 15 min, IP rate limit | `CODE_REQUESTED`; older unconsumed codes consumed |
| `CODE_REQUESTED` | `verify` | unexpired, unconsumed, attempts < 5, hash match | `AUTHENTICATED`; code consumed, user upserted, session inserted |
| `CODE_REQUESTED` | `verify_fail` | wrong code | attempts++; at 5 the code is consumed -> `ANONYMOUS` |
| `AUTHENTICATED` | `logout` | - | session `revoked_at` set, cookie cleared |
| `AUTHENTICATED` | `touch` | any authenticated request | sliding `expires_at`, refreshed at most once per day |

Guest secret links are a parallel credential: no session, scope is one
participant row.

---

## 9. Client socket connection

Implementation is Socket.IO client auto-reconnect. On every server signal and on
every reconnect the web app invalidates all TanStack queries. There is no custom
banner or manual retry button.

```mermaid
stateDiagram-v2
    [*] --> DISCONNECTED
    DISCONNECTED --> CONNECTING : connect()
    CONNECTING --> CONNECTED : handshake ok
    CONNECTING --> RECONNECTING : connect_error
    CONNECTED --> RECONNECTING : transport lost
    RECONNECTING --> CONNECTED : reconnected -> invalidate all queries
    RECONNECTING --> RECONNECTING : backoff retry
```

| State | UI | Behavior |
|---|---|---|
| `CONNECTED` | nothing | any listed server event invalidates all queries |
| `RECONNECTING` | relies on the next successful connect event | Socket.IO backoff, no user action |
| `DISCONNECTED` | none | REST continues to work |

REST remains fully functional in every state; live updates are an enhancement,
never a prerequisite.
