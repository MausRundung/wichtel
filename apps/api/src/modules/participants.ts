import type { FastifyPluginAsync } from 'fastify';
import { and, asc, eq, isNull, ne, or } from 'drizzle-orm';
import {
  addParticipantSchema,
  updateParticipantSchema,
  type AccessLinkDto,
  type AddParticipantResult,
  type ParticipantDto,
  type RotateLinkResult,
} from '@wichteln/shared';
import { db } from '../db/client';
import { exclusions, participants } from '../db/schema';
import { env } from '../env';
import { audit } from '../lib/audit';
import { conflict, notFound } from '../lib/errors';
import { newId } from '../lib/ids';
import { decryptSecret, newSecretToken } from '../lib/tokens';
import { requireUser } from '../plugins/auth';
import { emitGroup, emitUser } from '../realtime/emit';
import { leaveUserFromGroup } from '../realtime/socket';
import {
  assertGroupOpen,
  assertUniqueDisplayName,
  participantCount,
  requireMembership,
  requireOrganizer,
} from './groups';
import { cancelQueuedEmails, enqueueEmail } from './notifications/outbox';

function toDto(row: typeof participants.$inferSelect, includeEmail: boolean): ParticipantDto {
  return {
    id: row.id,
    displayName: row.displayName,
    role: row.role,
    claimed: row.userId !== null,
    joinedAt: row.joinedAt ? row.joinedAt.toISOString() : null,
    ...(includeEmail ? { email: row.email } : {}),
  };
}

async function findParticipant(groupId: string, participantId: string) {
  const rows = await db
    .select()
    .from(participants)
    .where(and(eq(participants.id, participantId), eq(participants.groupId, groupId)))
    .limit(1);
  const participant = rows[0];
  if (!participant) throw notFound('Teilnehmer nicht gefunden.');
  return participant;
}

export const participantRoutes: FastifyPluginAsync = async (app) => {
  app.get('/groups/:id/participants', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { membership } = await requireMembership(id, user.id);
    const rows = await db
      .select()
      .from(participants)
      .where(eq(participants.groupId, id))
      .orderBy(asc(participants.createdAt));
    const includeEmail = membership.role === 'ORGANIZER';
    return rows.map((row) => toDto(row, includeEmail));
  });

  app.post('/groups/:id/participants', async (req, reply) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const input = addParticipantSchema.parse(req.body);
    await assertUniqueDisplayName(db, id, input.displayName);

    if (input.email) {
      const existing = await db
        .select()
        .from(participants)
        .where(and(eq(participants.groupId, id), eq(participants.email, input.email)))
        .limit(1);
      if (existing[0]) throw conflict('CONFLICT', 'Diese E-Mail ist schon in der Gruppe.');
    }

    const token = newSecretToken();
    const participantId = newId();
    await db.insert(participants).values({
      id: participantId,
      groupId: id,
      role: 'MEMBER',
      displayName: input.displayName,
      email: input.email ?? null,
      joinedAt: new Date(),
      lastSeenAt: null,
      accessLookupHash: token.lookupHash,
      accessCiphertext: token.ciphertext,
    });

    if (input.email) {
      await enqueueEmail({
        to: input.email,
        template: 'GROUP_INVITE',
        payload: { groupId: id, participantId },
        groupId: id,
      });
      await audit({
        groupId: id,
        actorKind: 'USER',
        actorParticipantId: membership.id,
        action: 'participant.invited',
        targetType: 'participant',
        targetId: participantId,
      });
    } else {
      await audit({
        groupId: id,
        actorKind: 'USER',
        actorParticipantId: membership.id,
        action: 'participant.added_guest',
        targetType: 'participant',
        targetId: participantId,
      });
    }
    emitGroup(id, 'participants.changed', { groupId: id, count: await participantCount(id) });

    const row = await findParticipant(id, participantId);
    reply.code(201);
    return {
      participant: toDto(row, true),
      ...(input.email ? {} : { accessUrl: `${env.PUBLIC_BASE_URL}/s/${token.raw}` }),
    } satisfies AddParticipantResult;
  });

  app.patch('/groups/:id/participants/:pid', async (req) => {
    const { user } = requireUser(req);
    const { id, pid } = req.params as { id: string; pid: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const input = updateParticipantSchema.parse(req.body);
    const participant = await findParticipant(id, pid);

    const nameChanged =
      input.displayName !== undefined && input.displayName !== participant.displayName;
    const emailChanged = input.email !== undefined && input.email !== participant.email;

    if (nameChanged) {
      await assertUniqueDisplayName(db, id, input.displayName!, pid);
    }

    if (emailChanged) {
      if (participant.userId) {
        throw conflict('CONFLICT', 'Diese Person meldet sich mit ihrer eigenen E-Mail an.');
      }
      if (input.email) {
        const existing = await db
          .select({ id: participants.id })
          .from(participants)
          .where(
            and(
              eq(participants.groupId, id),
              eq(participants.email, input.email),
              ne(participants.id, pid),
            ),
          )
          .limit(1);
        if (existing[0]) throw conflict('CONFLICT', 'Diese E-Mail ist schon in der Gruppe.');
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .update(participants)
        .set({
          ...(nameChanged ? { displayName: input.displayName! } : {}),
          ...(emailChanged ? { email: input.email ?? null } : {}),
          updatedAt: new Date(),
        })
        .where(eq(participants.id, pid));

      if (nameChanged) {
        await audit(
          {
            groupId: id,
            actorKind: 'USER',
            actorParticipantId: membership.id,
            action: 'participant.renamed',
            targetType: 'participant',
            targetId: pid,
          },
          tx,
        );
      }

      if (emailChanged) {
        if (participant.email) {
          await cancelQueuedEmails(
            { groupId: id, templates: ['GROUP_INVITE'], recipientEmail: participant.email },
            tx,
          );
        }
        await audit(
          {
            groupId: id,
            actorKind: 'USER',
            actorParticipantId: membership.id,
            action: 'participant.email_changed',
            targetType: 'participant',
            targetId: pid,
            meta: { from: participant.email, to: input.email ?? null },
          },
          tx,
        );
      }
    });

    if (emailChanged && input.email) {
      await enqueueEmail({
        to: input.email,
        template: 'GROUP_INVITE',
        payload: { groupId: id, participantId: pid },
        groupId: id,
      });
    }

    emitGroup(id, 'participants.changed', { groupId: id, count: await participantCount(id) });

    const row = await findParticipant(id, pid);
    return toDto(row, true);
  });

  app.delete('/groups/:id/participants/:pid', async (req) => {
    const { user } = requireUser(req);
    const { id, pid } = req.params as { id: string; pid: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const participant = await findParticipant(id, pid);
    if (participant.role === 'ORGANIZER') {
      throw conflict('CONFLICT', 'Die organisierende Person kann sich nicht selbst entfernen.');
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(exclusions)
        .where(
          and(
            eq(exclusions.groupId, id),
            or(
              eq(exclusions.giverParticipantId, pid),
              eq(exclusions.receiverParticipantId, pid),
            ),
          ),
        );
      await tx.delete(participants).where(eq(participants.id, pid));
      if (participant.email) {
        await cancelQueuedEmails(
          { groupId: id, templates: ['GROUP_INVITE'], recipientEmail: participant.email },
          tx,
        );
      }
      await audit(
        {
          groupId: id,
          actorKind: 'USER',
          actorParticipantId: membership.id,
          action: 'participant.removed',
          targetType: 'participant',
          targetId: pid,
          meta: { displayName: participant.displayName },
        },
        tx,
      );
    });

    emitGroup(id, 'participants.changed', { groupId: id, count: await participantCount(id) });
    if (participant.userId) {
      leaveUserFromGroup(participant.userId, id);
      emitUser(participant.userId, 'memberships.changed', { userId: participant.userId });
    }
    return { ok: true };
  });

  app.post('/groups/:id/participants/:pid/rotate-link', async (req) => {
    const { user } = requireUser(req);
    const { id, pid } = req.params as { id: string; pid: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    const participant = await findParticipant(id, pid);
    if (!['OPEN', 'DRAWN'].includes(group.status)) {
      throw conflict('GROUP_LOCKED', 'Die Gruppe ist abgeschlossen.');
    }
    if (participant.userId) {
      throw conflict('CONFLICT', 'Dieses Konto meldet sich selbst an. Der Link bleibt gesperrt.');
    }

    const token = newSecretToken();
    await db
      .update(participants)
      .set({
        accessLookupHash: token.lookupHash,
        accessCiphertext: token.ciphertext,
        accessRotatedAt: new Date(),
        lastSeenAt: null,
        updatedAt: new Date(),
      })
      .where(eq(participants.id, pid));

    if (participant.email) {
      await enqueueEmail({
        to: participant.email,
        template: 'GROUP_INVITE',
        payload: { groupId: id, participantId: pid },
        groupId: id,
      });
    }

    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'participant.link_rotated',
      targetType: 'participant',
      targetId: pid,
    });
    return (participant.email
      ? { emailed: true }
      : { url: `${env.PUBLIC_BASE_URL}/s/${token.raw}`, emailed: false }) satisfies RotateLinkResult;
  });

  app.get('/groups/:id/access-links', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { membership } = await requireOrganizer(id, user.id);

    const rows = await db
      .select()
      .from(participants)
      .where(
        and(
          eq(participants.groupId, id),
          isNull(participants.userId),
          isNull(participants.email),
        ),
      )
      .orderBy(asc(participants.createdAt));

    const links: AccessLinkDto[] = rows
      .filter((row) => row.accessCiphertext)
      .map((row) => ({
        participantId: row.id,
        name: row.displayName,
        url: `${env.PUBLIC_BASE_URL}/s/${decryptSecret(row.accessCiphertext!)}`,
      }));

    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'participant.links_viewed',
      targetType: 'group',
      targetId: id,
      meta: { count: links.length },
    });
    return links;
  });

  app.post('/groups/:id/participants/:pid/reinvite', async (req) => {
    const { user } = requireUser(req);
    const { id, pid } = req.params as { id: string; pid: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const participant = await findParticipant(id, pid);
    if (!participant.email) {
      throw conflict('CONFLICT', 'Diese Person hat keine E-Mail. Teile stattdessen den Link.');
    }
    await enqueueEmail({
      to: participant.email,
      template: 'GROUP_INVITE',
      payload: { groupId: id, participantId: pid },
      groupId: id,
    });
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'participant.reinvited',
      targetType: 'participant',
      targetId: pid,
    });
    return { ok: true };
  });
};
