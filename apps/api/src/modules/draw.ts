import type { FastifyPluginAsync } from 'fastify';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import {
  drawResetSchema,
  drawRunSchema,
  type DrawResetResult,
  type DrawRunResult,
  type DrawSummary,
  type GroupSettings,
} from '@wichteln/shared';
import { db, type DbExecutor } from '../db/client';
import { assignments, drawRounds, exclusions, groups, participants } from '../db/schema';
import { audit } from '../lib/audit';
import { ApiError, conflict, notFound } from '../lib/errors';
import { newId } from '../lib/ids';
import { settingsOf } from '../lib/json';
import { requireUser } from '../plugins/auth';
import { emitGroup } from '../realtime/emit';
import { solveDraw, validateDraw, type DrawInput } from './engine';
import { assertGroupOpen, getGroupOr404, requireOrganizer } from './groups';
import { cancelQueuedEmails, enqueueEmail } from './notifications/outbox';

async function loadDrawInput(
  executor: DbExecutor,
  groupId: string,
  settings: GroupSettings,
): Promise<DrawInput> {
  const rows = await executor
    .select()
    .from(participants)
    .where(eq(participants.groupId, groupId));
  const exclusionRows = await executor
    .select()
    .from(exclusions)
    .where(eq(exclusions.groupId, groupId));

  return {
    participantIds: rows.map((row) => row.id),
    exclusionPairs: exclusionRows.map(
      (row) => [row.giverParticipantId, row.receiverParticipantId] as [string, string],
    ),
    allowPairExchange: settings.allowPairExchange,
    names: Object.fromEntries(rows.map((row) => [row.id, row.displayName])),
    unclaimed: rows
      .filter((row) => row.userId === null)
      .map((row) => ({ id: row.id, displayName: row.displayName })),
  };
}

async function queueDrawMails(
  groupId: string,
  template: 'DRAW_DONE' | 'DRAW_RESET',
): Promise<number> {
  const rows = await db
    .select()
    .from(participants)
    .where(eq(participants.groupId, groupId));
  let count = 0;
  for (const participant of rows) {
    if (!participant.email) continue;
    await enqueueEmail({
      to: participant.email,
      template,
      payload: { groupId, participantId: participant.id },
      groupId,
    });
    count += 1;
  }
  return count;
}

export const drawRoutes: FastifyPluginAsync = async (app) => {
  app.post('/groups/:id/draw/validate', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const input = await loadDrawInput(db, id, settingsOf(group));
    return validateDraw(input);
  });

  app.post('/groups/:id/draw', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { membership } = await requireOrganizer(id, user.id);
    drawRunSchema.parse(req.body);
    const started = Date.now();

    const outcome = await db.transaction(async (tx) => {
      const rows = await tx.select().from(groups).where(eq(groups.id, id)).limit(1).for('update');
      const lockedGroup = rows[0];
      if (!lockedGroup) throw notFound('Gruppe nicht gefunden.');
      if (lockedGroup.status !== 'OPEN') {
        throw conflict('GROUP_LOCKED', 'Diese Gruppe wurde schon ausgelost.');
      }

      const input = await loadDrawInput(tx, id, settingsOf(lockedGroup));
      if (input.participantIds.length < 3) {
        throw new ApiError(422, 'DRAW_TOO_FEW', 'Mindestens 3 Personen sind nötig.');
      }

      const solved = solveDraw(input);
      if (!solved.ok) {
        throw new ApiError(
          422,
          'DRAW_IMPOSSIBLE',
          solved.validation.problems[0]?.message ?? 'Auslosung nicht möglich.',
          { problems: solved.validation.problems },
        );
      }

      const roundNoRows = await tx
        .select({ value: sql<number>`max(round_no)` })
        .from(drawRounds)
        .where(eq(drawRounds.groupId, id));
      const roundNo = Number(roundNoRows[0]?.value ?? 0) + 1;
      const roundId = newId();

      await tx.insert(drawRounds).values({
        id: roundId,
        groupId: id,
        roundNo,
        stats: {
          participantCount: input.participantIds.length,
          exclusions: input.exclusionPairs.length,
          attempts: solved.stats.attempts,
          durationMs: Date.now() - started,
        },
        createdByParticipantId: membership.id,
        finishedAt: new Date(),
      });

      const revealedAt = new Date();
      const values = [...solved.mapping.entries()].map(([giver, receiver]) => ({
        id: newId(),
        drawRoundId: roundId,
        giverParticipantId: giver,
        receiverParticipantId: receiver,
        revealedAt,
      }));
      await tx.insert(assignments).values(values);

      await tx
        .update(groups)
        .set({
          status: 'DRAWN',
          currentRoundId: roundId,
          joinEnabled: false,
          updatedAt: new Date(),
        })
        .where(eq(groups.id, id));
      await cancelQueuedEmails({ groupId: id, templates: ['DRAW_DONE', 'DRAW_RESET'] }, tx);

      await audit(
        {
          groupId: id,
          actorKind: 'USER',
          actorParticipantId: membership.id,
          action: 'draw.completed',
          targetType: 'draw_round',
          targetId: roundId,
          meta: {
            roundNo,
            participantCount: input.participantIds.length,
            exclusions: input.exclusionPairs.length,
            attempts: solved.stats.attempts,
          },
        },
        tx,
      );

      return { roundId, participantCount: values.length };
    });

    const notified = await queueDrawMails(id, 'DRAW_DONE');

    emitGroup(id, 'draw.completed', {
      groupId: id,
      roundId: outcome.roundId,
      participantCount: outcome.participantCount,
    });
    emitGroup(id, 'group.updated', { groupId: id });

    return {
      roundId: outcome.roundId,
      participantCount: outcome.participantCount,
      notified,
    } satisfies DrawRunResult;
  });

  app.post('/groups/:id/draw/reset', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { membership } = await requireOrganizer(id, user.id);
    const input = drawResetSchema.parse(req.body);

    await db.transaction(async (tx) => {
      const rows = await tx.select().from(groups).where(eq(groups.id, id)).limit(1).for('update');
      const group = rows[0];
      if (!group) throw notFound('Gruppe nicht gefunden.');
      if (group.status !== 'DRAWN') throw conflict('CONFLICT', 'Es gibt keine aktive Auslosung.');

      let revealedCount = 0;
      if (group.currentRoundId) {
        const countRows = await tx
          .select({ value: sql<number>`count(*)` })
          .from(assignments)
          .where(
            and(
              eq(assignments.drawRoundId, group.currentRoundId),
              isNotNull(assignments.revealedAt),
            ),
          );
        revealedCount = Number(countRows[0]?.value ?? 0);
        if (revealedCount > 0 && !input.force) {
          throw new ApiError(
            409,
            'DRAW_ALREADY_REVEALED',
            `${revealedCount} Personen haben schon aufgedeckt.`,
            { revealedCount },
          );
        }
        await tx.delete(assignments).where(eq(assignments.drawRoundId, group.currentRoundId));
        await tx.delete(drawRounds).where(eq(drawRounds.id, group.currentRoundId));
      }

      await cancelQueuedEmails({ groupId: id, templates: ['DRAW_DONE', 'DRAW_RESET'] }, tx);
      await tx
        .update(groups)
        .set({
          status: 'OPEN',
          currentRoundId: null,
          joinEnabled: true,
          updatedAt: new Date(),
        })
        .where(eq(groups.id, id));

      await audit(
        {
          groupId: id,
          actorKind: 'USER',
          actorParticipantId: membership.id,
          action: 'draw.reset',
          targetType: 'group',
          targetId: id,
          meta: { reason: input.reason, revealedCount, force: input.force ?? false },
        },
        tx,
      );
    });

    await queueDrawMails(id, 'DRAW_RESET');
    emitGroup(id, 'draw.reset', { groupId: id });
    emitGroup(id, 'group.updated', { groupId: id });
    return { ok: true } satisfies DrawResetResult;
  });

  app.get('/groups/:id/draw', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    await requireOrganizer(id, user.id);
    const group = await getGroupOr404(id);

    const countRows = await db
      .select({ value: sql<number>`count(*)` })
      .from(participants)
      .where(eq(participants.groupId, id));

    let round: DrawSummary['round'] = null;
    let revealedCount = 0;
    if (group.currentRoundId) {
      const roundRows = await db
        .select()
        .from(drawRounds)
        .where(eq(drawRounds.id, group.currentRoundId))
        .limit(1);
      const current = roundRows[0];
      if (current) {
        round = {
          id: current.id,
          roundNo: current.roundNo,
          finishedAt: current.finishedAt ? current.finishedAt.toISOString() : null,
        };
      }
      const revealedRows = await db
        .select({ value: sql<number>`count(*)` })
        .from(assignments)
        .where(
          and(
            eq(assignments.drawRoundId, group.currentRoundId),
            isNotNull(assignments.revealedAt),
          ),
        );
      revealedCount = Number(revealedRows[0]?.value ?? 0);
    }

    return {
      participantCount: Number(countRows[0]?.value ?? 0),
      revealedCount,
      round,
    } satisfies DrawSummary;
  });
};
