'use strict';

const { app } = require('@azure/functions');
const { createAzureStorageApiHandler } = require('../storage-handler');

const handleStorage = createAzureStorageApiHandler();

app.http('ibsStudyStorage', {
  route: 'storage/studies',
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  handler: (request, context) => handleStorage(request, context, 'studies')
});

app.http('ibsSermonStorage', {
  route: 'storage/sermons',
  methods: ['GET', 'PUT'],
  authLevel: 'anonymous',
  handler: (request, context) => handleStorage(request, context, 'sermons')
});

app.http('ibsStorageDiagnostics', {
  route: 'storage/diagnostics',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: (request, context) => handleStorage(request, context, 'diagnostics')
});

app.http('ibsStorageHealth', {
  route: 'healthz',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: async () => ({
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
    jsonBody: { status: 'ok' }
  })
});
