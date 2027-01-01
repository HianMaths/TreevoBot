
import { Bot } from "grammy";

import { env } from "../config/env";
import { authMiddleware } from "./middlewares/auth.middleware";
import { registerStartCommand } from "./commands/start";

export const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

bot.use(authMiddleware);

registerStartCommand(bot);

bot.command("help", async (ctx) => {
  await ctx.reply(
    "Comandos disponíveis:\n\n" +
    "/start - Iniciar o bot\n" +
    "/help - Ajuda"
  );
});

bot.on("message:text", async (ctx) => {
  await ctx.reply(
    "Ainda estou aprendendo a interpretar mensagens financeiras. 🤖"
  );
});

bot.catch((error) => {
  console.error("Erro no bot:", error.error);
});
