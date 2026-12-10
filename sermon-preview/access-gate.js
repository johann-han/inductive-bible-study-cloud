(function () {
  'use strict';

  const root = document.getElementById('kerygma-rebuild-root');
  const APP_SCRIPTS = [
    '/sermon-preview/cloud-sync.js?v=admin-gated-20261210',
    '/sermon-preview/data.js?v=bible-integration-20261210',
    '/sermon-preview/bible-integration.js?v=bible-integration-20261210',
    '/sermon-preview/archive.js?v=admin-gated-20261210',
    '/sermon-preview/claim-review.js?v=admin-gated-20261210',
    '/sermon-preview/cloud-adapter.js?v=admin-gated-20261210',
    '/sermon-preview/app.js?v=admin-gated-20261210'
  ];

  function showAccessScreen(title, message) {
    if (!root) return;
    const main = document.createElement('main');
    main.className = 'access-gate';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'KERYGMA · PRE-RELEASE';
    const heading = document.createElement('h1');
    heading.textContent = title;
    const detail = document.createElement('p');
    detail.textContent = message;
    const link = document.createElement('a');
    link.href = '/';
    link.className = 'primary-button';
    link.textContent = 'Return to IBS Workspace';
    main.append(eyebrow, heading, detail, link);
    root.replaceChildren(main);
  }

  async function loadScript(src, accessToken) {
    let response = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        response = await fetch(src, {
          cache: 'no-store',
          headers: { Authorization: 'Bearer ' + accessToken }
        });
      } catch (error) {
        if (attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 400));
          continue;
        }
        throw new Error('Could not reach Kerygma component ' + src + '. Check the preview service and try again.');
      }
      if (response.ok) break;
      if (attempt === 0 && [502, 503, 504].includes(response.status)) {
        await new Promise(resolve => setTimeout(resolve, 400));
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('Kerygma application assets are restricted to the configured IBS administrator.');
      }
      throw new Error('Kerygma component ' + src + ' could not be loaded (HTTP ' + response.status + ').');
    }
    if (!response || !response.ok) {
      throw new Error('Kerygma component ' + src + ' could not be loaded.');
    }
    const source = await response.text();
    const objectUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = objectUrl;
      script.async = false;
      script.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve();
      };
      script.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Kerygma component ' + src + ' was downloaded but could not be executed.'));
      };
      document.body.appendChild(script);
    });
  }

  async function start() {
    if (!root) return;
    try {
      const configResponse = await fetch('/api/config', { cache: 'no-store' });
      const config = await configResponse.json().catch(() => ({}));
      if (!configResponse.ok || !config.supabaseUrl || !config.supabaseAnonKey) {
        throw new Error('The IBS account service could not be reached. Return to IBS and try again.');
      }
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('The sign-in client did not load. Refresh the page or return to IBS.');
      }

      const projectRef = new URL(config.supabaseUrl).hostname.split('.')[0];
      const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: {
          storageKey: 'sb-' + projectRef + '-auth-token',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      const sessionResult = await client.auth.getSession();
      if (sessionResult.error) throw new Error('The IBS sign-in session could not be checked. Return to IBS and sign in again.');
      const session = sessionResult.data && sessionResult.data.session;
      if (!session || !session.access_token) {
        showAccessScreen(
          'Kerygma is not yet open',
          'This studio is being prepared for production and is not available to IBS test accounts. Sign in to the configured IBS administrator account to continue.'
        );
        return;
      }

      const adminResponse = await fetch('/api/admin/status', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + session.access_token }
      });
      const adminStatus = await adminResponse.json().catch(() => ({}));
      if (!adminResponse.ok || adminStatus.isAdmin !== true || adminStatus.passwordAuthenticated !== true) {
        showAccessScreen(
          'Kerygma is not yet open',
          'This studio is being prepared for production. Access is currently restricted to the configured IBS administrator; your IBS test account remains active.'
        );
        return;
      }

      for (const src of APP_SCRIPTS) await loadScript(src, session.access_token);
    } catch (error) {
      showAccessScreen(
        'Kerygma could not be opened',
        error instanceof Error ? error.message : 'The Kerygma access check could not be completed. Return to IBS and try again.'
      );
    }
  }

  void start();
})();
