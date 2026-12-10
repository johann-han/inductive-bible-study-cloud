'use strict';

const path = require('node:path');

function resolveStaticFilePath({ rootDir, staticRoot, pathname }) {
  const normalizedPath = typeof pathname === 'string' && pathname.startsWith('/')
    ? pathname
    : '/';

  let selectedRoot = staticRoot;
  let relativePath = normalizedPath;
  let route = 'application';

  if (normalizedPath === '/sermon-preview' || normalizedPath === '/sermon-preview/') {
    selectedRoot = path.join(rootDir, 'sermon-preview');
    relativePath = '/index.html';
    route = 'kerygma-preview';
  } else if (normalizedPath.startsWith('/sermon-preview/')) {
    selectedRoot = path.join(rootDir, 'sermon-preview');
    relativePath = normalizedPath.slice('/sermon-preview'.length);
    route = 'kerygma-preview';
  } else if (normalizedPath.startsWith('/sermon/cloud-sync.js/')) {
    return { forbidden: true, route: 'kerygma-cloud-sync' };
  } else if (normalizedPath === '/sermon/cloud-sync.js') {
    selectedRoot = path.join(rootDir, 'sermon');
    relativePath = '/cloud-sync.js';
    route = 'kerygma-cloud-sync';
  }

  const resolvedRoot = path.resolve(selectedRoot);
  const filePath = path.resolve(resolvedRoot, '.' + relativePath);
  if (!filePath.startsWith(resolvedRoot + path.sep)) {
    return { forbidden: true, route };
  }

  return {
    filePath,
    route,
    isKerygmaAsset: route === 'kerygma-preview' || route === 'kerygma-cloud-sync'
  };
}

module.exports = { resolveStaticFilePath };
