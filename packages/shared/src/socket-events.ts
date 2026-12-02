export type ServerEventMap = {
  'group.updated': { groupId: string };
  'participants.changed': { groupId: string; count: number };
  'exclusions.changed': { groupId: string };
  'draw.completed': { groupId: string; roundId: string; participantCount: number };
  'draw.reset': { groupId: string };
  'assignment.revealed': {
    groupId: string;
    participantId: string;
    revealedAt: string;
    progress: { revealed: number; total: number };
  };
  'wishlist.updated': { groupId: string; participantId: string };
  'wishlist.filled': { groupId: string; participantId: string };
  'nudge.received': { groupId: string };
  'memberships.changed': { userId: string };
};

export type ServerEventName = keyof ServerEventMap;

const SERVER_EVENT_SET: Record<ServerEventName, true> = {
  'group.updated': true,
  'participants.changed': true,
  'exclusions.changed': true,
  'draw.completed': true,
  'draw.reset': true,
  'assignment.revealed': true,
  'wishlist.updated': true,
  'wishlist.filled': true,
  'nudge.received': true,
  'memberships.changed': true,
};

export const SERVER_EVENTS = Object.keys(SERVER_EVENT_SET) as ServerEventName[];

export type ClientEventMap = Record<string, never>;
