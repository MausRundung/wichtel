import { describe, expect, it } from 'vitest';
import { solveDraw, validateDraw, type DrawInput } from './engine';

function makeInput(n: number, extra?: Partial<DrawInput>): DrawInput {
  const participantIds = Array.from({ length: n }, (_, i) => `P${String(i).padStart(2, '0')}`);
  return {
    participantIds,
    exclusionPairs: [],
    allowPairExchange: true,
    ...extra,
  };
}

function blockedSet(input: DrawInput): Set<string> {
  const blocked = new Set<string>();
  for (const [giver, receiver] of input.exclusionPairs) {
    blocked.add(`${giver}|${receiver}`);
  }
  return blocked;
}

function expectValidAssignment(input: DrawInput, mapping: Map<string, string>) {
  expect(mapping.size).toBe(input.participantIds.length);
  expect(new Set(mapping.values()).size).toBe(input.participantIds.length);
  const blocked = blockedSet(input);
  for (const [giver, receiver] of mapping) {
    expect(giver).not.toBe(receiver);
    expect(blocked.has(`${giver}|${receiver}`)).toBe(false);
    if (!input.allowPairExchange) {
      expect(mapping.get(receiver)).not.toBe(giver);
    }
  }
}

function bruteForceFeasible(input: DrawInput, ids: string[], blocked: Set<string>): boolean {
  const search = (remaining: string[], used: Set<string>): boolean => {
    if (remaining.length === 0) return true;
    const [giver, ...rest] = remaining;
    for (const receiver of ids) {
      if (receiver === giver || used.has(receiver)) continue;
      if (blocked.has(`${giver}|${receiver}`)) continue;
      used.add(receiver);
      if (search(rest, used)) return true;
      used.delete(receiver);
    }
    return false;
  };
  return search([...ids], new Set());
}

describe('draw engine', () => {
  it('assigns a full permutation without constraints', () => {
    const input = makeInput(6);
    const result = solveDraw(input);
    expect(result.ok).toBe(true);
    if (result.ok) expectValidAssignment(input, result.mapping);
  });

  it('respects directed exclusions', () => {
    const input = makeInput(5, {
      exclusionPairs: [
        ['P00', 'P01'],
        ['P01', 'P02'],
        ['P03', 'P04'],
      ],
    });
    const result = solveDraw(input);
    expect(result.ok).toBe(true);
    if (result.ok) expectValidAssignment(input, result.mapping);
  });

  it('rejects groups below the minimum size', () => {
    expect(validateDraw(makeInput(1)).ok).toBe(false);
    expect(validateDraw(makeInput(2)).ok).toBe(false);
    expect(validateDraw(makeInput(3)).ok).toBe(true);
  });

  it('forbids mutual pairs when pair exchange is off', () => {
    const input = makeInput(4, { allowPairExchange: false });
    const result = solveDraw(input);
    expect(result.ok).toBe(true);
    if (result.ok) expectValidAssignment(input, result.mapping);
  });

  it('reports isolated givers', () => {
    const input = makeInput(4, {
      exclusionPairs: [
        ['P00', 'P01'],
        ['P00', 'P02'],
        ['P00', 'P03'],
      ],
      names: { P00: 'Anna' },
    });
    const validation = validateDraw(input);
    expect(validation.ok).toBe(false);
    expect(validation.problems[0]?.code).toBe('ISOLATED_GIVER');
  });

  it('matches brute-force feasibility on random small groups', () => {
    for (let iteration = 0; iteration < 200; iteration += 1) {
      const n = 3 + Math.floor(Math.random() * 4);
      const input = makeInput(n);
      const pairs: Array<[string, string]> = [];
      for (let a = 0; a < n; a += 1) {
        for (let b = 0; b < n; b += 1) {
          if (a !== b && Math.random() < 0.2) {
            pairs.push([input.participantIds[a]!, input.participantIds[b]!]);
          }
        }
      }
      input.exclusionPairs = pairs;
      const blocked = blockedSet(input);
      const feasible = bruteForceFeasible(input, input.participantIds, blocked);
      const validation = validateDraw(input);
      expect(validation.ok).toBe(feasible);
      if (feasible) {
        const result = solveDraw(input);
        expect(result.ok).toBe(true);
        if (result.ok) expectValidAssignment(input, result.mapping);
      }
    }
  });
});
