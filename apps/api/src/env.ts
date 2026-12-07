import 'dotenv/config';
import { z } from 'zod';

const boolFromEnv = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().default(3001),
    PUBLIC_BASE_URL: z.string().url().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1),
    TOKEN_ENC_KEY: z.string().min(16),
    COOKIE_NAME: z.string().default('wid_sid'),
    COOKIE_SECURE: boolFromEnv,
    MAIL_TRANSPORT: z.enum(['smtp', 'console']).default('console'),
    SMTP_URL: z.string().url().optional(),
    MAIL_RELAY_SMTP_URL: z.string().url().optional(),
    MAIL_FROM: z.string().default('Wichteln <hallo@wichteln.local>'),
    OUTBOX_POLL_MS: z.coerce.number().int().min(500).default(2000),
    TRUST_PROXY: boolFromEnv,
    AUTH_RATE_LIMIT_BYPASS_EMAILS: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.MAIL_TRANSPORT === 'smtp' && !value.SMTP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'SMTP_URL ist nötig, wenn MAIL_TRANSPORT=smtp ist.',
      });
    }
    if (value.NODE_ENV === 'production' && value.MAIL_TRANSPORT !== 'smtp') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_TRANSPORT'],
        message: 'In Produktion muss MAIL_TRANSPORT=smtp sein.',
      });
    }
  });

export const env = envSchema.parse(process.env);
export const isDev = env.NODE_ENV === 'development';
