import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distServerPath = path.resolve(__dirname, '../../dist/server.js');

// ---- テスト用最小アーカイブの作成 ----
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-server-test-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

const tweet = JSON.stringify({
  tweet: {
    id: '1', id_str: '1', full_text: 'Test tweet',
    created_at: 'Sun Jun 01 12:00:00 +0000 2025',
    retweeted: false, favorited: false, truncated: false,
    entities: {}, favorite_count: '0', retweet_count: '0',
  },
});
fs.writeFileSync(path.join(dataDir, 'tweets.js'), `window.YTD.tweets.part0 = [${tweet}]`);
fs.writeFileSync(
  path.join(dataDir, 'account.js'),
  `window.YTD.account.part0 = [{"account":{"email":"t@t.com","createdVia":"web","username":"tuser","accountId":"1","createdAt":"2020-01-01T00:00:00.000Z","accountDisplayName":"T"}}]`,
);

// ---- ヘルパー: サブプロセスでサーバーを起動し、stderrを読む ----
async function startServerAndReadStderr(
  archiveDir: string,
  timeoutMs: number,
): Promise<{ lines: string[]; pid: number }> {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', [distServerPath, archiveDir], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const lines: string[] = [];
    let resolved = false;

    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      for (const line of text.split('\n')) {
        if (line.trim()) lines.push(line.trim());
      }
    });

    proc.on('error', reject);

    // アーカイブ読み込み完了ログを待つ（タイムアウト付き）
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        proc.kill('SIGTERM');
        resolve({ lines, pid: proc.pid ?? -1 });
      }
    }, timeoutMs);

    // "[server] Ready" ログが出たらすぐ resolve
    proc.stderr.on('data', () => {
      if (!resolved && lines.some((l) => l.includes('[server] Ready'))) {
        resolved = true;
        clearTimeout(timer);
        proc.kill('SIGTERM');
        resolve({ lines, pid: proc.pid ?? -1 });
      }
    });
  });
}

// ---- テスト実行 ----
const { lines } = await startServerAndReadStderr(tmpDir, 5000);

// Test 1: アーカイブディレクトリのログが出力される
assert.ok(
  lines.some((l) => l.includes(tmpDir) || l.includes('archive')),
  `Expected archive path in stderr, got: ${lines.join(' | ')}`,
);

// Test 2: データ読み込みログ（parser からの件数ログ）が出力される
assert.ok(
  lines.some((l) => l.includes('tweets:')),
  `Expected tweet count in stderr, got: ${lines.join(' | ')}`,
);

// Test 3: ArchiveStore 初期化完了のログが出力される
assert.ok(
  lines.some((l) => l.includes('[server]') && (l.includes('Initialized') || l.includes('Ready') || l.includes('tweet'))),
  `Expected initialization log in stderr, got: ${lines.join(' | ')}`,
);

// Test 4: パス未指定で起動するとエラーを出して終了する
{
  const exitCode = await new Promise<number>((resolve) => {
    const proc = spawn('node', [distServerPath], { stdio: ['pipe', 'pipe', 'pipe'] });
    proc.on('close', (code) => resolve(code ?? 1));
  });
  assert.strictEqual(exitCode, 1, 'Server should exit with code 1 when no archive dir is given');
}

// Test 5: 存在しないディレクトリで起動するとエラーを出して終了する
{
  const exitCode = await new Promise<number>((resolve) => {
    const proc = spawn('node', [distServerPath, '/nonexistent_xyz_dir'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    proc.on('close', (code) => resolve(code ?? 1));
  });
  assert.strictEqual(exitCode, 1, 'Server should exit with code 1 for nonexistent archive dir');
}

// クリーンアップ
fs.rmSync(tmpDir, { recursive: true });

console.log('Server startup: 5/5 tests passed');
