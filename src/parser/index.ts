import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ArchiveData,
  TweetEntity,
  LikeEntity,
  DMConversationEntity,
  AccountEntity,
} from '../types/archive.js';

export type ParseResult<T> =
  | { readonly ok: true; readonly data: readonly T[] }
  | { readonly ok: false; readonly error: string };

/**
 * Parses a single X archive JS file (window.YTD.xxx.partN = [...]).
 * Enforces that filePath is within archiveDir to prevent path traversal.
 */
export async function parseFile<T>(
  filePath: string,
  archiveDir: string,
): Promise<ParseResult<T>> {
  const resolvedFile = path.resolve(filePath);
  const resolvedDir = path.resolve(archiveDir);

  // Path traversal check: file must be inside archiveDir
  const dirWithSep = resolvedDir.endsWith(path.sep) ? resolvedDir : resolvedDir + path.sep;
  if (!resolvedFile.startsWith(dirWithSep)) {
    return { ok: false, error: `Path traversal detected: ${filePath}` };
  }

  let content: string;
  try {
    content = await fs.readFile(resolvedFile, 'utf-8');
  } catch (err) {
    return { ok: false, error: `Failed to read file ${filePath}: ${String(err)}` };
  }

  // Find the first '[' — everything before it is the JS variable assignment prefix
  const bracketIndex = content.indexOf('[');
  if (bracketIndex === -1) {
    return { ok: false, error: `No JSON array found in: ${filePath}` };
  }

  const jsonStr = content.slice(bracketIndex);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    process.stderr.write(`[parser] Warning: skipping ${filePath} — JSON parse failed: ${String(err)}\n`);
    return { ok: false, error: `JSON parse failed for ${filePath}: ${String(err)}` };
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, error: `Expected JSON array in: ${filePath}` };
  }

  return { ok: true, data: parsed as T[] };
}

// Raw wrapper types as stored in archive JS files
interface RawTweetItem { readonly tweet: TweetEntity }
interface RawLikeItem { readonly like: LikeEntity }
interface RawDMItem { readonly dmConversation: DMConversationEntity }
interface RawFollowerItem { readonly follower: { readonly accountId: string } }
interface RawFollowingItem { readonly following: { readonly accountId: string } }
interface RawAccountItem { readonly account: AccountEntity }

/**
 * Loads all .js files from archiveDir/data/, parses them in parallel,
 * merges multipart files, and returns a fully-populated ArchiveData.
 */
export async function loadAllFiles(archiveDir: string): Promise<ArchiveData> {
  const dataDir = path.join(archiveDir, 'data');

  const allFileNames = await fs.readdir(dataDir);
  const jsFileNames = allFileNames.filter((f) => f.endsWith('.js'));

  // Parse all JS files in parallel
  const parseResults = await Promise.all(
    jsFileNames.map(async (fileName) => {
      const filePath = path.join(dataDir, fileName);
      const result = await parseFile<unknown>(filePath, archiveDir);
      return { fileName, result };
    }),
  );

  // Group records by base name (strip -partN suffix then .js extension)
  const grouped = new Map<string, unknown[]>();
  let parsedFileCount = 0;

  for (const { fileName, result } of parseResults) {
    if (!result.ok) continue;
    parsedFileCount++;
    const baseName = fileName.replace(/-part\d+\.js$/, '').replace(/\.js$/, '');
    const existing = grouped.get(baseName) ?? [];
    grouped.set(baseName, existing.concat(result.data as unknown[]));
  }

  // Build each ArchiveData field from grouped raw records
  const tweets = new Map<string, TweetEntity>();
  for (const item of (grouped.get('tweets') ?? []) as RawTweetItem[]) {
    if (item?.tweet?.id_str) {
      tweets.set(item.tweet.id_str, item.tweet);
    }
  }

  const likes: LikeEntity[] = [];
  for (const item of (grouped.get('like') ?? []) as RawLikeItem[]) {
    if (item?.like) likes.push(item.like);
  }

  const dmConversations = new Map<string, DMConversationEntity>();
  for (const key of ['direct-messages', 'direct-messages-group']) {
    for (const item of (grouped.get(key) ?? []) as RawDMItem[]) {
      if (item?.dmConversation?.conversationId) {
        dmConversations.set(item.dmConversation.conversationId, item.dmConversation);
      }
    }
  }

  const followers: string[] = [];
  for (const item of (grouped.get('follower') ?? []) as RawFollowerItem[]) {
    if (item?.follower?.accountId) followers.push(item.follower.accountId);
  }

  const following: string[] = [];
  for (const item of (grouped.get('following') ?? []) as RawFollowingItem[]) {
    if (item?.following?.accountId) following.push(item.following.accountId);
  }

  const accountItems = (grouped.get('account') ?? []) as RawAccountItem[];
  const account: AccountEntity | null = accountItems[0]?.account ?? null;

  // Log loaded statistics to stderr
  process.stderr.write(
    `[parser] Loaded ${parsedFileCount}/${jsFileNames.length} JS files — ` +
      `tweets: ${tweets.size}, likes: ${likes.length}, ` +
      `dm_conversations: ${dmConversations.size}, ` +
      `followers: ${followers.length}, following: ${following.length}, ` +
      `account: ${account !== null ? 'yes' : 'no'}\n`,
  );

  return { tweets, likes, dmConversations, followers, following, account };
}
