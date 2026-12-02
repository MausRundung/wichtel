import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { GuestLinkPreview } from '@wichteln/shared';
import { db } from '../db/client';
import { groups, participants } from '../db/schema';
import { audit } from '../lib/audit';
import { ApiError, conflict, notFound } from '../lib/errors';
import { hashToken } from '../lib/tokens';
import { requireUser } from '../plugins/auth';
import { emitGroup, emitUser } from '../realtime/emit';
import { joinUserToGroup } from '../realtime/socket';
import { participantCount } from './groups';

async function resolveLink(token: string) {
  if (token.length === 0 || token.length > 200) {
    throw new ApiError(404, 'NOT_FOUND', 'Dieser Link ist nicht gültig.');
  }
  const rows = await db
    .select()
    .from(participants)
    .where(eq(participants.accessLookupHash, hashToken(token)))
    .limit(1);
  const participant = rows[0];
  if (!participant) throw new ApiError(404, 'NOT_FOUND', 'Dieser Link ist nicht gültig.');

  const groupRows = await db
    .select()
    .from(groups)
    .where(eq(groups.id, participant.groupId))
    .limit(1);
  const group = groupRows[0];
  if (!group) throw notFound('Gruppe nicht gefunden.');
  return { participant, group };
}

export const guestRoutes: FastifyPluginAsync = async (app) => {
  app.get('/s/:token/preview', async (req) => {
    const { token } = req.params as { token: string };
    const { participant, group } = await resolveLink(token);
    return {
      displayName: participant.displayName,
      groupName: group.name,
      groupId: group.id,
      groupStatus: group.status,
      claimed: participant.userId !== null,
    } satisfies GuestLinkPreview;
  });

  app.post('/s/:token/claim', async (req) => {
    const { user } = requireUser(req);
    const { token } = req.params as { token: string };
    const { participant, group } = await resolveLink(token);

    if (participant.userId) {
      if (participant.userId === user.id) {
        return { redirect: `/g/${group.id}` };
      }
      throw new ApiError(403, 'LINK_CLAIMED', 'Dieser Link gehört zu einem anderen Konto.');
    }

    const existing = await db
      .select()
      .from(participants)
      .where(and(eq(participants.groupId, group.id), eq(participants.userId, user.id)))
      .limit(1);
    if (existing[0]) {
      throw conflict('ALREADY_MEMBER', 'Du bist in dieser Gruppe schon dabei.');
    }

    await db
      .update(participants)
      .set({
        userId: user.id,
        email: user.email,
        joinedAt: participant.joinedAt ?? new Date(),
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(participants.id, participant.id));
    await audit({
      groupId: group.id,
      actorKind: 'USER',
      actorParticipantId: participant.id,
      action: 'participant.claimed',
      targetType: 'participant',
      targetId: participant.id,
    });
    emitGroup(group.id, 'participants.changed', {
      groupId: group.id,
      count: await participantCount(group.id),
    });
    emitUser(user.id, 'memberships.changed', { userId: user.id });
    joinUserToGroup(user.id, group.id);
    return { redirect: `/g/${group.id}` };
  });
};
