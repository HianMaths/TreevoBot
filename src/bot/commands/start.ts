
import type { Bot } from "grammy";

import type { Context } from "grammy";

export function registerStartCommand(
  bot: Bot<Context>,
): void {
  bot.command("start", async (ctx) => {
    const firstName = ctx.from?.first_name ?? "usuário";

    await ctx.reply(
      `Olá, ${firstName}! 👋\n\n` +
      "Sou seu assistente financeiro pessoal.\n\n" +
      "Aqui você poderá:\n" +
      "💰 Registrar despesas e receitas\n" +
      "🐷 Controlar suas economias\n" +
      "📊 Consultar relatórios\n\n" +
      "Estamos começando! Em breve, suas finanças estarão organizadas."
    );
  });
}
