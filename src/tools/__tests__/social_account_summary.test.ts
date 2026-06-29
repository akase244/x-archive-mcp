import assert from 'node:assert/strict';
import type { ArchiveData } from '../../types/archive.js';
import { ArchiveStore } from '../../store/index.js';
import { GetFollowersSchema, GetFollowingSchema, handleGetFollowers, handleGetFollowing } from '../social.js';
import { GetAccountInfoSchema, handleGetAccountInfo } from '../account.js';
import { GetArchiveSummarySchema, handleGetArchiveSummary } from '../summary.js';

const testData: ArchiveData = {
  tweets: new Map(),
  likes: [{ tweetId: '1', fullText: 'x', expandedUrl: 'https://x.com' }],
  dmConversations: new Map([['c1', { conversationId: 'c1', messages: [] }]]),
  followers: ['aaa', 'bbb', 'ccc', 'ddd', 'eee'],
  following: ['fff', 'ggg'],
  account: {
    email: 'test@example.com', createdVia: 'web',
    username: 'testuser', accountId: '12345',
    createdAt: '2009-11-20T18:17:18.000Z', accountDisplayName: 'Test User',
  },
};
const store = new ArchiveStore(testData);

// ============================================================
// get_followers
// ============================================================

// Test 1: GetFollowersSchema - limit のデフォルトは 100
{
  assert.strictEqual(GetFollowersSchema.parse({}).limit, 100);
}

// Test 2: limit=0 は拒否
{
  assert.ok(!GetFollowersSchema.safeParse({ limit: 0 }).success);
}

// Test 3: handleGetFollowers - フォロワー ID リストと total を返す
{
  const resp = handleGetFollowers(store, GetFollowersSchema.parse({ limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { followers: string[]; count: number; total: number };
  assert.deepEqual(parsed.followers, ['aaa', 'bbb', 'ccc', 'ddd', 'eee']);
  assert.strictEqual(parsed.count, 5);
  assert.strictEqual(parsed.total, 5);
}

// Test 4: limit が機能する（count は絞り込み後, total は全件数）
{
  const resp = handleGetFollowers(store, GetFollowersSchema.parse({ limit: 3 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { followers: string[]; count: number; total: number };
  assert.strictEqual(parsed.count, 3);
  assert.strictEqual(parsed.total, 5);  // total は常に全件
  assert.deepEqual(parsed.followers, ['aaa', 'bbb', 'ccc']);
}

// ============================================================
// get_following
// ============================================================

// Test 5: GetFollowingSchema - limit のデフォルトは 100
{
  assert.strictEqual(GetFollowingSchema.parse({}).limit, 100);
}

// Test 6: handleGetFollowing - フォロー中 ID リストと total を返す
{
  const resp = handleGetFollowing(store, GetFollowingSchema.parse({ limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { following: string[]; count: number; total: number };
  assert.deepEqual(parsed.following, ['fff', 'ggg']);
  assert.strictEqual(parsed.count, 2);
  assert.strictEqual(parsed.total, 2);
}

// Test 7: limit が機能する
{
  const resp = handleGetFollowing(store, GetFollowingSchema.parse({ limit: 1 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { following: string[]; count: number; total: number };
  assert.strictEqual(parsed.count, 1);
  assert.strictEqual(parsed.total, 2);
}

// ============================================================
// get_account_info
// ============================================================

// Test 8: GetAccountInfoSchema - 引数なしで有効
{
  assert.ok(GetAccountInfoSchema.safeParse({}).success);
}

// Test 9: handleGetAccountInfo - アカウント情報を返す
{
  const resp = handleGetAccountInfo(store, {});
  const parsed = JSON.parse(resp.content[0]!.text) as {
    username: string; accountDisplayName: string; accountId: string;
    createdAt: string; createdVia: string; email: string; _piiNote?: string;
  };
  assert.strictEqual(parsed.username, 'testuser');
  assert.strictEqual(parsed.accountDisplayName, 'Test User');
  assert.strictEqual(parsed.accountId, '12345');
  assert.ok('createdAt' in parsed);
  assert.ok('createdVia' in parsed);
}

// Test 10: メールアドレスが含まれる場合は PII の注記を含む
{
  const resp = handleGetAccountInfo(store, {});
  const parsed = JSON.parse(resp.content[0]!.text) as { email: string; _piiNote?: string };
  assert.strictEqual(parsed.email, 'test@example.com');
  assert.ok(typeof parsed._piiNote === 'string' && parsed._piiNote.length > 0,
    'Should include _piiNote when email is present');
}

// Test 11: account が null の場合はエラーレスポンス
{
  const noAccountStore = new ArchiveStore({ ...testData, account: null });
  const resp = handleGetAccountInfo(noAccountStore, {});
  const parsed = JSON.parse(resp.content[0]!.text) as { error: string };
  assert.ok(typeof parsed.error === 'string');
}

// ============================================================
// get_archive_summary
// ============================================================

// Test 12: GetArchiveSummarySchema - 引数なしで有効
{
  assert.ok(GetArchiveSummarySchema.safeParse({}).success);
}

// Test 13: handleGetArchiveSummary - サマリー全フィールドを返す
{
  const resp = handleGetArchiveSummary(store, {});
  const parsed = JSON.parse(resp.content[0]!.text) as {
    tweetCount: number; likeCount: number; dmConversationCount: number;
    followerCount: number; followingCount: number;
    oldestTweetAt: string | null; newestTweetAt: string | null;
  };
  assert.strictEqual(parsed.tweetCount, 0);
  assert.strictEqual(parsed.likeCount, 1);
  assert.strictEqual(parsed.dmConversationCount, 1);
  assert.strictEqual(parsed.followerCount, 5);
  assert.strictEqual(parsed.followingCount, 2);
  assert.ok('oldestTweetAt' in parsed);
  assert.ok('newestTweetAt' in parsed);
}

// Test 14: handleGetArchiveSummary - 応答が 1ms 以内（事前計算済み）
{
  const t0 = Date.now();
  for (let i = 0; i < 100; i++) handleGetArchiveSummary(store, {});
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 100, `100 calls should complete in <100ms, took ${elapsed}ms`);
}

// Test 15: すべてのハンドラーが content[0].type === 'text' を返す
{
  const responses = [
    handleGetFollowers(store, GetFollowersSchema.parse({})),
    handleGetFollowing(store, GetFollowingSchema.parse({})),
    handleGetAccountInfo(store, {}),
    handleGetArchiveSummary(store, {}),
  ];
  for (const resp of responses) {
    assert.strictEqual(resp.content.length, 1);
    assert.strictEqual(resp.content[0]?.type, 'text');
    assert.doesNotThrow(() => JSON.parse(resp.content[0]!.text));
  }
}

console.log('Social/Account/Summary Tools: 15/15 tests passed');
