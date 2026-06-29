import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAllFiles } from '../index.js';

// テスト用フィクスチャ生成ヘルパー
function makeTweet(id: string, text: string): string {
  return JSON.stringify({
    tweet: {
      id, id_str: id, full_text: text,
      created_at: 'Sun Jun 01 12:00:00 +0000 2025',
      retweeted: false, favorited: false, truncated: false,
      entities: {}, favorite_count: '0', retweet_count: '0',
    },
  });
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-loadall-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

try {
  // フィクスチャファイルの作成
  fs.writeFileSync(
    path.join(dataDir, 'tweets.js'),
    `window.YTD.tweets.part0 = [${makeTweet('1', 'tweet A')},${makeTweet('2', 'tweet B')}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'tweets-part1.js'),
    `window.YTD.tweets.part1 = [${makeTweet('3', 'tweet C')}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'like.js'),
    `window.YTD.like.part0 = [` +
      `{"like":{"tweetId":"100","fullText":"liked A","expandedUrl":"https://a.example.com"}},` +
      `{"like":{"tweetId":"101","fullText":"liked B","expandedUrl":"https://b.example.com"}}` +
    `]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'direct-messages.js'),
    `window.YTD.direct_messages.part0 = [{"dmConversation":{"conversationId":"111-222","messages":[{"messageCreate":{"reactions":[],"urls":[],"text":"hi","mediaUrls":[],"senderId":"111","id":"999","createdAt":"2020-01-01T00:00:00.000Z"}}]}}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'direct-messages-group.js'),
    `window.YTD.direct_messages_group.part0 = [{"dmConversation":{"conversationId":"grp-001","messages":[{"messageCreate":{"reactions":[],"urls":[],"text":"group hi","mediaUrls":[],"senderId":"333","id":"888","createdAt":"2021-01-01T00:00:00.000Z"}}]}}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'follower.js'),
    `window.YTD.follower.part0 = [{"follower":{"accountId":"aaa","userLink":"https://x.com"}},{"follower":{"accountId":"bbb","userLink":"https://x.com"}}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'following.js'),
    `window.YTD.following.part0 = [{"following":{"accountId":"ccc","userLink":"https://x.com"}}]`,
  );
  fs.writeFileSync(
    path.join(dataDir, 'account.js'),
    `window.YTD.account.part0 = [{"account":{"email":"test@example.com","createdVia":"web","username":"testuser","accountId":"12345","createdAt":"2009-11-20T18:17:18.000Z","accountDisplayName":"Test User"}}]`,
  );
  // 非JSファイルは無視される
  fs.writeFileSync(path.join(dataDir, 'README.txt'), 'readme');
  // 不正なJSONファイルはスキップされる
  fs.writeFileSync(path.join(dataDir, 'broken.js'), 'window.YTD.broken.part0 = [invalid json}');

  const data = await loadAllFiles(tmpDir);

  // Test 1: tweets.js (2件) + tweets-part1.js (1件) が結合される
  assert.strictEqual(data.tweets.size, 3, `Expected 3 tweets, got ${data.tweets.size}`);
  assert.ok(data.tweets.has('1'));
  assert.ok(data.tweets.has('2'));
  assert.ok(data.tweets.has('3'));
  assert.strictEqual(data.tweets.get('1')?.full_text, 'tweet A');

  // Test 2: いいねが正しく読み込まれる
  assert.strictEqual(data.likes.length, 2);
  assert.strictEqual(data.likes[0]?.tweetId, '100');

  // Test 3: 1対1 DM とグループ DM が両方 dmConversations に含まれる
  assert.strictEqual(data.dmConversations.size, 2);
  assert.ok(data.dmConversations.has('111-222'));
  assert.ok(data.dmConversations.has('grp-001'));

  // Test 4: フォロワーが読み込まれる
  assert.strictEqual(data.followers.length, 2);
  assert.deepEqual([...data.followers], ['aaa', 'bbb']);

  // Test 5: フォロー中が読み込まれる
  assert.strictEqual(data.following.length, 1);
  assert.strictEqual(data.following[0], 'ccc');

  // Test 6: アカウント情報が読み込まれる
  assert.notStrictEqual(data.account, null);
  assert.strictEqual(data.account?.username, 'testuser');
  assert.strictEqual(data.account?.accountId, '12345');

  // Test 7: 不正JSONファイルがあってもプロセスが継続する（例外なし）
  // (loadAllFiles が正常に完了した時点でこのテストはパス)

  console.log('loadAllFiles: 7/7 tests passed');
} finally {
  fs.rmSync(tmpDir, { recursive: true });
}
