import { useEffect, useRef, useState } from 'react';
import type { PreviewDrafts } from './lib/bible.mjs';
import type { DeletedStudyEntry } from './lib/study-recovery.mjs';
import type { CloudStudyRow } from './lib/study-records.mjs';
import { DELETED_STUDIES_STORAGE_KEY } from './lib/study-recovery.mjs';
import { buildStudySyncPlan, changedCloudStudyKeys, requestStudyRows, saveStudyRowsInBatches } from './lib/cloud-study-storage.mjs';
import { getIbsSupabaseClient, type SupabaseBrowserClient, type SupabaseSession } from './lib/ibs-auth';
import { assertWorkspaceOwner, bindWorkspaceOwner } from './lib/workspace-owner.mjs';
import { getWorkspaceStorage, getActiveWorkspaceUserId } from './lib/workspace-storage.mjs';
import './cloud-sync.css';

type PreviewConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  storageProvider: string;
};
type Session = SupabaseSession;
type Plan = ReturnType<typeof buildStudySyncPlan>;
type Props = {
  drafts: PreviewDrafts;
  deletedStudies: DeletedStudyEntry[];
  onApply: (drafts: PreviewDrafts, deletedStudies: DeletedStudyEntry[]) => void;
  onWorkspaceBound?: () => void;
  onOpenAccount?: () => void;
  onStatusChange?: (status: string) => void;
};
type CloudPreview = { plan: Plan; cloudRows: CloudStudyRow[]; localSignature: string; cloudSignature: string; preserveDistinctMetadata: boolean };
type ConnectivityDiagnostic = {
  host: string;
  port: number;
  dns: { ok: boolean; errorCode?: string; addresses?: Array<{ address: string; family: number }> };
  tcp: { ok: boolean; skipped?: boolean; results?: Array<{ address: string; family: number; ok: boolean; errorCode?: string }> };
  sql: { ok: boolean; skipped?: boolean; query?: string; returnedRows?: number; studies?: Array<{ book: string; chapter: number; updatedAt: string | null; deleted: boolean }>; errorCode?: string; errorName?: string; errorNumber?: number; errorDetails?: string[] };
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

export default function CloudSyncPanel({ drafts, deletedStudies, onApply, onWorkspaceBound, onOpenAccount, onStatusChange }: Props) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<PreviewConfig | null>(null);
  const [client, setClient] = useState<SupabaseBrowserClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState('Checking cloud storage configuration…');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [preview, setPreview] = useState<CloudPreview | null>(null);
  const [diagnostic, setDiagnostic] = useState<ConnectivityDiagnostic | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [resolutions, setResolutions] = useState<Record<string, 'local' | 'cloud'>>({});
  useEffect(() => { onStatusChange?.(status); }, [status, onStatusChange]);
  const syncedSignatureRef = useRef('');
  const syncInFlightRef = useRef(false);
  const lastCloudRowsRef = useRef<CloudStudyRow[] | null>(null);
  const latestWorkspaceRef = useRef({ drafts, deletedStudies, onApply });
  latestWorkspaceRef.current = { drafts, deletedStudies, onApply };

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    fetch('/api/config', { cache: 'no-store' })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'Cloud storage is not configured for this IBS service.');
        if (!['azure_sql', 'supabase'].includes(payload.storageProvider) || !payload.supabaseUrl || !payload.supabaseAnonKey) {
          throw new Error('Cloud storage is not configured for this IBS environment.');
        }
        return payload as PreviewConfig;
      })
      .then(async resolved => {
        if (cancelled) return;
        const created = getIbsSupabaseClient(resolved.supabaseUrl, resolved.supabaseAnonKey);
        const existing = await created.auth.getSession();
        if (cancelled) return;
        if (existing.error) throw new Error(existing.error.message || 'The account sign-in session could not be restored.');
        const workspaceOwnership = existing.data.session
          ? assertWorkspaceOwner(getWorkspaceStorage(), existing.data.session.user.id)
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
            : 'Cloud storage ready · sign in with your approved IBS account');
        }
        const listener = created.auth.onAuthStateChange((_event, nextSession) => {
          if (cancelled) return;
          setSession(nextSession);
          setPreview(null);
          setDiagnostic(null);
          if (nextSession && getActiveWorkspaceUserId() !== nextSession.user.id) {
            setCloudConnected(false);
            setStatus('Account changed · waiting for IBS to verify the separate browser workspace…');
            syncedSignatureRef.current = '';
            lastCloudRowsRef.current = null;
            return;
          }
          if (!nextSession) {
            setCloudConnected(false);
            setStatus('Signed out · sign in from Account to use cloud storage');
            syncedSignatureRef.current = '';
            lastCloudRowsRef.current = null;
            return;
          }
          try {
            const ownership = assertWorkspaceOwner(getWorkspaceStorage(), nextSession.user.id);
            if (ownership.ownerId) {
              setCloudConnected(true);
              setStatus('Cloud workspace recognised · checking for unsynchronised changes…');
            } else {
              setCloudConnected(false);
              setStatus('Signed in · review the cloud workspace before its first sync');
            }
          } catch (reason) {
            setCloudConnected(false);
            setError(reason instanceof Error ? reason.message : 'This browser workspace belongs to another account.');
          }
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();
      })
      .catch(reason => {
        if (!cancelled) setStatus(reason instanceof Error ? reason.message : 'Cloud storage is unavailable.');
      });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  const currentSession = async () => {
    if (!client) throw new Error('The account sign-in service is not ready.');
    const result = await client.auth.getSession();
    if (result.error || !result.data.session?.access_token) {
      throw new Error(result.error?.message || 'Sign in to your IBS account before accessing study records.');
    }
    if (getActiveWorkspaceUserId() !== result.data.session.user.id) {
      throw new Error('Your IBS account is still being verified. Wait for the account workspace to finish loading before synchronising.');
    }
    assertWorkspaceOwner(getWorkspaceStorage(), result.data.session.user.id);
    setSession(result.data.session);
    return result.data.session;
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
      if (!response.ok) throw new Error(payload.error || 'The storage connectivity diagnostic failed.');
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
      const ownership = assertWorkspaceOwner(getWorkspaceStorage(), activeSession.user.id);
      const preserveDistinctMetadata = !ownership.ownerId;
      const result = await requestStudyRows({ accessToken: activeSession.access_token });
      const plan = buildStudySyncPlan({
        userId: activeSession.user.id,
        localDrafts: drafts,
        localDeletedStudies: deletedStudies,
        cloudRows: result.rows,
        preserveDistinctMetadata
      });
      setResolutions({});
      setPreview({
        plan,
        cloudRows: result.rows,
        localSignature: signature([drafts, deletedStudies]),
        cloudSignature: signature(result.rows),
        preserveDistinctMetadata
      });
      setStatus('Cloud review complete · no records have been written');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The cloud study review failed.');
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
      const ownership = assertWorkspaceOwner(getWorkspaceStorage(), activeSession.user.id);
      const preserveDistinctMetadata = preview.preserveDistinctMetadata || !ownership.ownerId;
      // Re-read immediately before the first write so the merge uses the latest cloud rows.
      const result = await requestStudyRows({ accessToken: activeSession.access_token });
      // Never apply an earlier conflict choice to a changed local or cloud revision.
      // If either side changed since the preview, require a fresh review and new choices.
      const localSignature = signature([drafts, deletedStudies]);
      const cloudSignature = signature(result.rows);
      if (localSignature !== preview.localSignature ||
          cloudSignature !== preview.cloudSignature ||
          preserveDistinctMetadata !== preview.preserveDistinctMetadata) {
        const refreshedPlan = buildStudySyncPlan({
          userId: activeSession.user.id,
          localDrafts: drafts,
          localDeletedStudies: deletedStudies,
          cloudRows: result.rows,
          preserveDistinctMetadata
        });
        setResolutions({});
        setPreview({ plan: refreshedPlan, cloudRows: result.rows, localSignature, cloudSignature, preserveDistinctMetadata });
        setStatus('Sync paused · study data or workspace status changed since your review. Review the refreshed merge preview.');
        return;
      }
      const plan = buildStudySyncPlan({
        userId: activeSession.user.id,
        localDrafts: drafts,
        localDeletedStudies: deletedStudies,
        cloudRows: result.rows,
        conflictResolutions: resolutions,
        preserveDistinctMetadata
      });
      if (plan.conflicts.length) {
        setPreview({ plan, cloudRows: result.rows, localSignature, cloudSignature, preserveDistinctMetadata });
        setStatus('Sync paused · review the remaining study conflicts before writing');
        return;
      }
      // The explicit confirmation also binds this browser-local workspace to this account.
      // Each signed-in household account has its own isolated browser workspace.
      bindWorkspaceOwner(getWorkspaceStorage(), activeSession.user.id);
      onWorkspaceBound?.();
      const saved = await saveStudyRowsInBatches({ accessToken: activeSession.access_token, rows: plan.rows });
      try {
        const refreshedCloud = await requestStudyRows({ accessToken: activeSession.access_token });
        lastCloudRowsRef.current = refreshedCloud.rows;
      } catch {
        // The write succeeded. A later poll will establish a fresh cloud baseline.
        lastCloudRowsRef.current = null;
      }
      try {
        getWorkspaceStorage().setItem(DELETED_STUDIES_STORAGE_KEY, JSON.stringify(plan.deletedStudies));
      } catch {
        throw new Error('The cloud save completed, but the local Recently Deleted list could not be saved. Export the workspace before continuing.');
      }
      onApply(plan.drafts as PreviewDrafts, plan.deletedStudies as DeletedStudyEntry[]);
      syncedSignatureRef.current = signature([plan.drafts, plan.deletedStudies]);
      // Clear the stale read-only plan and prior diagnostics after a successful write.
      // Keeping the old confirmation button visible makes a completed merge look pending.
      setPreview(null);
      setResolutions({});
      setDiagnostic(null);
      setCloudConnected(true);
      setStatus('Cloud sync connected · ' + saved.saved + ' study records saved to cloud storage');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The study sync failed.');
      setStatus('Sync stopped · your browser copy remains available');
    } finally {
      setWorking(false);
    }
  };

  const chooseConflictResolution = (key: string, choice: 'local' | 'cloud') => {
    const next = { ...resolutions, [key]: choice };
    setResolutions(next);
    if (!preview || !session) return;
    const plan = buildStudySyncPlan({
      userId: session.user.id,
      localDrafts: drafts,
      localDeletedStudies: deletedStudies,
      cloudRows: preview.cloudRows,
      conflictResolutions: next,
      preserveDistinctMetadata: preview.preserveDistinctMetadata
    });
    setPreview({ ...preview, plan });
  };

  useEffect(() => {
    if (!cloudConnected || !client || !session || working) return;
    const currentSignature = signature([drafts, deletedStudies]);
    if (currentSignature === syncedSignatureRef.current) return;
    setStatus('Unsaved changes · cloud save scheduled…');
    const timer = window.setTimeout(async () => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setStatus('Saving changes to cloud…');
      try {
        const activeSession = await currentSession();
        const result = await requestStudyRows({ accessToken: activeSession.access_token });
        const previousCloudRows = lastCloudRowsRef.current;
        if (previousCloudRows && signature(previousCloudRows) !== signature(result.rows)) {
          const reviewPlan = buildStudySyncPlan({
            userId: activeSession.user.id,
            localDrafts: drafts,
            localDeletedStudies: deletedStudies,
            cloudRows: result.rows,
            preserveDistinctMetadata: true
          });
          setResolutions({});
          setPreview({
            plan: reviewPlan,
            cloudRows: result.rows,
            localSignature: signature([drafts, deletedStudies]),
            cloudSignature: signature(result.rows),
            preserveDistinctMetadata: true
          });
          setCloudConnected(false);
          setStatus('Automatic sync paused · another browser changed cloud data while this browser had unsaved edits. Compare the copies before confirming.');
          return;
        }
        if (!previousCloudRows) lastCloudRowsRef.current = result.rows;
        const plan = buildStudySyncPlan({
          userId: activeSession.user.id,
          localDrafts: drafts,
          localDeletedStudies: deletedStudies,
          cloudRows: result.rows
        });
        if (plan.conflicts.length) {
          setResolutions({});
          setPreview({
            plan,
            cloudRows: result.rows,
            localSignature: signature([drafts, deletedStudies]),
            cloudSignature: signature(result.rows),
            preserveDistinctMetadata: false
          });
          setCloudConnected(false);
          setStatus('Automatic sync paused · a study changed elsewhere. Review the conflict before continuing.');
          return;
        }
        await saveStudyRowsInBatches({ accessToken: activeSession.access_token, rows: plan.rows });
        try {
          const refreshedCloud = await requestStudyRows({ accessToken: activeSession.access_token });
          lastCloudRowsRef.current = refreshedCloud.rows;
        } catch {
          // Do not fail a completed save because the follow-up baseline read was unavailable.
          lastCloudRowsRef.current = null;
        }
        const mergedSignature = signature([plan.drafts, plan.deletedStudies]);
        try {
          getWorkspaceStorage().setItem(DELETED_STUDIES_STORAGE_KEY, JSON.stringify(plan.deletedStudies));
        } catch {
          throw new Error('The local Recently Deleted list could not be saved. Cloud data remains intact.');
        }
        // Reconcile the app's active-passage state after every successful cloud
        // read, including when note content is already identical locally.
        onApply(plan.drafts as PreviewDrafts, plan.deletedStudies as DeletedStudyEntry[]);
        syncedSignatureRef.current = mergedSignature;
        setStatus('Saved to cloud · changes are up to date');
      } catch (reason) {
        setCloudConnected(false);
        setError(reason instanceof Error ? reason.message : 'Automatic cloud sync stopped.');
        setStatus('Cloud save failed · browser data remains available');
      } finally {
        syncInFlightRef.current = false;
      }
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [drafts, deletedStudies, cloudConnected, client, session, working, onApply]);

  useEffect(() => {
    if (!cloudConnected || !client || !session || working || preview) return;
    let cancelled = false;

    const refreshFromCloud = async () => {
      if (cancelled || document.visibilityState !== 'visible' || syncInFlightRef.current) return;
      const startingWorkspace = latestWorkspaceRef.current;
      const startingLocalSignature = signature([startingWorkspace.drafts, startingWorkspace.deletedStudies]);
      // Never pull over a local edit that has not finished its own debounced cloud save.
      if (!syncedSignatureRef.current || startingLocalSignature !== syncedSignatureRef.current) return;

      syncInFlightRef.current = true;
      try {
        const authResult = await client.auth.getSession();
        const activeSession = authResult.data.session;
        if (authResult.error || !activeSession?.access_token) {
          throw new Error(authResult.error?.message || 'The signed-in session is unavailable for cloud update checks.');
        }
        if (activeSession.user.id !== session.user.id ||
            getActiveWorkspaceUserId() !== activeSession.user.id) {
          setCloudConnected(false);
          setStatus('Cloud update paused · account verification is required before refreshing this workspace.');
          return;
        }
        assertWorkspaceOwner(getWorkspaceStorage(), activeSession.user.id);
        const result = await requestStudyRows({ accessToken: activeSession.access_token });
        const previousCloudRows = lastCloudRowsRef.current;
        if (!previousCloudRows) {
          lastCloudRowsRef.current = result.rows;
          return;
        }
        const changedKeys = changedCloudStudyKeys(previousCloudRows, result.rows);
        if (changedKeys.length === 0) {
          lastCloudRowsRef.current = result.rows;
          return;
        }

        const currentWorkspace = latestWorkspaceRef.current;
        const currentLocalSignature = signature([currentWorkspace.drafts, currentWorkspace.deletedStudies]);
        if (currentLocalSignature !== startingLocalSignature ||
            currentLocalSignature !== syncedSignatureRef.current) {
          const reviewPlan = buildStudySyncPlan({
            userId: activeSession.user.id,
            localDrafts: currentWorkspace.drafts,
            localDeletedStudies: currentWorkspace.deletedStudies,
            cloudRows: result.rows,
            preserveDistinctMetadata: true
          });
          setResolutions({});
          setPreview({
            plan: reviewPlan,
            cloudRows: result.rows,
            localSignature: currentLocalSignature,
            cloudSignature: signature(result.rows),
            preserveDistinctMetadata: true
          });
          setCloudConnected(false);
          setStatus('Cloud update paused · local edits were made while another browser changed cloud data. Compare the copies before confirming.');
          return;
        }

        const conflictResolutions: Record<string, 'local' | 'cloud'> = {};
        changedKeys.forEach(key => { conflictResolutions[key] = 'cloud'; });
        const plan = buildStudySyncPlan({
          userId: activeSession.user.id,
          localDrafts: currentWorkspace.drafts,
          localDeletedStudies: currentWorkspace.deletedStudies,
          cloudRows: result.rows,
          conflictResolutions
        });
        if (plan.conflicts.length) {
          setResolutions({});
          setPreview({
            plan,
            cloudRows: result.rows,
            localSignature: currentLocalSignature,
            cloudSignature: signature(result.rows),
            preserveDistinctMetadata: false
          });
          setCloudConnected(false);
          setStatus('Cloud update paused · a remote study change needs review before it can be applied.');
          return;
        }

        try {
          getWorkspaceStorage().setItem(DELETED_STUDIES_STORAGE_KEY, JSON.stringify(plan.deletedStudies));
        } catch {
          throw new Error('The cloud update was received, but the local Recently Deleted list could not be saved. No study notes were replaced.');
        }
        currentWorkspace.onApply(plan.drafts as PreviewDrafts, plan.deletedStudies as DeletedStudyEntry[]);
        syncedSignatureRef.current = signature([plan.drafts, plan.deletedStudies]);
        lastCloudRowsRef.current = result.rows;
        setStatus('Updated from another session · ' + changedKeys.length + ' study record(s) refreshed');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'The cloud update check failed.');
        setStatus('Cloud update check failed · local study data remains available');
      } finally {
        syncInFlightRef.current = false;
      }
    };

    const checkWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshFromCloud();
    };
    const timer = window.setInterval(refreshFromCloud, 10000);
    window.addEventListener('focus', checkWhenVisible);
    document.addEventListener('visibilitychange', checkWhenVisible);
    void refreshFromCloud();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', checkWhenVisible);
      document.removeEventListener('visibilitychange', checkWhenVisible);
    };
  }, [cloudConnected, client, session, working, preview]);

  const plan = preview?.plan;
  return <div className="cloud-sync-control">
    <button className="soft-button" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="ibs-cloud-sync-panel">
      {cloudConnected ? 'Cloud synced' : 'Cloud sync'}
    </button>
    {open && <section className="cloud-sync-panel" id="ibs-cloud-sync-panel" aria-label="Cloud sync">
      <div className="cloud-sync-heading">
        <div><span className="eyebrow">{config?.storageProvider === 'azure_sql' ? 'ISOLATED TEST STORAGE' : 'SUPABASE CLOUD STORAGE'}</span><h2>Cloud sync</h2></div>
        <button className="cloud-sync-close" type="button" onClick={() => setOpen(false)} aria-label="Close cloud sync panel">×</button>
      </div>
      <p className="cloud-sync-status" role="status">{status}</p>
      {error && <p className="cloud-sync-error" role="alert">{error}</p>}
      {!session ? <div className="cloud-sync-form">
        <p>Sign in or request an approved test account from the Account page. Authentication and logout are managed separately from cloud synchronisation.</p>
        <button className="primary-button" type="button" onClick={onOpenAccount}>Open Account &amp; registration</button>
      </div> : <div className="cloud-sync-account">
        <p>Signed in as <strong>{session.user.email || 'IBS user'}</strong></p>
        <p className="cloud-sync-boundary">Cloud sync is connected to the signed-in account. Automatic sync runs when IBS opens and whenever study notes or study records change. New study changes synchronise automatically, and other open IBS sessions are checked every 10 seconds while this tab is active. If local edits overlap with a remote change, automatic refresh pauses for review. Account access and sign-out are managed from Account &amp; registration.</p>
        <div className="cloud-sync-actions">
          {config?.storageProvider === 'azure_sql' && <button className="outline-button" type="button" onClick={runConnectivityDiagnostic} disabled={working}>{working ? 'Testing…' : 'Test SQL connection'}</button>}
          <button className="outline-button" type="button" onClick={readOnlyPreview} disabled={working}>{working ? 'Checking…' : 'Manual sync · review cloud studies'}</button>
        </div>
        {config?.storageProvider === 'supabase' && <p className="cloud-sync-boundary">Study records are stored in the production Supabase database and protected by account-level Row Level Security.</p>}
        <aside className="cloud-sync-scope-notice" aria-label="Cloud synchronisation scope">
          <strong>What Cloud Sync saves</strong>
          <p>Bible study notes, active study stage and Recently Deleted studies are synchronised to your signed-in account.</p>
          <p><strong>Saved in this browser only, in this account's separate workspace:</strong> Scripture and word markup, Word Studies, Cross-references, Evidence Manager records, Claim Synthesis, Doctrine Reviews, the Theological Tension Register, dossier versions and AI Study Guide conversations.</p>
          <p>Use <strong>Export workspace</strong> to back up these browser-local research collections before changing browser profiles, clearing browser data or moving to another device.</p>
        </aside>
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
        {!diagnostic.sql.ok && diagnostic.sql.errorDetails && diagnostic.sql.errorDetails.length > 0 && <div className="cloud-sync-diagnostic-details">
          <strong>Connection error details</strong>
          <ul>{diagnostic.sql.errorDetails.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
        </div>}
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
        {plan.decisions?.length > 0 && <div className="cloud-sync-decisions">
          <strong>Planned handling for each study</strong>
          <ul>{plan.decisions.map(item => <li key={item.key}>
            <div className="cloud-sync-decision-heading">
              <strong>{item.book} {item.chapter}</strong>
              <span className={'cloud-sync-decision-source is-' + item.source}>{item.label}</span>
            </div>
            <p>{item.reason}</p>
            {item.differences && (item.differences.stageDifferences.length > 0 || item.differences.activeStageDifferent || item.differences.metadataDifferences.length > 0) && <div className="cloud-sync-decision-differences">
              {item.differences.stageDifferences.length > 0 && <span>Different stage notes: {item.differences.stageDifferences.join(', ')}</span>}
              {item.differences.activeStageDifferent && <span>The active stage differs.</span>}
              {item.differences.metadataDifferences.length > 0 && <span>Different study metadata: {item.differences.metadataDifferences.join(', ')}</span>}
              <span>Browser revision: {item.localUpdatedAt || 'missing'} · Cloud revision: {item.cloudUpdatedAt || 'missing'}</span>
            </div>}
          </li>)}</ul>
          {preview?.preserveDistinctMetadata
            ? <p className="cloud-sync-decisions-note">Protected merge review: different study-note text is never selected automatically. After you choose the browser or cloud note copy, compatible selected verses, unique visual markups, unique version-history entries and Scripture markups from both copies are preserved.</p>
            : <p className="cloud-sync-decisions-note">This workspace is already linked to the account. Existing timestamp-based reconciliation applies to subsequent changes.</p>}
        </div>}
        {plan.summary.localDeleted > 0 && <p>{plan.summary.localDeleted} local deletion(s) will be retained as recoverable cloud tombstones.</p>}
        {Object.entries(resolutions).length > 0 && <div className="cloud-sync-resolved-choices">
          <strong>Selected copies · awaiting confirmation</strong>
          <ul>{Object.entries(resolutions).map(([key, choice]) => <li key={key}>
            <span>{key.replaceAll('|', ' ')}</span>
            <strong>{choice === 'local' ? 'Browser copy' : 'Cloud copy'}</strong>
          </li>)}</ul>
        </div>}
        {plan.conflicts.length > 0 && <div className="cloud-sync-conflicts">
          <strong>{plan.conflicts.length} conflict(s) require review</strong>
          {preview?.preserveDistinctMetadata
            ? <p>Choose which copy supplies the differing study notes and active stage. Compatible unique metadata from both copies will still be combined. Nothing is written until you confirm the merge.</p>
            : <p>Choose which complete copy to keep for the unresolved conflict. Nothing is written until you confirm the merge.</p>}
          <ul>{plan.conflicts.map((item, index) => <li key={item.passage + index}>
            <strong>{item.passage}:</strong> {item.reason}
            {item.differences && <div className="cloud-sync-conflict-details">
              <span>Different stage notes: {item.differences.stageDifferences.length ? item.differences.stageDifferences.join(', ') : 'none'}</span>
              <span>Active stage differs: {item.differences.activeStageDifferent ? 'yes' : 'no'}</span>
              <span>Different metadata: {item.differences.metadataDifferences.length ? item.differences.metadataDifferences.join(', ') : 'none'}</span>
              {item.differences.versionHistory && <span>Version history: local {item.differences.versionHistory.localCount} · cloud {item.differences.versionHistory.cloudCount} · local-only {item.differences.versionHistory.localOnlyCount} · cloud-only {item.differences.versionHistory.cloudOnlyCount}</span>}
              {item.differences.conflictingVersionHistoryIds && item.differences.conflictingVersionHistoryIds.length > 0 && <span>History IDs with different snapshots: {item.differences.conflictingVersionHistoryIds.join(', ')} · selected copy wins for those IDs; other unique history entries are retained</span>}
              {item.differences.conflictingVisualMarkupIds && item.differences.conflictingVisualMarkupIds.length > 0 && <span>Visual markup IDs with different drawings: {item.differences.conflictingVisualMarkupIds.join(', ')}</span>}
              <span>Local revision: {item.localUpdatedAt || 'missing'}</span>
              <span>Cloud revision: {item.cloudUpdatedAt || 'missing'}</span>
            </div>}
            {item.differences?.stageContentDifferences?.map(difference => <details className="cloud-sync-stage-diff" key={difference.stage}>
              <summary>Compare {difference.stage === 'apply' ? 'Discipleship' : difference.stage.charAt(0).toUpperCase() + difference.stage.slice(1)} notes</summary>
              <div className="cloud-sync-history-columns">
                <section><strong>Browser copy</strong><div>{difference.local || '(empty)'}</div></section>
                <section><strong>Cloud copy</strong><div>{difference.cloud || '(empty)'}</div></section>
              </div>
              <p>Choose which note text to retain. Compatible metadata from both copies will be preserved.</p>
            </details>)}
            {item.differences?.visualMarkupConflicts?.map(markup => <details className="cloud-sync-stage-diff" key={'visual-' + markup.id}>
              <summary>Compare visual markup {markup.id}</summary>
              <div className="cloud-sync-history-columns">
                <section><strong>Browser copy</strong><div>{String(markup.local?.title || 'Saved markup')}{markup.local?.savedAt ? ' · ' + String(markup.local.savedAt) : ''}</div></section>
                <section><strong>Cloud copy</strong><div>{String(markup.cloud?.title || 'Saved markup')}{markup.cloud?.savedAt ? ' · ' + String(markup.cloud.savedAt) : ''}</div></section>
              </div>
              <p>The selected copy will be retained for this duplicate ID. Other unique visual markups from both copies will be combined.</p>
            </details>)}
            {item.differences && item.differences.versionHistoryConflicts?.map(history => <details className="cloud-sync-history-diff" key={history.id}>
              <summary>Compare saved history snapshot {history.id}</summary>
              <div className="cloud-sync-history-columns">
                <section>
                  <strong>Browser copy</strong>
                  {history.local && <small>{new Date(history.local.savedAt).toLocaleString()} · active stage: {history.local.activeStage}</small>}
                </section>
                <section>
                  <strong>Cloud copy</strong>
                  {history.cloud && <small>{new Date(history.cloud.savedAt).toLocaleString()} · active stage: {history.cloud.activeStage}</small>}
                </section>
              </div>
              {(['observe', 'interpret', 'doctrine', 'apply'] as const).map(stage => <div className="cloud-sync-history-stage" key={stage}>
                <strong>{stage === 'apply' ? 'Discipleship' : stage.charAt(0).toUpperCase() + stage.slice(1)}</strong>
                <div><span>Browser:</span> {history.local?.sections[stage] ? history.local.sections[stage] : '(empty)'}</div>
                <div><span>Cloud:</span> {history.cloud?.sections[stage] ? history.cloud.sections[stage] : '(empty)'}</div>
              </div>)}
              <p>Full saved stage text is shown for comparison. Scroll the review panel to inspect longer studies.</p>
            </details>)}
            {item.canResolve && item.resolutionKey ? <fieldset className="cloud-sync-resolution">
              <legend>{preview?.preserveDistinctMetadata ? 'Choose which note copy to keep' : 'Choose the complete copy to keep'}</legend>
              <label>
                <input type="radio" name={'cloud-conflict-' + index} checked={resolutions[item.resolutionKey] === 'local'} onChange={() => chooseConflictResolution(item.resolutionKey!, 'local')}/>
                <span><strong>Browser copy</strong> · {item.localKind === 'deleted' ? 'Recently Deleted' : preview?.preserveDistinctMetadata ? 'Differing stage notes and active stage' : 'Complete study record'}</span>
              </label>
              <label>
                <input type="radio" name={'cloud-conflict-' + index} checked={resolutions[item.resolutionKey] === 'cloud'} onChange={() => chooseConflictResolution(item.resolutionKey!, 'cloud')}/>
                <span><strong>Cloud copy</strong> · {item.cloudKind === 'deleted' ? 'Recently Deleted' : preview?.preserveDistinctMetadata ? 'Differing stage notes and active stage' : 'Complete study record'}</span>
              </label>
            </fieldset> : <p className="cloud-sync-unresolvable">This record cannot be safely resolved here. No data has been changed. Export the workspace and contact the administrator before syncing.</p>}
          </li>)}</ul>
          {preview?.preserveDistinctMetadata
            ? <p className="cloud-sync-warning">The selected copy supplies differing stage notes and the active stage. Compatible unique version-history entries, selected verses, visual markups and Scripture markups from both copies are preserved. For duplicate metadata IDs, the selected copy takes precedence.</p>
            : <p className="cloud-sync-warning">The selected complete study record becomes authoritative. The other copy’s differing content will be replaced when you confirm.</p>}
        </div>}
        {plan.conflicts.length === 0 && <p>{Object.keys(resolutions).length > 0
          ? 'Your conflict choices are ready. Review the merged counts, then confirm to apply them.'
          : plan.summary.rowsToSave + ' study record(s) will be saved.'} The preview has not written to {config?.storageProvider === 'azure_sql' ? 'Azure SQL' : 'Supabase'}.</p>}
        <button className="primary-button" type="button" onClick={confirmSync} disabled={working || plan.conflicts.length > 0}>
          {working ? 'Saving…' : 'Confirm merge and sync'}
        </button>
      </div>}
      <p className="cloud-sync-footnote">{cloudConnected ? 'This browser workspace is already linked to this account. New study changes synchronise automatically; other open IBS sessions are checked every 10 seconds while this tab is active. If local edits overlap with a remote change, automatic refresh pauses for review; use Review cloud studies to inspect the current merge.' : preview ? 'Automatic sync is paused for review. The preview is read-only; confirm only after reviewing the planned handling for each study.' : 'The first cloud write requires this separate confirmation. Sign-in and the merge preview are read-only.'}</p>
    </section>}
  </div>;
}
