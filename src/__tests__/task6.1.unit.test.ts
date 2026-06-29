/**
 * Task 6.1: ArchiveParser・Config ユニットテスト
 * Requirements: 1.4, 1.5, 10.5
 *
 * TDD の各実装フェーズで作成したテストの集約・確認テスト。
 * 各テストはすでに個別ファイルに実装済みだが、ここで要件ごとに明示的に確認する。
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFile } from '../parser/index.js';
import { resolveArchiveDir } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../../dist');

// ---- テスト用一時ディレクトリ ----
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-6.1-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

try {
  // ============================================================
  // ArchiveParser: window.YTD プレフィックス除去と JSON パース
  // ============================================================

  // Test 1: window.YTD.tweets.partN = [...] 形式のプレフィックスを除去して JSON をパースできる
  {
    const filePath = path.join(dataDir, 'tweets.js');
    fs.writeFileSync(
      filePath,
      'window.YTD.tweets.part0 = [{"tweet":{"id":"1","full_text":"hello","id_str":"1"}}]',
    );
    const result = await parseFile<{ tweet: { id: string } }>(filePath, tmpDir);
    assert.ok(result.ok, `Expected ok result, got error: ${result.ok ? '' : result.error}`);
    assert.strictEqual(result.data.length, 1);
    assert.strictEqual(result.data[0]?.tweet?.id, '1');
  }

  // Test 2: window.YTD.like.part0 形式のデータも正しく解析できる
  {
    const filePath = path.join(dataDir, 'like.js');
    fs.writeFileSync(
      filePath,
      'window.YTD.like.part0 = [{"like":{"tweetId":"100","fullText":"liked","expandedUrl":"https://x.com"}}]',
    );
    const result = await parseFile<{ like: { tweetId: string } }>(filePath, tmpDir);
    assert.ok(result.ok);
    assert.strictEqual(result.data[0]?.like?.tweetId, '100');
  }

  // Test 3: window.YTD.tweets.part1 (複数パート) も同じ方法でパースできる
  {
    const filePath = path.join(dataDir, 'tweets-part1.js');
    fs.writeFileSync(
      filePath,
      'window.YTD.tweets.part1 = [{"tweet":{"id":"2","id_str":"2","full_text":"world"}}]',
    );
    const result = await parseFile<{ tweet: { id: string } }>(filePath, tmpDir);
    assert.ok(result.ok);
    assert.strictEqual(result.data.length, 1);
  }

  // ============================================================
  // ArchiveParser: パストラバーサル防止 (Req: 10.5)
  // ============================================================

  // Test 4: ../../etc/passwd 形式のパストラバーサルは ParseResult.error を返す
  {
    const traversalPath = path.resolve(tmpDir, '..', '..', 'etc', 'passwd');
    const result = await parseFile(traversalPath, tmpDir);
    assert.ok(!result.ok, 'Path traversal should return ParseResult.error');
    assert.ok(result.error.length > 0);
  }

  // Test 5: /etc/passwd など archiveDir 外のパスは拒否される
  {
    const result = await parseFile('/etc/passwd', tmpDir);
    assert.ok(!result.ok, '/etc/passwd should be rejected');
  }

  // Test 6: パス正規化後も archiveDir 外なら拒否 (data/../../../etc/passwd)
  {
    const tricky = path.join(dataDir, '..', '..', '..', 'etc', 'passwd');
    const result = await parseFile(tricky, tmpDir);
    assert.ok(!result.ok, 'Tricky path traversal should be rejected');
  }

  // ============================================================
  // ArchiveParser: 個別ファイルエラー時の継続動作 (Req: 1.5)
  // ============================================================

  // Test 7: JSON パース失敗は ParseResult.error を返し、プロセスを終了しない
  {
    const filePath = path.join(dataDir, 'broken.js');
    fs.writeFileSync(filePath, 'window.YTD.broken.part0 = [not valid json{{{}');
    const result = await parseFile(filePath, tmpDir);
    assert.ok(!result.ok, 'Invalid JSON should return ParseResult.error (not throw)');
  }

  // Test 8: 存在しないファイルは ParseResult.error を返す（プロセス終了しない）
  {
    const result = await parseFile(path.join(dataDir, 'nonexistent.js'), tmpDir);
    assert.ok(!result.ok, 'Nonexistent file should return ParseResult.error (not throw)');
  }

  // ============================================================
  // Config: アーカイブディレクトリパス解決 (Req: 1.4)
  // ============================================================

  // Test 9: 有効なディレクトリパスを返す (resolveArchiveDir)
  {
    const result = resolveArchiveDir({ args: [tmpDir], env: {} });
    assert.strictEqual(result, path.resolve(tmpDir));
  }

  // Test 10: 環境変数 ARCHIVE_DIR からパスを取得できる
  {
    const result = resolveArchiveDir({ args: [], env: { ARCHIVE_DIR: tmpDir } });
    assert.strictEqual(result, path.resolve(tmpDir));
  }

  // Test 11: コマンドライン引数が環境変数より優先される
  {
    const result = resolveArchiveDir({ args: [tmpDir], env: { ARCHIVE_DIR: '/some/other/path' } });
    assert.strictEqual(result, path.resolve(tmpDir));
  }

  // ============================================================
  // Config: 存在しないディレクトリで process.exit(1) (Req: 1.4)
  // ============================================================

  // Test 12: 存在しないアーカイブディレクトリで getArchiveDir() → process.exit(1)
  {
    const exitCode = await new Promise<number>((resolve) => {
      const proc = spawn('node', [
        '--input-type=module',
        '--eval',
        `
import { getArchiveDir } from '${distDir}/config.js';
process.argv = ['node', 'test', '/nonexistent_xyz_dir_6_1'];
getArchiveDir();
        `.trim(),
      ], { stdio: ['pipe', 'pipe', 'pipe'] });
      proc.on('close', (code) => resolve(code ?? 1));
    });
    assert.strictEqual(exitCode, 1, 'getArchiveDir() should exit(1) for nonexistent directory');
  }

  // Test 13: パス未指定で getArchiveDir() → process.exit(1)
  {
    const exitCode = await new Promise<number>((resolve) => {
      const proc = spawn('node', [
        '--input-type=module',
        '--eval',
        `
import { getArchiveDir } from '${distDir}/config.js';
process.argv = ['node', 'test'];
delete process.env.ARCHIVE_DIR;
getArchiveDir();
        `.trim(),
      ], { stdio: ['pipe', 'pipe', 'pipe'] });
      proc.on('close', (code) => resolve(code ?? 1));
    });
    assert.strictEqual(exitCode, 1, 'getArchiveDir() should exit(1) when no path is given');
  }

  console.log('Task 6.1 ArchiveParser・Config unit tests: 13/13 tests passed');
} finally {
  fs.rmSync(tmpDir, { recursive: true });
}
