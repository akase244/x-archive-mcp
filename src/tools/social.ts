import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const GetFollowersSchema = z.object({
  limit: z.number().int().min(1).max(1000).default(100),
});

export const GetFollowingSchema = z.object({
  limit: z.number().int().min(1).max(1000).default(100),
});

export const getFollowersShape = GetFollowersSchema.shape;
export const getFollowingShape = GetFollowingSchema.shape;

// ---- Response helper ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

// ---- Tool handlers ----

export function handleGetFollowers(
  store: ArchiveStore,
  input: z.infer<typeof GetFollowersSchema>,
): ToolResponse {
  const summary = store.getArchiveSummary();
  const followers = store.getFollowers({ limit: input.limit });
  return ok({ followers, count: followers.length, total: summary.followerCount });
}

export function handleGetFollowing(
  store: ArchiveStore,
  input: z.infer<typeof GetFollowingSchema>,
): ToolResponse {
  const summary = store.getArchiveSummary();
  const following = store.getFollowing({ limit: input.limit });
  return ok({ following, count: following.length, total: summary.followingCount });
}
