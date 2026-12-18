#!/usr/bin/env node
import path from 'node:path';
import { cp, copyFile, mkdir, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = path.join(ROOT, 'cloudflare', 'public');

async function assertFile(filePath, label) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error(label + ' is not a file.');
  } catch (_) {
    throw new Error('Required Cloudflare asset source is missing: ' + label);
  }
}

async function main() {
  const nextPreview = path.join(ROOT, 'next-preview');
  const kerygmaPreview = path.join(ROOT, 'sermon-preview');
  const kerygmaCloudSync = path.join(ROOT, 'sermon', 'cloud-sync.js');

  await assertFile(path.join(nextPreview, 'index.html'), 'next-preview/index.html');
  await assertFile(path.join(kerygmaPreview, 'index.html'), 'sermon-preview/index.html');
  await assertFile(kerygmaCloudSync, 'sermon/cloud-sync.js');

  await rm(OUTPUT, { recursive: true, force: true });
  await mkdir(OUTPUT, { recursive: true });
  await cp(nextPreview, path.join(OUTPUT, 'next-preview'), { recursive: true });
  await cp(kerygmaPreview, path.join(OUTPUT, 'sermon-preview'), { recursive: true });
  await copyFile(
    kerygmaCloudSync,
    path.join(OUTPUT, 'sermon-preview', 'cloud-sync.js')
  );

  // Cloudflare's SPA fallback expects a root index. Keep it identical to the
  // IBS preview entrypoint; the Worker explicitly redirects "/" to /next-preview/.
  await copyFile(path.join(nextPreview, 'index.html'), path.join(OUTPUT, 'index.html'));

  process.stdout.write(JSON.stringify({
    output: path.relative(ROOT, OUTPUT),
    ibsPreview: 'next-preview/index.html',
    kerygmaPreview: 'sermon-preview/index.html',
    kerygmaCloudSync: 'sermon-preview/cloud-sync.js'
  }, null, 2) + '\n');
}

main().catch(error => {
  process.stderr.write((error && error.stack) || String(error));
  process.stderr.write('\n');
  process.exitCode = 1;
});
