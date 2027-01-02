export type TransactionType =
  | "INCOME"
  | "EXPENSE"
  | "SAVING";

export type FinanceIntent =
  | TransactionType
  | "SALARY_CONFIG"
  | "SUMMARY"
  | "UNKNOWN";

export interface FinanceInterpretation {
  intent: FinanceIntent;
  amountCents: number | null;
  description: string | null;
  category: string | null;
  transactionDate: string | null;
  paymentDay: number | null;
  reply: string;
}