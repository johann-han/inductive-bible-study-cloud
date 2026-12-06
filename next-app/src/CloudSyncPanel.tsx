import { useEffect, useRef, useState } from 'react';
import type { PreviewDrafts } from './lib/bible.mjs';
import type { DeletedStudyEntry } from './lib/study-recovery.mjs';
import { DELETED_STUDIES_STORAGE_KEY } from './lib/study-recovery.mjs';
import { buildStudySyncPlan, requestStudyRows, saveStudyRowsInBatches } from './lib/cloud-study-storage.mjs';
import { assertWorkspaceOwner, bindWorkspaceOwner } from './lib/workspace-owner.mjs';
import './cloud-sync.css';

type PreviewConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  storageProvider: string;
};
type Session = { access_token: string; user: { id: string; email?: string } };
type SupabaseClient = {
  auth: {
    getSession(): Promise<{ data: { session: Session | null }; error: { message: string } | null }>;
    signInWithPassword(credentials: { email: string; password: string }): Promise<{ data: { session: Session | null }; error: { message: string } | null }>;
    signOut(): Promise<{ error: { message: string } | null }>;
  };
};
declare global {
  interface Window {
    supabase?: { createClient(url: string, key: string, options?: unknown): SupabaseClient };
  }
}
type Plan = ReturnType<typeof buildStudySyncPlan>;
type Props = {
  drafts: PreviewDrafts;
  deletedStudies: DeletedStudyEntry[];
  onApply: (drafts: PreviewDrafts, deletedStudies: DeletedStudyEntry[]) => void;
  onWorkspaceBound?: () => void;
};
type CloudPreview = { plan: Plan; cloudRows: number };
type ConnectivityDiagnostic = {
  host: string;
  port: number;
  dns: { ok: boolean; errorCode?: string; addresses?: Array<{ address: string; family: number }> };
  tcp: { ok: boolean; skipped?: boolean; results?: Array<{ address: string; family: number; ok: boolean; errorCode?: string }> };
  sql: { ok: boolean; skipped?: boolean; query?: string; returnedRows?: number; studies?: Array<{ book: string; chapter: number; updatedAt: string | null; deleted: boolean }>; errorCode?: string; errorName?: string; errorNumber?: number };
  elapsedMs: number;
  recordsChanged: false;
};

function signature(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(signature).join(',') + ']';
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    return '{' + Object.keys(row).sort().map(key => JSON.stringify(key) + ':' + signature(row[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export default function CloudSyncPanel({ drafts, deletedStudies, onApply, onWorkspaceBound }: Props) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<PreviewConfig | null>(null);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('Checking preview storage configuration…');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [preview, setPreview] = useState<CloudPreview | null>(null);
  const [diagnostic, setDiagnostic] = useState<ConnectivityDiagnostic | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const syncedSignatureRef = useRef('');
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { cache: 'no-store' })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Isolated preview storage is not enabled on this Render preview.');
        if (payload.storageProvider !== 'azure_sql' || !payload.supabaseUrl || !payload.supabaseAnonKey) {
          throw new Error('This preview is not configured for the isolated Azure SQL evaluation database.');
        }
        return payload as PreviewConfig;
      })
      .then(async resolved => {
        if (cancelled) return;
        if (!window.supabase || typeof window.supabase.createClient !== 'function') {
          throw new Error('The Supabase browser client did not load. Refresh the preview and try again.');
        }
        const created = window.supabase.createClient(resolved.supabaseUrl, resolved.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        const existing = await created.auth.getSession();
        if (cancelled) return;
        if (existing.error) throw new Error(existing.error.message || 'The preview sign-in session could not be restored.');
        const workspaceOwnership = existing.data.session
          ? assertWorkspaceOwner(window.localStorage, existing.data.session.user.id)
          : null;
        setConfig(resolved);
        setClient(created);
        setSession(existing.data.session);
        if (existing.data.session && workspaceOwnership && workspaceOwnership.ownerId) {
          // A previously confirmed workspace can resume synchronisation after a page reload.
          // An unowned workspace still requires an explicit first-merge confirmation.
          setCloudConnected(true);
          setStatus('Cloud workspace recognised · checking for unsynchronised changes…');
        } else {
          setCloudConnected(false);
          setStatus(existing.data.session
            ? 'Signed in · review cloud studies before syncing'
            : 'Cloud storage ready · sign in with your invited preview account');
        }
      })
      .catch(reason => {
        if (!cancelled) setStatus(reason instanceof Error ? reason.message : 'Cloud storage is unavailable in this preview.');
      });
    return () => { cancelled = true; };
  }, []);

  const currentSession = async () => {
    if (!client) throw new Error('The preview sign-in client is not ready.');
    const result = await client.auth.getSession();
    if (result.error || !result.data.session?.access_token) {
      throw new Error(result.error?.message || 'Sign in to the isolated preview account before accessing study records.');
    }
    assertWorkspaceOwner(window.localStorage, result.data.session.user.id);
    setSession(result.data.session);
    return result.data.session;
  };

  const signIn = async () => {
    if (!client) return;
    setWorking(true);
    setError('');
    setPreview(null);
    try {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error || !result.data.session) throw new Error(result.error?.message || 'Preview sign-in did not return a session.');
      const workspaceOwnership = assertWorkspaceOwner(window.localStorage, result.data.session.user.id);
      setSession(result.data.session);
      setPassword('');
      if (workspaceOwnership.ownerId) {
        setCloudConnected(true);
        setStatus('Cloud workspace recognised · checking for unsynchronised changes…');
      } else {
        setCloudConnected(false);
        setStatus('Signed in · no study records have been read or changed yet');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Preview sign-in failed.');
    } finally {
      setWorking(false);
    }
  };

  const runConnectivityDiagnostic = async () => {
    setWorking(true);
    setError('');
    setDiagnostic(null);
    try {
      const activeSession = await currentSession();
      const response = await fetch('/api/storage/diagnostics', {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + activeSession.access_token },
        cache: 'no-store'
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'The Azure SQL connectivity diagnostic failed.');
      const result = payload as ConnectivityDiagnostic;
      setDiagnostic(result);
      if (!result.dns.ok) {
        setStatus('Connection test: DNS lookup failed (' + (result.dns.errorCode || 'unknown') + '). No database records were accessed.');
      } else if (!result.tcp.ok) {
        const codes = (result.tcp.results || []).map(item => item.errorCode).filter(Boolean);
        setStatus('Connection test: DNS succeeded, but TCP port ' + result.port + ' is unreachable (' + (codes.join(', ') || 'connection failed') + '). No database records were accessed.');
      } else if (result.sql.ok) {
        setStatus('Connection test passed: DNS, TCP port ' + result.port + ' and the authenticated study_records SELECT all succeeded. ' + (result.sql.returnedRows || 0) + ' cloud study record(s) were found. No records were changed.');
      } else if (result.sql.skipped) {
        setStatus('Connection test: DNS and TCP port ' + result.port + ' are reachable, but the SQL query was skipped.');
      } else {
        setStatus('Connection test: network is reachable, but the SQL study query failed (' + (result.sql.errorCode || 'unknown') + (result.sql.errorNumber ? ', number ' + result.sql.errorNumber : '') + '). No records were changed.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The connectivity diagnostic failed.');
    } finally {
      setWorking(false);
    }
  };

  const readOnlyPreview = async () => {
    setWorking(true);
    setError('');
    try {
      const activeSession = await currentSession();
      const result = await requestStudyRows({ accessToken: activeSession.access_token });
      const plan = buildStudySyncPlan({
        userId: activeSession.user.id,
        localDrafts: drafts,
        localDeletedStudies: deletedStudies,
        cloudRows: result.rows
      });
      setPreview({ plan, cloudRows: result.rows.length });
      setStatus('Read-only cloud preview complete · no records have been written');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The cloud study preview failed.');
    } finally {
      setWorking(false);
    }
  };

  const confirmSync = async () => {
    if (!preview || preview.plan.conflicts.length) return;
    setWorking(true);
    setError('');
    try {
      const activeSession = await currentSession();
      // Re-read immediately before the first write so the merge uses the latest cloud rows.
      const result = await requestStudyRows({ accessToken: activeSession.access_token });
      const plan = buildStudySyncPlan({
        userId: activeSession.user.id,
        localDrafts: drafts,
        localDeletedStudies: deletedStudies,
        cloudRows: result.rows
      });
      if (plan.conflicts.length) {
        setPreview({ plan, cloudRows: result.rows.length });
        setStatus('Sync paused · resolve the listed study conflicts before writing');
        return;
      }
      // The explicit confirmation also binds this browser-local workspace to this account.
      // A different test user must use a separate browser profile.
      bindWorkspaceOwner(window.localStorage, activeSession.user.id);
      onWorkspaceBound?.();
      const saved = await saveStudyRowsInBatches({ accessToken: activeSession.access_token, rows: plan.rows });
      try {
        window.localStorage.setItem(DELETED_STUDIES_STORAGE_KEY, JSON.stringify(plan.deletedStudies));
      } catch {
        throw new Error('The cloud save completed, but the local Recently Deleted list could not be saved. Export the workspace before continuing.');
      }
      onApply(plan.drafts as PreviewDrafts, plan.deletedStudies as DeletedStudyEntry[]);
      syncedSignatureRef.current = signature([plan.drafts, plan.deletedStudies]);
      // Clear the stale read-only plan and prior diagnostics after a successful write.
      // Keeping the old confirmation button visible makes a completed merge look pending.
      setPreview(null);
      setDiagnostic(null);
      setCloudConnected(true);
      setStatus('Cloud sync connected · ' + saved.saved + ' study records saved to Azure SQL');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The study sync failed.');
      setStatus('Sync stopped · your browser copy remains available');
    } finally {
      setWorking(false);
    }
  };

  const signOut = async () => {
    if (!client) return;
    setWorking(true);
    try {
      const result = await client.auth.signOut();
      if (result.error) throw new Error(result.error.message);
      setSession(null);
      setCloudConnected(false);
      setPreview(null);
      setDiagnostic(null);
      syncedSignatureRef.current = '';
      setStatus('Signed out · local study data retained');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-out failed.');
    } finally {
      setWorking(false);
    }
  };

  useEffect(() => {
    if (!cloudConnected || !client || !session || working) return;
    const currentSignature = signature([drafts, deletedStudies]);
    if (currentSignature === syncedSignatureRef.current) return;
    const timer = window.setTimeout(async () => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      try {
        const activeSession = await currentSession();
        const result = await requestStudyRows({ accessToken: activeSession.access_token });
        const plan = buildStudySyncPlan({
          userId: activeSession.user.id,
          localDrafts: drafts,
          localDeletedStudies: deletedStudies,
          cloudRows: result.rows
        });
        if (plan.conflicts.length) {
          setPreview({ plan, cloudRows: result.rows.length });
          setCloudConnected(false);
          setStatus('Automatic sync paused · a study changed elsewhere. Review the conflict before continuing.');
          return;
        }
        await saveStudyRowsInBatches({ accessToken: activeSession.access_token, rows: plan.rows });
        const mergedSignature = signature([plan.drafts, plan.deletedStudies]);
        if (mergedSignature !== currentSignature) {
          try {
            window.localStorage.setItem(DELETED_STUDIES_STORAGE_KEY, JSON.stringify(plan.deletedStudies));
          } catch {
            throw new Error('The local Recently Deleted list could not be saved. Cloud data remains intact.');
          }
          onApply(plan.drafts as PreviewDrafts, plan.deletedStudies as DeletedStudyEntry[]);
        }
        syncedSignatureRef.current = mergedSignature;
        setStatus('Cloud sync current · changes saved to Azure SQL');
      } catch (reason) {
        setCloudConnected(false);
        setError(reason instanceof Error ? reason.message : 'Automatic cloud sync stopped.');
        setStatus('Cloud sync paused · browser data remains available');
      } finally {
        syncInFlightRef.current = false;
      }
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [drafts, deletedStudies, cloudConnected, client, session, working, onApply]);

  const plan = preview?.plan;
  return <div className="cloud-sync-control">
    <button className="soft-button" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="ibs-cloud-sync-panel">
      {cloudConnected ? 'Cloud synced' : 'Cloud sync'}
    </button>
    {open && <section className="cloud-sync-panel" id="ibs-cloud-sync-panel" aria-label="Azure SQL cloud sync">
      <div className="cloud-sync-heading">
        <div><span className="eyebrow">ISOLATED TEST STORAGE</span><h2>Cloud sync</h2></div>
        <button className="cloud-sync-close" type="button" onClick={() => setOpen(false)} aria-label="Close cloud sync panel">×</button>
      </div>
      <p className="cloud-sync-status" role="status">{status}</p>
      {error && <p className="cloud-sync-error" role="alert">{error}</p>}
      {!session ? <div className="cloud-sync-form">
        <p>Sign in with the invited account in the separate IBS Azure Preview authentication project. This does not create an account.</p>
        <label>Email<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" disabled={!client || working}/></label>
        <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" disabled={!client || working}/></label>
        <button className="primary-button" type="button" onClick={signIn} disabled={!client || !email.trim() || !password || working}>{working ? 'Signing in…' : 'Sign in'}</button>
      </div> : <div className="cloud-sync-account">
        <p>Signed in as <strong>{session.user.email || 'preview user'}</strong></p>
        <p className="cloud-sync-boundary">Only this preview account can access its Azure SQL study records. After the first confirmed sync, this browser workspace is bound to this account. Use a separate browser profile for another test user.</p>
        <div className="cloud-sync-actions">
          <button className="outline-button" type="button" onClick={runConnectivityDiagnostic} disabled={working}>{working ? 'Testing…' : 'Test SQL connection'}</button>
          <button className="outline-button" type="button" onClick={readOnlyPreview} disabled={working}>{working ? 'Checking…' : 'Preview cloud studies'}</button>
          <button className="cloud-sync-text-button" type="button" onClick={signOut} disabled={working}>Sign out</button>
        </div>
      </div>}
      {diagnostic && <div className="cloud-sync-diagnostic" role="status">
        <h3>Network diagnostic</h3>
        <p><strong>DNS:</strong> {diagnostic.dns.ok ? 'Resolved' : 'Failed · ' + (diagnostic.dns.errorCode || 'unknown')}</p>
        {diagnostic.dns.ok && <p><strong>Addresses:</strong> {(diagnostic.dns.addresses || []).map(item => item.address).join(', ') || 'None returned'}</p>}
        <p><strong>TCP {diagnostic.port}:</strong> {diagnostic.tcp.ok ? 'Reachable' : 'Not reachable'}</p>
        {(diagnostic.tcp.results || []).map(item => <p key={item.address}><strong>{item.address}:</strong> {item.ok ? 'Connected' : (item.errorCode || 'Failed')}</p>)}
        <p><strong>SQL study query:</strong> {diagnostic.sql.skipped ? 'Not run' : diagnostic.sql.ok ? 'Passed' : 'Failed'}</p>
        {diagnostic.sql.ok && <p><strong>Cloud studies found:</strong> {diagnostic.sql.returnedRows ?? 0}</p>}
        {diagnostic.sql.ok && diagnostic.sql.studies && diagnostic.sql.studies.length > 0 && <div className="cloud-sync-study-identities">
          <strong>Cloud study identities</strong>
          <ul>{diagnostic.sql.studies.map(study => <li key={study.book + '|' + study.chapter}>
            <span>{study.book} {study.chapter}</span>
            <span>{study.deleted ? 'Recently Deleted' : 'Active'}</span>
          </li>)}</ul>
          <p>Only passage references and deletion status are shown. Study notes are not included.</p>
        </div>}
        {!diagnostic.sql.ok && !diagnostic.sql.skipped && <p><strong>SQL error:</strong> {diagnostic.sql.errorCode || 'Unknown'}{diagnostic.sql.errorNumber ? ' · ' + diagnostic.sql.errorNumber : ''} ({diagnostic.sql.errorName || 'Error'})</p>}
        <p className="cloud-sync-diagnostic-note">Completed in {diagnostic.elapsedMs} ms. This performed a read-only study query; no database records were changed.</p>
      </div>}
      {plan && <div className="cloud-sync-preview">
        <h3>Read-only merge preview</h3>
        <div className="cloud-sync-counts">
          <span><strong>{plan.summary.localActive}</strong> local active</span>
          <span><strong>{plan.summary.cloudActive}</strong> cloud active</span>
          <span><strong>{plan.summary.cloudDeleted}</strong> cloud deleted</span>
          <span><strong>{plan.summary.mergedActive}</strong> after sync</span>
        </div>
        {plan.summary.localDeleted > 0 && <p>{plan.summary.localDeleted} local deletion(s) will be retained as recoverable cloud tombstones.</p>}
        {plan.conflicts.length > 0 && <div className="cloud-sync-conflicts">
          <strong>{plan.conflicts.length} conflict(s) require review</strong>
          <ul>{plan.conflicts.map((item, index) => <li key={item.passage + index}>
            <strong>{item.passage}:</strong> {item.reason}
            {item.differences && <div className="cloud-sync-conflict-details">
              <span>Different stage notes: {item.differences.stageDifferences.length ? item.differences.stageDifferences.join(', ') : 'none'}</span>
              <span>Active stage differs: {item.differences.activeStageDifferent ? 'yes' : 'no'}</span>
              <span>Different metadata: {item.differences.metadataDifferences.length ? item.differences.metadataDifferences.join(', ') : 'none'}</span>
              {item.differences.versionHistory && <span>Version history: local {item.differences.versionHistory.localCount} · cloud {item.differences.versionHistory.cloudCount} · local-only {item.differences.versionHistory.localOnlyCount} · cloud-only {item.differences.versionHistory.cloudOnlyCount}</span>}
              {item.differences.conflictingVersionHistoryIds && item.differences.conflictingVersionHistoryIds.length > 0 && <span>History IDs with different snapshots: {item.differences.conflictingVersionHistoryIds.join(', ')}</span>}
              <span>Local revision: {item.localUpdatedAt || 'missing'}</span>
              <span>Cloud revision: {item.cloudUpdatedAt || 'missing'}</span>
            </div>}
          </li>)}</ul>
          <p>No cloud rows have been changed. Export your local workspace before resolving these conflicts.</p>
        </div>}
        {plan.conflicts.length === 0 && <p>{plan.summary.rowsToSave} study record(s) will be saved. The preview has not written to Azure SQL.</p>}
        <button className="primary-button" type="button" onClick={confirmSync} disabled={working || plan.conflicts.length > 0}>
          {working ? 'Saving…' : 'Confirm merge and sync'}
        </button>
      </div>}
      <p className="cloud-sync-footnote">The first cloud write requires this separate confirmation. Sign-in and preview are read-only.</p>
    </section>}
  </div>;
}
