
import {
  InlineKeyboard,
  type Context,
} from "grammy";

import {
  getOrCreateUser,
  listTransactions,
  getTransaction,
  updateTransaction,
  deleteTransaction,
  getFinancialSummary,
} from "../../modules/finance/finance.service.js";

import type { TransactionType } from "../../modules/finance/finance.types.js";
import { replyTracked } from "../utils/message-tracker.js";

// ========================================
// SESSÕES
// ========================================

type EditableField =
  | "amount"
  | "description"
  | "category"
  | "type"
  | "date";

interface EditSession {
  userId: string;
  telegramId: string;
  transactionId: string;
  field: EditableField;
  createdAt: number;
}

interface DeleteConfirmation {
  userId: string;
  telegramId: string;
  transactionId: string;
  createdAt: number;
}

const editSessions = new Map<string, EditSession>();
const deleteConfirmations = new Map<string, DeleteConfirmation>();

const SESSION_EXPIRATION = 5 * 60 * 1000;

// ========================================
// FORMATAÇÃO
// ========================================

function formatMoney(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

function formatType(type: string): string {
  const labels: Record<string, string> = {
    INCOME: "💰 Receita",
    EXPENSE: "💸 Despesa",
    SAVING: "🏦 Economia",
  };

  return labels[type] ?? type;
}

function parseMoneyToCents(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s/g, "");

  let value: number;

  if (normalized.includes(",")) {
    value = Number(
      normalized.replace(/\./g, "").replace(",", "."),
    );
  } else {
    value = Number(normalized);
  }

  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  const cents = Math.round(value * 100);

  return Number.isSafeInteger(cents) && cents > 0
    ? cents
    : null;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function getTransactionKeyboard(transactionId: string) {
  return new InlineKeyboard()
    .text("✏️ Editar", `tx:edit:${transactionId}`)
    .text("🗑️ Excluir", `tx:delete:${transactionId}`);
}

function getEditKeyboard(transactionId: string) {
  return new InlineKeyboard()
    .text("💰 Valor", `tx:field:amount:${transactionId}`)
    .text("📝 Descrição", `tx:field:description:${transactionId}`)
    .row()
    .text("🏷️ Categoria", `tx:field:category:${transactionId}`)
    .text("🔄 Tipo", `tx:field:type:${transactionId}`)
    .row()
    .text("📅 Data", `tx:field:date:${transactionId}`)
    .row()
    .text("❌ Cancelar edição", "tx:cancel_edit");
}

function getFieldPrompt(field: EditableField): string {
  const prompts: Record<EditableField, string> = {
    amount:
      "💰 Envie o novo valor.\n\nExemplo: 45,90",
    description:
      "📝 Envie a nova descrição.\n\nExemplo: Almoço no restaurante",
    category:
      "🏷️ Envie a nova categoria.\n\nExemplo: Alimentação",
    type:
      "🔄 Escolha o novo tipo:",
    date:
      "📅 Envie a nova data no formato AAAA-MM-DD.\n\nExemplo: 2027-01-01",
  };

  return prompts[field];
}

async function showEditMenu(
  ctx: Context,
  transactionId: string,
  userId: string,
  telegramId: string,
): Promise<void> {
  const transaction = await getTransaction(
    userId,
    transactionId,
  );

  if (!transaction) {
    await replyTracked(ctx, "❌ Movimentação não encontrada.");
    return;
  }

  const keyboard = getEditKeyboard(transactionId);

  const message = [
    "✏️ EDITAR MOVIMENTAÇÃO",
    "",
    `📝 Descrição: ${transaction.description}`,
    `💰 Valor: ${formatMoney(transaction.amountCents)}`,
    `🏷️ Categoria: ${transaction.category}`,
    `🔄 Tipo: ${formatType(transaction.type)}`,
    `📅 Data: ${formatDate(transaction.transactionDate)}`,
    "",
    "O que deseja alterar?",
  ].join("\n");

  // A sessão só é criada quando um campo é selecionado.
  editSessions.delete(telegramId);

  await replyTracked(ctx, message, {
    reply_markup: keyboard,
  });
}

// ========================================
// LISTAR TRANSAÇÕES
// ========================================

export async function transactionsCommand(
  ctx: Context,
): Promise<void> {
  const telegramId = ctx.from?.id.toString();

  if (!telegramId) return;

  try {
    const user = await getOrCreateUser(telegramId);

    const transactions = await listTransactions(user.id);

    if (transactions.length === 0) {
      await replyTracked(ctx, 
        "📭 Você ainda não possui movimentações cadastradas.",
      );
      return;
    }

    await replyTracked(ctx, 
      `📋 SUAS ÚLTIMAS ${transactions.length} MOVIMENTAÇÕES`,
    );

    for (const transaction of transactions) {
      const message = [
        `${formatType(transaction.type)}`,
        "",
        `📝 ${transaction.description}`,
        `💰 ${formatMoney(transaction.amountCents)}`,
        `🏷️ ${transaction.category}`,
        `📅 ${formatDate(transaction.transactionDate)}`,
      ].join("\n");

      await replyTracked(ctx, message, {
        reply_markup: getTransactionKeyboard(transaction.id),
      });
    }
  } catch (error) {
    console.error("Erro ao listar transações:", error);

    await replyTracked(ctx, 
      "Não foi possível listar suas movimentações.",
    );
  }
}

// ========================================
// INICIAR EDIÇÃO PELO COMANDO
// ========================================

export async function editTransactionCommand(
  ctx: Context,
): Promise<void> {
  const telegramId = ctx.from?.id.toString();

  if (!telegramId) return;

  try {
    const user = await getOrCreateUser(telegramId);
    const transactions = await listTransactions(user.id);

    if (transactions.length === 0) {
      await replyTracked(ctx, 
        "📭 Você ainda não possui movimentações cadastradas.",
      );
      return;
    }

    await replyTracked(ctx, 
      `✏️ ESCOLHA UMA MOVIMENTAÇÃO PARA EDITAR\n\n` +
        "Selecione a movimentação que deseja alterar:",
    );

    for (const transaction of transactions) {
      const message = [
        formatType(transaction.type),
        "",
        `📝 ${transaction.description}`,
        `💰 ${formatMoney(transaction.amountCents)}`,
        `🏷️ ${transaction.category}`,
        `📅 ${formatDate(transaction.transactionDate)}`,
      ].join("\n");

      const keyboard = new InlineKeyboard().text(
        "✏️ Editar esta movimentação",
        `tx:edit:${transaction.id}`,
      );

      await replyTracked(ctx, message, {
        reply_markup: keyboard,
      });
    }
  } catch (error) {
    console.error("Erro ao iniciar edição:", error);

    await replyTracked(ctx, 
      "❌ Não foi possível carregar suas movimentações.",
    );
  }
}

// ========================================
// EXCLUIR TRANSAÇÃO
// ========================================

async function requestDelete(
  ctx: Context,
  transactionId: string,
  userId: string,
  telegramId: string,
): Promise<void> {
  const transaction = await getTransaction(
    userId,
    transactionId,
  );

  if (!transaction) {
    await replyTracked(ctx, "❌ Movimentação não encontrada.");
    return;
  }

  deleteConfirmations.set(transactionId, {
    userId,
    telegramId,
    transactionId,
    createdAt: Date.now(),
  });

  const keyboard = new InlineKeyboard()
    .text("✅ Sim, excluir", `tx:confirmdelete:${transactionId}`)
    .text("❌ Cancelar", `tx:canceldelete:${transactionId}`);

  await replyTracked(ctx, 
    [
      "⚠️ CONFIRMAR EXCLUSÃO",
      "",
      `Movimentação: ${transaction.description}`,
      `Valor: ${formatMoney(transaction.amountCents)}`,
      "",
      "Deseja realmente excluir esta movimentação?",
    ].join("\n"),
    {
      reply_markup: keyboard,
    },
  );
}

export async function deleteTransactionCommand(
  ctx: Context,
): Promise<void> {
  const telegramId = ctx.from?.id.toString();

  if (!telegramId) return;

  try {
    const user = await getOrCreateUser(telegramId);
    const transactions = await listTransactions(user.id);

    if (transactions.length === 0) {
      await replyTracked(ctx, 
        "📭 Você ainda não possui movimentações cadastradas.",
      );
      return;
    }

    await replyTracked(ctx, 
      `🗑️ ESCOLHA UMA MOVIMENTAÇÃO PARA EXCLUIR\n\n` +
        "Selecione a movimentação que deseja excluir:",
    );

    for (const transaction of transactions) {
      const message = [
        formatType(transaction.type),
        "",
        `📝 ${transaction.description}`,
        `💰 ${formatMoney(transaction.amountCents)}`,
        `🏷️ ${transaction.category}`,
        `📅 ${formatDate(transaction.transactionDate)}`,
      ].join("\n");

      const keyboard = new InlineKeyboard().text(
        "🗑️ Excluir esta movimentação",
        `tx:delete:${transaction.id}`,
      );

      await replyTracked(ctx, message, {
        reply_markup: keyboard,
      });
    }
  } catch (error) {
    console.error("Erro ao solicitar exclusão:", error);

    await replyTracked(ctx, 
      "❌ Não foi possível carregar suas movimentações.",
    );
  }
}

// ========================================
// PROCESSAR RESPOSTA DA EDIÇÃO
// ========================================

export async function handleEditMessage(
  ctx: Context,
): Promise<boolean> {
  const telegramId = ctx.from?.id.toString();
  const message = ctx.message?.text;

  if (!telegramId || !message) {
    return false;
  }

  const session = editSessions.get(telegramId);

  if (!session) {
    return false;
  }

  if (message.startsWith("/")) {
    return false;
  }

  if (
    Date.now() - session.createdAt >
    SESSION_EXPIRATION
  ) {
    editSessions.delete(telegramId);

    await replyTracked(ctx, 
      "⌛ Sua sessão de edição expirou. Inicie novamente com /editar.",
    );

    return true;
  }

  try {
    let updateData: {
      amountCents?: number;
      description?: string;
      category?: string;
      type?: TransactionType;
      transactionDate?: string;
    };

    switch (session.field) {
      case "amount": {
        const amountCents = parseMoneyToCents(message);

        if (amountCents === null) {
          await replyTracked(ctx, 
            "❌ Valor inválido. Envie um valor como 45,90.",
          );
          return true;
        }

        updateData = { amountCents };
        break;
      }

      case "description": {
        const description = message.trim();

        if (
          !description ||
          description.length > 200
        ) {
          await replyTracked(ctx, 
            "❌ Descrição inválida. Use até 200 caracteres.",
          );
          return true;
        }

        updateData = { description };
        break;
      }

      case "category": {
        const category = message.trim();

        if (
          !category ||
          category.length > 80
        ) {
          await replyTracked(ctx, 
            "❌ Categoria inválida. Use até 80 caracteres.",
          );
          return true;
        }

        updateData = { category };
        break;
      }

      case "type": {
        await replyTracked(ctx, 
          "Selecione o tipo pelos botões abaixo.",
        );
        return true;
      }

      case "date": {
        const date = message.trim();

        if (!isValidDate(date)) {
          await replyTracked(ctx, 
            "❌ Data inválida. Utilize AAAA-MM-DD. Exemplo: 2027-01-01.",
          );
          return true;
        }

        updateData = { transactionDate: date };
        break;
      }
    }

    const updated = await updateTransaction(
      session.userId,
      session.transactionId,
      updateData,
    );

    if (!updated) {
      editSessions.delete(telegramId);

      await replyTracked(ctx, 
        "❌ Não encontrei essa movimentação.",
      );

      return true;
    }

    editSessions.delete(telegramId);

    await replyTracked(ctx, 
      [
        "✅ MOVIMENTAÇÃO ATUALIZADA!",
        "",
        `📝 ${updated.description}`,
        `💰 ${formatMoney(updated.amountCents)}`,
        `🏷️ ${updated.category}`,
        `🔄 ${formatType(updated.type)}`,
        `📅 ${formatDate(updated.transactionDate)}`,
      ].join("\n"),
      {
        reply_markup: getTransactionKeyboard(updated.id),
      },
    );

    return true;
  } catch (error) {
    console.error("Erro ao editar transação:", error);

    await replyTracked(ctx, 
      "Não foi possível atualizar a movimentação. Tente novamente.",
    );

    return true;
  }
}

// ========================================
// SALDO
// ========================================

export async function balanceCommand(
  ctx: Context,
): Promise<void> {
  const telegramId = ctx.from?.id.toString();

  if (!telegramId) return;

  try {
    const user = await getOrCreateUser(telegramId);

    const summary = await getFinancialSummary(user.id);

    await replyTracked(ctx, 
      [
        "📊 SEU RESUMO FINANCEIRO",
        "",
        `💰 Receitas: ${formatMoney(summary.income)}`,
        `💸 Despesas: ${formatMoney(summary.expenses)}`,
        `🏦 Economias: ${formatMoney(summary.savings)}`,
        "",
        `💵 Disponível: ${formatMoney(summary.available)}`,
      ].join("\n"),
    );
  } catch (error) {
    console.error("Erro ao consultar saldo:", error);

    await replyTracked(ctx, 
      "Não foi possível consultar seu saldo.",
    );
  }
}

// ========================================
// CALLBACKS
// ========================================

export async function transactionCallbackHandler(
  ctx: Context,
): Promise<boolean> {
  const callbackData = ctx.callbackQuery?.data;

  if (!callbackData?.startsWith("tx:")) {
    return false;
  }

  const telegramId = ctx.from?.id.toString();

  if (!telegramId) {
    await ctx.answerCallbackQuery();
    return true;
  }

  try {
    // Abrir menu de edição
    const editMatch = callbackData.match(
      /^tx:edit:([a-f0-9-]+)$/i,
    );

    if (editMatch) {
      const user = await getOrCreateUser(telegramId);

      await ctx.answerCallbackQuery();

      await showEditMenu(
        ctx,
        editMatch[1],
        user.id,
        telegramId,
      );

      return true;
    }

    // Selecionar campo para editar
    const fieldMatch = callbackData.match(
      /^tx:field:(amount|description|category|type|date):([a-f0-9-]+)$/i,
    );

    if (fieldMatch) {
      const [, field, transactionId] = fieldMatch;

      const user = await getOrCreateUser(telegramId);

      const transaction = await getTransaction(
        user.id,
        transactionId,
      );

      if (!transaction) {
        await ctx.answerCallbackQuery({
          text: "Movimentação não encontrada.",
          show_alert: true,
        });

        return true;
      }

      const selectedField = field as EditableField;

      editSessions.set(telegramId, {
        userId: user.id,
        telegramId,
        transactionId,
        field: selectedField,
        createdAt: Date.now(),
      });

      await ctx.answerCallbackQuery();

      if (selectedField === "type") {
        const keyboard = new InlineKeyboard()
          .text("💰 Receita", `tx:type:INCOME:${transactionId}`)
          .row()
          .text("💸 Despesa", `tx:type:EXPENSE:${transactionId}`)
          .row()
          .text("🏦 Economia", `tx:type:SAVING:${transactionId}`)
          .row()
          .text("❌ Cancelar", "tx:cancel_edit");

        await replyTracked(ctx, 
          "🔄 Escolha o novo tipo da movimentação:",
          { reply_markup: keyboard },
        );

        return true;
      }

      await replyTracked(ctx, 
        getFieldPrompt(selectedField),
      );

      return true;
    }

    // Alterar tipo
    const typeMatch = callbackData.match(
      /^tx:type:(INCOME|EXPENSE|SAVING):([a-f0-9-]+)$/i,
    );

    if (typeMatch) {
      const [, type, transactionId] = typeMatch;

      const user = await getOrCreateUser(telegramId);

      const updated = await updateTransaction(
        user.id,
        transactionId,
        { type: type as TransactionType },
      );

      editSessions.delete(telegramId);

      await ctx.answerCallbackQuery({
        text: updated
          ? "Tipo atualizado!"
          : "Movimentação não encontrada.",
      });

      if (updated) {
        await replyTracked(ctx, 
          [
            "✅ TIPO ATUALIZADO!",
            "",
            `📝 ${updated.description}`,
            `💰 ${formatMoney(updated.amountCents)}`,
            `🔄 ${formatType(updated.type)}`,
          ].join("\n"),
          {
            reply_markup: getTransactionKeyboard(updated.id),
          },
        );
      }

      return true;
    }

    // Cancelar edição
    if (callbackData === "tx:cancel_edit") {
      editSessions.delete(telegramId);

      await ctx.answerCallbackQuery({
        text: "Edição cancelada.",
      });

      await replyTracked(ctx, "❌ Edição cancelada.");

      return true;
    }

    // Solicitar exclusão pelo botão
    const deleteMatch = callbackData.match(
      /^tx:delete:([a-f0-9-]+)$/i,
    );

    if (deleteMatch) {
      const user = await getOrCreateUser(telegramId);

      await ctx.answerCallbackQuery();

      await requestDelete(
        ctx,
        deleteMatch[1],
        user.id,
        telegramId,
      );

      return true;
    }

    // Confirmar exclusão
    const confirmMatch = callbackData.match(
      /^tx:confirmdelete:([a-f0-9-]+)$/i,
    );

    if (confirmMatch) {
      const transactionId = confirmMatch[1];

      const pending = deleteConfirmations.get(transactionId);

      if (
        !pending ||
        pending.telegramId !== telegramId ||
        Date.now() - pending.createdAt > SESSION_EXPIRATION
      ) {
        deleteConfirmations.delete(transactionId);

        await ctx.answerCallbackQuery({
          text: "Confirmação expirada ou inválida.",
          show_alert: true,
        });

        return true;
      }

      const deleted = await deleteTransaction(
        pending.userId,
        transactionId,
      );

      deleteConfirmations.delete(transactionId);

      await ctx.answerCallbackQuery({
        text: deleted
          ? "Movimentação excluída!"
          : "Movimentação não encontrada.",
      });

      await ctx.editMessageText(
        deleted
          ? "🗑️ Movimentação excluída com sucesso!"
          : "❌ Não foi possível encontrar a movimentação.",
      );

      return true;
    }

    // Cancelar exclusão
    const cancelDeleteMatch = callbackData.match(
      /^tx:canceldelete:([a-f0-9-]+)$/i,
    );

    if (cancelDeleteMatch) {
      const transactionId = cancelDeleteMatch[1];

      const pending = deleteConfirmations.get(transactionId);

      if (pending?.telegramId === telegramId) {
        deleteConfirmations.delete(transactionId);
      }

      await ctx.answerCallbackQuery({
        text: "Exclusão cancelada.",
      });

      await ctx.editMessageText(
        "❌ Exclusão cancelada.",
      );

      return true;
    }

    await ctx.answerCallbackQuery();

    return true;
  } catch (error) {
    console.error(
      "Erro no callback de transação:",
      error,
    );

    await ctx.answerCallbackQuery({
      text: "Ocorreu um erro ao processar a operação.",
      show_alert: true,
    });

    return true;
  }
}
