import type { Context } from "grammy";
import { clearTrackedMessages } from "../utils/message-tracker.js";

export async function clearCommand(ctx: Context): Promise<void> {
  await clearTrackedMessages(ctx);
}