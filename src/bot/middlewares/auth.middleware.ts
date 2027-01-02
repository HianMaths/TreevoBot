
import type { Context, NextFunction } from "grammy";

import { env } from "../../config/env.js";

export async function authMiddleware(
  ctx: Context,
  next: NextFunction,
): Promise<void> {
  const telegramId = ctx.from?.id.toString();

  if (telegramId !== env.TELEGRAM_ALLOWED_USER_ID) {
    await ctx.reply("Você não tem autorização para utilizar este bot.");
    return;
  }

  await next();
}
