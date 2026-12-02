import type { ServerEventMap, ServerEventName } from '@wichteln/shared';
import { io } from './socket';

export function emitGroup<E extends ServerEventName>(
  groupId: string,
  event: E,
  payload: ServerEventMap[E],
): void {
  io?.to(`group:${groupId}`).emit(event, payload);
}

export function emitUser<E extends ServerEventName>(
  userId: string,
  event: E,
  payload: ServerEventMap[E],
): void {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitParticipant<E extends ServerEventName>(
  participantId: string,
  event: E,
  payload: ServerEventMap[E],
): void {
  io?.to(`participant:${participantId}`).emit(event, payload);
}
