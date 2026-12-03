import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const supabaseDir = path.join(root, 'supabase');
const migrationDir = path.join(supabaseDir, 'migrations');
const configPath = path.join(supabaseDir, 'config.toml');
const schemaPath = path.join(root, 'supabase_schema.sql');
const baselineSuffix = '_ibs_local_schema_baseline.sql';
const args = new Set(process.argv.slice(2));

function runCli(cliArgs, { capture = false } = {}) {
  const result = spawnSync('supabase', cliArgs, {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: capture ? 'pipe' : 'inherit',
    windowsHide: true,
  });

  if (result.error) {
    throw new Error(
      'Could not run the Supabase CLI. Install Supabase CLI 3.5.0 or later and ensure "supabase" is on PATH. ' +
      result.error.message,
    );
  }

  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    throw new Error(
      'Supabase CLI command failed: supabase ' + cliArgs.join(' ') +
      (output ? '\n' + output : ''),
    );
  }

  return (result.stdout || '').trim();
}

function assertCliVersion() {
  const versionOutput = runCli(['--version'], { capture: true });
  const match = versionOutput.match(/(\d+)\.(\d+)\.(\d+)/);

  if (!match) {
    throw new Error('Could not determine the Supabase CLI version from: ' + versionOutput);
  }

  const version = match.slice(1).map(Number);
  const isSupported =
    version[0] > 3 ||
    (version[0] === 3 && version[1] > 5) ||
    (version[0] === 3 && version[1] === 5 && version[2] >= 0);

  if (!isSupported) {
    throw new Error(
      'Supabase CLI 3.5.0 or later is required. Detected: ' + match[0],
    );
  }

  return match[0];
}

function ensureBaseline() {
  if (!existsSync(configPath)) {
    throw new Error('Missing supabase/config.toml. Restore the repository local Supabase configuration first.');
  }
  if (!existsSync(schemaPath)) {
    throw new Error('Missing supabase_schema.sql. The IBS local schema baseline cannot be generated.');
  }

  mkdirSync(migrationDir, { recursive: true });

  const sqlFiles = readdirSync(migrationDir).filter((name) => name.endsWith('.sql'));
  const existingBaseline = sqlFiles.filter((name) => name.endsWith(baselineSuffix));

  if (existingBaseline.length === 1 && sqlFiles.length === 1) {
    const actual = readFileSync(path.join(migrationDir, existingBaseline[0]), 'utf8').trim();
    const expected = readFileSync(schemaPath, 'utf8').trim();

    if (actual !== expected) {
      throw new Error(
        'The existing local baseline differs from supabase_schema.sql. ' +
        'No file was overwritten; review the migration manually.',
      );
    }

    return existingBaseline[0];
  }

  if (sqlFiles.length > 0) {
    throw new Error(
      'The active supabase/migrations folder contains SQL files other than the expected local baseline. ' +
      'No migrations were moved, renamed or overwritten. Review docs/IBS_LOCAL_SUPABASE_DEVELOPMENT.md.',
    );
  }

  const before = new Set(readdirSync(migrationDir));
  runCli(['migration', 'new', 'ibs_local_schema_baseline']);

  const created = readdirSync(migrationDir).filter(
    (name) => name.endsWith('.sql') && !before.has(name),
  );

  if (created.length !== 1) {
    throw new Error(
      'Expected Supabase CLI to create exactly one migration file, but found ' + created.length +
      '. Inspect supabase/migrations before retrying.',
    );
  }

  const migrationPath = path.join(migrationDir, created[0]);
  const schema = readFileSync(schemaPath, 'utf8').replace(/\s*$/, '\n');
  const expectedName = created[0].replace(/\.sql$/, baselineSuffix);

  writeFileSync(migrationPath, schema, 'utf8');

  if (expectedName !== created[0]) {
    const finalPath = path.join(migrationDir, expectedName);
    const { renameSync } = await import('node:fs');
    renameSync(migrationPath, finalPath);
    return expectedName;
  }

  return created[0];
}

function main() {
  if (args.has('--help')) {
    process.stdout.write(
      'Usage: node scripts/bootstrap-local-supabase.mjs [--reset]\n' +
      'Creates a timestamped local-only baseline using supabase migration new.\n' +
      '--reset also starts the local stack, resets its database, runs pgTAP tests and prints local status.\n',
    );
    return;
  }

  const version = assertCliVersion();
  const migration = ensureBaseline();

  process.stdout.write(
    '\nLocal schema baseline ready: supabase/migrations/' + migration +
    '\nSupabase CLI: ' + version +
    '\nNo remote project was linked or contacted by this script.\n',
  );

  if (args.has('--reset')) {
    runCli(['start']);
    runCli(['db', 'reset']);
    runCli(['test', 'db']);
    runCli(['status']);
  }
}

try {
  main();
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
}
