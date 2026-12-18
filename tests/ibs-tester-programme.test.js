'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261206183433_ibs_test_user_programme.sql'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'next-app/src/App.tsx'), 'utf8');
const cloudSync = fs.readFileSync(path.join(root, 'next-app/src/CloudSyncPanel.tsx'), 'utf8');
const account = fs.readFileSync(path.join(root, 'next-app/src/AccountPage.tsx'), 'utf8');
const feedback = fs.readFileSync(path.join(root, 'next-app/src/FeedbackPage.tsx'), 'utf8');
const supabaseStore = fs.readFileSync(path.join(root, 'lib/supabase-study-store.js'), 'utf8');
const productionSchema = fs.readFileSync(path.join(root, 'supabase_schema.sql'), 'utf8');
const { extractCloudflareAssistantText } = require('../lib/cloudflare-ai-response');
const { hasPasswordAuthMethod } = require('../lib/supabase-auth-method');

test('tester programme starts with a controlled ten-seat cohort and bounded AI defaults', () => {
  assert.match(migration, /values \(1, 10, 5, 10000\)/);
  assert.match(migration, /max_testers between 1 and 500/);
  assert.match(migration, /default_ai_requests_per_day between 0 and 100/);
  assert.match(migration, /daily_neuron_budget between 0 and 100000000/);
});

test('tester roster, feedback and quota ledger are server-only with RLS enabled', () => {
  for (const table of ['ibs_tester_settings', 'ibs_tester_accounts', 'ibs_tester_feedback', 'ibs_ai_usage_daily']) {
    assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security'));
    assert.match(migration, new RegExp('revoke all on public\\.' + table + ' from public, anon, authenticated'));
    assert.match(migration, new RegExp('grant select, insert, update, delete on public\\.' + table + ' to service_role'));
  }
});

test('tester invitations reserve a database-controlled seat before an invitation can be sent', () => {
  assert.match(migration, /reserve_ibs_tester_invite/);
  assert.match(migration, /for update/);
  assert.match(migration, /status in \('invited', 'active', 'suspended'\)/);
  assert.match(server, /const reservation = await reserveTesterSeat\(email\)/);
  assert.match(server, /const reservation = await reserveTesterSeat\(email\)/);
  assert.match(server, /The approved tester cohort is full/);
});

test('daily AI quota is locked and enforced per user and across the shared cohort', () => {
  assert.match(migration, /consume_ibs_ai_quota/);
  assert.match(migration, /primary key \(user_id, usage_date\)/);
  assert.match(migration, /for update/);
  assert.match(server, /reserveTesterAiQuota\(auth\.user\.id, reservedNeurons\)/);
  assert.match(server, /CLOUDFLARE_ACCOUNT_ID/);
  assert.match(server, /CLOUDFLARE_API_TOKEN/);
  assert.ok(server.includes('@cf/google/gemma-4-26b-a4b-it'));
});

test('account access and feedback are available in the new IBS navigation, not Cloud sync', () => {
  assert.match(app, /AccountPage/);
  assert.match(app, /FeedbackPage/);
  assert.match(app, /Test-user feedback/);
  assert.match(app, /Account &amp; registration/);
  assert.doesNotMatch(cloudSync, /type="password"/);
  assert.equal(cloudSync.includes('Sign out</button>'), false);
  assert.match(cloudSync, /Open Account &amp; registration/);
});

test('feedback is tied to the authenticated tester account and stored with release metadata', () => {
  assert.match(server, /ensureActiveTester\(auth\.user, auth\.passwordAuthenticated\)/);
  assert.match(server, /ibs_tester_feedback/);
  assert.match(server, /app_version/);
  assert.match(server, /page_context/);
  assert.match(account, /Submit access request/);
  assert.match(feedback, /Submit feedback/);
});


test('production service has its own root build and does not replace the legacy Render service', () => {
  const productionVite = fs.readFileSync(path.join(root, 'next-app/vite.production.config.ts'), 'utf8');
  const render = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(productionVite.includes("base: '/'"));
  assert.ok(productionVite.includes("next-app-dist"));
  assert.equal(packageJson.scripts['build:next:production'], 'vite build --config next-app/vite.production.config.ts');
  assert.equal(packageJson.scripts['prebuild:next:production'], 'node scripts/build-strongs-occurrences-index.mjs');
  assert.match(render, /name: inductive-bible-study-workspace[\s\S]*?buildCommand: npm install[\s\S]*?startCommand: npm start/);
  assert.match(render, /name: inductive-bible-study-next[\s\S]*?build:next:production[\s\S]*?IBS_NEXT_APP_PRODUCTION/);
  assert.match(render, /IBS_STORAGE_PROVIDER[\s\S]*?value: supabase/);
});

test('production IBS study API uses the authenticated Supabase RLS store while PR previews remain Azure-only', () => {
  assert.match(server, /createSupabaseStudyStore/);
  assert.match(server, /storageProvider === 'supabase'/);
  assert.match(server, /IS_PULL_REQUEST_PREVIEW[\s\S]*?'azure_sql'/);
  assert.match(server, /Bearer\\s\+/);
  assert.match(supabaseStore, /url\.searchParams\.set\('user_id', 'eq\.' \+ owner\)/);
  assert.match(productionSchema, /using \(\(select auth\.uid\(\)\) = user_id\)/);
});

test('production app serves the compiled new IBS from its isolated static root', () => {
  assert.match(server, /IBS_NEXT_APP_PRODUCTION === 'true'/);
  assert.match(server, /path\.join\(__dirname, 'next-app-dist'\)/);
  assert.match(server, /const staticRoot = isNextProduction \? path\.join\(__dirname, 'next-app-dist'\) : __dirname/);
});


test('Gemma 4 AI uses Cloudflare chat completions with reasoning disabled', () => {
  assert.match(server, /\/ai\/v1\/chat\/completions/);
  assert.match(server, /max_completion_tokens:\s*maxOutputTokens/);
  assert.match(server, /chat_template_kwargs:\s*\{\s*enable_thinking:\s*false\s*\}/);
  assert.match(server, /extractCloudflareAssistantText\(data\)/);
});

test('Cloudflare AI response extraction reads final answer text but never leaks reasoning-only output', () => {
  assert.equal(
    extractCloudflareAssistantText({ choices: [{ message: { content: '  A clear answer.  ' } }] }),
    'A clear answer.'
  );
  assert.equal(
    extractCloudflareAssistantText({ result: { response: 'Legacy response shape.' } }),
    'Legacy response shape.'
  );
  assert.equal(
    extractCloudflareAssistantText({ choices: [{ message: { content: [{ type: 'text', text: 'First part' }, { type: 'text', text: 'Second part' }] } }] }),
    'First part Second part'
  );
  assert.equal(
    extractCloudflareAssistantText({ choices: [{ message: { reasoning: 'private reasoning', content: '' } }] }),
    ''
  );
});


test('new IBS workspace is mounted only after central tester or administrator verification', () => {
  assert.match(app, /function IbsAccessGate/);
  assert.match(app, /verifyAccess\(session\.access_token, session\.user\.id\)/);
  assert.match(app, /\/api\/admin\/status/);
  assert.match(app, /\/api\/account\/activate/);
  assert.match(app, /Access pending approval/);
  assert.match(app, /return <IbsAccessGate><WorkspaceApp \/><\/IbsAccessGate>/);
});

test('published new IBS APIs require an authenticated approved tester or configured administrator', () => {
  assert.match(server, /every application API is restricted to/i);
  assert.match(server, /publicApiPaths = new Set\(\['\/api\/config', '\/api\/access-requests'\]\)/);
  assert.match(server, /verifySupabaseRequestUser\(req\)/);
  assert.match(server, /if \(!accountBootstrapPath && !isConfiguredIbsAdmin\(auth\.user\)\)/);
  assert.match(server, /await ensureActiveTester\(auth\.user, auth\.passwordAuthenticated\)/);
});

test('Supabase password authentication requires password as the latest primary method', () => {
  const makeToken = claims => {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    return encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(claims) + '.verified-signature';
  };
  const claims = amr => ({ sub: 'user-123', role: 'authenticated', amr });
  const entry = method => ({ method, timestamp: 100 });
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('password')])), 'user-123'), true);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('token_refresh'), entry('password')])), 'user-123'), true);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('totp'), entry('password')])), 'user-123'), true);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('otp'), entry('password')])), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('magiclink'), entry('password')])), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('invite')])), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod(makeToken(claims([entry('oauth')])), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod(makeToken({ ...claims([entry('password')]), sub: 'other-user' }), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod(makeToken({ ...claims([entry('password')]), role: 'anon' }), 'user-123'), false);
  assert.equal(hasPasswordAuthMethod('not-a-jwt', 'user-123'), false);
});

test('IBS workspace and APIs require a Supabase password-authenticated session', () => {
  assert.ok(server.includes("require('./lib/supabase-auth-method')"));
  assert.ok(server.includes('passwordAuthenticated: hasPasswordAuthMethod(match[1], user.id)'));
  const testerActivation = server.slice(server.indexOf('async function ensureActiveTester'), server.indexOf('async function getTesterQuota'));
  assert.ok(testerActivation.includes('if (!passwordAuthenticated)'));
  assert.ok(testerActivation.includes('Set a password before accessing the IBS workspace.'));
  const globalGate = server.slice(server.indexOf('// In the published new IBS service'), server.indexOf('if (IS_PULL_REQUEST_PREVIEW'));
  assert.ok(globalGate.includes("url.pathname !== '/api/admin/status' && !auth.passwordAuthenticated"));
  const adminStatus = server.slice(server.indexOf("if (req.method === 'GET' && url.pathname === '/api/admin/status')"));
  assert.ok(adminStatus.includes('passwordAuthenticated: auth.passwordAuthenticated'));
  assert.ok(app.includes('admin.passwordAuthenticated === false'));
  assert.ok(app.includes("setPasswordLoginRequired(true)"));
  assert.ok(app.includes('PASSWORD SIGN-IN REQUIRED'));
  assert.ok(account.includes("initialRecoveryPurpose?: 'invite' | 'reset'"));
  assert.ok(account.includes('newPassword.length < 10'));
  assert.ok(account.includes('await client.auth.updateUser({ password: newPassword })'));
  assert.ok(account.includes('await client.auth.signOut()'));
  assert.ok(app.includes('if (skipInitialRecoverySession) return;'));
  assert.ok(app.includes('skipInitialRecoverySession = false;'));
});

test('password recovery URL is captured before Supabase session initialisation and opens the password form', () => {
  const gate = app.slice(app.indexOf('function IbsAccessGate'));
  const hashCapture = gate.indexOf("new URLSearchParams(window.location.hash.replace(/^#/, ''))");
  const queryCapture = gate.indexOf("new URLSearchParams(window.location.search)");
  const sessionRead = gate.indexOf('supabase.auth.getSession()');
  const listener = gate.indexOf('supabase.auth.onAuthStateChange');
  assert.ok(hashCapture >= 0 && hashCapture < sessionRead, 'access gate must capture hash recovery type before getSession');
  assert.ok(queryCapture >= 0 && queryCapture < sessionRead, 'access gate must capture invitation PKCE marker before getSession');
  assert.match(gate, /queryParams\.get\('ibs_auth'\)/);
  assert.match(gate, /\['recovery', 'reset'\]\.includes\(initialAuthType/);
  assert.match(server, /redirectUrl\.searchParams\.set\('ibs_auth', 'invite'\)/);
  assert.match(account, /redirectTo\.searchParams\.set\('ibs_auth', 'reset'\)/);
  assert.ok(listener >= 0 && listener < sessionRead, 'access gate must subscribe before getSession');
  assert.match(gate, /initialRecoveryPurpose=\{recoveryPurpose\}/);
  assert.match(account, /initialRecoveryPurpose\?: 'invite' \| 'reset'/);
  assert.match(account, /setMode\('recovery'\)/);
  assert.match(account, /mode === 'recovery'/);
  const accountEffect = account.slice(account.indexOf('export default function AccountPage'));
  assert.ok(accountEffect.indexOf('supabase.auth.onAuthStateChange') < accountEffect.indexOf('supabase.auth.getSession()'),
    'account page must subscribe before reading the session');
});


test('cloud reconciliation resumes the latest active study when the remembered passage is deleted', () => {
  assert.match(cloudSync, /Reconcile the app's active-passage state after every successful cloud/);
  assert.match(cloudSync, /onApply\(plan\.drafts as PreviewDrafts, plan\.deletedStudies as DeletedStudyEntry\[\]\)/);
  assert.match(app, /nextDeletedStudies\.some\(entry => entry\.book === book && entry\.chapter === chapter\)/);
  assert.match(app, /getPreviewWrittenStages\(draft\)\.length > 0/);
  assert.match(app, /writeSavedPassage\(\{ book: latestBook, chapter: latestChapter, translation \}\)/);
  assert.match(app, /\[book, chapter, translation\]\);/);
});

test('AI Study Guide renders formatted Markdown without injecting raw HTML', () => {
  const guidePage = fs.readFileSync(path.join(root, 'next-app/src/AiStudyGuidePage.tsx'), 'utf8');
  const markdown = fs.readFileSync(path.join(root, 'next-app/src/AiMarkdown.tsx'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'next-app/src/styles.css'), 'utf8');
  assert.match(guidePage, /import AiMarkdown from '.\/AiMarkdown'/);
  assert.ok(guidePage.includes("message.role === 'assistant' ? <div className=\"ai-markdown\"><AiMarkdown content={message.content}/></div>"));
  assert.match(markdown, /function parseBlocks/);
  assert.match(markdown, /type: 'table'/);
  assert.match(markdown, /<strong key=\{key\}>/);
  assert.match(markdown, /<h3 key=\{key\}>/);
  assert.match(markdown, /function safeExternalHref/);
  assert.match(markdown, /new URL\(value\)/);
  assert.match(markdown, /url\.protocol !== 'http:' && url\.protocol !== 'https:'/);
  assert.match(markdown, /url\.username \|\| url\.password/);
  assert.match(markdown, /target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
  assert.doesNotMatch(markdown, /dangerouslySetInnerHTML/);
  assert.match(styles, /\.ai-chat-message \.ai-markdown/);
  assert.match(styles, /\.ai-markdown-table/);
});

test('new IBS Study Guide audits complete verse ranges and distinguishes related phrases from connectors', () => {
  const guidePrompt = server.slice(server.indexOf('const ibsStudyGuidePrompt ='), server.indexOf('async function fetchValidatedStandardCrossReferenceSource'));
  const aiRoute = server.slice(server.indexOf("if (req.method === 'POST' && url.pathname === '/api/ibs/ai')"));
  assert.ok(guidePrompt.includes('examine the entire range inclusively'));
  assert.ok(guidePrompt.includes('Do not stop after the first few examples'));
  assert.ok(guidePrompt.includes('do not omit the final verse'));
  assert.ok(guidePrompt.includes('place it under "Related Phrases"'));
  assert.ok(guidePrompt.includes('purpose/result construction'));
  assert.match(aiRoute, /\{ role: 'system', content: ibsStudyGuidePrompt \}/);
});


test('account page keeps the sign-in tabs clean and gives actionable invalid-credential guidance', () => {
  const account = fs.readFileSync(path.join(root, 'next-app/src/AccountPage.tsx'), 'utf8');
  assert.equal(account.includes('</button>\\n        <button'), false);
  assert.doesNotMatch(account, /On a shared household browser, sign out when you finish/);
  assert.ok(account.includes("result.error.code === 'invalid_credentials'"));
  assert.ok(account.includes('Use Reset password if you cannot remember your password'));
});

test('workspace storage copy does not instruct household users to sign out', () => {
  const copy = fs.readFileSync(path.join(root, 'next-app/src/lib/workspace-storage-copy.mjs'), 'utf8');
  assert.doesNotMatch(copy, /Sign out when another household member is ready to use IBS/);
});


test('password recovery displays a success confirmation before signing out', () => {
  const account = fs.readFileSync(path.join(root, 'next-app/src/AccountPage.tsx'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'next-app/src/App.tsx'), 'utf8');
  const saveHandler = account.slice(account.indexOf('const saveNewPassword'), account.indexOf('const returnToSignIn'));
  assert.ok(account.includes("const [passwordSaved, setPasswordSaved] = useState(false)"));
  assert.ok(saveHandler.includes('await client.auth.updateUser({ password: newPassword })'));
  assert.ok(saveHandler.includes('setPasswordSaved(true)'));
  assert.ok(!saveHandler.includes('auth.signOut()'));
  assert.ok(account.includes('Password reset successful'));
  assert.ok(account.includes('Your password has been reset successfully.'));
  assert.ok(account.includes('Continue to sign in'));
  assert.ok(app.includes("if (recoveryLinkDetected && event === 'USER_UPDATED') return;"));
});

test('password reset email confirmation clearly explains the next step', () => {
  const account = fs.readFileSync(path.join(root, 'next-app/src/AccountPage.tsx'), 'utf8');
  assert.ok(account.includes('Password reset instructions have been sent, if the account exists.'));
});
