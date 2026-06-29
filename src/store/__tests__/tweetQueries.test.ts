import assert from 'node:assert/strict';
import type { ArchiveData, TweetEntity } from '../../types/archive.js';
import { ArchiveStore } from '../index.js';

function makeTweet(
  id: string,
  text: string,
  createdAt: string,
  hasMedia = false,
): TweetEntity {
  return {
    id, id_str: id, full_text: text, created_at: createdAt,
    retweeted: false, favorited: false, truncated: false,
    entities: hasMedia
      ? { media: [{ id_str: 'm1', id: 'm1', type: 'photo', url: 'u', media_url: 'u', media_url_https: 'u', expanded_url: 'u', display_url: 'u', indices: [], sizes: {} }] }
      : {},
    favorite_count: '0', retweet_count: '0',
  };
}

// ツイート日付: 2020-01-01 < 2022-06-15 < 2024-12-31 < 2025-06-01
const t1 = makeTweet('1', 'Hello TypeScript', 'Wed Jan 01 00:00:00 +0000 2020');
const t2 = makeTweet('2', 'Hello Node.js world', 'Wed Jun 15 12:00:00 +0000 2022');
const t3 = makeTweet('3', 'Goodbye Python', 'Tue Dec 31 23:59:59 +0000 2024', true);
const t4 = makeTweet('4', 'TypeScript is great', 'Sun Jun 01 12:00:00 +0000 2025', true);

const testData: ArchiveData = {
  tweets: new Map([['1', t1], ['2', t2], ['3', t3], ['4', t4]]),
  likes: [], dmConversations: new Map(), followers: [], following: [], account: null,
};

const store = new ArchiveStore(testData);

// --- getTweet ---

// Test 1: 存在するIDのツイートを返す
assert.strictEqual(store.getTweet('1'), t1);
assert.strictEqual(store.getTweet('4'), t4);

// Test 2: 存在しないIDは undefined を返す
assert.strictEqual(store.getTweet('99999'), undefined);

// --- searchTweets ---

// Test 3: 条件なし → 最新順で limit=100 まで返す
{
  const results = store.searchTweets({ limit: 100 });
  assert.strictEqual(results.length, 4);
  // 降順: t4 → t3 → t2 → t1
  assert.strictEqual(results[0]?.id_str, '4');
  assert.strictEqual(results[3]?.id_str, '1');
}

// Test 4: limit が結果を絞り込む
{
  const results = store.searchTweets({ limit: 2 });
  assert.strictEqual(results.length, 2);
  assert.strictEqual(results[0]?.id_str, '4');
  assert.strictEqual(results[1]?.id_str, '3');
}

// Test 5: keyword フィルタ（大文字小文字区別あり/なし どちらでもよい、含む判定）
{
  const results = store.searchTweets({ keyword: 'TypeScript', limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '4']);
}

// Test 6: 存在しないキーワード → 空配列
{
  const results = store.searchTweets({ keyword: 'zzz_no_match_zzz', limit: 100 });
  assert.strictEqual(results.length, 0);
}

// Test 7: fromDate フィルタ → 指定日以降のみ
{
  const results = store.searchTweets({ fromDate: '2023-01-01', limit: 100 });
  // t3 (2024-12-31) と t4 (2025-06-01) のみ
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['3', '4']);
}

// Test 8: toDate フィルタ → 指定日以前のみ
{
  const results = store.searchTweets({ toDate: '2022-12-31', limit: 100 });
  // t1 (2020-01-01) と t2 (2022-06-15) のみ
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '2']);
}

// Test 9: fromDate + toDate の範囲フィルタ
{
  const results = store.searchTweets({ fromDate: '2022-01-01', toDate: '2025-01-01', limit: 100 });
  // t2 (2022-06-15) と t3 (2024-12-31) のみ
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['2', '3']);
}

// Test 10: has_media: true → メディア付きツイートのみ
{
  const results = store.searchTweets({ hasMedia: true, limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['3', '4']);
}

// Test 11: has_media: false → メディアなしツイートのみ
{
  const results = store.searchTweets({ hasMedia: false, limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = results.map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '2']);
}

// Test 12: keyword + fromDate + has_media の組み合わせ
{
  const results = store.searchTweets({ keyword: 'TypeScript', fromDate: '2025-01-01', hasMedia: true, limit: 100 });
  assert.strictEqual(results.length, 1);
  assert.strictEqual(results[0]?.id_str, '4');
}

// Test 13: 結果が降順（最新ツイートが先頭）
{
  const results = store.searchTweets({ limit: 1000 });
  for (let i = 1; i < results.length; i++) {
    const prev = results[i - 1];
    const curr = results[i];
    assert.ok(prev !== undefined && curr !== undefined);
    const prevTs = Date.parse(prev.created_at);
    const currTs = Date.parse(curr.created_at);
    assert.ok(prevTs >= currTs, `Results should be descending: ${prev.created_at} >= ${curr.created_at}`);
  }
}

console.log('searchTweets/getTweet: 13/13 tests passed');
