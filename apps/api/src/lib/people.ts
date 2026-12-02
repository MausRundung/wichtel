import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { RevealDto } from '@wichteln/shared';
import { db } from '../db/client';
import { assignments, groups, participants } from '../db/schema';
import { ApiError, notFound } from './errors';
import { wishlistItemsOf } from './json';
import { emitGroup } from '../realtime/emit';

export type GroupRow = typeof groups.$inferSelect;
export type ParticipantRow = typeof participants.$inferSelect;

export async function receiverProjection(participantId: string) {
  const rows = await db
    .select()
    .from(participants)
    .where(eq(participants.id, participantId))
    .limit(1);
  const receiver = rows[0];
  if (!receiver) throw notFound('Person nicht gefunden.');
  return {
    id: receiver.id,
    displayName: receiver.displayName,
    wishlist: { items: wishlistItemsOf(receiver.wishlistItems) },
  };
}

export async function progressForRound(roundId: string) {
  const totalRows = await db
    .select({ value: sql<number>`count(*)` })
    .from(assignments)
    .where(eq(assignments.drawRoundId, roundId));
  const revealedRows = await db
    .select({ value: sql<number>`count(*)` })
    .from(assignments)
    .where(
      and(eq(assignments.drawRoundId, roundId), isNotNull(assignments.revealedAt)),
    );
  return {
    total: Number(totalRows[0]?.value ?? 0),
    revealed: Number(revealedRows[0]?.value ?? 0),
  };
}

export async function revealForParticipant(
  group: GroupRow,
  participant: ParticipantRow,
): Promise<RevealDto> {
  if (!group.currentRoundId) {
    throw new ApiError(409, 'NOT_DRAWN', 'Es wurde noch nicht ausgelost.');
  }
  const rows = await db
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.drawRoundId, group.currentRoundId),
        eq(assignments.giverParticipantId, participant.id),
      ),
    )
    .limit(1);
  const assignment = rows[0];
  if (!assignment) throw notFound('Für dich gibt es keine Zuweisung.');

  const revealedAt = assignment.revealedAt ?? new Date();
  if (!assignment.revealedAt) {
    if (group.status !== 'DRAWN') {
      throw new ApiError(409, 'GROUP_LOCKED', 'Die Gruppe ist archiviert.');
    }
    await db
      .update(assignments)
      .set({ revealedAt })
      .where(eq(assignments.id, assignment.id));
  }

  const receiver = await receiverProjection(assignment.receiverParticipantId);
  const progress = await progressForRound(group.currentRoundId);
  emitGroup(group.id, 'assignment.revealed', {
    groupId: group.id,
    participantId: participant.id,
    revealedAt: revealedAt.toISOString(),
    progress,
  });

  return { revealedAt: revealedAt.toISOString(), receiver };
}
