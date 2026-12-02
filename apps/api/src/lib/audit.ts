import { db, type DbExecutor } from '../db/client';
import { auditLog } from '../db/schema';
import { newId } from './ids';

type AuditEntry = {
  groupId?: string | null;
  actorKind: 'USER' | 'SECRET_LINK' | 'SYSTEM';
  actorParticipantId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown> | null;
};

export async function audit(entry: AuditEntry, executor: DbExecutor = db): Promise<void> {
  await executor.insert(auditLog).values({
    id: newId(),
    groupId: entry.groupId ?? null,
    actorKind: entry.actorKind,
    actorParticipantId: entry.actorParticipantId ?? null,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    meta: entry.meta ?? null,
  });
}
