
import {
  InlineKeyboard,
  type Context,
} from "grammy";

import { randomUUID } from "node:crypto";

import { interpretMessage } from "../../infra/ai/gemini.js";

import {
  getOrCreateUser,
  createTransaction,
  configureSalary,
  getFinancialSummary,
} from "../../modules/finance/finance.service.js";

import type {
  FinanceInterpretation,
  TransactionType,
} from "../../modules/finance/finance.types.js";

import {
  handleEditMessage,
  transactionCallbackHandler,
} from "./transaction.handler.js";

import { replyTracked } from "../utils/message-tracker.js";

interface PendingAction {
  id: string;
  userId: string;
  telegramId: string;
  interpretation: FinanceInterpretation;
  createdAt: number;
}

const pendingActions = new Map<string, PendingAction>();
const processingActions = new Set<string>();

// Usuários que já passaram pela apresentação inicial.
const initializedUsers = new Set<string>();

const CONFIRMATION_EXPIRATION = 5 * 60 * 1000;

function formatMoney(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function getTransactionType(
  intent: FinanceInterpretation["intent"],
): TransactionType {
  if (
    intent === "INCOME" ||
    intent === "EXPENSE" ||
    intent === "SAVING"
  ) {
    return intent;
  }

  throw new Error("Tipo de transação inválido.");
}

function formatConfirmation(
  data: FinanceInterpretation,
): string {
  const labels = {
    INCOME: "Receita",
    EXPENSE: "Despesa",
    SAVING: "Economia",
    SALARY_CONFIG: "Configuração de salário",
    SUMMARY: "Resumo financeiro",
    UNKNOWN: "Não identificado",
  };

  return [
    "📋 *Confirme os dados:*",
    "",
    `*Tipo:* ${labels[data.intent]}`,
    `*Valor:* ${
      data.amountCents !== null
        ? formatMoney(data.amountCents)
        : "Não informado"
    }`,
    `*Descrição:* ${data.description ?? "Não informada"}`,
    `*Categoria:* ${data.category ?? "Não informada"}`,
    `*Data:* ${data.transactionDate ?? "Hoje"}`,
    ...(data.intent === "SALARY_CONFIG"
      ? [`*Dia de pagamento:* ${data.paymentDay ?? "Não informado"}`]
      : []),
  ].join("\n");
}

// ========================================
// APRESENTAÇÃO INICIAL
// ========================================

function getWelcomeMessage(): string {
  return [
    "👋 Olá! Seja bem-vindo ao seu assistente financeiro!",
    "",
    "Estou aqui para ajudar você a organizar suas finanças de maneira simples.",
    "",
    "💰 **O que você pode fazer:**",
    "",
    "• Registrar receitas e despesas.",
    "• Acompanhar suas economias.",
    "• Consultar seu resumo financeiro.",
    "• Editar ou excluir movimentações.",
    "",
    "📝 **Experimente enviar uma mensagem:**",
    "",
    "💸 Gastei R$ 45 no almoço",
    "💰 Recebi R$ 350 de um serviço",
    "🏦 Guardei R$ 200 para viajar",
    "",
    "Quando quiser começar, basta enviar uma movimentação!",
  ].join("\n");
}

// ========================================
// PROCESSAR MENSAGENS
// ========================================

export async function messageHandler(
  ctx: Context,
): Promise<void> {
  const message = ctx.message?.text;

  if (!message) return;

  // Não processa comandos como movimentações.
  if (message.startsWith("/")) return;

  const telegramId = ctx.from?.id.toString();

  if (!telegramId) return;

  // Primeira mensagem: apresenta o bot e não processa
  // o conteúdo como uma movimentação financeira.
  if (!initializedUsers.has(telegramId)) {
    initializedUsers.add(telegramId);

    await replyTracked(
      ctx,
      getWelcomeMessage(),
      { parse_mode: "Markdown" },
    );

    return;
  }

  // Verifica se existe uma edição aguardando resposta.
  if (await handleEditMessage(ctx)) {
    return;
  }

  await replyTracked(ctx, "🤖 Analisando sua mensagem...");

  try {
    const user = await getOrCreateUser(telegramId);

    const interpretation = await interpretMessage(message);

    if (interpretation.intent === "UNKNOWN") {
      await replyTracked(
        ctx,
        "Não consegui entender sua mensagem. Tente algo como: Gastei R$ 45 no almoço.",
      );
      return;
    }

    if (interpretation.intent === "SUMMARY") {
      const summary = await getFinancialSummary(user.id);

      await replyTracked(
        ctx,
        [
          "📊 *Seu resumo financeiro*",
          "",
          `💰 Receitas: ${formatMoney(summary.income)}`,
          `💸 Despesas: ${formatMoney(summary.expenses)}`,
          `🏦 Economias: ${formatMoney(summary.savings)}`,
          `💵 Disponível: ${formatMoney(summary.available)}`,
        ].join("\n"),
        { parse_mode: "Markdown" },
      );

      return;
    }

    if (interpretation.intent === "SALARY_CONFIG") {
      if (
        interpretation.amountCents === null ||
        interpretation.paymentDay === null
      ) {
        await replyTracked(
          ctx,
          "Informe o valor do salário e o dia de pagamento. Exemplo: Recebo R$ 3.000 todo dia 5.",
        );
        return;
      }
    } else {
      if (
        interpretation.intent !== "INCOME" &&
        interpretation.intent !== "EXPENSE" &&
        interpretation.intent !== "SAVING"
      ) {
        await replyTracked(
          ctx,
          "Não consegui identificar essa operação.",
        );
        return;
      }

      if (interpretation.amountCents === null) {
        await replyTracked(
          ctx,
          "Não consegui identificar o valor. Informe novamente.",
        );
        return;
      }

      if (!interpretation.description) {
        await replyTracked(
          ctx,
          "Informe uma descrição para essa movimentação.",
        );
        return;
      }
    }

    const id = randomUUID();

    pendingActions.set(id, {
      id,
      userId: user.id,
      telegramId,
      interpretation,
      createdAt: Date.now(),
    });

    const keyboard = new InlineKeyboard()
      .text("✅ Confirmar", `finance:confirm:${id}`)
      .text("❌ Cancelar", `finance:cancel:${id}`);

    await replyTracked(
      ctx,
      formatConfirmation(interpretation),
      {
        parse_mode: "Markdown",
        reply_markup: keyboard,
      },
    );
  } catch (error) {
    console.error(
      "Erro no processamento financeiro:",
      error,
    );

    await replyTracked(
      ctx,
      "Não consegui processar sua mensagem. Tente novamente em instantes.",
    );
  }
}

// ========================================
// CALLBACKS
// ========================================

export async function callbackHandler(
  ctx: Context,
): Promise<void> {
  const callbackData = ctx.callbackQuery?.data;

  if (!callbackData) return;

  // Primeiro trata edição, listagem e exclusão.
  if (await transactionCallbackHandler(ctx)) {
    return;
  }

  const match = callbackData.match(
    /^finance:(confirm|cancel):([a-f0-9-]+)$/i,
  );

  if (!match) return;

  const [, action, id] = match;

  const pending = pendingActions.get(id);

  if (!pending) {
    await ctx.answerCallbackQuery({
      text: "Essa confirmação não está mais disponível.",
    });
    return;
  }

  const telegramId = ctx.from?.id.toString();

  if (telegramId !== pending.telegramId) {
    await ctx.answerCallbackQuery({
      text: "Você não pode confirmar essa operação.",
      show_alert: true,
    });
    return;
  }

  if (
    Date.now() - pending.createdAt >
    CONFIRMATION_EXPIRATION
  ) {
    pendingActions.delete(id);

    await ctx.answerCallbackQuery({
      text: "Essa confirmação expirou.",
    });

    return;
  }

  if (action === "cancel") {
    pendingActions.delete(id);

    await ctx.answerCallbackQuery({
      text: "Operação cancelada.",
    });

    await ctx.editMessageText(
      "❌ Operação cancelada.",
    );

    return;
  }

  // Impede dois cliques simultâneos de salvarem a mesma operação.
  if (processingActions.has(id)) {
    await ctx.answerCallbackQuery({
      text: "Essa operação já está sendo processada.",
    });
    return;
  }

  processingActions.add(id);

  try {
    const data = pending.interpretation;

    if (data.intent === "SALARY_CONFIG") {
      if (
        data.amountCents === null ||
        data.paymentDay === null
      ) {
        throw new Error(
          "Configuração de salário incompleta.",
        );
      }

      await configureSalary(
        pending.userId,
        data.amountCents,
        data.paymentDay,
      );
    } else {
      const transactionType = getTransactionType(
        data.intent,
      );

      if (
        data.amountCents === null ||
        !data.description
      ) {
        throw new Error(
          "Dados da movimentação incompletos.",
        );
      }

      await createTransaction({
        userId: pending.userId,
        type: transactionType,
        amountCents: data.amountCents,
        description: data.description,
        category: data.category ?? "Outros",
        transactionDate:
          data.transactionDate ?? undefined,
      });
    }

    pendingActions.delete(id);

    await ctx.answerCallbackQuery({
      text: "Operação confirmada!",
    });

    await ctx.editMessageText(
      "✅ *Movimentação registrada com sucesso!*",
      { parse_mode: "Markdown" },
    );
  } catch (error) {
    console.error(
      "Erro ao salvar movimentação:",
      error,
    );

    await ctx.answerCallbackQuery({
      text: "Não foi possível salvar a operação.",
      show_alert: true,
    });
  } finally {
    processingActions.delete(id);
  }
}
