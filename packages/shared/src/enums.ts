export const GROUP_STATUSES = ['OPEN', 'DRAWN', 'ARCHIVED', 'CANCELLED'] as const;
export type GroupStatus = (typeof GROUP_STATUSES)[number];

export const ROLES = ['ORGANIZER', 'MEMBER'] as const;
export type Role = (typeof ROLES)[number];

export const ASSIGNMENT_STATES = ['NONE', 'LOCKED', 'REVEALED'] as const;
export type AssignmentState = (typeof ASSIGNMENT_STATES)[number];
