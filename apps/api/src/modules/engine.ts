import type { DrawProblem, DrawValidation, DrawWarning } from '@wichteln/shared';
import { shuffle } from '../lib/tokens';

export type DrawInput = {
  participantIds: string[];
  exclusionPairs: Array<[string, string]>;
  allowPairExchange: boolean;
  names?: Record<string, string>;
  unclaimed?: Array<{ id: string; displayName: string }>;
};

export type SolveResult =
  | { ok: true; mapping: Map<string, string>; stats: { attempts: number } }
  | { ok: false; validation: DrawValidation };

function buildBlocked(input: DrawInput): Set<string> {
  const blocked = new Set<string>();
  for (const [giver, receiver] of input.exclusionPairs) {
    if (giver && receiver && giver !== receiver) blocked.add(`${giver}|${receiver}`);
  }
  return blocked;
}

function buildAdjacency(ids: string[], blocked: Set<string>): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const giver of ids) {
    adjacency.set(
      giver,
      ids.filter((receiver) => receiver !== giver && !blocked.has(`${giver}|${receiver}`)),
    );
  }
  return adjacency;
}

function nameOf(input: DrawInput, id: string): string {
  return input.names?.[id] ?? id;
}

function joinNames(input: DrawInput, ids: string[]): string {
  return ids.map((id) => nameOf(input, id)).join(', ');
}

function hasTwoCycle(mapping: Map<string, string>): boolean {
  for (const [giver, receiver] of mapping) {
    if (mapping.get(receiver) === giver) return true;
  }
  return false;
}

function maxMatching(
  adjacency: Map<string, string[]>,
  givers: string[],
  receivers: Set<string>,
  matchR: Map<string, string>,
): number {
  const tryAssign = (giver: string, visited: Set<string>): boolean => {
    for (const receiver of adjacency.get(giver) ?? []) {
      if (!receivers.has(receiver) || visited.has(receiver)) continue;
      visited.add(receiver);
      const current = matchR.get(receiver);
      if (!current || tryAssign(current, visited)) {
        matchR.set(receiver, giver);
        return true;
      }
    }
    return false;
  };

  let size = 0;
  for (const giver of givers) {
    if (tryAssign(giver, new Set())) size += 1;
  }
  return size;
}

function hallViolators(
  adjacency: Map<string, string[]>,
  givers: string[],
  matchR: Map<string, string>,
): string[] {
  const matchedGivers = new Set(matchR.values());
  const unmatched = givers.filter((giver) => !matchedGivers.has(giver));
  const seenGivers = new Set(unmatched);
  const seenReceivers = new Set<string>();
  const queue = [...unmatched];

  while (queue.length > 0) {
    const giver = queue.pop()!;
    for (const receiver of adjacency.get(giver) ?? []) {
      if (seenReceivers.has(receiver)) continue;
      seenReceivers.add(receiver);
      const matchedGiver = matchR.get(receiver);
      if (matchedGiver && !seenGivers.has(matchedGiver)) {
        seenGivers.add(matchedGiver);
        queue.push(matchedGiver);
      }
    }
  }
  return [...seenGivers];
}

export function validateDraw(input: DrawInput): DrawValidation {
  const ids = [...new Set(input.participantIds)];
  const counts = {
    participants: ids.length,
    exclusions: input.exclusionPairs.length,
  };
  const unclaimed = input.unclaimed ?? [];
  const problems: DrawProblem[] = [];
  const warnings: DrawWarning[] = [];

  if (ids.length < 3) {
    problems.push({
      code: 'TOO_FEW_PARTICIPANTS',
      message: 'Mindestens 3 Personen sind nötig.',
    });
    return { ok: false, counts, unclaimed, problems, warnings };
  }

  if (unclaimed.length > 0) {
    problems.push({
      code: 'UNCLAIMED_PARTICIPANTS',
      participantIds: unclaimed.map((person) => person.id),
      message: `Noch nicht verknüpft: ${unclaimed.map((person) => person.displayName).join(', ')}.`,
    });
    return { ok: false, counts, unclaimed, problems, warnings };
  }

  const blocked = buildBlocked(input);
  const adjacency = buildAdjacency(ids, blocked);

  const isolated = ids.filter((id) => (adjacency.get(id)?.length ?? 0) === 0);
  if (isolated.length > 0) {
    problems.push({
      code: 'ISOLATED_GIVER',
      participantIds: isolated,
      message: `Für ${joinNames(input, isolated)} bleibt niemand übrig. Entferne eine Ausschließung oder lade jemanden ein.`,
    });
    return { ok: false, counts, unclaimed, problems, warnings };
  }

  const matchR = new Map<string, string>();
  const size = maxMatching(adjacency, ids, new Set(ids), matchR);
  if (size < ids.length) {
    const violators = hallViolators(adjacency, ids, matchR);
    const allowedCounts: Record<string, number> = {};
    const needed = new Set<string>();
    for (const violator of violators) {
      allowedCounts[violator] = adjacency.get(violator)?.length ?? 0;
      for (const receiver of adjacency.get(violator) ?? []) needed.add(receiver);
    }
    problems.push({
      code: 'HALL_VIOLATION',
      participantIds: violators,
      allowedCounts,
      message: `Für ${violators.length} Personen bleiben nur ${needed.size} mögliche Personen übrig (${joinNames(input, violators)}). Entferne eine Ausschließung oder lade jemanden ein.`,
    });
    return { ok: false, counts, unclaimed, problems, warnings };
  }

  const totalPairs = ids.length * (ids.length - 1);
  if (input.exclusionPairs.length > totalPairs * 0.4) {
    warnings.push({
      code: 'MANY_CONSTRAINTS',
      message: 'Viele Ausschließungen. Prüfe, ob alle wirklich nötig sind.',
    });
  }

  return { ok: true, counts, unclaimed, problems, warnings };
}

function tryRandomAssignment(
  adjacency: Map<string, string[]>,
  ids: string[],
): Map<string, string> | null {
  const assignment = new Map<string, string>();
  const used = new Set<string>();
  for (const giver of shuffle(ids)) {
    const options = shuffle((adjacency.get(giver) ?? []).filter((r) => !used.has(r)));
    if (options.length === 0) return null;
    assignment.set(giver, options[0]!);
    used.add(options[0]!);
  }
  return assignment;
}

function hasPerfectMatching(
  adjacency: Map<string, string[]>,
  givers: string[],
  usedReceivers: Set<string>,
  universe: string[],
): boolean {
  if (givers.length === 0) return true;
  for (const giver of givers) {
    if ((adjacency.get(giver) ?? []).every((receiver) => usedReceivers.has(receiver))) {
      return false;
    }
  }
  const available = new Set(universe.filter((receiver) => !usedReceivers.has(receiver)));
  const matchR = new Map<string, string>();
  return maxMatching(adjacency, givers, available, matchR) === givers.length;
}

function constructWithOracle(
  adjacency: Map<string, string[]>,
  ids: string[],
): Map<string, string> | null {
  const assignment = new Map<string, string>();
  const used = new Set<string>();
  const remaining = new Set(ids);

  while (remaining.size > 0) {
    let best: string | null = null;
    let bestOptions: string[] = [];
    for (const giver of remaining) {
      const options = (adjacency.get(giver) ?? []).filter((receiver) => !used.has(receiver));
      if (options.length === 0) return null;
      if (!best || options.length < bestOptions.length) {
        best = giver;
        bestOptions = options;
      }
    }
    if (!best) return null;

    let committed = false;
    for (const receiver of shuffle(bestOptions)) {
      used.add(receiver);
      remaining.delete(best);
      if (hasPerfectMatching(adjacency, [...remaining], used, ids)) {
        assignment.set(best, receiver);
        committed = true;
        break;
      }
      used.delete(receiver);
      remaining.add(best);
    }
    if (!committed) return null;
  }
  return assignment;
}

export function solveDraw(input: DrawInput): SolveResult {
  const validation = validateDraw(input);
  if (!validation.ok) return { ok: false, validation };

  const ids = [...new Set(input.participantIds)];
  const blocked = buildBlocked(input);
  const adjacency = buildAdjacency(ids, blocked);
  let attempts = 0;
  const pairRule = (mapping: Map<string, string>) =>
    input.allowPairExchange || !hasTwoCycle(mapping);

  for (let attempt = 0; attempt < 200; attempt += 1) {
    attempts += 1;
    const assignment = tryRandomAssignment(adjacency, ids);
    if (assignment && pairRule(assignment)) {
      return { ok: true, mapping: assignment, stats: { attempts } };
    }
  }

  for (let restart = 0; restart < 50; restart += 1) {
    attempts += 1;
    const assignment = constructWithOracle(adjacency, ids);
    if (assignment && pairRule(assignment)) {
      return { ok: true, mapping: assignment, stats: { attempts } };
    }
  }

  return {
    ok: false,
    validation: {
      ...validation,
      ok: false,
      problems: [
        {
          code: 'HALL_VIOLATION',
          participantIds: ids,
          allowedCounts: Object.fromEntries(ids.map((id) => [id, adjacency.get(id)?.length ?? 0])),
          message: 'Die Auslosung konnte nicht gelöst werden. Bitte Ausschließungen prüfen.',
        },
      ],
    },
  };
}
