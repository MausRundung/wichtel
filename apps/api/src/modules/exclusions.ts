import type { FastifyPluginAsync } from 'fastify';
import { and, eq, inArray } from 'drizzle-orm';
import { addExclusionSchema, type ExclusionDto } from '@wichteln/shared';
import { db, type DbExecutor } from '../db/client';
import { exclusions, participants } from '../db/schema';
import { audit } from '../lib/audit';
import { notFound, validationError } from '../lib/errors';
import { newId } from '../lib/ids';
import { requireUser } from '../plugins/auth';
import { emitGroup } from '../realtime/emit';
import { assertGroupOpen, requireOrganizer } from './groups';

async function insertExclusion(
  executor: DbExecutor,
  groupId: string,
  giverId: string,
  receiverId: string,
  createdBy: string | null,
): Promise<boolean> {
  const existing = await executor
    .select()
    .from(exclusions)
    .where(
      and(
        eq(exclusions.groupId, groupId),
        eq(exclusions.giverParticipantId, giverId),
        eq(exclusions.receiverParticipantId, receiverId),
      ),
    )
    .limit(1);
  if (existing[0]) return false;
  await executor.insert(exclusions).values({
    id: newId(),
    groupId,
    giverParticipantId: giverId,
    receiverParticipantId: receiverId,
    createdByParticipantId: createdBy,
  });
  return true;
}

async function groupParticipant(groupId: string, participantId: string) {
  const rows = await db
    .select()
    .from(participants)
    .where(and(eq(participants.id, participantId), eq(participants.groupId, groupId)))
    .limit(1);
  if (!rows[0]) throw validationError('Diese Person gehört nicht zur Gruppe.');
  return rows[0];
}

export const exclusionRoutes: FastifyPluginAsync = async (app) => {
  app.get('/groups/:id/exclusions', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    await requireOrganizer(id, user.id);

    const rows = await db.select().from(exclusions).where(eq(exclusions.groupId, id));
    if (rows.length === 0) return [] as ExclusionDto[];

    const ids = [...new Set(rows.flatMap((row) => [row.giverParticipantId, row.receiverParticipantId]))];
    const people = await db
      .select()
      .from(participants)
      .where(inArray(participants.id, ids));
    const names = new Map(people.map((person) => [person.id, person.displayName]));

    return rows.map(
      (row): ExclusionDto => ({
        id: row.id,
        giver: {
          id: row.giverParticipantId,
          displayName: names.get(row.giverParticipantId) ?? 'Unbekannt',
        },
        receiver: {
          id: row.receiverParticipantId,
          displayName: names.get(row.receiverParticipantId) ?? 'Unbekannt',
        },
      }),
    );
  });

  app.post('/groups/:id/exclusions', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const input = addExclusionSchema.parse(req.body);
    if (input.giverParticipantId === input.receiverParticipantId) {
      throw validationError('Eine Person kann sich nicht selbst ausschließen.');
    }
    await groupParticipant(id, input.giverParticipantId);
    await groupParticipant(id, input.receiverParticipantId);

    let inserted = false;
    const forward = await insertExclusion(
      db,
      id,
      input.giverParticipantId,
      input.receiverParticipantId,
      membership.id,
    );
    inserted = inserted || forward;
    if (input.mutual) {
      const backward = await insertExclusion(
        db,
        id,
        input.receiverParticipantId,
        input.giverParticipantId,
        membership.id,
      );
      inserted = inserted || backward;
    }

    if (inserted) {
      await audit({
        groupId: id,
        actorKind: 'USER',
        actorParticipantId: membership.id,
        action: 'exclusion.added',
        targetType: 'exclusion',
        meta: {
          giver: input.giverParticipantId,
          receiver: input.receiverParticipantId,
          mutual: input.mutual,
        },
      });
      emitGroup(id, 'exclusions.changed', { groupId: id });
    }
    return { ok: true, inserted };
  });

  app.delete('/groups/:id/exclusions/:eid', async (req) => {
    const { user } = requireUser(req);
    const { id, eid } = req.params as { id: string; eid: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const rows = await db
      .select()
      .from(exclusions)
      .where(and(eq(exclusions.id, eid), eq(exclusions.groupId, id)))
      .limit(1);
    if (!rows[0]) throw notFound('Ausschließung nicht gefunden.');
    await db.delete(exclusions).where(eq(exclusions.id, eid));
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'exclusion.removed',
      targetType: 'exclusion',
      targetId: eid,
    });
    emitGroup(id, 'exclusions.changed', { groupId: id });
    return { ok: true };
  });
};
