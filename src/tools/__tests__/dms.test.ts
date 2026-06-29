import assert from 'node:assert/strict';
import type { ArchiveData, DMConversationEntity } from '../../types/archive.js';
import { ArchiveStore } from '../../store/index.js';
import {
  SearchDMsSchema,
  GetDMConversationSchema,
  handleSearchDMs,
  handleGetDMConversation,
} from '../dms.js';

function makeDM(id: string, msgs: Array<{ senderId: string; text: string; createdAt: string }>): DMConversationEntity {
  return {
    conversationId: id,
    messages: msgs.map((m, i) => ({
      messageCreate: {
        reactions: [], urls: [], mediaUrls: [],
        senderId: m.senderId, text: m.text,
        id: `${id}-${i}`, createdAt: m.createdAt,
      },
    })),
  };
}

// dm-1: 1対1 DM (TypeScript in message)
// dm-2: 1対1 DM (no keyword match)
// grp-1: グループ DM (TypeScript in message)
const testData: ArchiveData = {
  tweets: new Map(), likes: [], followers: [], following: [], account: null,
  dmConversations: new Map([
    ['dm-1', makeDM('dm-1', [
      { senderId: '111', text: 'Hello there TypeScript fan', createdAt: '2020-03-01T09:00:00.000Z' },
      { senderId: '222', text: 'Indeed!', createdAt: '2020-03-01T09:05:00.000Z' },
      { senderId: '111', text: 'Love TypeScript', createdAt: '2020-03-01T08:00:00.000Z' }, // 古い順に並んでいない
    ])],
    ['dm-2', makeDM('dm-2', [
      { senderId: '333', text: 'Meeting at noon', createdAt: '2021-06-15T12:00:00.000Z' },
    ])],
    ['grp-1', makeDM('grp-1', [
      { senderId: '111', text: 'Group TypeScript discussion', createdAt: '2022-01-01T10:00:00.000Z' },
      { senderId: '444', text: 'Great stuff', createdAt: '2022-01-01T10:05:00.000Z' },
    ])],
  ]),
};
const store = new ArchiveStore(testData);

// ---- zod スキーマ ----

// Test 1: SearchDMsSchema - limit のデフォルト値は 100
{
  const result = SearchDMsSchema.parse({});
  assert.strictEqual(result.limit, 100);
}

// Test 2: SearchDMsSchema - limit=0 は拒否
{
  assert.ok(!SearchDMsSchema.safeParse({ limit: 0 }).success);
}

// Test 3: GetDMConversationSchema - conversation_id が必須
{
  assert.ok(!GetDMConversationSchema.safeParse({}).success);
}

// Test 4: GetDMConversationSchema - 有効な入力
{
  assert.ok(GetDMConversationSchema.safeParse({ conversation_id: 'dm-1' }).success);
}

// ---- handleSearchDMs ----

// Test 5: keyword で 1対1・グループ DM を横断検索
{
  const resp = handleSearchDMs(store, SearchDMsSchema.parse({ keyword: 'TypeScript', limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { conversations: Array<{ conversationId: string }>, count: number };
  assert.strictEqual(parsed.count, 2);
  const ids = parsed.conversations.map((c) => c.conversationId).sort();
  assert.deepEqual(ids, ['dm-1', 'grp-1']);
}

// Test 6: keyword なし → 全会話を返す
{
  const resp = handleSearchDMs(store, SearchDMsSchema.parse({ limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { conversations: unknown[], count: number };
  assert.strictEqual(parsed.count, 3);
}

// Test 7: limit が機能する
{
  const resp = handleSearchDMs(store, SearchDMsSchema.parse({ limit: 1 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { conversations: unknown[], count: number };
  assert.strictEqual(parsed.count, 1);
}

// Test 8: 存在しないキーワード → 空配列
{
  const resp = handleSearchDMs(store, SearchDMsSchema.parse({ keyword: 'zzz_no_match', limit: 100 }));
  const parsed = JSON.parse(resp.content[0]!.text) as { conversations: unknown[], count: number };
  assert.strictEqual(parsed.count, 0);
}

// ---- handleGetDMConversation ----

// Test 9: 存在する会話 ID → 会話と全メッセージを返す
{
  const resp = handleGetDMConversation(store, { conversation_id: 'dm-1' });
  assert.strictEqual(resp.content[0]?.type, 'text');
  const parsed = JSON.parse(resp.content[0]!.text) as {
    conversationId: string;
    messages: Array<{ id: string; senderId: string; text: string; createdAt: string }>;
  };
  assert.strictEqual(parsed.conversationId, 'dm-1');
  assert.strictEqual(parsed.messages.length, 3);
}

// Test 10: メッセージが時系列順（createdAt 昇順）で返る
{
  const resp = handleGetDMConversation(store, { conversation_id: 'dm-1' });
  const parsed = JSON.parse(resp.content[0]!.text) as {
    messages: Array<{ createdAt: string }>;
  };
  const timestamps = parsed.messages.map((m) => new Date(m.createdAt).getTime());
  for (let i = 1; i < timestamps.length; i++) {
    assert.ok(timestamps[i]! >= timestamps[i - 1]!, `Messages should be in chronological order`);
  }
}

// Test 11: メッセージに id・senderId・text・createdAt が含まれる
{
  const resp = handleGetDMConversation(store, { conversation_id: 'dm-2' });
  const parsed = JSON.parse(resp.content[0]!.text) as {
    messages: Array<{ id: string; senderId: string; text: string; createdAt: string }>;
  };
  const msg = parsed.messages[0]!;
  assert.ok('id' in msg);
  assert.ok('senderId' in msg);
  assert.ok('text' in msg);
  assert.ok('createdAt' in msg);
}

// Test 12: 存在しない会話 ID → エラーメッセージを含むレスポンス
{
  const resp = handleGetDMConversation(store, { conversation_id: 'nonexistent-999' });
  const parsed = JSON.parse(resp.content[0]!.text) as { error: string };
  assert.ok(typeof parsed.error === 'string' && parsed.error.length > 0);
}

// Test 13: MCP レスポンス形式が正しい（content[0].type === 'text'）
{
  const resp = handleGetDMConversation(store, { conversation_id: 'grp-1' });
  assert.strictEqual(resp.content.length, 1);
  assert.strictEqual(resp.content[0]?.type, 'text');
  assert.doesNotThrow(() => JSON.parse(resp.content[0]!.text));
}

console.log('DmTools: 13/13 tests passed');
