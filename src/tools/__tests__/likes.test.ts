import assert from 'node:assert/strict';
import type { ArchiveData } from '../../types/archive.js';
import { ArchiveStore } from '../../store/index.js';
import {
  SearchLikesSchema,
  GetLikesSchema,
  handleSearchLikes,
  handleGetLikes,
} from '../likes.js';

const testData: ArchiveData = {
  tweets: new Map(),
  likes: [
    { tweetId: '100', fullText: 'TypeScript is amazing', expandedUrl: 'https://a.com' },
    { tweetId: '101', fullText: 'Hello Node.js', expandedUrl: 'https://b.com' },
    { tweetId: '102', fullText: 'TypeScript rocks', expandedUrl: 'https://c.com' },
    { tweetId: '103', fullText: 'Python is cool', expandedUrl: 'https://d.com' },
    { tweetId: '104', fullText: 'Rust for the win', expandedUrl: 'https://e.com' },
  ],
  dmConversations: new Map(), followers: [], following: [], account: null,
};
const store = new ArchiveStore(testData);

// ---- zod スキーマバリデーション ----

// Test 1: SearchLikesSchema - limit のデフォルト値は 100
{
  const result = SearchLikesSchema.parse({});
  assert.strictEqual(result.limit, 100);
}

// Test 2: SearchLikesSchema - limit=0 は拒否
{
  assert.ok(!SearchLikesSchema.safeParse({ limit: 0 }).success);
}

// Test 3: SearchLikesSchema - limit=1001 は拒否
{
  assert.ok(!SearchLikesSchema.safeParse({ limit: 1001 }).success);
}

// Test 4: GetLikesSchema - limit のデフォルト値は 100
{
  const result = GetLikesSchema.parse({});
  assert.strictEqual(result.limit, 100);
}

// Test 5: GetLikesSchema - limit=0 は拒否
{
  assert.ok(!GetLikesSchema.safeParse({ limit: 0 }).success);
}

// ---- handleSearchLikes ----

// Test 6: keyword フィルタが機能する
{
  const resp = handleSearchLikes(store, SearchLikesSchema.parse({ keyword: 'TypeScript', limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: Array<{ tweetId: string }>, count: number };
  assert.strictEqual(parsed.count, 2);
  const ids = parsed.likes.map((l) => l.tweetId).sort();
  assert.deepEqual(ids, ['100', '102']);
}

// Test 7: keyword なし → 全件（limit まで）
{
  const resp = handleSearchLikes(store, SearchLikesSchema.parse({ limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: unknown[], count: number };
  assert.strictEqual(parsed.count, 5);
}

// Test 8: limit が機能する
{
  const resp = handleSearchLikes(store, SearchLikesSchema.parse({ limit: 2 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: unknown[], count: number };
  assert.strictEqual(parsed.count, 2);
}

// Test 9: 存在しないキーワード → 空配列
{
  const resp = handleSearchLikes(store, SearchLikesSchema.parse({ keyword: 'zzz_no_match', limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: unknown[], count: number };
  assert.strictEqual(parsed.count, 0);
  assert.deepEqual(parsed.likes, []);
}

// Test 10: レスポンスに tweetId・fullText・expandedUrl が含まれる
{
  const resp = handleSearchLikes(store, SearchLikesSchema.parse({ limit: 1 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: Array<{ tweetId: string; fullText: string; expandedUrl: string }> };
  assert.ok('tweetId' in parsed.likes[0]!);
  assert.ok('fullText' in parsed.likes[0]!);
  assert.ok('expandedUrl' in parsed.likes[0]!);
}

// ---- handleGetLikes ----

// Test 11: 全いいね一覧を返す（limit まで）
{
  const resp = handleGetLikes(store, GetLikesSchema.parse({ limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: unknown[], count: number };
  assert.strictEqual(parsed.count, 5);
}

// Test 12: limit が機能する
{
  const resp = handleGetLikes(store, GetLikesSchema.parse({ limit: 3 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { likes: unknown[], count: number };
  assert.strictEqual(parsed.count, 3);
}

// Test 13: MCP レスポンス形式が正しい
{
  const resp = handleGetLikes(store, GetLikesSchema.parse({ limit: 100 }));
  assert.strictEqual(resp.content.length, 1);
  assert.strictEqual(resp.content[0]?.type, 'text');
  assert.doesNotThrow(() => JSON.parse(resp.content[0]!.text));
}

console.log('LikeTools: 13/13 tests passed');
