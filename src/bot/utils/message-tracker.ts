
import type { Context } from "grammy";

const messages = new Map<number, number[]>();

export async function replyTracked(
  ctx: Context,
  text: string,
  other?: Parameters<Context["reply"]>[1],
) {
  const sent = await ctx.reply(text, other);

  // Usa o chat da mensagem enviada.
  const chatId = sent.chat.id;

  const messageIds = messages.get(chatId) ?? [];

  messageIds.push(sent.message_id);

  // Mantém somente as últimas 100 mensagens.
  messages.set(chatId, messageIds.slice(-100));

  return sent;
}

export async function clearTrackedMessages(
  ctx: Context,
): Promise<void> {
  const chatId = ctx.chat?.id;

  // Não existe chat disponível.
  if (!chatId) {
    return;
  }

  const messageIds = messages.get(chatId) ?? [];

  for (const messageId of messageIds) {
    try {
      await ctx.api.deleteMessage(chatId, messageId);
    } catch {
      // Mensagem já apagada ou sem permissão.
    }
  }

  messages.delete(chatId);

  // Tenta apagar também a mensagem /limpar.
  if (ctx.message) {
    try {
      await ctx.api.deleteMessage(
        chatId,
        ctx.message.message_id,
      );
    } catch {
      // Não foi possível apagar a mensagem.
    }
  }
}
