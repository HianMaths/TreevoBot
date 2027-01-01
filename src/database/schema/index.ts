
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  bigint,
  integer,
  timestamp,
  date,
  text,
} from "drizzle-orm/pg-core";

export const transactionTypeEnum = pgEnum(
  "transaction_type",
  ["INCOME", "EXPENSE", "SAVING"],
);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),

  telegramId: varchar("telegram_id", { length: 30 })
    .notNull()
    .unique(),

  name: varchar("name", { length: 120 }),

  createdAt: timestamp("created_at")
    .defaultNow()
    .notNull(),
});

export const salarySettings = pgTable("salary_settings", {
  id: uuid("id").defaultRandom().primaryKey(),

  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),

  monthlyAmount: bigint("monthly_amount", {
    mode: "number",
  }).notNull(),

  paymentDay: integer("payment_day").notNull(),

  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull(),
});

export const transactions = pgTable("transactions", {
  id: uuid("id").defaultRandom().primaryKey(),

  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),

  type: transactionTypeEnum("type").notNull(),

  category: varchar("category", { length: 80 }),

  description: text("description").notNull(),

  amount: bigint("amount", {
    mode: "number",
  }).notNull(),

  transactionDate: date("transaction_date")
    .notNull(),

  createdAt: timestamp("created_at")
    .defaultNow()
    .notNull(),
});
