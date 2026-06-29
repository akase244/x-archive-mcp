import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const SearchTweetsSchema = z.object({
  keyword: z.string().optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  has_media: z.boolean().optional(),
  limit: z.number().int().min(1).max(1000).default(100),
});

export const GetTweetSchema = z.object({
  tweet_id: z.string(),
});

// Zod shapes (ZodRawShapeCompat) for McpServer.registerTool
export const searchTweetsShape = SearchTweetsSchema.shape;
export const getTweetShape = GetTweetSchema.shape;

// ---- Response helpers ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function notFound(message: string): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }] };
}

// ---- Tool handlers ----

export function handleSearchTweets(
  store: ArchiveStore,
  input: z.infer<typeof SearchTweetsSchema>,
): ToolResponse {
  const tweets = store.searchTweets({
    keyword: input.keyword,
    fromDate: input.from_date,
    toDate: input.to_date,
    hasMedia: input.has_media,
    limit: input.limit,
  });
  return ok({ tweets, count: tweets.length });
}

export function handleGetTweet(
  store: ArchiveStore,
  input: z.infer<typeof GetTweetSchema>,
): ToolResponse {
  const tweet = store.getTweet(input.tweet_id);
  if (tweet === undefined) {
    return notFound(`Tweet not found: ${input.tweet_id}`);
  }
  return ok(tweet);
}
