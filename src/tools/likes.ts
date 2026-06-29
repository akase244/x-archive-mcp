import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const SearchLikesSchema = z.object({
  keyword: z.string().optional(),
  limit: z.number().int().min(1).max(1000).default(100),
});

export const GetLikesSchema = z.object({
  limit: z.number().int().min(1).max(1000).default(100),
});

export const searchLikesShape = SearchLikesSchema.shape;
export const getLikesShape = GetLikesSchema.shape;

// ---- Response helpers ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

// ---- Tool handlers ----

export function handleSearchLikes(
  store: ArchiveStore,
  input: z.infer<typeof SearchLikesSchema>,
): ToolResponse {
  const likes = store.searchLikes({ keyword: input.keyword, limit: input.limit });
  return ok({ likes, count: likes.length });
}

export function handleGetLikes(
  store: ArchiveStore,
  input: z.infer<typeof GetLikesSchema>,
): ToolResponse {
  const likes = store.getLikes({ limit: input.limit });
  return ok({ likes, count: likes.length });
}
