import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');

test('Supabase read-path control is available only to the two migrated owners while Azure SQL remains active', () => {
  assert.match(account, /config\?\.storageProvider === 'azure_sql'/);
  assert.match(account, /732da16a-b1df-4260-9f1d-e1af43252522/);
  assert.match(account, /c2f1e009-cd12-4527-8f90-53fd798110cc/);
  assert.match(account, /Authenticated study read-path test/);
});

test('Supabase read-path test uses the current bearer token and validates RLS isolation without mutation', () => {
  const start = account.indexOf('const runSupabaseStudyReadPathTest');
  const end = account.indexOf('const refreshFeedback', start);
  assert.ok(start >= 0 && end > start);
  const action = account.slice(start, end);
  assert.match(action, /apiRequest<SupabaseStudyReadPathTest>\([\s\S]*?session\.access_token/);
  assert.doesNotMatch(action, /method:\s*['"]POST|method:\s*['"]PUT|upsertStudies|upsertSermons/i);
  assert.match(action, /crossAccountVisibleCount !== 0/);
  assert.match(action, /recordsChanged !== false/);
  assert.match(action, /recordContentsReturned !== false/);
  assert.match(action, /activeStorageProvider !== 'azure_sql'/);
});

test('Supabase read-path panel explains metadata-only access, cross-account isolation and unchanged Azure provider', () => {
  const start = account.indexOf('Authenticated study read-path test');
  const end = account.indexOf('admin-requests-card', start);
  assert.ok(start >= 0 && end > start);
  const panel = account.slice(start, end);
  assert.match(panel, /Row Level Security \(RLS\)/);
  assert.match(panel, /other account's studies are not visible/);
  assert.match(panel, /Study notes and sermon content are not retrieved/);
  assert.match(panel, /Azure SQL remains the active storage provider/);
  assert.match(panel, /Cross-account studies visible: 0/);
});

test('Supabase read-path result is cleared on account sign-in and sign-out', () => {
  const listenerStart = account.indexOf('supabase.auth.onAuthStateChange');
  const listenerEnd = account.indexOf('unsubscribe =', listenerStart);
  const listener = account.slice(listenerStart, listenerEnd);
  assert.match(listener, /event === 'SIGNED_IN'[\s\S]*?setSupabaseStudyReadPathTest\(null\)/);
  assert.match(listener, /if \(!nextSession\)[\s\S]*?setSupabaseStudyReadPathTest\(null\)/);
});
