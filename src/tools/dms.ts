import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const SearchDMsSchema = z.object({
  keyword: z.string().optional(),
  limit: z.number().int().min(1).max(1000).default(100),
});

export const GetDMConversationSchema = z.object({
  conversation_id: z.string(),
});

export const searchDMsShape = SearchDMsSchema.shape;
export const getDMConversationShape = GetDMConversationSchema.shape;

// ---- Response helpers ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function notFound(message: string): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }] };
}

// ---- Tool handlers ----

export function handleSearchDMs(
  store: ArchiveStore,
  input: z.infer<typeof SearchDMsSchema>,
): ToolResponse {
  const conversations = store.searchDMs({ keyword: input.keyword, limit: input.limit });
  return ok({ conversations, count: conversations.length });
}

export function handleGetDMConversation(
  store: ArchiveStore,
  input: z.infer<typeof GetDMConversationSchema>,
): ToolResponse {
  const conv = store.getDMConversation(input.conversation_id);
  if (conv === undefined) {
    return notFound(`Conversation not found: ${input.conversation_id}`);
  }

  // Sort messages into chronological order (ascending by createdAt)
  const sortedMessages = [...conv.messages]
    .sort((a, b) => {
      const ta = Date.parse(a.messageCreate.createdAt);
      const tb = Date.parse(b.messageCreate.createdAt);
      return ta - tb;
    })
    .map((m) => ({
      id: m.messageCreate.id,
      senderId: m.messageCreate.senderId,
      text: m.messageCreate.text,
      createdAt: m.messageCreate.createdAt,
    }));

  return ok({
    conversationId: conv.conversationId,
    messages: sortedMessages,
  });
}
