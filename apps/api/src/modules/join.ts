import type { FastifyPluginAsync } from 'fastify';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { joinSchema, type JoinPreview } from '@wichteln/shared';
import { db } from '../db/client';
import { groups, participants } from '../db/schema';
import { audit } from '../lib/audit';
import { ApiError, conflict, notFound } from '../lib/errors';
import { newId } from '../lib/ids';
import { requireUser } from '../plugins/auth';
import { emitGroup, emitUser } from '../realtime/emit';
import { joinUserToGroup } from '../realtime/socket';
import { assertUniqueDisplayName, participantCount } from './groups';

async function groupByJoinCode(code: string) {
  const raw = code.trim();
  if (raw.length === 0 || raw.length > 64) {
    throw new ApiError(404, 'NOT_FOUND', 'Einladung ungültig.');
  }
  const exact = await db.select().from(groups).where(eq(groups.joinCode, raw)).limit(1);
  const group =
    exact[0] ??
    (
      await db
        .select()
        .from(groups)
        .where(eq(groups.joinCode, raw.toUpperCase()))
        .limit(1)
    )[0];
  if (!group) throw notFound('Einladung ungültig.');
  return group;
}

function assertJoinable(group: typeof groups.$inferSelect, memberCount: number): void {
  if (group.status !== 'OPEN') {
    throw new ApiError(410, 'LINK_INACTIVE', 'Diese Einladung ist nicht mehr aktiv.');
  }
  if (!group.joinEnabled) {
    throw new ApiError(410, 'LINK_INACTIVE', 'Beitreten ist gerade pausiert.');
  }
  if (group.maxParticipants !== null && memberCount >= group.maxParticipants) {
    throw conflict('GROUP_FULL', 'Die Gruppe ist voll.');
  }
}

export const joinRoutes: FastifyPluginAsync = async (app) => {
  app.get('/join/:code', async (req) => {
    const { code } = req.params as { code: string };
    const group = await groupByJoinCode(code);
    const memberCount = await participantCount(group.id);
    const roster = await db
      .select({
        id: participants.id,
        displayName: participants.displayName,
        userId: participants.userId,
      })
      .from(participants)
      .where(eq(participants.groupId, group.id))
      .orderBy(participants.createdAt);
    return {
      groupId: group.id,
      groupName: group.name,
      memberCount,
      status: group.status,
      joinEnabled: group.joinEnabled,
      full: group.maxParticipants !== null && memberCount >= group.maxParticipants,
      participants: roster.map((row) => ({
        id: row.id,
        displayName: row.displayName,
        claimed: row.userId !== null,
      })),
    } satisfies JoinPreview;
  });

  app.post(
    '/join/:code',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (req) => {
      const { user } = requireUser(req);
      const { code } = req.params as { code: string };
      const input = joinSchema.parse(req.body);
      const found = await groupByJoinCode(code);

      const result = await db.transaction(async (tx) => {
        const lockedRows = await tx
          .select()
          .from(groups)
          .where(eq(groups.id, found.id))
          .limit(1)
          .for('update');
        const group = lockedRows[0];
        if (!group) throw notFound('Gruppe nicht gefunden.');
        const countRows = await tx
          .select({ value: sql<number>`count(*)` })
          .from(participants)
          .where(eq(participants.groupId, group.id));
        const memberCount = Number(countRows[0]?.value ?? 0);
        assertJoinable(group, memberCount);

        const existing = await tx
          .select()
          .from(participants)
          .where(
            and(eq(participants.groupId, group.id), eq(participants.userId, user.id)),
          )
          .limit(1);
        if (existing[0]) throw conflict('ALREADY_MEMBER', 'Du bist schon dabei.');

        const unclaimedRows = await tx
          .select()
          .from(participants)
          .where(
            and(eq(participants.groupId, group.id), isNull(participants.userId)),
          );
        const wantedName = input.displayName?.trim().toLocaleLowerCase('de');
        const target = input.participantId
          ? unclaimedRows.find((row) => row.id === input.participantId)
          : wantedName
            ? unclaimedRows.find(
                (row) => row.displayName.trim().toLocaleLowerCase('de') === wantedName,
              )
            : undefined;

        if (input.participantId && !target) {
          throw conflict('LINK_CLAIMED', 'Dieser Name ist nicht mehr frei.');
        }

        if (target) {
          await tx
            .update(participants)
            .set({
              userId: user.id,
              email: user.email,
              joinedAt: target.joinedAt ?? new Date(),
              lastSeenAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(participants.id, target.id));
          await audit(
            {
              groupId: group.id,
              actorKind: 'USER',
              actorParticipantId: target.id,
              action: 'participant.claimed',
              targetType: 'participant',
              targetId: target.id,
            },
            tx,
          );
          return { groupId: group.id, participantId: target.id, userId: user.id };
        }

        const displayName = input.displayName!;
        await assertUniqueDisplayName(tx, group.id, displayName);
        const participantId = newId();
        await tx.insert(participants).values({
          id: participantId,
          groupId: group.id,
          userId: user.id,
          role: 'MEMBER',
          displayName,
          email: user.email,
          joinedAt: new Date(),
          lastSeenAt: new Date(),
        });
        await audit(
          {
            groupId: group.id,
            actorKind: 'USER',
            actorParticipantId: participantId,
            action: 'participant.joined',
            targetType: 'participant',
            targetId: participantId,
          },
          tx,
        );
        return { groupId: group.id, participantId, userId: user.id };
      });

      emitGroup(result.groupId, 'participants.changed', {
        groupId: result.groupId,
        count: await participantCount(result.groupId),
      });
      emitUser(result.userId, 'memberships.changed', { userId: result.userId });
      joinUserToGroup(result.userId, result.groupId);
      return { redirect: `/g/${result.groupId}` };
    },
  );
};
