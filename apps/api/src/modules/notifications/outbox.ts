import { and, eq, inArray } from 'drizzle-orm';
import { db, type DbExecutor } from '../../db/client';
import { emailOutbox } from '../../db/schema';
import { newId } from '../../lib/ids';
import type { TemplateName } from './templates';

export async function enqueueEmail(input: {
  to: string;
  template: TemplateName;
  payload: Record<string, unknown>;
  groupId?: string | null;
}): Promise<void> {
  await db.insert(emailOutbox).values({
    id: newId(),
    groupId: input.groupId ?? null,
    recipientEmail: input.to,
    template: input.template,
    payload: input.payload,
    status: 'QUEUED',
    attempts: 0,
    nextAttemptAt: new Date(),
  });
}

export async function cancelQueuedEmails(
  filter: { groupId: string; templates?: TemplateName[]; recipientEmail?: string },
  executor: DbExecutor = db,
): Promise<void> {
  const conditions = [
    eq(emailOutbox.groupId, filter.groupId),
    inArray(emailOutbox.status, ['QUEUED', 'FAILED']),
  ];
  if (filter.templates?.length) conditions.push(inArray(emailOutbox.template, filter.templates));
  if (filter.recipientEmail) conditions.push(eq(emailOutbox.recipientEmail, filter.recipientEmail));

  await executor
    .update(emailOutbox)
    .set({ status: 'CANCELLED', nextAttemptAt: null })
    .where(and(...conditions));
}
