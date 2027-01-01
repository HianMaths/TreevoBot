
import { bot } from "./bot";
import { pool } from "./database/connection";
import dns from 'node:dns';

dns.setDefaultResultOrder('ipv4first');

async function bootstrap(): Promise<void> {
  try {
    await pool.query("SELECT 1");

    console.log("PostgreSQL conectado!");

    await bot.api.setMyCommands([
      { command: "start", description: "Iniciar o bot" },
      { command: "help", description: "Ajuda" },
    ]);

    console.log("Bot iniciado!");

    await bot.start();
  } catch (error) {
    console.error("Erro ao iniciar aplicação:", error);

    process.exitCode = 1;
  }
}

async function shutdown(): Promise<void> {
  console.log("Encerrando aplicação...");

  bot.stop();

  await pool.end();

  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

void bootstrap();
