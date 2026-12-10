'use strict';

const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const previewIndex = path.join(root, 'next-preview', 'index.html');

function start() {
  // PR previews are built during Render's deployment build phase by the
  // postinstall script. Never run Vite while the web service is starting:
  // Render must be able to bind the HTTP port immediately after deployment.
  if (process.env.IS_PULL_REQUEST === 'true' && !fs.existsSync(previewIndex)) {
    throw new Error('The PR preview frontend was not built during deployment. Check the Render build logs.');
  }
  require(path.join(root, 'server.js'));
}

try {
  start();
} catch (error) {
  console.error('IBS startup failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
}
