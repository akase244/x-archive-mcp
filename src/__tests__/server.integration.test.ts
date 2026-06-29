import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distServerPath = path.resolve(__dirname, '../../dist/server.js');

// ---- 最小テストアーカイブ ----
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-integration-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

const tweet = JSON.stringify({
  tweet: {
    id: '1', id_str: '1', full_text: 'Hello TypeScript',
    created_at: 'Sun Jun 01 12:00:00 +0000 2025',
    retweeted: false, favorited: false, truncated: false,
    entities: {}, favorite_count: '5', retweet_count: '2',
  },
});
fs.writeFileSync(path.join(dataDir, 'tweets.js'), `window.YTD.tweets.part0 = [${tweet}]`);
fs.writeFileSync(
  path.join(dataDir, 'account.js'),
  `window.YTD.account.part0 = [{"account":{"email":"test@example.com","createdVia":"web","username":"testuser","accountId":"12345","createdAt":"2020-01-01T00:00:00.000Z","accountDisplayName":"Test"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'like.js'),
  `window.YTD.like.part0 = [{"like":{"tweetId":"999","fullText":"liked","expandedUrl":"https://x.com"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'follower.js'),
  `window.YTD.follower.part0 = [{"follower":{"accountId":"aaa","userLink":"https://x.com"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'following.js'),
  `window.YTD.following.part0 = [{"following":{"accountId":"bbb","userLink":"https://x.com"}}]`,
);

// ---- MCP クライアント経由でサーバーを起動 ----
const transport = new StdioClientTransport({
  command: 'node',
  args: ['--max-old-space-size=512', distServerPath, tmpDir],
  stderr: 'pipe',
});

const client = new Client({ name: 'test-client', version: '1.0.0' });
await client.connect(transport);

try {
  // Test 1: tools/list が全 10 ツールを返す
  const { tools } = await client.listTools();
  const toolNames = tools.map((t) => t.name).sort();

  const expectedTools = [
    'get_account_info',
    'get_archive_summary',
    'get_direct_message_conversation',
    'get_followers',
    'get_following',
    'get_likes',
    'get_tweet',
    'search_direct_messages',
    'search_likes',
    'search_tweets',
  ].sort();

  assert.deepEqual(toolNames, expectedTools,
    `Tool list mismatch.\nExpected: ${expectedTools.join(', ')}\nGot: ${toolNames.join(', ')}`);

  // Test 2: 各ツールが description と inputSchema を持つ
  for (const tool of tools) {
    assert.ok(tool.description && tool.description.length > 0,
      `Tool '${tool.name}' should have a description`);
    assert.ok(tool.inputSchema, `Tool '${tool.name}' should have inputSchema`);
  }

  // SDK の callTool は union 型のため unknown 経由でアクセスする
  function getTextContent(result: unknown): string {
    const content = (result as Record<string, unknown>)['content'] as Array<{ type: string; text: string }>;
    assert.ok(Array.isArray(content) && content.length > 0, 'Expected content array');
    assert.strictEqual(content[0]?.type, 'text');
    return content[0]!.text;
  }

  // Test 3: search_tweets が有効な MCP レスポンスを返す
  const searchResult = await client.callTool({
    name: 'search_tweets',
    arguments: { keyword: 'TypeScript', limit: 10 },
  });
  const searchParsed = JSON.parse(getTextContent(searchResult)) as { tweets: unknown[]; count: number };
  assert.strictEqual(searchParsed.count, 1);

  // Test 4: get_tweet が存在するツイートを返す
  const getResult = await client.callTool({ name: 'get_tweet', arguments: { tweet_id: '1' } });
  const getParsed = JSON.parse(getTextContent(getResult)) as { id_str: string };
  assert.strictEqual(getParsed.id_str, '1');

  // Test 5: get_tweet に存在しない ID → エラーメッセージ（サーバーは継続動作）
  const notFoundResult = await client.callTool({ name: 'get_tweet', arguments: { tweet_id: '99999' } });
  const notFoundParsed = JSON.parse(getTextContent(notFoundResult)) as { error: string };
  assert.ok(typeof notFoundParsed.error === 'string');

  // Test 6: get_archive_summary が正しいサマリーを返す
  const summaryResult = await client.callTool({ name: 'get_archive_summary', arguments: {} });
  const summaryParsed = JSON.parse(getTextContent(summaryResult)) as { tweetCount: number };
  assert.strictEqual(summaryParsed.tweetCount, 1);

  // Test 7: 不正な引数（limit=0）→ SDK がバリデーションエラーを返す or ハンドラーがエラーレスポンスを返す
  // zod バリデーションは SDK により自動処理されるため、エラーが発生しても接続は維持される
  try {
    await client.callTool({ name: 'search_tweets', arguments: { limit: 0 } });
    // エラーか通常レスポンスどちらでも可 — サーバーが継続動作していれば OK
  } catch {
    // MCP エラーレスポンス（接続は維持）
  }

  // Test 8: サーバーがまだ生きていること（サマリー再取得できる）
  const aliveCheck = await client.callTool({ name: 'get_archive_summary', arguments: {} });
  const aliveContent = (aliveCheck as Record<string, unknown>)['content'] as Array<{ type: string }>;
  assert.strictEqual(aliveContent[0]?.type, 'text');

  console.log('MCP Integration: 8/8 tests passed');
} finally {
  await client.close();
  fs.rmSync(tmpDir, { recursive: true });
}
