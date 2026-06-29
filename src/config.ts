import path from 'node:path';
import fs from 'node:fs';

export interface ResolveDirOptions {
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
}

/**
 * Resolves archive directory path from args or env, returns null if not provided.
 * Pure function; does not call process.exit — caller decides on error handling.
 */
export function resolveArchiveDir(options: ResolveDirOptions): string | null {
  const rawPath = options.args[0] ?? options.env['ARCHIVE_DIR'];
  if (rawPath === undefined || rawPath === '') {
    return null;
  }
  return path.resolve(rawPath);
}

/**
 * Returns the validated archive directory path, or exits the process with code 1.
 * Reads from process.argv[2] or ARCHIVE_DIR environment variable.
 */
export function getArchiveDir(): string {
  const resolved = resolveArchiveDir({
    args: process.argv.slice(2),
    env: process.env as Record<string, string | undefined>,
  });

  if (resolved === null) {
    process.stderr.write(
      'Error: archive directory path is required.\n' +
        'Usage: x-archive-mcp <archive-dir>\n' +
        '   or: ARCHIVE_DIR=<archive-dir> x-archive-mcp\n',
    );
    process.exit(1);
  }

  if (!fs.existsSync(resolved)) {
    process.stderr.write(`Error: archive directory not found: ${resolved}\n`);
    process.exit(1);
  }

  try {
    fs.accessSync(resolved, fs.constants.R_OK);
  } catch {
    process.stderr.write(`Error: archive directory is not readable: ${resolved}\n`);
    process.exit(1);
  }

  process.stderr.write(`[config] archive directory: ${resolved}\n`);
  return resolved;
}
