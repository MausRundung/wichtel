import { z } from 'zod';

export const groupSettingsSchema = z
  .object({
    allowPairExchange: z.boolean().default(true),
  })
  .strict();

export type GroupSettings = z.infer<typeof groupSettingsSchema>;

export const DEFAULT_SETTINGS: GroupSettings = groupSettingsSchema.parse({});
