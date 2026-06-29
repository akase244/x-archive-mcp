/**
 * Task 6.2: ArchiveStore ユニットテスト
 * Requirements: 3.1–3.8, 4.1, 4.2, 5.5, 6.1, 6.2, 8.1, 8.2, 8.3, 11.3
 *
 * TDD フェーズで実装済みのテストを要件ごとに明示的に確認する。
 */
import assert from 'node:assert/strict';
import type { ArchiveData, TweetEntity, DMConversationEntity } from '../../types/archive.js';
import { ArchiveStore } from '../index.js';

// ---- テストデータ構築 ----

function makeTweet(id: string, text: string, createdAt: string, hasMedia = false): TweetEntity {
  return {
    id, id_str: id, full_text: text, created_at: createdAt,
    retweeted: false, favorited: false, truncated: false,
    entities: hasMedia
      ? { media: [{ id_str: 'm', id: 'm', type: 'photo', url: 'u', media_url: 'u', media_url_https: 'u', expanded_url: 'u', display_url: 'u', indices: [], sizes: {} }] }
      : {},
    favorite_count: '0', retweet_count: '0',
  };
}

function makeDM(id: string, text: string): DMConversationEntity {
  return {
    conversationId: id,
    messages: [{
      messageCreate: {
        reactions: [], urls: [], mediaUrls: [], senderId: '111',
        text, id: `${id}-m1`, createdAt: '2020-01-01T00:00:00.000Z',
      },
    }],
  };
}

const tweets = [
  makeTweet('1', 'Hello TypeScript world', 'Wed Jan 01 00:00:00 +0000 2020'),
  makeTweet('2', 'Node.js rocks', 'Wed Jun 15 12:00:00 +0000 2022'),
  makeTweet('3', 'TypeScript tips', 'Tue Dec 31 23:59:59 +0000 2024', true),
  makeTweet('4', 'Media post here', 'Sun Jun 01 12:00:00 +0000 2025', true),
];

const testData: ArchiveData = {
  tweets: new Map(tweets.map((t) => [t.id_str, t])),
  likes: [
    { tweetId: '100', fullText: 'TypeScript liked', expandedUrl: 'https://a.com' },
    { tweetId: '101', fullText: 'Another liked', expandedUrl: 'https://b.com' },
  ],
  dmConversations: new Map([
    ['dm-1', makeDM('dm-1', 'Hello friend')],
    ['dm-2', makeDM('dm-2', 'TypeScript discussion')],
  ]),
  followers: ['aaa', 'bbb', 'ccc'],
  following: ['ddd', 'eee'],
  account: {
    email: 'test@x.com', createdVia: 'web', username: 'testuser',
    accountId: '12345', createdAt: '2009-11-20T18:17:18.000Z',
    accountDisplayName: 'Test User',
  },
};

const store = new ArchiveStore(testData);

// ============================================================
// searchTweets: キーワード検索 (Req: 3.1)
// ============================================================

// Test 1: キーワードにマッチするツイートを返す
{
  const results = store.searchTweets({ keyword: 'TypeScript', limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '3']);
}

// Test 2: 存在しないキーワード → 空配列
{
  const results = store.searchTweets({ keyword: 'zzz_no_match', limit: 100 });
  assert.strictEqual(results.length, 0);
}

// ============================================================
// searchTweets: 日付範囲フィルタ (Req: 3.2)
// ============================================================

// Test 3: fromDate フィルタ (指定日以降のみ)
{
  const results = store.searchTweets({ fromDate: '2023-01-01', limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['3', '4']);
}

// Test 4: toDate フィルタ (指定日以前のみ)
{
  const results = store.searchTweets({ toDate: '2022-12-31', limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '2']);
}

// Test 5: fromDate + toDate の範囲フィルタ
{
  const results = store.searchTweets({ fromDate: '2022-01-01', toDate: '2025-01-01', limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['2', '3']);
}

// ============================================================
// searchTweets: has_media フィルタ (Req: 3.8)
// ============================================================

// Test 6: has_media: true → メディア付きツイートのみ
{
  const results = store.searchTweets({ hasMedia: true, limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['3', '4']);
}

// Test 7: has_media: false → メディアなしツイートのみ
{
  const results = store.searchTweets({ hasMedia: false, limit: 100 });
  assert.strictEqual(results.length, 2);
  const ids = [...results].map((t) => t.id_str).sort();
  assert.deepEqual(ids, ['1', '2']);
}

// ============================================================
// searchTweets: limit 切り詰め (Req: 3.3, 11.3)
// ============================================================

// Test 8: limit で結果を切り詰める
{
  const results = store.searchTweets({ limit: 2 });
  assert.strictEqual(results.length, 2);
}

// Test 9: 結果は降順（最新ツイートが先頭）(Req: 3.3)
{
  const results = store.searchTweets({ limit: 100 });
  assert.strictEqual(results[0]?.id_str, '4'); // 最新
  assert.strictEqual(results[results.length - 1]?.id_str, '1'); // 最古
}

// ============================================================
// getTweet: ID による取得 (Req: 3.4, 3.5)
// ============================================================

// Test 10: 存在するツイート ID → TweetEntity を返す
{
  const tweet = store.getTweet('1');
  assert.ok(tweet !== undefined);
  assert.strictEqual(tweet.full_text, 'Hello TypeScript world');
}

// Test 11: 存在しないツイート ID → undefined を返す (Req: 3.5)
{
  assert.strictEqual(store.getTweet('99999'), undefined);
  assert.strictEqual(store.getTweet(''), undefined);
}

// ============================================================
// getLikes / searchLikes (Req: 4.1, 4.2)
// ============================================================

// Test 12: getLikes が全いいねを返す
{
  const likes = store.getLikes({ limit: 100 });
  assert.strictEqual(likes.length, 2);
}

// Test 13: searchLikes のキーワードフィルタ
{
  const likes = store.searchLikes({ keyword: 'TypeScript', limit: 100 });
  assert.strictEqual(likes.length, 1);
  assert.strictEqual(likes[0]?.tweetId, '100');
}

// ============================================================
// getDMConversation: 存在しない会話 ID (Req: 5.5)
// ============================================================

// Test 14: 存在する会話 ID → DMConversationEntity を返す
{
  const conv = store.getDMConversation('dm-1');
  assert.ok(conv !== undefined);
  assert.strictEqual(conv.conversationId, 'dm-1');
}

// Test 15: 存在しない会話 ID → undefined を返す (Req: 5.5)
{
  assert.strictEqual(store.getDMConversation('nonexistent-999'), undefined);
}

// ============================================================
// getFollowers / getFollowing (Req: 6.1, 6.2)
// ============================================================

// Test 16: getFollowers がフォロワー ID リストを返す
{
  const followers = store.getFollowers({ limit: 100 });
  assert.deepEqual([...followers], ['aaa', 'bbb', 'ccc']);
}

// Test 17: getFollowing がフォロー中 ID リストを返す
{
  const following = store.getFollowing({ limit: 100 });
  assert.deepEqual([...following], ['ddd', 'eee']);
}

// ============================================================
// getArchiveSummary: 事前計算サマリー (Req: 8.1, 8.2, 8.3)
// ============================================================

// Test 18: サマリーに全データ種別の件数が含まれる (Req: 8.1)
{
  const summary = store.getArchiveSummary();
  assert.strictEqual(summary.tweetCount, 4);
  assert.strictEqual(summary.likeCount, 2);
  assert.strictEqual(summary.dmConversationCount, 2);
  assert.strictEqual(summary.followerCount, 3);
  assert.strictEqual(summary.followingCount, 2);
}

// Test 19: サマリーにツイートの日付範囲が含まれる (Req: 8.2)
{
  const summary = store.getArchiveSummary();
  assert.ok(summary.oldestTweetAt !== null);
  assert.ok(summary.newestTweetAt !== null);
  assert.ok(summary.oldestTweetAt!.startsWith('2020-'));
  assert.ok(summary.newestTweetAt!.startsWith('2026-'));
}

// Test 20: getArchiveSummary が 1 秒以内に返る（事前計算済み）(Req: 8.3)
{
  const t0 = Date.now();
  for (let i = 0; i < 10000; i++) store.getArchiveSummary();
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 1000, `10000 getArchiveSummary calls took ${elapsed}ms (should be <1000ms)`);
}

// Test 21: ツイートが空のときサマリーの日付は null
{
  const emptyStore = new ArchiveStore({
    tweets: new Map(), likes: [], dmConversations: new Map(),
    followers: [], following: [], account: null,
  });
  const s = emptyStore.getArchiveSummary();
  assert.strictEqual(s.oldestTweetAt, null);
  assert.strictEqual(s.newestTweetAt, null);
  assert.strictEqual(s.tweetCount, 0);
}

console.log('Task 6.2 ArchiveStore unit tests: 21/21 tests passed');
