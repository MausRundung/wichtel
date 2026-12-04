import { z } from 'zod';
import { groupSettingsSchema } from './settings';

export const idSchema = z.string().min(10).max(40);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
// eslint-disable-next-line no-control-regex
const MULTILINE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

export function cleanText(value: string): string {
  return value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

export function cleanMultiline(value: string): string {
  return value.replace(MULTILINE_CONTROL_CHARS, '').replace(/\r\n?/g, '\n').trim();
}

const displayNameSchema = z
  .string()
  .transform(cleanText)
  .pipe(z.string().min(1, 'Name fehlt.').max(80));

const groupNameSchema = z
  .string()
  .transform(cleanText)
  .pipe(z.string().min(1, 'Name fehlt.').max(120));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .email('Bitte eine gültige E-Mail angeben.')
  .refine((value) => !/[\r\n]/.test(value), 'Bitte eine gültige E-Mail angeben.');

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum als JJJJ-MM-TT angeben.');

export const requestCodeSchema = z.object({ email: emailSchema });

export const verifyCodeSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, 'Code besteht aus 6 Ziffern.'),
});

export const createGroupSchema = z.object({
  name: groupNameSchema,
  budgetCents: z.number().int().min(0).max(100_000_000).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Währung als drei Großbuchstaben angeben.').default('EUR'),
  eventDate: dateStringSchema.optional(),
  participants: z
    .array(
      z.object({
        displayName: displayNameSchema,
        email: emailSchema.optional(),
      }),
    )
    .max(50)
    .default([]),
});

export const updateGroupSchema = z.object({
  name: groupNameSchema.optional(),
  budgetCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Währung als drei Großbuchstaben angeben.').optional(),
  eventDate: dateStringSchema.nullable().optional(),
  maxParticipants: z.number().int().min(3).max(1000).nullable().optional(),
  settings: groupSettingsSchema.optional(),
});

export const groupStatusChangeSchema = z.object({
  status: z.enum(['ARCHIVED', 'CANCELLED']),
  confirm: z.string().optional(),
});

export const cloneGroupSchema = z.object({
  name: groupNameSchema.optional(),
  excludePreviousRound: z.boolean().default(false),
});

export const setJoinSchema = z.object({
  enabled: z.boolean(),
});

export const leaveGroupSchema = z.object({ confirm: z.literal('LEAVE') });

export const addParticipantSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema.optional(),
});

export const updateParticipantSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    email: emailSchema.nullable().optional(),
  })
  .refine((value) => value.displayName !== undefined || value.email !== undefined, {
    message: 'Keine Änderung angegeben.',
  });

export const joinSchema = z
  .object({
    participantId: idSchema.optional(),
    displayName: displayNameSchema.optional(),
  })
  .refine((value) => Boolean(value.participantId) !== Boolean(value.displayName), {
    message: 'Wähle einen Namen oder trage einen neuen ein.',
  });

export const addExclusionSchema = z.object({
  giverParticipantId: idSchema,
  receiverParticipantId: idSchema,
  mutual: z.boolean().default(true),
});

export const drawRunSchema = z.object({ confirm: z.literal(true) });

export const drawResetSchema = z.object({
  confirm: z.literal('RESET'),
  reason: z.string().trim().max(300),
  force: z.boolean().optional(),
});

export const wishlistSchema = z.object({
  items: z
    .array(
      z
        .string()
        .transform(cleanText)
        .pipe(z.string().max(200, 'Maximal 200 Zeichen pro Wunsch.')),
    )
    .max(3, 'Höchstens 3 Wünsche.')
    .default([]),
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
export type AddParticipantInput = z.infer<typeof addParticipantSchema>;
export type JoinInput = z.infer<typeof joinSchema>;
export type WishlistInput = z.infer<typeof wishlistSchema>;
