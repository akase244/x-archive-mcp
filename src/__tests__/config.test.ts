import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveArchiveDir } from '../config.js';

// Test: コマンドライン引数から有効なディレクトリパスを取得できる
{
  const result = resolveArchiveDir({ args: ['/tmp'], env: {} });
  assert.strictEqual(result, path.resolve('/tmp'));
}

// Test: 環境変数 ARCHIVE_DIR からパスを取得できる
{
  const result = resolveArchiveDir({ args: [], env: { ARCHIVE_DIR: '/tmp' } });
  assert.strictEqual(result, path.resolve('/tmp'));
}

// Test: コマンドライン引数が環境変数より優先される
{
  const result = resolveArchiveDir({ args: ['/tmp'], env: { ARCHIVE_DIR: '/var' } });
  assert.strictEqual(result, path.resolve('/tmp'));
}

// Test: 相対パスが絶対パスに変換される
{
  const result = resolveArchiveDir({ args: ['.'], env: {} });
  assert.strictEqual(result, path.resolve('.'));
}

// Test: パスが指定されていない場合は null を返す（exit は呼び出し元が行う）
{
  const result = resolveArchiveDir({ args: [], env: {} });
  assert.strictEqual(result, null);
}

console.log('config tests passed');
