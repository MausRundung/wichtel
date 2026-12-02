import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { wishlistSchema, type MyAssignment } from '@wichteln/shared';
import { db } from '../db/client';
import { assignments, participants } from '../db/schema';
import { audit } from '../lib/audit';
import { conflict, notFound } from '../lib/errors';
import { wishlistItemsOf } from '../lib/json';
import { receiverProjection, revealForParticipant } from '../lib/people';
import { saveWishlist } from '../lib/wishlist';
import { requireUser } from '../plugins/auth';
import { emitUser } from '../realtime/emit';
import { requireMembership } from './groups';
import { enqueueEmail } from './notifications/outbox';

const NUDGE_DELAY_MS = 24 * 60 * 60 * 1000;

export const assignmentRoutes: FastifyPluginAsync = async (app) => {
  app.get('/groups/:id/my-assignment', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireMembership(id, user.id);

    if (!group.currentRoundId) return { state: 'NONE' } satisfies MyAssignment;
    const rows = await db
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.drawRoundId, group.currentRoundId),
          eq(assignments.giverParticipantId, membership.id),
        ),
      )
      .limit(1);
    const assignment = rows[0];
    if (!assignment) return { state: 'NONE' } satisfies MyAssignment;
    if (!assignment.revealedAt) return { state: 'LOCKED' } satisfies MyAssignment;

    const receiver = await receiverProjection(assignment.receiverParticipantId);
    return {
      state: 'REVEALED',
      revealedAt: assignment.revealedAt.toISOString(),
      receiver,
    } satisfies MyAssignment;
  });

  app.post(
    '/groups/:id/my-assignment/reveal',
    { config: { rateLimit: { max: 30, timeWindow: '1 hour' } } },
    async (req) => {
      const { user } = requireUser(req);
      const { id } = req.params as { id: string };
      const { group, membership } = await requireMembership(id, user.id);
      return revealForParticipant(group, membership);
    },
  );

  app.put('/groups/:id/my-wishlist', async (req) => {
    const { user } = requireUser(req);
    const { id } = req.params as { id: string };
    const { group, membership } = await requireMembership(id, user.id);
    if (!['OPEN', 'DRAWN'].includes(group.status)) {
      throw conflict('GROUP_LOCKED', 'Die Gruppe ist abgeschlossen.');
    }
    const input = wishlistSchema.parse(req.body);

    await saveWishlist({
      groupId: id,
      currentRoundId: group.currentRoundId,
      participantId: membership.id,
      wishlist: input,
    });
    return { ok: true, wishlist: { items: input.items } };
  });

  app.post(
    '/groups/:id/nudge',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (req) => {
      const { user } = requireUser(req);
      const { id } = req.params as { id: string };
      const { group, membership } = await requireMembership(id, user.id);

      if (group.status !== 'DRAWN' || !group.currentRoundId) {
        throw conflict('GROUP_LOCKED', 'Erst nach der Auslosung möglich.');
      }

      const rows = await db
        .select()
        .from(assignments)
        .where(
          and(
            eq(assignments.drawRoundId, group.currentRoundId),
            eq(assignments.giverParticipantId, membership.id),
          ),
        )
        .limit(1);
      const assignment = rows[0];
      if (!assignment) throw notFound('Für dich gibt es keine Zuweisung.');
      if (!assignment.revealedAt) {
        throw conflict('REVEAL_FIRST', 'Deine Person ist noch nicht sichtbar.');
      }
      if (Date.now() < assignment.revealedAt.getTime() + NUDGE_DELAY_MS) {
        throw conflict('NUDGE_TOO_EARLY', 'Erinnern ist erst nach 24 Stunden möglich.');
      }
      if (
        assignment.nudgedAt &&
        Date.now() - assignment.nudgedAt.getTime() < NUDGE_DELAY_MS
      ) {
        throw conflict('NUDGE_COOLDOWN', 'Erst vor kurzem erinnert.');
      }

      const receiverRows = await db
        .select()
        .from(participants)
        .where(eq(participants.id, assignment.receiverParticipantId))
        .limit(1);
      const receiver = receiverRows[0];
      if (!receiver) throw notFound('Person nicht gefunden.');
      if (!receiver.userId && !receiver.email) {
        throw conflict('CONFLICT', 'Diese Person ist noch nicht verknüpft.');
      }
      if (wishlistItemsOf(receiver.wishlistItems).length > 0) {
        throw conflict('WISHLIST_FILLED', 'Die Wunschliste ist schon gefüllt.');
      }

      const nudgedAt = new Date();
      await db
        .update(assignments)
        .set({ nudgedAt })
        .where(eq(assignments.id, assignment.id));

      if (receiver.userId) {
        emitUser(receiver.userId, 'nudge.received', { groupId: id });
      }
      if (receiver.email) {
        await enqueueEmail({
          to: receiver.email,
          template: 'NUDGE',
          payload: { groupId: id, participantId: receiver.id },
          groupId: id,
        });
      }
      await audit({
        groupId: id,
        actorKind: 'USER',
        actorParticipantId: membership.id,
        action: 'assignment.nudged',
        targetType: 'participant',
        targetId: receiver.id,
      });

      return { nudgedAt: nudgedAt.toISOString() };
    },
  );
};
