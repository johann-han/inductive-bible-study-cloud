'use strict';

const path = require('node:path');

async function buildPullRequestPreview() {
  if (process.env.IS_PULL_REQUEST !== 'true') return;
  const root = path.resolve(__dirname, '..');
  const viteConfig = path.join(root, 'next-app', 'vite.config.ts');
  console.log('PR preview: building the next-generation UI during deployment.');
  const { build } = require('vite');
  await build({ configFile: viteConfig });
  const fs = require('node:fs');
  const previewIndex = path.join(root, 'next-preview', 'index.html');
  if (!fs.existsSync(previewIndex)) {
    throw new Error('The next-generation preview build completed without producing next-preview/index.html.');
  }
  console.log('PR preview: deployment frontend build is ready.');
}

buildPullRequestPreview().catch(error => {
  console.error('PR preview deployment build failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
