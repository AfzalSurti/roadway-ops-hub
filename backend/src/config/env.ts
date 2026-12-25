import { config } from "dotenv";
import { z } from "zod";

config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(14).default(10),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  SQLITE_BUSY_TIMEOUT_MS: z.coerce.number().int().min(1000).default(5000),
  GMAIL: z.string().trim().email().optional(),
  APP_PASSWORD: z
    .string()
    .min(8)
    .transform((value) => value.replace(/\s+/g, ""))
    .optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().trim().min(3).optional(),
  APP_URL: z.string().url().optional(),
  // Travel module: the domain for an email made for a new employee who has none (username@domain).
  COMPANY_EMAIL_DOMAIN: z.string().trim().min(3).default("sankalp.local"),
  GROQ_API: z.string().min(1).optional(),
  GROQ_MODEL: z.string().default("llama-3.3-70b-versatile"),
  // Optional: AI-assisted clash resolution for Sub-Staff Planning (OpenRouter). Unset = the "Solution"
  // button tells the user it isn't configured, rather than failing silently.
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  OPENROUTER_MODEL: z.string().default("openai/gpt-4o-mini")
});

export const env = envSchema.parse(process.env);