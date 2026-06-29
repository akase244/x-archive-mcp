import assert from 'node:assert/strict';
import type { ArchiveData, TweetEntity } from '../../types/archive.js';
import { ArchiveStore } from '../index.js';

// テスト用ツイートビルダー
function makeTweet(id: string, createdAt: string): TweetEntity {
  return {
    id, id_str: id, full_text: `tweet ${id}`,
    created_at: createdAt,
    retweeted: false, favorited: false, truncated: false,
    entities: {}, favorite_count: '0', retweet_count: '0',
  };
}

// 既知の日付を持つテストデータ
// oldest: "Mon Jan 01 00:00:00 +0000 2010"
// newest: "Sun Jun 01 12:00:00 +0000 2025"
const tweetOld = makeTweet('1', 'Fri Jan 01 00:00:00 +0000 2010');
const tweetMid = makeTweet('2', 'Tue Jun 15 12:00:00 +0000 2021');
const tweetNew = makeTweet('3', 'Sun Jun 01 12:00:00 +0000 2025');

const testData: ArchiveData = {
  tweets: new Map([
    [tweetOld.id_str, tweetOld],
    [tweetMid.id_str, tweetMid],
    [tweetNew.id_str, tweetNew],
  ]),
  likes: [
    { tweetId: '100', fullText: 'liked', expandedUrl: 'https://x.com' },
    { tweetId: '101', fullText: 'liked2', expandedUrl: 'https://x.com' },
  ],
  dmConversations: new Map([
    ['conv-1', { conversationId: 'conv-1', messages: [] }],
  ]),
  followers: ['aaa', 'bbb', 'ccc'],
  following: ['ddd'],
  account: {
    email: 'test@example.com', createdVia: 'web',
    username: 'testuser', accountId: '12345',
    createdAt: '2009-11-20T18:17:18.000Z', accountDisplayName: 'Test User',
  },
};

const store = new ArchiveStore(testData);
const summary = store.getArchiveSummary();

// Test 1: tweetCount が正しい
assert.strictEqual(summary.tweetCount, 3, `tweetCount: expected 3, got ${summary.tweetCount}`);

// Test 2: likeCount が正しい
assert.strictEqual(summary.likeCount, 2, `likeCount: expected 2, got ${summary.likeCount}`);

// Test 3: dmConversationCount が正しい
assert.strictEqual(summary.dmConversationCount, 1, `dmConversationCount: expected 1, got ${summary.dmConversationCount}`);

// Test 4: followerCount / followingCount が正しい
assert.strictEqual(summary.followerCount, 3, `followerCount: expected 3`);
assert.strictEqual(summary.followingCount, 1, `followingCount: expected 1`);

// Test 5: oldestTweetAt が ISO 8601 で 2010 年の日付
assert.ok(summary.oldestTweetAt !== null, 'oldestTweetAt should not be null');
assert.ok(
  summary.oldestTweetAt.startsWith('2010-01-01'),
  `oldestTweetAt: expected 2010-01-01..., got ${summary.oldestTweetAt}`,
);

// Test 6: newestTweetAt が ISO 8601 で 2025 年の日付
assert.ok(summary.newestTweetAt !== null, 'newestTweetAt should not be null');
assert.ok(
  summary.newestTweetAt.startsWith('2025-06-01'),
  `newestTweetAt: expected 2025-06-01..., got ${summary.newestTweetAt}`,
);

// Test 7: ツイートが空のときは null を返す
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

// Test 8: getArchiveSummary が 1 秒以内に返る（事前計算済み）
{
  const start = Date.now();
  for (let i = 0; i < 1000; i++) store.getArchiveSummary();
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 1000, `getArchiveSummary should be fast, took ${elapsed}ms for 1000 calls`);
}

// Test 9: サマリーオブジェクトが frozen（イミュータブル）
assert.ok(Object.isFrozen(summary), 'summary should be frozen');

console.log('ArchiveStore init: 9/9 tests passed');
