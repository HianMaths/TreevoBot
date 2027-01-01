
import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  TELEGRAM_BOT_TOKEN: z.string().min(1),

  TELEGRAM_ALLOWED_USER_ID: z.string().regex(/^\d+$/),

  DATABASE_URL: z.string().url(),

  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
});

export const env = envSchema.parse(process.env);
