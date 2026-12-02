# 04 — Data Model (MySQL 8.0)

All timestamps `DATETIME(3)` in UTC. IDs are ULIDs stored as `CHAR(26)`. Charset `utf8mb4`.
Money in integer cents. Statuses are shared enums from `packages/shared/src/enums.ts`.
The generated migration in `apps/api/drizzle/` is authoritative; the DDL below mirrors it.
`updated_at` is maintained by the API on writes, not by a DB trigger.

## 1. ERD (core tables)

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ participants : "account (nullable)"
    groups ||--o{ participants : "roster"
    groups ||--o{ join_links : "invite links"
    groups ||--o{ exclusions : "constraints"
    groups ||--o{ exclusion_requests : "proposals"
    groups ||--o{ draw_rounds : "draws"
    groups ||--o{ audit_log : "history"
    draw_rounds ||--o{ assignments : "pairs"
    participants ||--o{ assignments : "giver"
    assignments }o--|| participants : "receiver"
    groups ||--o{ email_outbox : "notifications"
    draw_rounds ||--o{ chat_threads : "later: santa<->giftee"
    chat_threads ||--o{ chat_messages : "later"
```

Notes:
- `participants` is the membership join-table; `user_id` is **nullable** (guests have none).
- `email_outbox` is group-scoped for group mails; login codes use `group_id = NULL`
  and an `email` recipient (see 2.5). The FK column is nullable.
- `assignments.receiver` FK is shared by the assignments table itself (drawn as its own edge above).

## 2. DDL

### 2.1 Users & auth

```sql
CREATE TABLE users (
  id                CHAR(26)      NOT NULL PRIMARY KEY,
  email             VARCHAR(255)  NOT NULL,               -- stored lowercase
  email_verified_at DATETIME(3)   NULL,
  display_name      VARCHAR(80)   NOT NULL,
  created_at        DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sessions (
  id            CHAR(26)   NOT NULL PRIMARY KEY,
  user_id       CHAR(26)   NOT NULL,
  token_hash    CHAR(64)   NOT NULL,                      -- hex sha256(cookie token)
  user_agent    VARCHAR(255) NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at    DATETIME(3)  NOT NULL,                    -- sliding 30 days
  revoked_at    DATETIME(3)  NULL,
  UNIQUE KEY uq_sessions_token (token_hash),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE login_codes (
  id          CHAR(26)     NOT NULL PRIMARY KEY,
  email       VARCHAR(255) NOT NULL,
  code_hash   CHAR(64)     NOT NULL,                      -- hex sha256(email + ':' + code)
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at  DATETIME(3)  NOT NULL,                      -- issue + 10 min
  consumed_at DATETIME(3)  NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_login_codes_email (email, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.2 Groups, links, roster

```sql
CREATE TABLE groups (
  id                 CHAR(26)     NOT NULL PRIMARY KEY,
  name               VARCHAR(120) NOT NULL,
  organizer_user_id  CHAR(26)     NOT NULL,
  status             ENUM('OPEN','DRAWN','COMPLETED','ARCHIVED','CANCELLED')
                     NOT NULL DEFAULT 'OPEN',
  currency           CHAR(3)      NOT NULL DEFAULT 'EUR',
  budget_cents       INT UNSIGNED NULL,
  event_date         DATE         NULL,
  settings           JSON         NOT NULL,               -- see 2.7
  current_round_id   CHAR(26)     NULL,                   -- latest COMPLETED round
  created_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_groups_organizer (organizer_user_id),
  KEY idx_groups_status (status),
  CONSTRAINT fk_groups_organizer FOREIGN KEY (organizer_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE join_links (
  id                        CHAR(26)   NOT NULL PRIMARY KEY,
  group_id                  CHAR(26)   NOT NULL,
  token_lookup_hash         CHAR(64) NOT NULL,            -- hex sha256(raw token)
  token_ciphertext          TEXT     NOT NULL,            -- AES-256-GCM(raw token)
  status                    ENUM('ACTIVE','PAUSED','REVOKED','EXPIRED','EXHAUSTED')
                            NOT NULL DEFAULT 'ACTIVE',
  max_uses                  INT UNSIGNED NULL,
  uses                      INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at                DATETIME(3) NULL,
  created_by_participant_id CHAR(26)   NOT NULL,
  created_at                DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  revoked_at                DATETIME(3) NULL,
  UNIQUE KEY uq_join_lookup (token_lookup_hash),
  KEY idx_join_group (group_id, status),
  CONSTRAINT fk_join_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE participants (
  id                    CHAR(26)     NOT NULL PRIMARY KEY,
  group_id              CHAR(26)     NOT NULL,
  user_id               CHAR(26)     NULL,                -- NULL = guest (secret-link only)
  role                  ENUM('ORGANIZER','MEMBER') NOT NULL DEFAULT 'MEMBER',
  status                ENUM('INVITED','ACTIVE','DECLINED')
                        NOT NULL DEFAULT 'INVITED',      -- DECLINED reserved, not exposed yet
  display_name          VARCHAR(80)  NOT NULL,
  email                 VARCHAR(255) NULL,                -- optional; lowercase
  access_lookup_hash    CHAR(64)     NULL,                -- hex sha256(personal token)
  access_ciphertext     TEXT         NULL,                -- AES-256-GCM(personal token)
  access_rotated_at     DATETIME(3)  NULL,
  wishlist_text         TEXT         NULL,
  wishlist_links        JSON         NULL,                -- [{label,url}] max 10
  joined_at             DATETIME(3)  NULL,
  created_at            DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at            DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_participant_user (group_id, user_id),     -- one membership per user/group
  UNIQUE KEY uq_participant_access (access_lookup_hash),
  KEY idx_participants_group_status (group_id, status),
  KEY idx_participants_email (email),
  CONSTRAINT fk_participants_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
  CONSTRAINT fk_participants_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

> MySQL treats `NULL` as distinct in unique indexes, so many guests per group are fine.

### 2.3 Constraints

```sql
CREATE TABLE exclusions (
  id                        CHAR(26) NOT NULL PRIMARY KEY,
  group_id                  CHAR(26) NOT NULL,
  participant_low_id        CHAR(26) NOT NULL,
  participant_high_id       CHAR(26) NOT NULL,
  created_by_participant_id CHAR(26) NULL,
  created_at                DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_exclusion_pair (group_id, participant_low_id, participant_high_id),
  KEY idx_exclusions_group (group_id),
  CONSTRAINT fk_excl_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE exclusion_requests (
  id                          CHAR(26) NOT NULL PRIMARY KEY,
  group_id                    CHAR(26) NOT NULL,
  requester_participant_id    CHAR(26) NOT NULL,
  target_participant_id       CHAR(26) NOT NULL,
  reason                      VARCHAR(300) NULL,
  status                      ENUM('PENDING','APPROVED','REJECTED','WITHDRAWN')
                              NOT NULL DEFAULT 'PENDING',
  decided_by_participant_id   CHAR(26) NULL,
  decided_at                  DATETIME(3) NULL,
  created_at                  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_exreq_group_status (group_id, status),
  CONSTRAINT fk_exreq_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.4 Draw & assignments

```sql
CREATE TABLE draw_rounds (
  id                        CHAR(26) NOT NULL PRIMARY KEY,
  group_id                  CHAR(26) NOT NULL,
  round_no                  INT UNSIGNED NOT NULL,
  status                    ENUM('RUNNING','COMPLETED','FAILED','SUPERSEDED') NOT NULL,
  algorithm                 VARCHAR(40) NOT NULL DEFAULT 'feasible-random-v1',
  stats                     JSON NULL,                    -- counts, durationMs, attempts, seed
  failure_reason            ENUM('IMPOSSIBLE_CONSTRAINTS','TOO_FEW_PARTICIPANTS','INTERNAL_ERROR') NULL,
  failure_detail            JSON NULL,                    -- Hall violators, per-giver allowed counts
  created_by_participant_id CHAR(26) NOT NULL,
  started_at                DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at               DATETIME(3) NULL,
  UNIQUE KEY uq_round_no (group_id, round_no),
  KEY idx_rounds_group (group_id, status),
  CONSTRAINT fk_rounds_group FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE assignments (
  id                     CHAR(26)   NOT NULL PRIMARY KEY,
  draw_round_id          CHAR(26)   NOT NULL,
  giver_participant_id   CHAR(26)   NOT NULL,
  receiver_participant_id CHAR(26)  NOT NULL,
  revealed_at            DATETIME(3) NULL,
  gift_ready_at          DATETIME(3) NULL,                -- Later: progress tracking
  created_at             DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_assign_giver    (draw_round_id, giver_participant_id),
  UNIQUE KEY uq_assign_receiver (draw_round_id, receiver_participant_id),
  KEY idx_assign_round (draw_round_id),
  CONSTRAINT fk_assign_round    FOREIGN KEY (draw_round_id) REFERENCES draw_rounds(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.5 Outbox & audit

```sql
CREATE TABLE email_outbox (
  id               CHAR(26)     NOT NULL PRIMARY KEY,
  group_id         CHAR(26)     NULL,                     -- NULL for login codes
  recipient_email  VARCHAR(255) NOT NULL,
  template         VARCHAR(40)  NOT NULL,                 -- LOGIN_CODE, GROUP_INVITE, DRAW_DONE, DRAW_RESET
  payload          JSON         NOT NULL,                 -- template variables, never secrets
  status           ENUM('QUEUED','SENDING','SENT','FAILED','CANCELLED')
                   NOT NULL DEFAULT 'QUEUED',
  attempts         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at  DATETIME(3)  NULL,
  sent_at          DATETIME(3)  NULL,
  last_error       VARCHAR(500) NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_outbox_status (status, next_attempt_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE audit_log (
  id                     CHAR(26)    NOT NULL PRIMARY KEY,
  group_id               CHAR(26)    NULL,
  actor_kind             ENUM('USER','SECRET_LINK','SYSTEM') NOT NULL,
  actor_participant_id   CHAR(26)    NULL,
  action                 VARCHAR(60) NOT NULL,            -- 'group.created', 'draw.completed', …
  target_type            VARCHAR(30) NULL,
  target_id              CHAR(26)    NULL,
  meta                   JSON        NULL,
  created_at             DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_audit_group (group_id, created_at),
  KEY idx_audit_action (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.6 Chat (Later — tables reserved, not migrated until the feature ships)

```sql
CREATE TABLE chat_threads (
  id                    CHAR(26) NOT NULL PRIMARY KEY,
  draw_round_id         CHAR(26) NOT NULL,
  santa_participant_id  CHAR(26) NOT NULL,
  giftee_participant_id CHAR(26) NOT NULL,
  created_at            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_thread_santa  (draw_round_id, santa_participant_id),
  UNIQUE KEY uq_thread_giftee (draw_round_id, giftee_participant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE chat_messages (
  id                      CHAR(26) NOT NULL PRIMARY KEY,
  thread_id               CHAR(26) NOT NULL,
  sender_participant_id   CHAR(26) NOT NULL,
  body                    TEXT NOT NULL,
  created_at              DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at                 DATETIME(3) NULL,
  hidden_by_organizer_at  DATETIME(3) NULL,
  KEY idx_chat_thread (thread_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.7 Group settings JSON

```jsonc
{
  "excludePreviousRound": false,       // avoid last season's pair when participant sets overlap
  "wishlistVisibility": "SANTA",       // SANTA | GROUP
  "memberExclusionRequests": true,     // members may propose exclusions
  "allowPairExchange": false,          // n=2 groups: allow A↔B mutual gifting
  "schrottwichteln": false             // copy preset (Later: rules banner)
}
```

Validated by `settingsSchema` in `packages/shared/src/contract/groups.ts`; unknown keys rejected.

## 3. Invariants

| # | Invariant | Enforced by |
|---|---|---|
| 1 | Exactly one `ORGANIZER` participant per group | service check + audit (no partial unique in MySQL) |
| 2 | Exclusions stored once, canonical `low < high` (symmetric) | app canonicalization + UNIQUE + CHECK |
| 3 | Assignments form a bijection per round (each giver/receiver exactly once) | UNIQUE keys + engine |
| 4 | `giver <> receiver` | CHECK + engine |
| 5 | Group has ≤1 non-superseded round; `current_round_id` points to the latest COMPLETED round | draw service transaction |
| 6 | Membership frozen after draw: no add/remove/decline while `DRAWN` | service guards |
| 7 | Reveal is one-way: `revealed_at` set once, never cleared | service (sets only if NULL) |
| 8 | Secrets: lookup by SHA-256 hash; display via AES-GCM ciphertext; key outside DB | `secure-tokens.ts` |
| 9 | Sessions and login codes are revocable/consumable | `revoked_at`, `consumed_at` |
| 10 | All status transitions pass the state machines in doc 06 | `*.service.ts` guards |

## 4. Indexing rationale

- `participants (group_id, status)` — roster and draw input reads.
- `participants (email)` — auto-link invited rows on login.
- `assignments` composite uniques — bijection; giver lookup by round.
- `exclusions (group_id)` — draw input; pair unique prevents duplicates.
- `email_outbox (status, next_attempt_at)` — worker polling.
- `audit_log (group_id, created_at)` — organizer activity view.
- No index on `access_lookup_hash` beyond UNIQUE — direct token lookups only.
