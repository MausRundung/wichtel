# 09 — Screens & UX

German-first UI, mobile-first (most people arrive from WhatsApp on a phone).
Short copy, one primary action per screen, compact rows, color on status/data — not on chrome.

---

## 1. Route map

| Route | Access | Screen |
|---|---|---|
| `/` | public | Landing |
| `/login` | public | Login (email → code); supports `?claim=token&next=/s/...` |
| `/j/:code` | public | Join via group link |
| `/s/:token` | guest link | Secret shell (Person / Wunschzettel) |
| `/dashboard` | session | My groups |
| `/groups/new` | session | Create group |
| `/g/:gid` | member+ | Group home (role-aware) |
| `/g/:gid/participants` | organizer | Roster & invites |
| `/g/:gid/exclusions` | organizer (requests: member) | Exclusion constraints |
| `/g/:gid/draw` | organizer | Draw room |
| `/g/:gid/reveal` | member+guest | Gift-box reveal |
| `/g/:gid/wishlist` | member+ | My wishlist editor |
| `/g/:gid/settings` | organizer | Settings sheet (route-based so it deep-links) |
| `*` | — | 404 with "Zur Startseite" |

Guards: `RequireSession` (redirect `/login?next=`), `RequireGroupMember`, `RequireOrganizer`
(redirect to `/g/:gid` + toast "Nur für die Organisation"), guest shell never shows app chrome.

## 2. Screens

### 2.1 Landing `/`
- Headline: **"Wichteln, ohne Zettelwirtschaft."**
- Sub: *"Gruppe anlegen, Link teilen, auslosen. Jeder sieht nur seine Person."*
- CTAs: primary **Gruppe erstellen**, secondary **Ich habe einen Link** (paste field → `/j/...` or `/s/...`).
- Three short bullets: *Keine Passwörter · Keine Ausreden · Kein Verraten.*
- No feature grid, no pricing, no footer bloat. One viewport on mobile.

### 2.2 Login `/login`
- Step 1: single email field + **Code senden**.
- Step 2: 6-box OTP input, auto-submit on 6 digits, resend timer ("Erneut senden in 24 s").
- Errors: *"Code stimmt nicht mehr. Neuen Code anfordern?"*
- Context banners: "Du willst deinen Link mit Konto sichern?" (claim flow), "Weiter zu deiner Gruppe".
- shadcn: `Card`, `Input`, `InputOTP`, `Button`, `Alert`.

### 2.3 Join `/j/:code`
- Shows group name + member count + status pill before any input ("12 Personen wichteln schon").
- Field: name (required), email (optional, helper: *"Nur für Erinnerungen. Kannst du leer lassen."*).
- Primary **Beitreten**; success → `/s/:token` (guests) or group page (accounts).
- States: invalid link ("Einladung abgelaufen"), group locked ("Die Auslosung läuft schon"), already member (deep-link to group).

### 2.4 Dashboard `/dashboard`
- Sections by state: **Läuft gerade** (`OPEN`), **Ausgelost** (`DRAWN`), **Abgeschlossen**.
- Card per group: name, status badge, meta line (N Personen · 20 € · 24.12.), one contextual CTA:
  - OPEN + organizer → **Weiter einrichten** · OPEN + member → **Wunschzettel**
  - DRAWN + not revealed → **Aufdecken** · DRAWN + revealed → **Wunschzettel**
- Empty state: "Noch keine Gruppe. Erstelle deine erste — dauert eine Minute." + CTA.
- Compact list rows, no images; avatar initials only.

### 2.5 Group home `/g/:gid`
Role-aware single column:

**Organizer, OPEN** — 3-step checklist card (Einladen → Ausschließen → Auslosen), only the
current step expanded; share-link card with **Link kopieren** + WhatsApp share; roster preview
(compact, "+ N weitere"); pending exclusion requests count.

**Organizer, DRAWN** — status card "Ausgelost" with progress *"8 von 11 haben aufgedeckt"*,
mail summary ("7 E-Mails raus"), **Gästelinks** card (copy all), danger zone (reset draw,
cancel).

**Member, OPEN** — "Du bist dabei" card + wishlist CTA + roster (names only).

**Member, DRAWN** — one big reveal card: *"Deine Person wartet."* → `/g/:gid/reveal`.

**Any, COMPLETED/ARCHIVED** — read-only banner, no actions.

### 2.6 Roster `/g/:gid/participants` (organizer)
- Compact rows: avatar, name, status chip (`Eingeladen`, `Dabei`, `Abgelehnt`), email (organizer only), overflow menu (rename, re-invite, remove, rotate link).
- **Person hinzufügen** dialog: name + email optional. Helper: *"Ohne E-Mail bekommt die Person einen persönlichen Link von dir."*
- Guest links section: name → **Kopieren**; **Alle Links kopieren** (plain text list).
- Remove is blocked once drawn — disabled with tooltip *"Erst Auslosung zurücksetzen."*

### 2.7 Exclusions `/g/:gid/exclusions` (organizer)
- List by person with chips for blocked people; **Ausschließung hinzufügen** dialog (two searchable selects, prevents self/dupes).
- Requests inbox (if enabled): requester → target, reason, **Annehmen / Ablehnen**.
- Footer hint links to `/g/:gid/draw` with validation: *"Zu viele Ausschließungen? Vor dem Auslosen prüfen."*

### 2.8 Draw room `/g/:gid/draw` (organizer)
- Checklist auto-validates (debounced `POST /draw/validate` on open and after edits):
  - ✓ mindestens 3 Personen dabei · ✓ Namen final · ✓ Ausschließungen geprüft
- Validation panel: green state → *"12 Personen, 2 Ausschließungen — Auslosung möglich."*
  Red state → problems as short cards with actionable text (which people, what to change) + link to exclusions/participants.
- Primary **Auslosen** → confirm dialog: participant count, "Danach sind Namen und Ausschließungen fix.", note *"Niemand — auch du nicht — sieht die Paare."*
- Running: modal with 3-step progress (Prüfen → Losen → Benachrichtigen), spinner, no cancel.
- Result: summary card (people, mails queued, guest links needed), **Gästelinks kopieren**, **Weiter zur Gruppe**.
- After draw: reset card with typed confirm `RESET` + warning when reveals exist.
- shadcn: `AlertDialog`, `Progress`, `Skeleton`.

### 2.9 Reveal `/g/:gid/reveal`
- First visit: centered gift box; text *"Bereit?"*; button **Aufdecken**.
- Interaction: box shakes (300 ms) → lid opens (500 ms) → `MatchCard` slides up; light confetti 1.2 s
  (`prefers-reduced-motion` → simple fade, no confetti).
- `MatchCard`: avatar + name, budget/date meta, wishlist preview (if santa allowed), button
  **Wunschzettel ansehen** (opens receiver wishlist).
- Returning visit: straight to `MatchCard` (server knows `revealed_at`).
- Guest shell shows the same component without app chrome.
- a11y: `aria-live` announces "Deine Person ist …"; button focus retained.

### 2.10 Wishlist `/g/:gid/wishlist`
- Textarea (placeholder *"Größe, Farben, No-Gos …"*) + up to 10 link rows (label + URL).
- Autosave on blur with "Gespeichert" toast; explicit **Speichern** on mobile keyboard close.
- Visibility hint: *"Sieht nur deine Wichtelperson."* (or "Sieht die ganze Gruppe." per setting).
- Read-only when group is COMPLETED/ARCHIVED.

### 2.11 Settings `/g/:gid/settings` (organizer)
- Name, budget (€ input → cents), event date, toggles: `wishlistVisibility`, `memberExclusionRequests`,
  `excludePreviousRound`, `allowPairExchange`.
- Danger: **Gruppe abbrechen** (typed confirm), archive when completed.
- shadcn `Sheet` on mobile, `Dialog` on desktop.

### 2.12 Secret shell `/s/:token`
- Compact header: group name + status; no nav, no dashboard links.
- Tabs: **Deine Person** (reveal/MatchCard) · **Wunschzettel** (own editor).
- Bottom banner: *"Nächstes Jahr ohne Link? Konto anlegen"* → `/login?claim=token`.
- Invalid/rotated token: friendly page *"Dieser Link ist nicht mehr gültig. Frag die Person, die ihn dir geschickt hat."*

## 3. State handling (all screens)

| State | Pattern |
|---|---|
| Loading | `Skeleton` rows matching final layout; no spinners on full pages |
| Empty | one line + one CTA (`EmptyState`) |
| Error | toast (`sonner`) with retry; form errors inline under fields |
| Offline socket | thin top banner, auto-reconnect; REST keeps working |
| 409 state errors | toast with the current state ("Die Auslosung ist schon passiert.") + refresh |
| 404 group | "Gruppe nicht gefunden" + back to dashboard |

## 4. Design system mapping

| Need | shadcn component |
|---|---|
| Status | `Badge` (OPEN neutral, DRAWN primary, COMPLETED muted, CANCELLED destructive-subtle) |
| Confirmations | `AlertDialog` (destructive), `Dialog` (forms), `Sheet` (mobile settings) |
| Lists | plain rows, `Separator`, `Avatar` initials |
| Draw progress | `Progress` + step labels |
| Copy/share | `Button variant=secondary` + `CopyButton`; WhatsApp via `https://wa.me/?text=` |
| Toasts | `sonner` |
| Forms | `Input`, `Textarea`, `Select`, `Switch`, `Checkbox`, react-hook-form |
| OTP | `InputOTP` |

Layout rules: 16 px symmetric gutters; content full-bleed horizontally with shell top padding
kept; primary CTA in the header row (not a separate bar); no page titles that repeat the
breadcrumb; stacked mobile layout 480–800 px without horizontal scroll; tap targets ≥ 44 px.

## 5. Microcopy (short, German)

| Context | Copy |
|---|---|
| Create group CTA | Gruppe erstellen |
| Onboarding step 1 | Leute einladen |
| Onboarding step 2 | Ausschließen, wer sich nicht ziehen darf |
| Onboarding step 3 | Auslosen |
| Draw CTA | Auslosen |
| Draw confirm | Danach sind Namen fix. Niemand sieht die Paare. |
| Draw success | Ausgelost. 7 E-Mails sind unterwegs. |
| Reveal CTA | Aufdecken |
| Reveal result | Deine Person: {Name} |
| Guest link card | Persönlicher Link |
| Wishlist hint | Sieht nur deine Wichtelperson. |
| Reset warning | Aufgedeckt bleibt aufgedeckt. Wirklich neu losen? |
| Expired link | Einladung abgelaufen |

Copy rules: one sentence max per element; no exclamation marks in system messages; amounts as
`20 €`; dates as `24.12.` when the year is current.

## 6. Motion

- Reveal: shake 300 ms → lid 500 ms → card 250 ms ease-out; confetti ≤ 1.2 s, one burst.
- Status changes: 150 ms color cross-fade on badges; no layout jumps (fixed row heights).
- Respect `prefers-reduced-motion`: opacity fades only.
- Socket-driven updates: never animate reordering of lists mid-drag; subtle 1 s highlight on changed rows.
