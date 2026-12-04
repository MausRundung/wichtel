import type { AssignmentState, GroupStatus, Role } from './enums';
import type { GroupSettings } from './settings';

export type UserDto = { id: string; email: string; displayName: string };

export type Wishlist = { items: string[] };

export type GroupCard = {
  id: string;
  name: string;
  status: GroupStatus;
  budgetCents: number | null;
  currency: string;
  eventDate: string | null;
  role: Role;
  participantCount: number;
  assignmentState: AssignmentState;
};

export type GroupDetail = GroupCard & {
  me: {
    participantId: string;
    displayName: string;
    role: Role;
    assignmentState: AssignmentState;
    wishlist: Wishlist;
  };
  maxParticipants: number | null;
  settings?: GroupSettings;
  joinLink?: { url: string; code: string; enabled: boolean } | null;
  signals?: {
    receiverWishlistFilled: boolean;
    nudgedAt: string | null;
  };
  organizer?: {
    revealedCount: number;
    exclusionCount: number;
    unclaimedCount: number;
  };
};

export type ParticipantDto = {
  id: string;
  displayName: string;
  role: Role;
  email?: string | null;
  joinedAt?: string | null;
  claimed: boolean;
};

export type AddParticipantResult = {
  participant: ParticipantDto;
  accessUrl?: string;
};

export type AccessLinkDto = {
  participantId: string;
  name: string;
  url: string;
};

export type RotateLinkResult = { url?: string; emailed: boolean };

export type RevealDto = {
  revealedAt: string;
  receiver: { id: string; displayName: string; wishlist: Wishlist };
};

export type MyAssignment =
  | { state: 'NONE' }
  | { state: 'LOCKED' }
  | {
      state: 'REVEALED';
      revealedAt: string;
      receiver: { id: string; displayName: string; wishlist: Wishlist };
    };

export type DrawProblem =
  | { code: 'TOO_FEW_PARTICIPANTS'; message: string }
  | {
      code: 'UNCLAIMED_PARTICIPANTS';
      participantIds: string[];
      message: string;
    }
  | { code: 'ISOLATED_GIVER'; participantIds: string[]; message: string }
  | {
      code: 'HALL_VIOLATION';
      participantIds: string[];
      allowedCounts: Record<string, number>;
      message: string;
    };

export type DrawWarning = { code: 'MANY_CONSTRAINTS'; message: string };

export type DrawValidation = {
  ok: boolean;
  counts: { participants: number; exclusions: number };
  unclaimed: { id: string; displayName: string }[];
  problems: DrawProblem[];
  warnings: DrawWarning[];
};

export type DrawRunResult = {
  roundId: string;
  participantCount: number;
  notified: number;
};

export type DrawResetResult = { ok: true };

export type DrawSummary = {
  participantCount: number;
  revealedCount: number;
  round: { id: string; roundNo: number; finishedAt: string | null } | null;
};

export type JoinPreview = {
  groupId: string;
  groupName: string;
  memberCount: number;
  status: GroupStatus;
  joinEnabled: boolean;
  full: boolean;
  participants: { id: string; displayName: string; claimed: boolean }[];
};

export type GuestLinkPreview = {
  displayName: string;
  groupName: string;
  groupId: string;
  groupStatus: GroupStatus;
  claimed: boolean;
};

export type ExclusionDto = {
  id: string;
  giver: { id: string; displayName: string };
  receiver: { id: string; displayName: string };
};
