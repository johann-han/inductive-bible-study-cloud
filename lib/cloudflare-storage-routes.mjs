const PREVIEW_STORAGE_API_PATHS = new Set([
  '/api/storage/studies',
  '/api/storage/sermons'
]);

export function isPreviewStorageApiPath(pathname) {
  return PREVIEW_STORAGE_API_PATHS.has(pathname);
}
