import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    ca: readFileSync(resolve(process.cwd(), "prod-ca-2021.crt"), "utf8"),
    rejectUnauthorized: true,
  },
});

export const db = drizzle(pool);