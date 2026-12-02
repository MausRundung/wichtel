import type { ErrorCode } from '@wichteln/shared';

export class ApiError extends Error {
  status: number;
  code: ErrorCode;
  details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const unauthorized = (message = 'Bitte melde dich an.') =>
  new ApiError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = 'Das darfst du nicht.') =>
  new ApiError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Nicht gefunden.') => new ApiError(404, 'NOT_FOUND', message);

export const conflict = (code: ErrorCode = 'CONFLICT', message = 'Das geht gerade nicht.') =>
  new ApiError(409, code, message);

export const validationError = (message = 'Ungültige Eingabe.', details?: unknown) =>
  new ApiError(400, 'VALIDATION', message, details);
