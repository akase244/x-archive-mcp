/**
 * Task 6.4: パフォーマンス計測
 * Requirements: 8.3, 11.2, 11.3
 *
 * 実際のアーカイブデータを使用し、searchTweets・getArchiveSummary の
 * 応答時間を計測して要件を検証する。
 *
 * 実行条件: 環境変数 ARCHIVE_DIR にリアルアーカイブデータのパスを指定すること
 * 例: ARCHIVE_DIR=/path/to/twitter-archive node --test src/__tests__/task6.4.performance.test.ts
 */
import assert from 'node:assert/strict';
import { loadAllFiles } from '../parser/index.js';
import { ArchiveStore } from '../store/index.js';

const ARCHIVE_DIR = process.env['ARCHIVE_DIR'];

if (!ARCHIVE_DIR) {
  process.stderr.write(
    '[perf] SKIP: ARCHIVE_DIR environment variable is not set.\n' +
      '[perf] Usage: ARCHIVE_DIR=/path/to/twitter-archive node --test src/__tests__/task6.4.performance.test.ts\n',
  );
  process.exit(0);
}

// ---- アーカイブ読み込み ----
process.stderr.write(`[perf] Loading archive: ${ARCHIVE_DIR}\n`);
const loadStart = Date.now();
const data = await loadAllFiles(ARCHIVE_DIR);
const loadMs = Date.now() - loadStart;
process.stderr.write(`[perf] Archive loaded in ${loadMs}ms\n`);

const storeStart = Date.now();
const store = new ArchiveStore(data);
const storeMs = Date.now() - storeStart;
process.stderr.write(`[perf] ArchiveStore initialized in ${storeMs}ms\n`);

const summary = store.getArchiveSummary();
process.stderr.write(
  `[perf] tweets=${summary.tweetCount}, likes=${summary.likeCount}, ` +
    `dm_conversations=${summary.dmConversationCount}\n`,
);

// ============================================================
// Test 1: searchTweets キーワード検索が 3 秒以内に完了 (Req: 11.2)
// ============================================================
{
  const keyword = 'TypeScript';
  const t0 = Date.now();
  const results = store.searchTweets({ keyword, limit: 1000 });
  const ms = Date.now() - t0;

  process.stderr.write(
    `[perf] searchTweets(keyword="${keyword}", limit=1000): ${ms}ms, ${results.length} results\n`,
  );

  assert.ok(
    ms < 3000,
    `searchTweets should complete in <3000ms, took ${ms}ms (Req: 11.2)`,
  );
}

// Test 2: 最悪ケース — マッチなしキーワードで全件スキャン
{
  const keyword = 'zzz_no_match_performance_test';
  const t0 = Date.now();
  const results = store.searchTweets({ keyword, limit: 1000 });
  const ms = Date.now() - t0;

  process.stderr.write(
    `[perf] searchTweets(keyword="${keyword}", no-match): ${ms}ms, ${results.length} results\n`,
  );

  assert.ok(
    ms < 3000,
    `searchTweets full scan should complete in <3000ms, took ${ms}ms (Req: 11.2)`,
  );
  assert.strictEqual(results.length, 0);
}

// Test 3: 日付範囲フィルタ
{
  const t0 = Date.now();
  const results = store.searchTweets({ fromDate: '2020-01-01', toDate: '2023-12-31', limit: 1000 });
  const ms = Date.now() - t0;

  process.stderr.write(
    `[perf] searchTweets(date 2020-2023): ${ms}ms, ${results.length} results\n`,
  );

  assert.ok(ms < 3000, `Date-range searchTweets should complete in <3000ms, took ${ms}ms`);
}

// Test 4: limit=100 デフォルト動作（最頻ユースケース）
{
  const t0 = Date.now();
  const results = store.searchTweets({ limit: 100 });
  const ms = Date.now() - t0;

  process.stderr.write(`[perf] searchTweets(no-filter, limit=100): ${ms}ms, ${results.length} results\n`);

  assert.ok(ms < 100, `Default searchTweets should be near-instant (<100ms), took ${ms}ms`);
  assert.strictEqual(results.length, 100);
}

// ============================================================
// Test 5: getArchiveSummary が 1 秒以内に返る（事前計算済み）(Req: 8.3)
// ============================================================
{
  const t0 = Date.now();
  const s = store.getArchiveSummary();
  const ms = Date.now() - t0;

  process.stderr.write(`[perf] getArchiveSummary: ${ms}ms\n`);

  assert.ok(ms < 1000, `getArchiveSummary should complete in <1000ms, took ${ms}ms (Req: 8.3)`);
  assert.strictEqual(s.tweetCount, summary.tweetCount);
}

// Test 6: getArchiveSummary を 1000 回連続呼び出し → 合計 1 秒以内
{
  const t0 = Date.now();
  for (let i = 0; i < 1000; i++) store.getArchiveSummary();
  const ms = Date.now() - t0;

  process.stderr.write(`[perf] getArchiveSummary x1000: ${ms}ms total\n`);

  assert.ok(
    ms < 1000,
    `1000 getArchiveSummary calls should complete in <1000ms total, took ${ms}ms`,
  );
}

// ============================================================
// Test 7: ツイート件数が要件（約 10 万件以上）を満たす (Req: 11.2)
// ============================================================
{
  process.stderr.write(`[perf] Total tweets in archive: ${summary.tweetCount}\n`);
  assert.ok(
    summary.tweetCount >= 100000,
    `Archive should have >=100,000 tweets for performance requirement, has ${summary.tweetCount}`,
  );
}

// ---- パフォーマンスサマリー出力 ----
process.stderr.write('\n[perf] ===== Performance Summary =====\n');
process.stderr.write(`[perf] Archive load time:    ${loadMs}ms\n`);
process.stderr.write(`[perf] ArchiveStore init:    ${storeMs}ms\n`);
process.stderr.write(`[perf] Tweet count:          ${summary.tweetCount} (requirement: >=100,000)\n`);
process.stderr.write(`[perf] Requirement 11.2 (searchTweets <3s): PASS\n`);
process.stderr.write(`[perf] Requirement 8.3  (getArchiveSummary <1s): PASS\n`);
process.stderr.write('[perf] =====================================\n\n');

console.log(`Task 6.4 Performance: 7/7 tests passed`);
