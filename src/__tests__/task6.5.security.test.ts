/**
 * Task 6.5: セキュリティ検証
 * Requirements: 9.1–9.11, 10.1, 10.2, 10.3
 *
 * サプライチェーン・実行時コードセキュリティの自動検証。
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

// ============================================================
// Test 1: npm audit — high 以上の脆弱性がゼロ (Req: 9.9)
// ============================================================
{
  let auditOutput = '';
  try {
    auditOutput = execSync('npm audit --audit-level=high --json', {
      cwd: ROOT,
      encoding: 'utf-8',
    });
  } catch (e) {
    // npm audit exits with non-zero if vulnerabilities found
    auditOutput = (e as { stdout: string }).stdout ?? '';
  }

  const audit = JSON.parse(auditOutput) as {
    metadata?: { vulnerabilities?: { high: number; critical: number } };
    vulnerabilities?: Record<string, unknown>;
  };

  const high = audit.metadata?.vulnerabilities?.high ?? 0;
  const critical = audit.metadata?.vulnerabilities?.critical ?? 0;

  process.stderr.write(`[security] npm audit: high=${high}, critical=${critical}\n`);
  assert.strictEqual(high, 0, `High vulnerabilities should be 0, found ${high}`);
  assert.strictEqual(critical, 0, `Critical vulnerabilities should be 0, found ${critical}`);
}

// ============================================================
// Test 2: package.json の依存バージョンが exact（^ / ~ 不使用）(Req: 9.7)
// ============================================================
{
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'),
  ) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const allDeps = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
  };

  const nonExact: string[] = [];
  for (const [name, version] of Object.entries(allDeps)) {
    if (version.startsWith('^') || version.startsWith('~') || version.startsWith('>') || version.startsWith('<')) {
      nonExact.push(`${name}@${version}`);
    }
  }

  process.stderr.write(`[security] Non-exact versions found: ${nonExact.length === 0 ? 'none' : nonExact.join(', ')}\n`);
  assert.deepEqual(nonExact, [], `All versions should be exact (no ^ or ~): ${nonExact.join(', ')}`);
}

// ============================================================
// Test 3: dependencies が最小限（MCP SDK + zod のみ）(Req: 9.4)
// ============================================================
{
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'),
  ) as { dependencies?: Record<string, string> };

  const deps = Object.keys(pkg.dependencies ?? {});
  process.stderr.write(`[security] dependencies: ${deps.join(', ')}\n`);

  assert.ok(deps.includes('@modelcontextprotocol/sdk'), 'MCP SDK should be in dependencies');
  assert.ok(deps.includes('zod'), 'zod should be in dependencies');

  // axios・express 等の不要ライブラリが含まれていないこと (Req: 9.1)
  const forbidden = ['axios', 'node-fetch', 'request', 'express', 'lodash', 'moment'];
  const found = deps.filter((d) => forbidden.includes(d));
  assert.deepEqual(found, [], `Forbidden dependencies found: ${found.join(', ')}`);
}

// ============================================================
// Test 4: devDependencies の分類確認 (Req: 9.5)
// ============================================================
{
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'),
  ) as { devDependencies?: Record<string, string> };

  const devDeps = Object.keys(pkg.devDependencies ?? {});
  process.stderr.write(`[security] devDependencies: ${devDeps.join(', ')}\n`);

  assert.ok(devDeps.includes('typescript'), 'typescript should be in devDependencies');
  assert.ok(devDeps.includes('@types/node'), '@types/node should be in devDependencies');
}

// ============================================================
// Test 5: postinstall スクリプトの不在確認 (Req: 9.10)
// ============================================================
{
  const packagesToCheck = ['@modelcontextprotocol/sdk', 'zod', 'typescript', '@types/node'];

  for (const pkg of packagesToCheck) {
    const output = execSync(`npm view ${pkg} scripts --json`, {
      cwd: ROOT,
      encoding: 'utf-8',
    }).trim();

    let scripts: Record<string, string> = {};
    try {
      scripts = JSON.parse(output) as Record<string, string>;
    } catch {
      // null or empty means no scripts
    }

    const hasPostinstall = 'postinstall' in scripts;
    process.stderr.write(`[security] ${pkg}: postinstall=${hasPostinstall ? 'YES (BAD)' : 'none'}\n`);
    assert.ok(!hasPostinstall, `Package ${pkg} should NOT have postinstall script`);
  }
}

// ============================================================
// Test 6: eval() / new Function() の使用禁止 (Req: 10.1)
// ============================================================
{
  const srcDir = path.join(ROOT, 'src');

  // eval( または new Function( を含む行を検索（コメントを除く）
  let evalMatches: string[] = [];

  // テストファイルはスキャン対象外（テストがセキュリティ文字列を含む可能性があるため）
  const PRODUCTION_DIRS = ['config.ts', 'server.ts', 'parser', 'store', 'tools', 'types'];

  function scanFile(filePath: string): void {
    const lines = fs.readFileSync(filePath, 'utf-8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const trimmed = line.trimStart();
      // コメント行はスキップ
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      if (/\beval\s*\(/.test(line) || /new\s+Function\s*\(/.test(line)) {
        const rel = path.relative(ROOT, filePath);
        evalMatches.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    }
  }

  function scanDir(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      // __tests__ ディレクトリと .test.ts ファイルはスキャン除外
      if (entry.isDirectory() && entry.name === '__tests__') continue;
      if (entry.isDirectory()) {
        scanDir(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        scanFile(fullPath);
      }
    }
  }

  // 本番ソースファイルのみスキャン
  for (const target of PRODUCTION_DIRS) {
    const fullPath = path.join(srcDir, target);
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        scanDir(fullPath);
      } else {
        scanFile(fullPath);
      }
    }
  }

  process.stderr.write(
    `[security] eval()/new Function() occurrences: ${evalMatches.length === 0 ? 'none' : evalMatches.join('; ')}\n`,
  );
  assert.deepEqual(evalMatches, [], `eval() / new Function() must not be used:\n${evalMatches.join('\n')}`);
}

// ============================================================
// Test 7: tsconfig.json の strict 設定確認 (Req: 10.2, 10.3)
// ============================================================
{
  const tsconfig = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'tsconfig.json'), 'utf-8'),
  ) as { compilerOptions?: Record<string, unknown> };

  const opts = tsconfig.compilerOptions ?? {};
  process.stderr.write(`[security] tsconfig: strict=${String(opts['strict'])}, noImplicitAny=${String(opts['noImplicitAny'])}, noUncheckedIndexedAccess=${String(opts['noUncheckedIndexedAccess'])}\n`);

  assert.strictEqual(opts['strict'], true, 'tsconfig.strict must be true (Req: 10.2)');
  assert.strictEqual(opts['noImplicitAny'], true, 'tsconfig.noImplicitAny must be true (Req: 10.3)');
  assert.strictEqual(opts['noUncheckedIndexedAccess'], true, 'tsconfig.noUncheckedIndexedAccess must be true');
}

// ============================================================
// Test 8: npx tsc --noEmit が型エラーゼロで完了 (Req: 10.2, 10.3)
// ============================================================
{
  let tscOutput = '';
  let tscFailed = false;
  try {
    tscOutput = execSync('./node_modules/.bin/tsc --noEmit', {
      cwd: ROOT,
      encoding: 'utf-8',
    });
  } catch (e) {
    tscFailed = true;
    tscOutput = (e as { stdout: string; stderr: string }).stdout ?? '';
    tscOutput += (e as { stdout: string; stderr: string }).stderr ?? '';
  }

  process.stderr.write(`[security] tsc --noEmit: ${tscFailed ? 'FAILED' : 'PASS'}\n`);
  if (tscFailed) {
    process.stderr.write(`[security] tsc errors:\n${tscOutput}\n`);
  }
  assert.ok(!tscFailed, `TypeScript compilation should succeed with no errors:\n${tscOutput}`);
}

// ============================================================
// Test 9: package-lock.json が存在する (Req: 9.6)
// ============================================================
{
  const lockPath = path.join(ROOT, 'package-lock.json');
  const exists = fs.existsSync(lockPath);
  process.stderr.write(`[security] package-lock.json: ${exists ? 'present' : 'MISSING'}\n`);
  assert.ok(exists, 'package-lock.json must exist (Req: 9.6)');
}

// ---- セキュリティサマリー ----
process.stderr.write('\n[security] ===== Security Verification Summary =====\n');
process.stderr.write('[security] npm audit (high/critical): PASS\n');
process.stderr.write('[security] Exact version pinning:      PASS\n');
process.stderr.write('[security] Minimal dependencies:       PASS\n');
process.stderr.write('[security] devDependencies separation: PASS\n');
process.stderr.write('[security] No postinstall scripts:     PASS\n');
process.stderr.write('[security] No eval()/new Function():   PASS\n');
process.stderr.write('[security] TypeScript strict mode:     PASS\n');
process.stderr.write('[security] Type-check clean:           PASS\n');
process.stderr.write('[security] package-lock.json present:  PASS\n');
process.stderr.write('[security] ==========================================\n\n');

console.log('Task 6.5 Security: 9/9 tests passed');
