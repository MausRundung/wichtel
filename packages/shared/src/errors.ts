export type ErrorCode =
  | 'VALIDATION'
  | 'CODE_INVALID'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'GROUP_LOCKED'
  | 'ALREADY_MEMBER'
  | 'DRAW_IN_PROGRESS'
  | 'DRAW_ALREADY_REVEALED'
  | 'NOT_DRAWN'
  | 'REVEAL_FIRST'
  | 'NUDGE_TOO_EARLY'
  | 'NUDGE_COOLDOWN'
  | 'WISHLIST_FILLED'
  | 'LINK_INACTIVE'
  | 'LINK_CLAIMED'
  | 'GROUP_FULL'
  | 'NAME_TAKEN'
  | 'DRAW_IMPOSSIBLE'
  | 'DRAW_TOO_FEW'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export type ApiErrorBody = {
  error: { code: ErrorCode; message: string; details?: unknown };
};
