import assert from 'node:assert/strict';
import type { ArchiveData, TweetEntity } from '../../types/archive.js';
import { ArchiveStore } from '../../store/index.js';
import {
  SearchTweetsSchema,
  GetTweetSchema,
  handleSearchTweets,
  handleGetTweet,
} from '../tweets.js';

// ---- テストデータ ----
function makeTweet(id: string, text: string, hasMedia = false): TweetEntity {
  return {
    id, id_str: id, full_text: text,
    created_at: `Fri Mar 2${id} 12:00:00 +0000 2026`,
    retweeted: false, favorited: false, truncated: false,
    entities: hasMedia
      ? { media: [{ id_str: 'm', id: 'm', type: 'photo', url: 'u', media_url: 'u', media_url_https: 'u', expanded_url: 'u', display_url: 'u', indices: [], sizes: {} }] }
      : {},
    favorite_count: '0', retweet_count: '0',
  };
}

const t1 = makeTweet('1', 'Hello TypeScript world');
const t2 = makeTweet('2', 'Node.js is great', true);
const t3 = makeTweet('3', 'TypeScript rocks');

const testData: ArchiveData = {
  tweets: new Map([['1', t1], ['2', t2], ['3', t3]]),
  likes: [], dmConversations: new Map(), followers: [], following: [], account: null,
};
const store = new ArchiveStore(testData);

// ---- zod スキーマバリデーション ----

// Test 1: SearchTweetsSchema - 有効な入力を受け入れる
{
  const result = SearchTweetsSchema.safeParse({ limit: 100 });
  assert.ok(result.success, 'Valid input should pass');
}

// Test 2: SearchTweetsSchema - limit のデフォルト値は 100
{
  const result = SearchTweetsSchema.parse({});
  assert.strictEqual(result.limit, 100);
}

// Test 3: SearchTweetsSchema - limit=0 は拒否される
{
  const result = SearchTweetsSchema.safeParse({ limit: 0 });
  assert.ok(!result.success, 'limit=0 should be rejected');
}

// Test 4: SearchTweetsSchema - limit=1001 は拒否される
{
  const result = SearchTweetsSchema.safeParse({ limit: 1001 });
  assert.ok(!result.success, 'limit=1001 should be rejected');
}

// Test 5: SearchTweetsSchema - 小数点 limit は拒否される
{
  const result = SearchTweetsSchema.safeParse({ limit: 1.5 });
  assert.ok(!result.success, 'non-integer limit should be rejected');
}

// Test 6: GetTweetSchema - tweet_id が必須
{
  const result = GetTweetSchema.safeParse({});
  assert.ok(!result.success, 'missing tweet_id should be rejected');
}

// Test 7: GetTweetSchema - 有効な入力
{
  const result = GetTweetSchema.safeParse({ tweet_id: '123' });
  assert.ok(result.success);
}

// ---- handleSearchTweets ----

// Test 8: キーワード検索結果が正しい MCP レスポンス形式で返る
{
  const resp = handleSearchTweets(store, SearchTweetsSchema.parse({ keyword: 'TypeScript', limit: 100 }));
  assert.strictEqual(resp.content.length, 1);
  assert.strictEqual(resp.content[0]?.type, 'text');
  const parsed = JSON.parse(resp.content[0]!.text) as { tweets: unknown[]; count: number };
  assert.strictEqual(parsed.count, 2);
  assert.strictEqual(parsed.tweets.length, 2);
}

// Test 9: limit が適用される
{
  const resp = handleSearchTweets(store, SearchTweetsSchema.parse({ limit: 1 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { tweets: unknown[]; count: number };
  assert.strictEqual(parsed.count, 1);
}

// Test 10: マッチなし → 空配列
{
  const resp = handleSearchTweets(store, SearchTweetsSchema.parse({ keyword: 'zzz_no_match', limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { tweets: unknown[]; count: number };
  assert.strictEqual(parsed.count, 0);
  assert.deepEqual(parsed.tweets, []);
}

// Test 11: レスポンスが JSON.parse 可能（壊れていない）
{
  const resp = handleSearchTweets(store, SearchTweetsSchema.parse({ limit: 100 }));
  assert.doesNotThrow(() => JSON.parse(resp.content[0]!.text));
}

// ---- handleGetTweet ----

// Test 12: 存在するツイートを返す
{
  const resp = handleGetTweet(store, { tweet_id: '1' });
  assert.strictEqual(resp.content[0]?.type, 'text');
  const parsed = JSON.parse(resp.content[0]!.text) as { id_str: string; full_text: string };
  assert.strictEqual(parsed.id_str, '1');
  assert.strictEqual(parsed.full_text, 'Hello TypeScript world');
}

// Test 13: 存在しない ID → エラーメッセージを含むレスポンス
{
  const resp = handleGetTweet(store, { tweet_id: '99999' });
  assert.strictEqual(resp.content[0]?.type, 'text');
  const parsed = JSON.parse(resp.content[0]!.text) as { error: string };
  assert.ok(typeof parsed.error === 'string' && parsed.error.length > 0);
}

// Test 14: ログに content が含まれないことの確認（stderr に書き込まない）
// handleSearchTweets / handleGetTweet はログ出力を行わない
// → process.stderr.write をモックせずとも、ハンドラー内にログコードがないことを確認
{
  const src = (await import('node:fs')).default.readFileSync(
    new URL('../../tools/tweets.js', import.meta.url).pathname, 'utf-8'
  );
  // handler 内に stderr.write / console.log がないことを確認
  const logPatterns = ['stderr.write', 'console.log', 'console.error', 'console.warn'];
  for (const pattern of logPatterns) {
    assert.ok(!src.includes(pattern), `Handler should not log: found '${pattern}' in tweets.js`);
  }
}

console.log('TweetTools: 14/14 tests passed');
