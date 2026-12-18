'use strict';

const path = require('node:path');

const PUBLIC_KERYGMA_ENTRY_PATHS = new Set([
  '/sermon-preview/index.html',
  '/sermon-preview/access-gate.js',
  '/sermon-preview/styles.css'
]);

function resolveStaticFilePath({ rootDir, staticRoot, pathname }) {
  const normalizedPath = typeof pathname === 'string' && pathname.startsWith('/')
    ? pathname
    : '/';

  let selectedRoot = staticRoot;
  let relativePath = normalizedPath;
  let route = 'application';
  let requiresKerygmaAdmin = false;

  if (normalizedPath === '/next-preview' || normalizedPath === '/next-preview/') {
    selectedRoot = path.join(rootDir, 'next-preview');
    relativePath = '/index.html';
    route = 'next-generation-preview';
  } else if (normalizedPath.startsWith('/next-preview/')) {
    selectedRoot = path.join(rootDir, 'next-preview');
    relativePath = normalizedPath.slice('/next-preview'.length);
    route = 'next-generation-preview';
  } else if (normalizedPath === '/sermon-preview' || normalizedPath === '/sermon-preview/') {
    selectedRoot = path.join(rootDir, 'sermon-preview');
    relativePath = '/index.html';
    route = 'kerygma-preview';
  } else if (normalizedPath === '/sermon-preview/cloud-sync.js') {
    selectedRoot = path.join(rootDir, 'sermon');
    relativePath = '/cloud-sync.js';
    route = 'kerygma-preview';
    requiresKerygmaAdmin = true;
  } else if (normalizedPath.startsWith('/sermon-preview/')) {
    selectedRoot = path.join(rootDir, 'sermon-preview');
    relativePath = normalizedPath.slice('/sermon-preview'.length);
    route = 'kerygma-preview';
    requiresKerygmaAdmin = !PUBLIC_KERYGMA_ENTRY_PATHS.has(normalizedPath);
  } else if (normalizedPath.startsWith('/sermon/cloud-sync.js/')) {
    return { forbidden: true, route: 'legacy-kerygma-cloud-sync' };
  } else if (normalizedPath === '/sermon/cloud-sync.js') {
    selectedRoot = path.join(rootDir, 'sermon');
    relativePath = '/cloud-sync.js';
    route = 'legacy-kerygma-cloud-sync';
  }

  const resolvedRoot = path.resolve(selectedRoot);
  const filePath = path.resolve(resolvedRoot, '.' + relativePath);
  if (!filePath.startsWith(resolvedRoot + path.sep)) {
    return { forbidden: true, route };
  }

  return {
    filePath,
    route,
    requiresKerygmaAdmin,
    isKerygmaAsset: route === 'kerygma-preview'
  };
}

module.exports = { resolveStaticFilePath };
