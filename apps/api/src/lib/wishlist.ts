import { and, eq } from 'drizzle-orm';
import { cleanText, type WishlistInput } from '@wichteln/shared';
import { db } from '../db/client';
import { assignments, participants } from '../db/schema';
import { enqueueEmail } from '../modules/notifications/outbox';
import { emitUser } from '../realtime/emit';
import { wishlistItemsOf } from './json';

export function wishlistDto(row: typeof participants.$inferSelect) {
  return { items: wishlistItemsOf(row.wishlistItems) };
}

export async function saveWishlist(input: {
  groupId: string;
  currentRoundId: string | null;
  participantId: string;
  wishlist: WishlistInput;
}) {
  const items = input.wishlist.items
    .map((item) => cleanText(item))
    .filter(Boolean)
    .slice(0, 3);

  const beforeRows = await db
    .select({ wishlistItems: participants.wishlistItems })
    .from(participants)
    .where(eq(participants.id, input.participantId))
    .limit(1);
  const wasFilled = wishlistItemsOf(beforeRows[0]?.wishlistItems).length > 0;

  await db
    .update(participants)
    .set({ wishlistItems: items, updatedAt: new Date() })
    .where(eq(participants.id, input.participantId));

  if (!input.currentRoundId || wasFilled || items.length === 0) return;

  const assignmentRows = await db
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.drawRoundId, input.currentRoundId),
        eq(assignments.receiverParticipantId, input.participantId),
      ),
    )
    .limit(1);
  const assignment = assignmentRows[0];
  if (!assignment) return;

  const santaRows = await db
    .select()
    .from(participants)
    .where(eq(participants.id, assignment.giverParticipantId))
    .limit(1);
  const santa = santaRows[0];
  if (!santa) return;

  const event = { groupId: input.groupId, participantId: input.participantId };
  if (santa.userId) emitUser(santa.userId, 'wishlist.filled', event);
  if (santa.email) {
    await enqueueEmail({
      to: santa.email,
      template: 'WISHLIST_FILLED',
      payload: { groupId: input.groupId, participantId: santa.id },
      groupId: input.groupId,
    });
  }
}
