import { and, eq, lte } from 'drizzle-orm';
import { db } from '../../db/client';
import { emailOutbox, groups, participants } from '../../db/schema';
import { env } from '../../env';
import { sendMail } from '../../lib/mailer';
import { parseJson } from '../../lib/json';
import { decryptSecret } from '../../lib/tokens';
import {
  drawDoneMail,
  drawResetMail,
  inviteMail,
  loginCodeMail,
  nudgeMail,
  wishlistFilledMail,
  type TemplateName,
} from './templates';

type OutboxRow = typeof emailOutbox.$inferSelect;

async function participantContext(groupId: string, participantId: string) {
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  const [participant] = await db
    .select()
    .from(participants)
    .where(eq(participants.id, participantId))
    .limit(1);
  if (!group || !participant) throw new Error('Kontext für Mail fehlt');
  const url = participant.userId
    ? `${env.PUBLIC_BASE_URL}/login?next=${encodeURIComponent(`/g/${group.id}`)}`
    : `${env.PUBLIC_BASE_URL}/s/${decryptSecret(participant.accessCiphertext ?? '')}`;
  return { groupName: group.name, url };
}

async function resolveMail(row: OutboxRow) {
  const payload = parseJson<Record<string, unknown>>(row.payload, {});
  switch (row.template as TemplateName) {
    case 'LOGIN_CODE':
      return loginCodeMail(String(payload.code));
    case 'GROUP_INVITE': {
      if (payload.groupId && payload.participantId) {
        const ctx = await participantContext(String(payload.groupId), String(payload.participantId));
        return inviteMail(ctx.groupName, ctx.url);
      }
      return inviteMail(
        String(payload.groupName ?? 'Wichteln'),
        `${env.PUBLIC_BASE_URL}/login`,
      );
    }
    case 'DRAW_DONE': {
      const ctx = await participantContext(String(payload.groupId), String(payload.participantId));
      return drawDoneMail(ctx.groupName, ctx.url);
    }
    case 'DRAW_RESET': {
      const ctx = await participantContext(String(payload.groupId), String(payload.participantId));
      return drawResetMail(ctx.groupName, ctx.url);
    }
    case 'WISHLIST_FILLED': {
      const ctx = await participantContext(String(payload.groupId), String(payload.participantId));
      return wishlistFilledMail(ctx.groupName, ctx.url);
    }
    case 'NUDGE': {
      const ctx = await participantContext(String(payload.groupId), String(payload.participantId));
      return nudgeMail(ctx.groupName, ctx.url);
    }
    default:
      throw new Error(`Unbekanntes Mail-Template: ${row.template}`);
  }
}

let running = false;

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const claimed = await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(emailOutbox)
          .where(and(eq(emailOutbox.status, 'QUEUED'), lte(emailOutbox.nextAttemptAt, new Date())))
          .orderBy(emailOutbox.createdAt)
          .limit(1)
          .for('update');
        const row = rows[0];
        if (!row) return null;
        await tx
          .update(emailOutbox)
          .set({ status: 'SENDING' })
          .where(eq(emailOutbox.id, row.id));
        return row;
      });
      if (!claimed) break;

      try {
        const mail = await resolveMail(claimed);
        await sendMail({ to: claimed.recipientEmail, ...mail });
        await db
          .update(emailOutbox)
          .set({ status: 'SENT', sentAt: new Date(), lastError: null })
          .where(eq(emailOutbox.id, claimed.id));
      } catch (error) {
        const attempts = claimed.attempts + 1;
        const failed = attempts >= 5;
        const backoffMinutes = [1, 5, 15, 60][attempts - 1] ?? 60;
        await db
          .update(emailOutbox)
          .set({
            status: failed ? 'FAILED' : 'QUEUED',
            attempts,
            lastError: String(error instanceof Error ? error.message : error).slice(0, 500),
            nextAttemptAt: failed ? null : new Date(Date.now() + backoffMinutes * 60_000),
          })
          .where(eq(emailOutbox.id, claimed.id));
      }
    }
  } finally {
    running = false;
  }
}

export async function startOutboxWorker(): Promise<() => void> {
  await db
    .update(emailOutbox)
    .set({ status: 'QUEUED' })
    .where(eq(emailOutbox.status, 'SENDING'));
  const timer = setInterval(() => void tick(), env.OUTBOX_POLL_MS);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
