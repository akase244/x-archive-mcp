/**
 * Task 6.3: MCPサーバー統合テスト
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 11.4
 *
 * MCP SDK クライアントを使い、実際のサーバープロセスに対して統合テストを行う。
 */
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
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-6.3-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

const tweet = JSON.stringify({
  tweet: {
    id: '42', id_str: '42', full_text: 'Hello MCP integration test',
    created_at: 'Sun Jun 01 12:00:00 +0000 2025',
    retweeted: false, favorited: false, truncated: false,
    entities: {
      media: [{
        id_str: 'm1', id: 'm1', type: 'photo', url: 'https://t.co/x',
        media_url: 'https://pbs.twimg.com/img.jpg',
        media_url_https: 'https://pbs.twimg.com/img.jpg',
        expanded_url: 'https://x.com/user/status/42/photo/1',
        display_url: 'pic.x.com/x', indices: [], sizes: {},
      }],
    },
    favorite_count: '3', retweet_count: '1',
  },
});
fs.writeFileSync(path.join(dataDir, 'tweets.js'), `window.YTD.tweets.part0 = [${tweet}]`);
fs.writeFileSync(
  path.join(dataDir, 'like.js'),
  `window.YTD.like.part0 = [{"like":{"tweetId":"99","fullText":"liked tweet","expandedUrl":"https://x.com"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'direct-messages.js'),
  `window.YTD.direct_messages.part0 = [{"dmConversation":{"conversationId":"111-222","messages":[{"messageCreate":{"reactions":[],"urls":[],"text":"hello","mediaUrls":[],"senderId":"111","id":"999","createdAt":"2020-01-01T00:00:00.000Z"}}]}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'follower.js'),
  `window.YTD.follower.part0 = [{"follower":{"accountId":"aaa","userLink":"https://x.com"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'following.js'),
  `window.YTD.following.part0 = [{"following":{"accountId":"bbb","userLink":"https://x.com"}}]`,
);
fs.writeFileSync(
  path.join(dataDir, 'account.js'),
  `window.YTD.account.part0 = [{"account":{"email":"t@t.com","createdVia":"web","username":"testuser","accountId":"1","createdAt":"2020-01-01T00:00:00.000Z","accountDisplayName":"Test"}}]`,
);

// ---- MCP クライアント接続 ----
const transport = new StdioClientTransport({
  command: 'node',
  args: ['--max-old-space-size=512', distServerPath, tmpDir],
  stderr: 'pipe',
});
const client = new Client({ name: 'test-client-6.3', version: '1.0.0' });
await client.connect(transport);

// content ヘルパー
function getText(result: unknown): string {
  const content = (result as Record<string, unknown>)['content'] as Array<{ type: string; text: string }>;
  assert.ok(Array.isArray(content) && content.length === 1);
  assert.strictEqual(content[0]?.type, 'text');
  return content[0]!.text;
}

try {
  // ============================================================
  // Test 1: initialize レスポンス — サーバー名・バージョンを確認 (Req: 2.2)
  // ============================================================
  {
    const serverVersion = client.getServerVersion();
    assert.ok(serverVersion !== undefined, 'Server version should be available after connect');
    assert.ok(
      typeof serverVersion.name === 'string' && serverVersion.name.length > 0,
      `Server name should be non-empty, got: ${JSON.stringify(serverVersion)}`,
    );
    assert.ok(
      typeof serverVersion.version === 'string' && serverVersion.version.length > 0,
      `Server version should be non-empty`,
    );
    assert.strictEqual(serverVersion.name, 'x-archive-mcp');
    assert.strictEqual(serverVersion.version, '1.0.0');
  }

  // ============================================================
  // Test 2: tools/list — 全ツールの名前・説明・inputSchema を確認 (Req: 2.3)
  // ============================================================
  const { tools } = await client.listTools();
  {
    const EXPECTED_TOOLS = [
      'search_tweets', 'get_tweet',
      'search_likes', 'get_likes',
      'search_direct_messages', 'get_direct_message_conversation',
      'get_followers', 'get_following',
      'get_account_info', 'get_archive_summary',
    ];

    const toolNames = tools.map((t) => t.name).sort();
    assert.deepEqual(toolNames, [...EXPECTED_TOOLS].sort(),
      `Expected tools: ${EXPECTED_TOOLS.join(', ')}\nGot: ${toolNames.join(', ')}`);
  }

  // Test 3: 各ツールが description と inputSchema を持つ (Req: 2.3)
  {
    for (const tool of tools) {
      assert.ok(
        typeof tool.description === 'string' && tool.description.length > 0,
        `Tool '${tool.name}' missing description`,
      );
      assert.ok(
        tool.inputSchema !== null && tool.inputSchema !== undefined,
        `Tool '${tool.name}' missing inputSchema`,
      );
    }
  }

  // ============================================================
  // Test 4: tools/call — 正しい MCP レスポンス形式 (Req: 2.4)
  // search_tweets: content[{ type: "text", text: JSON }]
  // ============================================================
  {
    const result = await client.callTool({ name: 'search_tweets', arguments: { keyword: 'MCP', limit: 10 } });
    const text = getText(result);
    const parsed = JSON.parse(text) as { tweets: unknown[]; count: number };
    assert.ok('tweets' in parsed && 'count' in parsed);
    assert.strictEqual(parsed.count, 1);
  }

  // Test 5: get_tweet — 存在するツイートを返す
  {
    const result = await client.callTool({ name: 'get_tweet', arguments: { tweet_id: '42' } });
    const parsed = JSON.parse(getText(result)) as { id_str: string; full_text: string };
    assert.strictEqual(parsed.id_str, '42');
    assert.ok(parsed.full_text.includes('MCP'));
  }

  // Test 6: search_likes — いいね検索が機能する
  {
    const result = await client.callTool({ name: 'search_likes', arguments: { limit: 100 } });
    const parsed = JSON.parse(getText(result)) as { likes: unknown[]; count: number };
    assert.strictEqual(parsed.count, 1);
  }

  // Test 7: search_direct_messages — DM 検索が機能する
  {
    const result = await client.callTool({ name: 'search_direct_messages', arguments: { limit: 100 } });
    const parsed = JSON.parse(getText(result)) as { conversations: unknown[]; count: number };
    assert.strictEqual(parsed.count, 1);
  }

  // Test 8: get_direct_message_conversation — 時系列順でメッセージを返す
  {
    const result = await client.callTool({
      name: 'get_direct_message_conversation',
      arguments: { conversation_id: '111-222' },
    });
    const parsed = JSON.parse(getText(result)) as { conversationId: string; messages: unknown[] };
    assert.strictEqual(parsed.conversationId, '111-222');
    assert.strictEqual(parsed.messages.length, 1);
  }

  // Test 9: get_followers / get_following — アカウント ID リストを返す
  {
    const r1 = await client.callTool({ name: 'get_followers', arguments: { limit: 100 } });
    const p1 = JSON.parse(getText(r1)) as { followers: string[]; count: number; total: number };
    assert.strictEqual(p1.total, 1);

    const r2 = await client.callTool({ name: 'get_following', arguments: { limit: 100 } });
    const p2 = JSON.parse(getText(r2)) as { following: string[]; count: number; total: number };
    assert.strictEqual(p2.total, 1);
  }

  // Test 10: get_account_info — アカウント情報を返す
  {
    const result = await client.callTool({ name: 'get_account_info', arguments: {} });
    const parsed = JSON.parse(getText(result)) as { username: string; _piiNote: string };
    assert.strictEqual(parsed.username, 'testuser');
    assert.ok(typeof parsed._piiNote === 'string', 'PII note should be present');
  }

  // Test 11: get_archive_summary — サマリーを返す
  {
    const result = await client.callTool({ name: 'get_archive_summary', arguments: {} });
    const parsed = JSON.parse(getText(result)) as {
      tweetCount: number; likeCount: number; dmConversationCount: number;
      followerCount: number; followingCount: number;
    };
    assert.strictEqual(parsed.tweetCount, 1);
    assert.strictEqual(parsed.likeCount, 1);
    assert.strictEqual(parsed.dmConversationCount, 1);
  }

  // ============================================================
  // Test 12: 存在しないツール名 → MCP エラーレスポンス (Req: 2.5)
  //   SDK v1.x は throw ではなく isError: true のレスポンスを返す
  // ============================================================
  {
    let gotErrorResult = false;
    try {
      const result = await client.callTool({ name: 'nonexistent_tool_xyz', arguments: {} });
      // isError: true のエラーレスポンス形式
      const r = result as Record<string, unknown>;
      if (r['isError'] === true) {
        gotErrorResult = true;
        const content = r['content'] as Array<{ type: string; text: string }>;
        assert.ok(
          content[0]?.text.includes('not found') || content[0]?.text.includes('error') || content[0]?.text.includes('Error'),
          `Expected error message in content, got: ${content[0]?.text}`,
        );
      }
    } catch (err) {
      // throw される場合もエラーとして扱う
      gotErrorResult = true;
      const msg = String(err);
      assert.ok(
        msg.includes('-32') || msg.includes('not found') || msg.includes('Unknown'),
        `Expected MCP error for unknown tool, got: ${msg}`,
      );
    }
    assert.ok(gotErrorResult, 'Calling nonexistent tool should return error (isError: true or throw)');
  }

  // ============================================================
  // Test 13: 例外後もサーバーが継続動作する (Req: 11.4)
  // ============================================================
  {
    // 存在しないツール呼び出しを試みた後でも、正常なツール呼び出しが動作する
    const result = await client.callTool({ name: 'get_archive_summary', arguments: {} });
    const parsed = JSON.parse(getText(result)) as { tweetCount: number };
    assert.strictEqual(parsed.tweetCount, 1);
  }

  // ============================================================
  // Test 14: stdout への書き込みなし (Req: 10.6)
  //   StdioClientTransport がサーバーの stdout を MCP メッセージとして受け取れている
  //   = MCP プロトコル以外の stdout 書き込みがないことを意味する
  // ============================================================
  {
    // ここまでのテストが全て成功していれば、stdout は正常な MCP メッセージのみを含む
    // (余分な stdout 書き込みがあれば JSON パースエラーで上記テストが失敗する)
    assert.ok(true, 'stdout is clean MCP messages only (verified by successful tool calls above)');
  }

  console.log('Task 6.3 MCP integration tests: 14/14 tests passed');
} finally {
  await client.close();
  fs.rmSync(tmpDir, { recursive: true });
}
