# 08 — Draw Engine

Module: `apps/api/src/modules/draw/engine.ts` (+ `explain.ts`).
Pure functions, no DB access — the service feeds it plain data, which makes it fully testable.

---

## 1. Problem definition

Given `n` active participants `V` and a directed allowed relation `A ⊆ V×V`:

> Find a **permutation** (derangement) `π: V → V` with `(v, π(v)) ∈ A` for all `v`.

This is a Secret-Santa draw: everyone gives exactly once, receives exactly once, nobody gives
to themselves, and no forbidden pair occurs.

`A` is built from:

| Constraint | Rule |
|---|---|
| Self | always forbidden: `(g,g) ∉ A` |
| Exclusion | organizer/member-approved pairs, symmetric: `(x,y),(y,x) ∉ A` |
| Previous round | if `settings.excludePreviousRound`: last round's pairs ∉ `A` |
| Membership | only participants with `status = ACTIVE` |
| Pair exchange | if `n = 2`, a solution exists only if `settings.allowPairExchange` (mutual A↔B); otherwise error |

Minimum sizes: `n ≥ 3`, or `n = 2` with pair exchange enabled, else `DRAW_TOO_FEW`.

## 2. Feasibility = perfect matching

Existence of `π` ⟺ the bipartite graph `G = (Givers, Receivers, A)` has a **perfect matching**.

- Check with **Hopcroft–Karp** (`O(E·√V)`); trivial for family sizes.
- `matchable == n` → feasible.
- Otherwise infeasible. To *explain* it, use Hall's theorem: some set `S ⊆ Givers` has
  `|N(S)| < |S|`.

### Computing the violating set (explanation)
1. Run maximum matching.
2. From unmatched givers, walk alternating paths (unmatched edge → matched edge → …).
3. `S` = givers reachable that way; `N(S)` = their neighbours.
4. Report `S` with per-giver allowed counts and a human sentence.

This turns "Auslosung nicht möglich" into actionable advice: *which* people and *why*.

## 3. Generation algorithm (`feasible-random-v1`)

**Goal:** a valid, unpredictable assignment, fast for `n ≤ ~200`.

```ts
type Input = {
  participants: { id: string }[];
  blocked: Set<string>;            // "lowId>highId" canonical pairs
  exclusionCounts: Record<string, number>; // for explanation only
};

function solve(input: Input): SolveResult {
  const givers = input.participants.map(p => p.id);
  const allowed = buildAllowedMatrix(givers, input.blocked); // adjacency lists

  if (maxMatchingSize(allowed) < givers.length) {
    return { ok: false, reason: 'IMPOSSIBLE_CONSTRAINTS',
             problems: explainViolators(allowed) };
  }

  // Fast path: a handful of random shuffles usually works for sparse constraints.
  for (let attempt = 0; attempt < 200; attempt++) {
    if (const greedy = tryRandomAssignment(allowed)) return ok(const greedy);
  }

  // Guaranteed path: feasibility-preserving random construction.
  return ok(constructWithFeasibilityOracle(allowed));
}
```

### Feasibility-preserving construction

```
remainingGivers = shuffled(givers)
assignment = {}
while remainingGivers not empty:
    g = pick giver with fewest remaining candidates (random tie-break)   // MRV
    for r in shuffled(allowed[g] \ usedReceivers):
        if remainingGraphHasPerfectMatching(remainingGivers \ {g},
                                            usedReceivers ∪ {r}):
            assignment[g] = r; usedReceivers.add(r); break
    if no candidate committed:
        restart from scratch with new randomness (max 50 restarts)
```

Each committed edge keeps the remainder feasible, so it always completes (given the initial
feasibility check). Worst case `O(n² · E√V)` — milliseconds at family scale.

**Randomness:** shuffled candidate order + random MRV tie-break. `crypto.randomInt` for
shuffles; the RNG seed and attempt count are stored in `rounds.stats` for debugging only —
the seed is *not* the privacy boundary (DB access is).

**Fairness note:** the result is uniformly *valid*, not uniformly distributed over all
permutations. That is fine for a family draw; a uniformity pass (re-roll k solutions, pick the
most entropic) can be added as an optimization without schema changes.

## 4. Validation result shape

```ts
type ValidationResult = {
  ok: boolean;
  counts: { participants: number; exclusions: number; previousPairs: number };
  problems: Problem[];   // empty when ok
  warnings: Warning[];
};

type Problem =
  | { code: 'TOO_FEW_PARTICIPANTS'; message: string }
  | { code: 'ISOLATED_GIVER'; participantIds: string[]; message: string }
  | { code: 'HALL_VIOLATION'; participantIds: string[];
      allowedCounts: Record<string, number>; message: string };

type Warning =
  | { code: 'TWO_PERSON_EXCHANGE'; message: string }
  | { code: 'MANY_CONSTRAINTS'; message: string };  // > 40% of n(n-1)/2
```

`ISOLATED_GIVER`: a giver with zero allowed receivers — special case of Hall, friendlier message
("X kann niemanden ziehen — alle Möglichkeiten sind ausgeschlossen").

German copy lives in `explain.ts` (`copy.ts`), not in the engine.

## 5. Edge cases

| Case | Behavior |
|---|---|
| `n = 0` | 422 `DRAW_TOO_FEW` |
| `n = 1` | 422 `DRAW_TOO_FEW` ("Mindestens 3 Personen") |
| `n = 2`, pair exchange off | 422 `DRAW_TOO_FEW` with hint to enable the setting |
| `n = 2`, pair exchange on | A↔B allowed; warning shown in validation |
| Duplicate exclusion pairs (either direction) | deduped by canonical key |
| Exclusion references removed participant | filtered out at service load; warning if it reduced constraints |
| Previous-round pairs where a participant is new | new participants unaffected; only pairs with both still present apply |
| All receivers blocked for one giver | `ISOLATED_GIVER` |
| Constraints make n≥3 unsolvable (e.g. Hall set) | `HALL_VIOLATION` with actionable ids |
| Engine internal error | error to caller, transaction rolled back, nothing persisted |
| Reset + re-draw | new round; previous round kept `SUPERSEDED`; history rule reads the latest completed round |

### Worked example (Hall violation)
4 participants: Anna, Ben, Clara, Dino. Exclusions: Anna↔Ben, Anna↔Clara, Anna↔Dino,
Ben↔Clara. Allowed: Anna → ∅ (violation, isolated), Ben → Dino, Clara → Dino, Dino → Ben/Clara.
Report: `ISOLATED_GIVER [Anna]` plus `HALL_VIOLATION [Anna, Ben, Clara]` with counts
`{Anna:0, Ben:1, Clara:1}` — one receiver for three givers.

## 6. Persistence contract (service side)

The engine returns only `Map<giverId, receiverId>`; the service writes inside the draw
transaction (doc 05 F10):

1. `INSERT draw_rounds` with `status = COMPLETED`, `stats = {n, exclusions, previousPairs, attempts, durationMs}`.
2. `INSERT assignments` (bulk).
3. `UPDATE groups → DRAWN, current_round_id`, revoke join links, cancel queued draw mails.
4. Commit, then enqueue `DRAW_DONE` mails, emit `draw.completed` and write the audit entry.

A failed solve rolls back before step 1, so no round or audit row exists.

Nothing about pairs is logged, mailed or emitted — only counts.

## 7. Tests

**Property tests (fast-check)** — for random feasible inputs (`n ∈ [3, 25]`, random symmetric exclusions, random previous pairs):
- output is a permutation: every giver assigned exactly once, every receiver exactly once;
- no self-assignment;
- no blocked pair (both directions);
- engine feasibility verdict equals brute-force feasibility for `n ≤ 7`;
- validation returns `ok=false` with ≥1 problem for all brute-force-infeasible cases.

**Unit tests**
- `n=2` pair exchange on/off;
- isolated giver explanation ids;
- Hall example from §5;
- previous-round exclusion corner: 3-cycle reversed remains solvable;
- engine restarts and still returns within attempt budget (monkey-patched RNG).

**Integration (service)**
- concurrent draw requests → exactly one `COMPLETED` round, one 409;
- impossible draw → no round rows, group stays `OPEN`, audit `draw.failed`;
- reset guarded by reveals unless `force`;
- reveal after draw returns only the caller's receiver.
