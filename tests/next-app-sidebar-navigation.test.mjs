import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('Account and Registration remains visible outside the scrollable sidebar navigation', () => {
  const sidebarStart = app.indexOf('<aside className="sidebar">');
  const sidebarEnd = app.indexOf('</aside>', sidebarStart);
  assert.ok(sidebarStart >= 0 && sidebarEnd > sidebarStart, 'expected the sidebar component');
  const sidebar = app.slice(sidebarStart, sidebarEnd);

  const navigationStart = sidebar.indexOf('<nav className="sidebar-navigation"');
  const navigationEnd = sidebar.indexOf('</nav>', navigationStart);
  const accountStart = sidebar.indexOf('<div className="sidebar-account-area">');
  const profileStart = sidebar.indexOf('<div className="sidebar-bottom">');

  assert.ok(navigationStart >= 0 && navigationEnd > navigationStart, 'expected a dedicated navigation region');
  assert.ok(accountStart > navigationEnd, 'expected the account link outside the scrollable navigation');
  assert.ok(profileStart > accountStart, 'expected the account link above the pinned user footer');

  const navigation = sidebar.slice(navigationStart, navigationEnd);
  const accountArea = sidebar.slice(accountStart, profileStart);
  assert.match(navigation, /Workspace introduction/);
  assert.match(navigation, /Test-user feedback/);
  assert.doesNotMatch(navigation, /Account &amp; registration/);
  assert.match(accountArea, /Account &amp; registration/);
  assert.match(accountArea, /sidebar-account-link/);
});

test('sidebar navigation scrolls independently while the account link and profile footer stay pinned', () => {
  assert.match(css, /\\.sidebar-navigation\\s*\\{[^}]*overflow-y:\\s*auto/s);
  assert.match(css, /\\.sidebar-navigation\\s*\\{[^}]*min-height:\\s*0/s);
  assert.match(css, /\\.sidebar-account-area\\s*\\{[^}]*flex:\\s*0\\s+0\\s+auto/s);
  assert.match(css, /\\.sidebar-bottom\\s*\\{[^}]*flex:\\s*0\\s+0\\s+auto/s);
});
