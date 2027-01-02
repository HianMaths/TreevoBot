
import { and, eq, gte, lt, sql } from "drizzle-orm";

import { db } from "../../database/connection.js";

import {
  users,
  transactions,
  salaries,
} from "../../database/schema/index.js";

import type { TransactionType } from "./finance.types.js";

interface CreateTransactionDTO {
  userId: string;
  type: TransactionType;
  amountCents: number;
  description: string;
  category: string;
  transactionDate?: string;
}

interface UpdateTransactionDTO {
  amountCents?: number;
  description?: string;
  category?: string;
  type?: TransactionType;
  transactionDate?: string;
}

function getCurrentDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")!.value;
  const month = parts.find((part) => part.type === "month")!.value;
  const day = parts.find((part) => part.type === "day")!.value;

  return `${year}-${month}-${day}`;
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

function validateAmount(amountCents: number): void {
  if (
    !Number.isInteger(amountCents) ||
    amountCents <= 0
  ) {
    throw new Error("Valor da movimentação inválido.");
  }
}

function validateDescription(description: string): void {
  if (
    !description.trim() ||
    description.length > 200
  ) {
    throw new Error("Descrição inválida.");
  }
}

function validateCategory(category: string): void {
  if (
    !category.trim() ||
    category.length > 80
  ) {
    throw new Error("Categoria inválida.");
  }
}

// ========================================
// USUÁRIOS
// ========================================

export async function getOrCreateUser(telegramId: string) {
  const existingUser = await db.query.users.findFirst({
    where: eq(users.telegramId, telegramId),
  });

  if (existingUser) {
    return existingUser;
  }

  const [newUser] = await db
    .insert(users)
    .values({ telegramId })
    .returning();

  return newUser;
}

// ========================================
// CRIAR TRANSAÇÃO
// ========================================

export async function createTransaction(
  data: CreateTransactionDTO,
) {
  validateAmount(data.amountCents);
  validateDescription(data.description);
  validateCategory(data.category);

  const transactionDate =
    data.transactionDate ?? getCurrentDate();

  if (!isValidDate(transactionDate)) {
    throw new Error("Data da movimentação inválida.");
  }

  const [transaction] = await db
    .insert(transactions)
    .values({
      userId: data.userId,
      type: data.type,
      amountCents: data.amountCents,
      description: data.description.trim(),
      category: data.category.trim(),
      transactionDate,
    })
    .returning();

  return transaction;
}

// ========================================
// CONFIGURAR SALÁRIO
// ========================================

export async function configureSalary(
  userId: string,
  amountCents: number,
  paymentDay: number,
) {
  if (
    !Number.isInteger(amountCents) ||
    amountCents <= 0 ||
    !Number.isInteger(paymentDay) ||
    paymentDay < 1 ||
    paymentDay > 31
  ) {
    throw new Error("Configuração de salário inválida.");
  }

  const existingSalary = await db.query.salaries.findFirst({
    where: eq(salaries.userId, userId),
  });

  if (existingSalary) {
    const [updatedSalary] = await db
      .update(salaries)
      .set({
        amountCents,
        paymentDay,
        updatedAt: new Date(),
      })
      .where(eq(salaries.userId, userId))
      .returning();

    return updatedSalary;
  }

  const [newSalary] = await db
    .insert(salaries)
    .values({
      userId,
      amountCents,
      paymentDay,
    })
    .returning();

  return newSalary;
}

// ========================================
// RESUMO FINANCEIRO
// ========================================

export async function getFinancialSummary(userId: string) {
  const currentDate = getCurrentDate();
  const [year, month] = currentDate.split("-").map(Number);

  const startDate =
    `${year}-${String(month).padStart(2, "0")}-01`;

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const endDate =
    `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;

  const result = await db
    .select({
      type: transactions.type,
      total: sql<number>`
        coalesce(sum(${transactions.amountCents}), 0)::int
      `,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        gte(transactions.transactionDate, startDate),
        lt(transactions.transactionDate, endDate),
      ),
    )
    .groupBy(transactions.type);

  const summary = {
    income: 0,
    expenses: 0,
    savings: 0,
    available: 0,
  };

  for (const item of result) {
    if (item.type === "INCOME") {
      summary.income = Number(item.total);
    }

    if (item.type === "EXPENSE") {
      summary.expenses = Number(item.total);
    }

    if (item.type === "SAVING") {
      summary.savings = Number(item.total);
    }
  }

  summary.available =
    summary.income -
    summary.expenses -
    summary.savings;

  return summary;
}

// ========================================
// LISTAR TRANSAÇÕES
// ========================================

export async function listTransactions(userId: string) {
  return db
    .select()
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .orderBy(
      sql`${transactions.transactionDate} DESC`,
      sql`${transactions.createdAt} DESC`,
    )
    .limit(10);
}

// ========================================
// BUSCAR TRANSAÇÃO POR ID
// ========================================

export async function getTransaction(
  userId: string,
  transactionId: string,
) {
  const [transaction] = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.userId, userId),
      ),
    )
    .limit(1);

  return transaction ?? null;
}

// ========================================
// EDITAR TRANSAÇÃO
// ========================================

export async function updateTransaction(
  userId: string,
  transactionId: string,
  data: UpdateTransactionDTO,
) {
  if (data.amountCents !== undefined) {
    validateAmount(data.amountCents);
  }

  if (data.description !== undefined) {
    validateDescription(data.description);
  }

  if (data.category !== undefined) {
    validateCategory(data.category);
  }

  if (
    data.transactionDate !== undefined &&
    !isValidDate(data.transactionDate)
  ) {
    throw new Error(
      "Data inválida. Utilize o formato YYYY-MM-DD.",
    );
  }

  if (Object.keys(data).length === 0) {
    throw new Error("Nenhum campo foi informado para edição.");
  }

  const updateData = {
    ...data,
    ...(data.description !== undefined
      ? { description: data.description.trim() }
      : {}),
    ...(data.category !== undefined
      ? { category: data.category.trim() }
      : {}),
  };

  const [updated] = await db
    .update(transactions)
    .set(updateData)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.userId, userId),
      ),
    )
    .returning();

  return updated ?? null;
}

// ========================================
// EXCLUIR TRANSAÇÃO
// ========================================

export async function deleteTransaction(
  userId: string,
  transactionId: string,
) {
  const [deleted] = await db
    .delete(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.userId, userId),
      ),
    )
    .returning();

  return deleted ?? null;
}
