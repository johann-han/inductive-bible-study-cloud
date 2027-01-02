import test from 'node:test';
import assert from 'node:assert/strict';
import { isPreviewStorageApiPath } from '../lib/cloudflare-storage-routes.mjs';

test('Cloudflare intercepts only the IBS study and Kerygma sermon storage endpoints', () => {
  assert.equal(isPreviewStorageApiPath('/api/storage/studies'), true);
  assert.equal(isPreviewStorageApiPath('/api/storage/sermons'), true);

  for (const pathname of [
    '/api/storage/diagnostics',
    '/api/storage/migration-audit',
    '/api/config',
    '/api/account/activate',
    '/api/storage/other',
    '/api/storage/studies/'
  ]) {
    assert.equal(isPreviewStorageApiPath(pathname), false, pathname);
  }
});
