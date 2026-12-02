import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import {
  DEFAULT_SETTINGS,
  cloneGroupSchema,
  createGroupSchema,
  groupStatusChangeSchema,
  leaveGroupSchema,
  setJoinSchema,
  updateGroupSchema,
  type AssignmentState,
  type GroupCard,
  type GroupDetail,
} from '@wichteln/shared';
import { db, type DbExecutor } from '../db/client';
import {
  assignments,
  drawRounds,
  exclusions,
  groups,
  participants,
} from '../db/schema';
import { env } from '../env';
import { audit } from '../lib/audit';
import { conflict, forbidden, notFound, validationError } from '../lib/errors';
import { newId } from '../lib/ids';
import { dateOnly, settingsOf, wishlistItemsOf } from '../lib/json';
import { newJoinCode, newSecretToken } from '../lib/tokens';
import { wishlistDto } from '../lib/wishlist';
import { requireUser } from '../plugins/auth';
import { emitGroup, emitUser } from '../realtime/emit';
import { joinUserToGroup, leaveUserFromGroup } from '../realtime/socket';
import { cancelQueuedEmails, enqueueEmail } from './notifications/outbox';

export async function getGroupOr404(groupId: string) {
  const rows = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  const group = rows[0];
  if (!group) throw notFound('Gruppe nicht gefunden.');
  return group;
}

export async function requireMembership(groupId: string, userId: string) {
  const group = await getGroupOr404(groupId);
  const rows = await db
    .select()
    .from(participants)
    .where(and(eq(participants.groupId, groupId), eq(participants.userId, userId)))
    .limit(1);
  const membership = rows[0];
  if (!membership) throw forbidden('Du bist nicht Teil dieser Gruppe.');
  return { group, membership };
}

export async function requireOrganizer(groupId: string, userId: string) {
  const { group, membership } = await requireMembership(groupId, userId);
  if (membership.role !== 'ORGANIZER') throw forbidden('Nur für die Organisation.');
  return { group, membership };
}

export function assertGroupOpen(status: string): void {
  if (status !== 'OPEN') throw conflict('GROUP_LOCKED', 'Die Gruppe ist dafür schon zu weit.');
}

export async function participantCount(groupId: string): Promise<number> {
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(participants)
    .where(eq(participants.groupId, groupId));
  return Number(rows[0]?.value ?? 0);
}

export async function assertUniqueDisplayName(
  executor: DbExecutor,
  groupId: string,
  displayName: string,
  exceptId?: string,
): Promise<void> {
  const rows = await executor
    .select({ id: participants.id, displayName: participants.displayName })
    .from(participants)
    .where(eq(participants.groupId, groupId));
  const wanted = displayName.trim().toLocaleLowerCase('de');
  const taken = rows.some(
    (row) => row.id !== exceptId && row.displayName.trim().toLocaleLowerCase('de') === wanted,
  );
  if (taken) throw conflict('NAME_TAKEN', 'Diesen Namen gibt es in der Gruppe schon.');
}

export function joinUrl(group: { joinCode: string }): string {
  return `${env.PUBLIC_BASE_URL}/j/${group.joinCode}`;
}

async function nextJoinCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = newJoinCode();
    const rows = await db
      .select({ id: groups.id })
      .from(groups)
      .where(eq(groups.joinCode, code))
      .limit(1);
    if (!rows[0]) return code;
  }
  throw new Error('Kein freier Einladungscode.');
}

async function myAssignment(
  group: typeof groups.$inferSelect,
  participantId: string,
) {
  if (!group.currentRoundId) return null;
  const rows = await db
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.drawRoundId, group.currentRoundId),
        eq(assignments.giverParticipantId, participantId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function buildGroupDetail(
  group: typeof groups.$inferSelect,
  membership: typeof participants.$inferSelect,
): Promise<GroupDetail> {
  const isOrganizer = membership.role === 'ORGANIZER';
  const settings = settingsOf(group);

  const [totalParticipants, exclusionRows, unclaimedRows, assignment] = await Promise.all([
    participantCount(group.id),
    db
      .select({ value: sql<number>`count(*)` })
      .from(exclusions)
      .where(eq(exclusions.groupId, group.id)),
    db
      .select({ value: sql<number>`count(*)` })
      .from(participants)
      .where(and(eq(participants.groupId, group.id), isNull(participants.userId))),
    myAssignment(group, membership.id),
  ]);

  const assignmentState: AssignmentState = !group.currentRoundId
    ? 'NONE'
    : assignment
      ? assignment.revealedAt
        ? 'REVEALED'
        : 'LOCKED'
      : 'NONE';

  const detail: GroupDetail = {
    id: group.id,
    name: group.name,
    status: group.status,
    budgetCents: group.budgetCents,
    currency: group.currency,
    eventDate: dateOnly(group.eventDate),
    role: membership.role,
    participantCount: totalParticipants,
    assignmentState,
    me: {
      participantId: membership.id,
      displayName: membership.displayName,
      role: membership.role,
      assignmentState,
      wishlist: wishlistDto(membership),
    },
    maxParticipants: group.maxParticipants,
    joinLink: {
      url: joinUrl(group),
      code: group.joinCode,
      enabled: group.joinEnabled,
    },
  };

  if (assignment?.revealedAt) {
    const receiverRows = await db
      .select({ wishlistItems: participants.wishlistItems })
      .from(participants)
      .where(eq(participants.id, assignment.receiverParticipantId))
      .limit(1);
    detail.signals = {
      receiverWishlistFilled: wishlistItemsOf(receiverRows[0]?.wishlistItems).length > 0,
      nudgedAt: assignment.nudgedAt ? assignment.nudgedAt.toISOString() : null,
    };
  }

  if (isOrganizer) {
    detail.settings = settings;
    detail.organizer = {
      revealedCount: 0,
      exclusionCount: Number(exclusionRows[0]?.value ?? 0),
      unclaimedCount: Number(unclaimedRows[0]?.value ?? 0),
    };
    if (group.currentRoundId) {
      const revealedRows = await db
        .select({ value: sql<number>`count(*)` })
        .from(assignments)
        .where(
          and(
            eq(assignments.drawRoundId, group.currentRoundId),
            isNotNull(assignments.revealedAt),
          ),
        );
      detail.organizer.revealedCount = Number(revealedRows[0]?.value ?? 0);
    }
  }

  return detail;
}

export const groupRoutes: FastifyPluginAsync = async (app) => {
  app.get('/me/groups', async (req) => {
    const { user } = requireUser(req);
    const rows = await db
      .select({ group: groups, participant: participants })
      .from(participants)
      .innerJoin(groups, eq(participants.groupId, groups.id))
      .where(eq(participants.userId, user.id))
      .orderBy(desc(groups.createdAt));

    if (rows.length === 0) return [];

    const groupIds = rows.map((row) => row.group.id);
    const memberIds = rows.map((row) => row.participant.id);

    const countRows = await db
      .select({ groupId: participants.groupId, value: sql<number>`count(*)` })
      .from(participants)
      .where(inArray(participants.groupId, groupIds))
      .groupBy(participants.groupId);
    const counts = new Map(countRows.map((row) => [row.groupId, Number(row.value)]));

    const revealRows = await db
      .select({
        groupId: groups.id,
        giverParticipantId: assignments.giverParticipantId,
        revealedAt: assignments.revealedAt,
      })
      .from(assignments)
      .innerJoin(groups, eq(assignments.drawRoundId, groups.currentRoundId))
      .where(inArray(assignments.giverParticipantId, memberIds));
    const revealed = new Map(
      revealRows.filter((row) => row.revealedAt).map((row) => [row.giverParticipantId, true]),
    );

    return rows.map(({ group, participant }): GroupCard => {
      let assignmentState: AssignmentState = 'NONE';
      if (group.currentRoundId) {
        assignmentState = revealed.has(participant.id) ? 'REVEALED' : 'LOCKED';
      }
      return {
        id: group.id,
        name: group.name,
        status: group.status,
        budgetCents: group.budgetCents,
        currency: group.currency,
        eventDate: dateOnly(group.eventDate),
        role: participant.role,
        participantCount: counts.get(group.id) ?? 0,
        assignmentState,
      };
    });
  });

  app.post('/groups', async (req, reply) => {
    const { user } = requireUser(req);
    const input = createGroupSchema.parse(req.body);
    const groupId = newId();
    const participantId = newId();
    const joinCode = await nextJoinCode();
    const invited: Array<{ participantId: string; email: string }> = [];

    await db.transaction(async (tx) => {
      await tx.insert(groups).values({
        id: groupId,
        name: input.name,
        organizerUserId: user.id,
        status: 'OPEN',
        currency: input.currency,
        budgetCents: input.budgetCents ?? null,
        eventDate: input.eventDate ?? null,
        settings: DEFAULT_SETTINGS,
        joinCode,
        joinEnabled: true,
      });
      await tx.insert(participants).values({
        id: participantId,
        groupId,
        userId: user.id,
        role: 'ORGANIZER',
        displayName: user.displayName,
        email: user.email,
        joinedAt: new Date(),
        lastSeenAt: new Date(),
      });
      await audit(
        {
          groupId,
          actorKind: 'USER',
          actorParticipantId: participantId,
          action: 'group.created',
          targetType: 'group',
          targetId: groupId,
        },
        tx,
      );

      const seenEmails = new Set<string>();
      for (const person of input.participants) {
        await assertUniqueDisplayName(tx, groupId, person.displayName);
        if (person.email) {
          if (seenEmails.has(person.email)) {
            throw conflict('CONFLICT', 'Diese E-Mail ist doppelt.');
          }
          seenEmails.add(person.email);
        }
        const token = newSecretToken();
        const newParticipantId = newId();
        await tx.insert(participants).values({
          id: newParticipantId,
          groupId,
          role: 'MEMBER',
          displayName: person.displayName,
          email: person.email ?? null,
          joinedAt: new Date(),
          lastSeenAt: null,
          accessLookupHash: token.lookupHash,
          accessCiphertext: token.ciphertext,
        });
        await audit(
          {
            groupId,
            actorKind: 'USER',
            actorParticipantId: participantId,
            action: 'participant.added',
            targetType: 'participant',
            targetId: newParticipantId,
          },
          tx,
        );
        if (person.email) {
          invited.push({ participantId: newParticipantId, email: person.email });
        }
      }
    });

    for (const invite of invited) {
      await enqueueEmail({
        to: invite.email,
        template: 'GROUP_INVITE',
        payload: { groupId, participantId: invite.participantId },
        groupId,
      });
    }

    const group = await getGroupOr404(groupId);
    joinUserToGroup(user.id, groupId);
    const memberRows = await db
      .select()
      .from(participants)
      .where(eq(participants.id, participantId))
      .limit(1);
    reply.code(201);
    return buildGroupDetail(group, memberRows[0]!);
  });

  app.get('/groups/:id', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireMembership(id, user.id);
    if (!membership.lastSeenAt) {
      const openedAt = new Date();
      await db
        .update(participants)
        .set({ lastSeenAt: openedAt })
        .where(eq(participants.id, membership.id));
      membership.lastSeenAt = openedAt;
    }
    return buildGroupDetail(group, membership);
  });

  app.patch('/groups/:id', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    const input = updateGroupSchema.parse(req.body);
    if (['ARCHIVED', 'CANCELLED'].includes(group.status)) {
      throw conflict('GROUP_LOCKED', 'Die Gruppe ist abgeschlossen.');
    }
    if ((input.settings !== undefined || input.maxParticipants !== undefined) && group.status !== 'OPEN') {
      throw conflict('GROUP_LOCKED', 'Auslosungsregeln sind nach der Auslosung fix.');
    }

    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.budgetCents !== undefined) patch.budgetCents = input.budgetCents;
    if (input.currency !== undefined) patch.currency = input.currency;
    if (input.eventDate !== undefined) patch.eventDate = input.eventDate;
    if (input.maxParticipants !== undefined) patch.maxParticipants = input.maxParticipants;
    if (input.settings !== undefined) patch.settings = input.settings;

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = new Date();
      await db.update(groups).set(patch).where(eq(groups.id, id));
    }
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'group.updated',
      targetType: 'group',
      targetId: id,
      meta: { fields: Object.keys(patch) },
    });
    emitGroup(id, 'group.updated', { groupId: id });

    const fresh = await getGroupOr404(id);
    return buildGroupDetail(fresh, membership);
  });

  app.post('/groups/:id/status', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    const input = groupStatusChangeSchema.parse(req.body);

    if (input.status === 'ARCHIVED' && group.status !== 'DRAWN') {
      throw conflict('CONFLICT', 'Nur ausgeloste Gruppen lassen sich archivieren.');
    }
    if (input.status === 'CANCELLED') {
      if (!['OPEN', 'DRAWN'].includes(group.status)) {
        throw conflict('CONFLICT', 'Diese Gruppe kann nicht abgebrochen werden.');
      }
      if (input.confirm !== 'CANCEL') {
        throw validationError('Zum Abbrechen bitte „CANCEL“ bestätigen.');
      }
    }

    await db.transaction(async (tx) => {
      if (input.status === 'CANCELLED' && group.currentRoundId) {
        await tx.delete(assignments).where(eq(assignments.drawRoundId, group.currentRoundId));
        await tx.delete(drawRounds).where(eq(drawRounds.id, group.currentRoundId));
      }
      await tx
        .update(groups)
        .set({
          status: input.status,
          joinEnabled: false,
          updatedAt: new Date(),
          ...(input.status === 'CANCELLED' ? { currentRoundId: null } : {}),
        })
        .where(eq(groups.id, id));
      if (input.status === 'CANCELLED') {
        await cancelQueuedEmails(
          {
            groupId: id,
            templates: ['GROUP_INVITE', 'DRAW_DONE', 'DRAW_RESET', 'WISHLIST_FILLED', 'NUDGE'],
          },
          tx,
        );
      }
      await audit(
        {
          groupId: id,
          actorKind: 'USER',
          actorParticipantId: membership.id,
          action: `group.${input.status.toLowerCase()}`,
          targetType: 'group',
          targetId: id,
        },
        tx,
      );
    });
    emitGroup(id, 'group.updated', { groupId: id });

    const fresh = await getGroupOr404(id);
    return buildGroupDetail(fresh, membership);
  });

  app.delete('/groups/:id', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    if (!['OPEN', 'ARCHIVED', 'CANCELLED'].includes(group.status)) {
      throw conflict('CONFLICT', 'Erst abbrechen, dann löschen.');
    }
    const memberRows = await db
      .select({ userId: participants.userId })
      .from(participants)
      .where(eq(participants.groupId, id));
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'group.deleted',
      targetType: 'group',
      targetId: id,
      meta: { name: group.name, status: group.status },
    });
    await db.delete(groups).where(eq(groups.id, id));
    emitGroup(id, 'group.updated', { groupId: id });
    for (const row of memberRows) {
      if (!row.userId) continue;
      leaveUserFromGroup(row.userId, id);
      emitUser(row.userId, 'memberships.changed', { userId: row.userId });
    }
    return { ok: true };
  });

  app.post('/groups/:id/clone', async (req, reply) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    if (!['DRAWN', 'ARCHIVED'].includes(group.status)) {
      throw conflict('CONFLICT', 'Kopieren geht nach der Auslosung.');
    }
    const input = cloneGroupSchema.parse(req.body ?? {});
    const sourceRows = await db
      .select()
      .from(participants)
      .where(eq(participants.groupId, id))
      .orderBy(participants.createdAt);
    const sourceExclusions = await db
      .select()
      .from(exclusions)
      .where(eq(exclusions.groupId, id));
    const sourceAssignments = group.currentRoundId
      ? await db
          .select()
          .from(assignments)
          .where(eq(assignments.drawRoundId, group.currentRoundId))
      : [];

    const newGroupId = newId();
    const joinCode = await nextJoinCode();
    await db.transaction(async (tx) => {
      await tx.insert(groups).values({
        id: newGroupId,
        name: input.name ?? group.name,
        organizerUserId: user.id,
        status: 'OPEN',
        currency: group.currency,
        budgetCents: group.budgetCents,
        eventDate: null,
        settings: settingsOf(group),
        joinCode,
        joinEnabled: true,
        maxParticipants: group.maxParticipants,
      });

      const idMap = new Map<string, string>();
      for (const person of sourceRows) {
        const newParticipantId = newId();
        idMap.set(person.id, newParticipantId);
        const token = newSecretToken();
        await tx.insert(participants).values({
          id: newParticipantId,
          groupId: newGroupId,
          userId: person.userId,
          role: person.role,
          displayName: person.displayName,
          email: person.email,
          joinedAt: new Date(),
          lastSeenAt: null,
          accessLookupHash: token.lookupHash,
          accessCiphertext: token.ciphertext,
        });
      }

      for (const exclusion of sourceExclusions) {
        const giver = idMap.get(exclusion.giverParticipantId);
        const receiver = idMap.get(exclusion.receiverParticipantId);
        if (!giver || !receiver) continue;
        await tx.insert(exclusions).values({
          id: newId(),
          groupId: newGroupId,
          giverParticipantId: giver,
          receiverParticipantId: receiver,
          createdByParticipantId: idMap.get(membership.id) ?? null,
        });
      }

      if (input.excludePreviousRound) {
        for (const assignment of sourceAssignments) {
          const giver = idMap.get(assignment.giverParticipantId);
          const receiver = idMap.get(assignment.receiverParticipantId);
          if (!giver || !receiver) continue;
          const existing = await tx
            .select()
            .from(exclusions)
            .where(
              and(
                eq(exclusions.groupId, newGroupId),
                eq(exclusions.giverParticipantId, giver),
                eq(exclusions.receiverParticipantId, receiver),
              ),
            )
            .limit(1);
          if (existing[0]) continue;
          await tx.insert(exclusions).values({
            id: newId(),
            groupId: newGroupId,
            giverParticipantId: giver,
            receiverParticipantId: receiver,
            createdByParticipantId: idMap.get(membership.id) ?? null,
          });
        }
      }

      await audit(
        {
          groupId: newGroupId,
          actorKind: 'USER',
          actorParticipantId: idMap.get(membership.id) ?? membership.id,
          action: 'group.cloned',
          targetType: 'group',
          targetId: newGroupId,
          meta: { sourceGroupId: id, excludePreviousRound: input.excludePreviousRound },
        },
        tx,
      );
    });

    for (const person of sourceRows) {
      if (!person.userId) continue;
      joinUserToGroup(person.userId, newGroupId);
      emitUser(person.userId, 'memberships.changed', { userId: person.userId });
    }
    emitGroup(newGroupId, 'participants.changed', {
      groupId: newGroupId,
      count: sourceRows.length,
    });
    reply.code(201);
    return { id: newGroupId };
  });

  app.post('/groups/:id/leave', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireMembership(id, user.id);
    leaveGroupSchema.parse(req.body);
    if (membership.role === 'ORGANIZER') {
      throw conflict('CONFLICT', 'Die Organisation kann nicht austreten.');
    }
    assertGroupOpen(group.status);

    await db.transaction(async (tx) => {
      await tx
        .delete(exclusions)
        .where(
          and(
            eq(exclusions.groupId, id),
            or(
              eq(exclusions.giverParticipantId, membership.id),
              eq(exclusions.receiverParticipantId, membership.id),
            ),
          ),
        );
      await tx.delete(participants).where(eq(participants.id, membership.id));
      await audit(
        {
          groupId: id,
          actorKind: 'USER',
          actorParticipantId: membership.id,
          action: 'participant.left',
          targetType: 'participant',
          targetId: membership.id,
          meta: { displayName: membership.displayName },
        },
        tx,
      );
    });

    leaveUserFromGroup(user.id, id);
    emitUser(user.id, 'memberships.changed', { userId: user.id });
    emitGroup(id, 'participants.changed', {
      groupId: id,
      count: await participantCount(id),
    });
    return { ok: true };
  });

  app.patch('/groups/:id/join', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const input = setJoinSchema.parse(req.body);
    await db
      .update(groups)
      .set({ joinEnabled: input.enabled, updatedAt: new Date() })
      .where(eq(groups.id, id));
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: input.enabled ? 'join_link.enabled' : 'join_link.disabled',
      targetType: 'group',
      targetId: id,
    });
    emitGroup(id, 'group.updated', { groupId: id });
    return { enabled: input.enabled };
  });

  app.post('/groups/:id/join/regenerate', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireOrganizer(id, user.id);
    assertGroupOpen(group.status);
    const joinCode = await nextJoinCode();
    await db
      .update(groups)
      .set({ joinCode, updatedAt: new Date() })
      .where(eq(groups.id, id));
    await audit({
      groupId: id,
      actorKind: 'USER',
      actorParticipantId: membership.id,
      action: 'join_link.regenerated',
      targetType: 'group',
      targetId: id,
    });
    emitGroup(id, 'group.updated', { groupId: id });
    return { url: `${env.PUBLIC_BASE_URL}/j/${joinCode}` };
  });
};
