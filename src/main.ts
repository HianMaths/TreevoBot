
import dns from "node:dns";

import { bot } from "./bot/index.js";
import { pool } from "./database/connection.js";

dns.setDefaultResultOrder("ipv4first");

async function bootstrap(): Promise<void> {
  try {
    // Verifica a conexão com o PostgreSQL.
    await pool.query("SELECT 1");

    console.log("PostgreSQL conectado!");

    // Registra os comandos disponíveis no Telegram.
    await bot.api.setMyCommands([
      {
        command: "start",
        description: "Iniciar o bot",
      },
      {
        command: "help",
        description: "Ajuda e comandos disponíveis",
      },
      {
        command: "transacoes",
        description: "Listar últimas movimentações",
      },
      { command: "limpar", description: "Limpar mensagens da conversa" },
      {
        command: "editar",
        description: "Editar uma movimentação",
      },
      {
        command: "excluir",
        description: "Excluir uma movimentação",
      },
      {
        command: "saldo",
        description: "Consultar resumo financeiro",
      },
    ]);

    console.log("Comandos registrados!");

    // Inicia o bot.
    await bot.start({
      onStart: (botInfo) => {
        console.log(`Bot iniciado: @${botInfo.username}`);
      },
    });
  } catch (error) {
    console.error("Erro ao iniciar aplicação:", error);

    process.exitCode = 1;

    await pool.end();
  }
}

async function shutdown(): Promise<void> {
  console.log("Encerrando aplicação...");

  // Interrompe o recebimento de atualizações do Telegram.
  bot.stop();

  // Fecha a conexão com o PostgreSQL.
  await pool.end();

  console.log("Aplicação encerrada!");
}

process.once("SIGINT", () => {
  void shutdown();
});

process.once("SIGTERM", () => {
  void shutdown();
});

void bootstrap();
