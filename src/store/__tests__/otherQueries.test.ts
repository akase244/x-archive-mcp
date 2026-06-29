import assert from 'node:assert/strict';
import type { ArchiveData, DMConversationEntity } from '../../types/archive.js';
import { ArchiveStore } from '../index.js';

function makeDM(id: string, messages: Array<{ senderId: string; text: string }>): DMConversationEntity {
  return {
    conversationId: id,
    messages: messages.map((m, i) => ({
      messageCreate: {
        reactions: [], urls: [], mediaUrls: [],
        senderId: m.senderId, text: m.text,
        id: `${id}-msg-${i}`,
        createdAt: `2020-01-0${i + 1}T00:00:00.000Z`,
      },
    })),
  };
}

const testData: ArchiveData = {
  tweets: new Map(),
  likes: [
    { tweetId: '100', fullText: 'TypeScript is amazing', expandedUrl: 'https://a.com' },
    { tweetId: '101', fullText: 'Hello Node.js', expandedUrl: 'https://b.com' },
    { tweetId: '102', fullText: 'TypeScript rocks', expandedUrl: 'https://c.com' },
    { tweetId: '103', fullText: 'Python is cool', expandedUrl: 'https://d.com' },
  ],
  dmConversations: new Map([
    ['dm-1', makeDM('dm-1', [
      { senderId: '111', text: 'Hello there TypeScript' },
      { senderId: '222', text: 'Yes indeed' },
    ])],
    ['dm-2', makeDM('dm-2', [
      { senderId: '333', text: 'Meeting at noon' },
    ])],
    ['grp-1', makeDM('grp-1', [
      { senderId: '111', text: 'Group TypeScript discussion' },
      { senderId: '444', text: 'Great stuff' },
    ])],
  ]),
  followers: ['aaa', 'bbb', 'ccc', 'ddd'],
  following: ['eee', 'fff'],
  account: {
    email: 'test@example.com', createdVia: 'web',
    username: 'testuser', accountId: '12345',
    createdAt: '2009-11-20T18:17:18.000Z', accountDisplayName: 'Test User',
  },
};

const store = new ArchiveStore(testData);

// ============================================================
// getLikes
// ============================================================

// Test 1: getLikes が全件返す（limit内）
{
  const result = store.getLikes({ limit: 100 });
  assert.strictEqual(result.length, 4);
}

// Test 2: getLikes の limit が機能する
{
  const result = store.getLikes({ limit: 2 });
  assert.strictEqual(result.length, 2);
  assert.strictEqual(result[0]?.tweetId, '100');
}

// ============================================================
// searchLikes
// ============================================================

// Test 3: keyword でいいねを絞り込む
{
  const result = store.searchLikes({ keyword: 'TypeScript', limit: 100 });
  assert.strictEqual(result.length, 2);
  const ids = result.map((l) => l.tweetId).sort();
  assert.deepEqual(ids, ['100', '102']);
}

// Test 4: 存在しないキーワード → 空配列
{
  const result = store.searchLikes({ keyword: 'zzz_no_match', limit: 100 });
  assert.strictEqual(result.length, 0);
}

// Test 5: keyword なし → 全件（limit まで）
{
  const result = store.searchLikes({ limit: 3 });
  assert.strictEqual(result.length, 3);
}

// ============================================================
// searchDMs
// ============================================================

// Test 6: keyword でDMを絞り込む（1対1・グループ両方対象）
{
  const result = store.searchDMs({ keyword: 'TypeScript', limit: 100 });
  assert.strictEqual(result.length, 2);
  const ids = result.map((d) => d.conversationId).sort();
  assert.deepEqual(ids, ['dm-1', 'grp-1']);
}

// Test 7: keyword なし → 全会話を返す（limit まで）
{
  const result = store.searchDMs({ limit: 100 });
  assert.strictEqual(result.length, 3);
}

// Test 8: DM検索の limit が機能する
{
  const result = store.searchDMs({ limit: 1 });
  assert.strictEqual(result.length, 1);
}

// Test 9: 存在しないキーワード → 空配列
{
  const result = store.searchDMs({ keyword: 'zzz_no_match', limit: 100 });
  assert.strictEqual(result.length, 0);
}

// ============================================================
// getDMConversation
// ============================================================

// Test 10: 存在する会話IDで会話を返す
{
  const conv = store.getDMConversation('dm-1');
  assert.ok(conv !== undefined);
  assert.strictEqual(conv.conversationId, 'dm-1');
  assert.strictEqual(conv.messages.length, 2);
}

// Test 11: 存在しない会話IDは undefined を返す
{
  const conv = store.getDMConversation('nonexistent-id');
  assert.strictEqual(conv, undefined);
}

// ============================================================
// getFollowers / getFollowing
// ============================================================

// Test 12: getFollowers が accountId リストを返す
{
  const result = store.getFollowers({ limit: 100 });
  assert.deepEqual([...result], ['aaa', 'bbb', 'ccc', 'ddd']);
}

// Test 13: getFollowers の limit が機能する
{
  const result = store.getFollowers({ limit: 2 });
  assert.strictEqual(result.length, 2);
  assert.deepEqual([...result], ['aaa', 'bbb']);
}

// Test 14: getFollowing が accountId リストを返す
{
  const result = store.getFollowing({ limit: 100 });
  assert.deepEqual([...result], ['eee', 'fff']);
}

// Test 15: getFollowing の limit が機能する
{
  const result = store.getFollowing({ limit: 1 });
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0], 'eee');
}

// ============================================================
// getAccountInfo
// ============================================================

// Test 16: アカウント情報を返す
{
  const account = store.getAccountInfo();
  assert.ok(account !== undefined);
  assert.strictEqual(account.username, 'testuser');
  assert.strictEqual(account.accountId, '12345');
}

// Test 17: account が null のとき undefined を返す
{
  const emptyStore = new ArchiveStore({
    tweets: new Map(), likes: [], dmConversations: new Map(),
    followers: [], following: [], account: null,
  });
  assert.strictEqual(emptyStore.getAccountInfo(), undefined);
}

console.log('likes/DM/social/account queries: 17/17 tests passed');
