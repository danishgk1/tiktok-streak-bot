import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TZ: z.string().default('Asia/Jakarta'),
  DATA_DIR: z.string().default(path.resolve(process.cwd(), '../data')),

  ADMIN_USERNAME: z.string().min(1).default('admin'),
  ADMIN_PASSWORD: z.string().min(6).default('admin123456'),
  JWT_SECRET: z.string().min(16).default('dev-jwt-secret-change-in-production-32chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  ENCRYPTION_KEY: z
    .string()
    .min(32, 'ENCRYPTION_KEY minimal 32 karakter (disarankan 64 karakter hex)')
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),

  DEFAULT_SENDER_MODE: z.enum(['MOCK', 'REAL']).default('MOCK'),
  PLAYWRIGHT_HEADLESS: z
    .string()
    .transform((v) => v.toLowerCase() !== 'false')
    .default('true'),
  PLAYWRIGHT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
  MOCK_FAIL_RATE: z.coerce.number().min(0).max(1).default(0.1),

  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  TELEGRAM_CHAT_ID: z.string().optional().default(''),
  DISCORD_WEBHOOK_URL: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Konfigurasi environment (.env) tidak valid:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const DATA_DIR = path.resolve(env.DATA_DIR);
export const DB_PATH = path.join(DATA_DIR, 'streak.db');
export const SCREENSHOT_DIR = path.join(DATA_DIR, 'screenshots');
