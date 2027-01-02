import { z } from "zod";

export const financeSchema = z.object({
  intent: z.enum([
    "INCOME",
    "EXPENSE",
    "SAVING",
    "SALARY_CONFIG",
    "SUMMARY",
    "UNKNOWN",
  ]),

  amountCents: z.number().int().positive().nullable(),

  description: z.string().max(200).nullable(),

  category: z.string().max(80).nullable(),

  transactionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),

  paymentDay: z.number().int().min(1).max(31).nullable(),

  reply: z.string().max(300),
});

export type FinanceSchema = z.infer<typeof financeSchema>;