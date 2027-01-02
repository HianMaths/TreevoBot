
import { Bot } from "grammy";

import { env } from "../config/env.js";

import { authMiddleware } from "./middlewares/auth.middleware.js";
import { registerStartCommand } from "./commands/start.js";
import { clearCommand } from "./commands/clear.js";

import {
  messageHandler,
  callbackHandler,
} from "./handlers/message.handler.js";

import {
  transactionsCommand,
  editTransactionCommand,
  deleteTransactionCommand,
  balanceCommand,
} from "./handlers/transaction.handler.js";

export const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

// ========================================
// MIDDLEWARES
// ========================================

bot.use(authMiddleware);

// ========================================
// COMANDOS
// ========================================

// Iniciar
registerStartCommand(bot);

// Ajuda
bot.command("help", async (ctx) => {
  await ctx.reply(
    "📋 Comandos disponíveis:\n\n" +
    "/start - Iniciar o bot\n" +
    "/help - Ajuda\n" +
    "/limpar - Limpar mensagens do bot\n" +
    "/transacoes - Listar movimentações\n" +
    "/editar - Editar movimentação\n" +
    "/excluir - Excluir movimentação\n" +
    "/saldo - Consultar resumo financeiro\n\n" +
    "Você também pode registrar movimentações enviando mensagens normalmente.\n\n" +
    "Exemplos:\n" +
    "• Gastei R$ 45 no almoço\n" +
    "• Recebi R$ 350 de um serviço\n" +
    "• Guardei R$ 200 para viajar"
  );
});

// Limpar mensagens
bot.command("limpar", clearCommand);

// Listar transações
bot.command("transacoes", transactionsCommand);

// Editar transação
bot.command("editar", editTransactionCommand);

// Excluir transação
bot.command("excluir", deleteTransactionCommand);

// Consultar saldo
bot.command("saldo", balanceCommand);

// ========================================
// CALLBACKS DOS BOTÕES
// ========================================

bot.on("callback_query:data", callbackHandler);

// ========================================
// MENSAGENS
// ========================================

bot.on("message:text", messageHandler);

// ========================================
// TRATAMENTO DE ERROS
// ========================================

bot.catch((error) => {
  console.error("Erro no bot:", error.error);
});
