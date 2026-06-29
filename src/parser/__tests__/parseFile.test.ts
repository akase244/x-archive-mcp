import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFile } from '../index.js';

// テスト用一時ディレクトリを作成
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-archive-test-'));
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(dataDir);

try {
  // Test 1: 正常なアーカイブJSファイルをパースできる
  {
    const filePath = path.join(dataDir, 'tweets.js');
    fs.writeFileSync(filePath, 'window.YTD.tweets.part0 = [{"tweet":{"id":"123","full_text":"hello"}}]');

    const result = await parseFile<{ tweet: { id: string; full_text: string } }>(filePath, tmpDir);
    assert.ok(result.ok, `Expected ok but got: ${result.ok ? '' : result.error}`);
    assert.strictEqual(result.data.length, 1);
    assert.strictEqual(result.data[0]?.tweet?.id, '123');
    assert.strictEqual(result.data[0]?.tweet?.full_text, 'hello');
  }

  // Test 2: 複数レコードを含むファイルをパースできる
  {
    const filePath = path.join(dataDir, 'like.js');
    fs.writeFileSync(
      filePath,
      'window.YTD.like.part0 = [{"like":{"tweetId":"1"}},{"like":{"tweetId":"2"}}]',
    );

    const result = await parseFile<{ like: { tweetId: string } }>(filePath, tmpDir);
    assert.ok(result.ok);
    assert.strictEqual(result.data.length, 2);
  }

  // Test 3: パストラバーサルは ParseResult.error を返す
  {
    const traversalPath = path.resolve(tmpDir, '..', 'etc', 'passwd');
    const result = await parseFile(traversalPath, tmpDir);
    assert.ok(!result.ok, 'Path traversal should return error');
    assert.ok(result.error.length > 0);
  }

  // Test 4: `../../` 形式のパストラバーサルも拒否する
  {
    const result = await parseFile('/etc/passwd', tmpDir);
    assert.ok(!result.ok, '/etc/passwd should be rejected');
  }

  // Test 5: JSONパース失敗は ParseResult.error を返す
  {
    const filePath = path.join(dataDir, 'invalid.js');
    fs.writeFileSync(filePath, 'window.YTD.data.part0 = [invalid json content}');

    const result = await parseFile(filePath, tmpDir);
    assert.ok(!result.ok, 'Invalid JSON should return error');
  }

  // Test 6: [ ブラケットがないファイルは ParseResult.error を返す
  {
    const filePath = path.join(dataDir, 'noBracket.js');
    fs.writeFileSync(filePath, 'window.YTD.data = {}');

    const result = await parseFile(filePath, tmpDir);
    assert.ok(!result.ok, 'File without [ should return error');
  }

  // Test 7: 存在しないファイルは ParseResult.error を返す（プロセスを落とさない）
  {
    const filePath = path.join(dataDir, 'nonexistent.js');
    const result = await parseFile(filePath, tmpDir);
    assert.ok(!result.ok, 'Nonexistent file should return error');
  }

  console.log('parseFile: 7/7 tests passed');
} finally {
  fs.rmSync(tmpDir, { recursive: true });
}
