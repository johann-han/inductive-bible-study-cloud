import { useEffect, useState } from 'react';
import { getIbsSupabaseClient, type SupabaseBrowserClient, type SupabaseSession } from './lib/ibs-auth';
import { getIbsAuthRedirectUrl } from './lib/ibs-auth-redirect.mjs';

type AppConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  testerProgrammeConfigured?: boolean;
  aiConfigured?: boolean;
  previewTesterProgramme?: boolean;
  storageProvider?: 'azure_sql' | 'supabase' | 'disabled';
};

type MigrationAuditSummary = {
  totalRows: number;
  activeRows: number;
  softDeletedRows: number;
  oldestUpdatedAt: string | null;
  newestUpdatedAt: string | null;
};

type MigrationAudit = {
  generatedAt: string;
  source: 'azure_sql';
  readOnly: true;
  accounts: Array<{
    userId: string;
    studies: MigrationAuditSummary;
    sermons: MigrationAuditSummary;
  }>;
  totals: {
    studies: MigrationAuditSummary;
    sermons: MigrationAuditSummary;
  };
};

type MigrationManifestStudy = {
  userId: string;
  book: string;
  chapter: number;
  updatedAt: string;
  deletedAt: string | null;
};

type MigrationManifestSermon = {
  userId: string;
  sermonId: string;
  updatedAt: string;
  deletedAt: string | null;
};

type MigrationManifest = {
  generatedAt: string;
  source: 'azure_sql';
  readOnly: true;
  recordsChanged: false;
  recordContentsReturned: false;
  totals: { studies: number; sermons: number; total: number };
  accountIds: string[];
  records: {
    studies: MigrationManifestStudy[];
    sermons: MigrationManifestSermon[];
  };
};

type InfoAccountSourceCleanupResult = {
  source: 'azure_sql';
  hardDelete: true;
  recordsChanged: true;
  ownerId: string;
  studiesDeleted: number;
  sermonsDeleted: number;
  totalDeleted: number;
  remainingStudies: 0;
  remainingSermons: 0;
};

type PreviewStudyMigrationResult = {
  complete: true;
  source: 'azure_sql';
  destination: 'isolated_supabase';
  recordsChanged: true;
  recordContentsReturned: false;
  totals: { studies: 5; sermons: 0; total: 5 };
  accounts: Array<{ user_id: string; email: string; studies: number }>;
  contentAndTimestampMatchCount: 5;
};

type SupabaseStudyReadPathTest = {
  complete: true;
  source: 'isolated_supabase';
  accountRole: 'administrator' | 'approved_tester';
  ownStudyCount: number;
  expectedOwnStudyCount: number;
  ownPassages: string[];
  crossAccountVisibleCount: 0;
  rlsVerified: true;
  recordsChanged: false;
  recordContentsReturned: false;
  activeStorageProvider: 'azure_sql';
  storageProviderUnchanged: true;
};

type SupabaseStudyWritePathTest = {
  complete: true;
  accountRole: 'administrator' | 'approved_tester';
  inserted: true;
  updated: true;
  readBack: true;
  crossAccountIsolated: true;
  cleanup: true;
  recordsChanged: false;
  productionStudyRecordsTouched: false;
  sermonRecordsTouched: false;
  activeStorageProvider: 'azure_sql';
  storageProviderUnchanged: true;
};

type RequestRecord = {
  id: string;
  full_name: string;
  email: string;
  church_or_ministry?: string | null;
  message?: string | null;
  created_at: string;
  status: string;
};

type FeedbackRecord = {
  id: string;
  category: string;
  subject: string;
  description: string;
  app_version: string;
  page_context?: string | null;
  status: string;
  created_at: string;
  user_email?: string;
};

type TesterDashboard = {
  maxTesters: number;
  seatsUsed: number;
  activeTesters: number;
  invitedTesters: number;
  defaultAiRequestsPerDay: number;
  dailyNeuronBudget: number;
  testers: Array<{ id: string; email: string; status: string; aiRequestsPerDay: number; invitedAt: string; activatedAt?: string | null }>;
};

type PreviewTester = { id: string; email: string; status: string; invited_at?: string | null; activated_at?: string | null };

type AiQuota = {
  requests_used: number;
  requests_limit: number;
  neurons_used: number;
  neurons_limit: number;
  requests_remaining: number;
  neurons_remaining: number;
};

type Props = { onFeedback?: () => void; initialRecoveryPurpose?: 'invite' | 'reset'; onInvitationActivated?: (accessToken: string, userId: string) => void };

function formatMigrationAuditTimestamp(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : '—';
}

async function apiRequest<T>(url: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(init.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
  return payload as T;
}


type PasswordFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
};

function PasswordField({ label, value, onChange, autoComplete, minLength }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return <label>{label}
    <span style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={event => onChange(event.target.value)}
        autoComplete={autoComplete}
        minLength={minLength}
        style={{ paddingRight: '4.5rem' }}
      />
      <button
        type="button"
        className="account-password-toggle"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible(current => !current)}
        style={{ position: 'absolute', right: '0.5rem', border: 0, background: 'transparent', padding: '0.35rem 0.5rem', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </span>
  </label>;
}

export default function AccountPage({ onFeedback, initialRecoveryPurpose, onInvitationActivated }: Props) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [client, setClient] = useState<SupabaseBrowserClient | null>(null);
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [mode, setMode] = useState<'login' | 'register' | 'request' | 'reset' | 'recovery'>(initialRecoveryPurpose ? 'recovery' : 'login');
  const [recoveryPurpose, setRecoveryPurpose] = useState<'invite' | 'reset'>(initialRecoveryPurpose || 'reset');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [fullName, setFullName] = useState('');
  const [ministry, setMinistry] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [dashboard, setDashboard] = useState<TesterDashboard | null>(null);
  const [previewTesters, setPreviewTesters] = useState<PreviewTester[]>([]);
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [requestFeedback, setRequestFeedback] = useState<Record<string, { kind: 'error' | 'success'; message: string }>>({});
  const [reviewingRequest, setReviewingRequest] = useState<{ id: string; action: 'invite' | 'decline' } | null>(null);
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [maxTestersValue, setMaxTestersValue] = useState(10);
  const [defaultAiLimitValue, setDefaultAiLimitValue] = useState(5);
  const [neuronBudgetValue, setNeuronBudgetValue] = useState(10000);
  const [migrationAudit, setMigrationAudit] = useState<MigrationAudit | null>(null);
  const [migrationAuditError, setMigrationAuditError] = useState('');
  const [migrationAuditLoading, setMigrationAuditLoading] = useState(false);
  const [migrationManifest, setMigrationManifest] = useState<MigrationManifest | null>(null);
  const [migrationManifestError, setMigrationManifestError] = useState('');
  const [migrationManifestLoading, setMigrationManifestLoading] = useState(false);
  const [infoAccountCleanup, setInfoAccountCleanup] = useState<InfoAccountSourceCleanupResult | null>(null);
  const [infoAccountCleanupError, setInfoAccountCleanupError] = useState('');
  const [infoAccountCleanupLoading, setInfoAccountCleanupLoading] = useState(false);
  const [studyMigration, setStudyMigration] = useState<PreviewStudyMigrationResult | null>(null);
  const [studyMigrationError, setStudyMigrationError] = useState('');
  const [studyMigrationLoading, setStudyMigrationLoading] = useState(false);
  const [supabaseStudyReadPathTest, setSupabaseStudyReadPathTest] = useState<SupabaseStudyReadPathTest | null>(null);
  const [supabaseStudyReadPathError, setSupabaseStudyReadPathError] = useState('');
  const [supabaseStudyReadPathLoading, setSupabaseStudyReadPathLoading] = useState(false);
  const [supabaseStudyWritePathTest, setSupabaseStudyWritePathTest] = useState<SupabaseStudyWritePathTest | null>(null);
  const [supabaseStudyWritePathError, setSupabaseStudyWritePathError] = useState('');
  const [supabaseStudyWritePathLoading, setSupabaseStudyWritePathLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    // The outer access gate may already have consumed Supabase's URL hash,
    // so accept the recovery purpose explicitly from that gate as well.
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const authType = hashParams.get('type') || queryParams.get('ibs_auth') || queryParams.get('type');
    const detectedRecoveryPurpose = initialRecoveryPurpose || (authType === 'invite' ? 'invite' : ['recovery', 'reset'].includes(authType || '') ? 'reset' : null);
    if (detectedRecoveryPurpose) {
      setMode('recovery');
      setRecoveryPurpose(detectedRecoveryPurpose);
    }

    fetch('/api/config', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Account services are not available.');
        if (!data.supabaseUrl || !data.supabaseAnonKey) throw new Error('The account service has not been configured for this environment.');
        return data as AppConfig;
      })
      .then(async resolved => {
        if (cancelled) return;
        const supabase = getIbsSupabaseClient(resolved.supabaseUrl, resolved.supabaseAnonKey);
        setConfig(resolved);
        setClient(supabase);

        // Register the auth listener before getSession() so recovery events
        // cannot be missed during URL/session initialisation.
        const listener = supabase.auth.onAuthStateChange((event, nextSession) => {
          if (cancelled) return;
          setSession(nextSession);
          if (event === 'SIGNED_IN') {
            setMigrationAudit(null);
            setMigrationAuditError('');
            setMigrationManifest(null);
            setMigrationManifestError('');
            setInfoAccountCleanup(null);
            setInfoAccountCleanupError('');
            setStudyMigration(null);
            setStudyMigrationError('');
            setSupabaseStudyReadPathTest(null);
            setSupabaseStudyReadPathError('');
          }
          if (event === 'PASSWORD_RECOVERY') {
            setMode('recovery');
            setRecoveryPurpose('reset');
          }
          if (!nextSession) {
            setIsAdmin(false);
            setQuota(null);
            setDashboard(null);
            setRequests([]);
            setFeedback([]);
            setMigrationAudit(null);
            setMigrationAuditError('');
            setMigrationManifest(null);
            setMigrationManifestError('');
            setInfoAccountCleanup(null);
            setInfoAccountCleanupError('');
            setStudyMigration(null);
            setStudyMigrationError('');
            setSupabaseStudyReadPathTest(null);
            setSupabaseStudyReadPathError('');
          }
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();

        const result = await supabase.auth.getSession();
        if (result.error) throw new Error(result.error.message);
        if (cancelled) return;
        setSession(result.data.session);
        if (detectedRecoveryPurpose) {
          setMode('recovery');
          setRecoveryPurpose(detectedRecoveryPurpose);
        }
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Account services are unavailable.'); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!client || !session?.access_token || !config?.testerProgrammeConfigured) return;
    let cancelled = false;
    const loadAccount = async () => {
      try {
        const admin = await apiRequest<{ isAdmin: boolean; passwordAuthenticated: boolean }>('/api/admin/status', session.access_token);
        if (cancelled) return;
        setIsAdmin(admin.isAdmin);
        if (!admin.passwordAuthenticated) return;
        if (!admin.isAdmin) {
          if (config?.previewTesterProgramme) {
            if (admin.passwordAuthenticated) {
              const { error: invitationActivationError } = await client.functions.invoke('ibs-preview-registration-admin', {
                body: { action: 'activate' },
                headers: { Authorization: 'Bearer ' + session.access_token }
              });
              if (invitationActivationError) throw new Error(invitationActivationError.message || 'Tester invitation activation failed.');
            }
          }
          await apiRequest('/api/account/activate', session.access_token, { method: 'POST', body: '{}' });
          if (config?.previewTesterProgramme) {
            if (!cancelled) setQuota(null);
          } else {
            const limits = await apiRequest<{ quota: AiQuota }>('/api/account/limits', session.access_token);
            if (!cancelled) setQuota(limits.quota);
          }
        }
        if (admin.isAdmin) {
          setAdminLoading(true);
          if (config?.previewTesterProgramme) {
            const { data, error: dashboardError } = await client.rpc('ibs_preview_admin_dashboard');
            if (dashboardError) throw new Error(dashboardError.message);
            const preview = data as { maxTesters: number; seatsUsed: number; activeTesters: number; invitedTesters?: number; pendingRegistrations: number; registrations: RequestRecord[]; testers: PreviewTester[] };
            if (!cancelled) {
              setDashboard({
                maxTesters: preview.maxTesters,
                seatsUsed: preview.seatsUsed,
                activeTesters: preview.activeTesters,
                invitedTesters: preview.invitedTesters || 0,
                defaultAiRequestsPerDay: 0,
                dailyNeuronBudget: 0,
                testers: []
              });
              setRequests((preview.registrations || []).filter(item => item.status === 'pending'));
              setPreviewTesters(preview.testers || []);
              setFeedback([]);
            }
          } else {
            const [overview, pending, submissions] = await Promise.all([
              apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
              apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token),
              apiRequest<{ feedback: FeedbackRecord[] }>('/api/admin/tester-feedback', session.access_token)
            ]);
            if (!cancelled) {
              setDashboard(overview.dashboard);
              setMaxTestersValue(overview.dashboard.maxTesters);
              setDefaultAiLimitValue(overview.dashboard.defaultAiRequestsPerDay);
              setNeuronBudgetValue(overview.dashboard.dailyNeuronBudget);
              setRequests(pending.requests);
              setFeedback(submissions.feedback);
            }
          }
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Account information could not be loaded.');
      } finally {
        if (!cancelled) setAdminLoading(false);
      }
    };
    void loadAccount();
    return () => { cancelled = true; };
  }, [client, session?.access_token, config?.testerProgrammeConfigured]);

  const submitLogin = async () => {
    if (!client) return;
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error || !result.data.session) throw new Error(result.error?.message || 'Sign-in did not return a session.');
      setSession(result.data.session);
      setPassword('');
      setNotice('You are signed in.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.');
    } finally { setWorking(false); }
  };

  const submitRegistration = async () => {
    if (!client || !config?.testerProgrammeConfigured) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (fullName.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError('Enter your name and a valid email address.');
      return;
    }
    if (password.length < 10) {
      setError('Use a password with at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setWorking(true); setError(''); setNotice('');
    try {
      const emailRedirectTo = getIbsAuthRedirectUrl({
        previewTesterProgramme: Boolean(config.previewTesterProgramme),
        origin: window.location.origin,
        pathname: window.location.pathname
      });
      const registration = await client.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo
        }
      });
      if (registration.error) throw new Error(registration.error.message);
      if (!registration.data.user) throw new Error('The registration service did not return an account. Please try again.');

      if (config.previewTesterProgramme) {
        const { error: requestError } = await client.rpc('ibs_preview_submit_registration', {
          p_email: normalizedEmail,
          p_full_name: fullName.trim(),
          p_church_or_ministry: ministry.trim() || null,
          p_message: requestMessage.trim() || null
        } as never);
        if (requestError) throw new Error(requestError.message);
      } else {
        await apiRequest('/api/access-requests', undefined, {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email: normalizedEmail,
            churchOrMinistry: ministry,
            message: requestMessage
          })
        });
      }
      setPassword('');
      setConfirmPassword('');
      setRequestMessage('');
      setMode('login');
      setNotice('Your account has been created. Check your email and confirm your address. Your IBS access will remain pending until the administrator approves your registration.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your registration could not be completed.');
    } finally { setWorking(false); }
  };

  const submitAccessRequest = async () => {
    setWorking(true); setError(''); setNotice('');
    try {
      let requestMessageText = 'Your request has been submitted for review.';
      if (config?.previewTesterProgramme) {
        if (!client) throw new Error('The preview account service is not available.');
        const { data, error: requestError } = await client.rpc('ibs_preview_submit_registration', {
          p_email: email.trim().toLowerCase(),
          p_full_name: fullName.trim(),
          p_church_or_ministry: ministry.trim() || null,
          p_message: requestMessage.trim() || null
        } as never);
        if (requestError) throw new Error(requestError.message);
        requestMessageText = (data as { message?: string } | null)?.message || 'Your access request has been submitted.';
      } else {
        const result = await apiRequest<{ message: string }>('/api/access-requests', undefined, {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email: email.trim(),
            churchOrMinistry: ministry,
            message: requestMessage
          })
        });
        requestMessageText = result.message || requestMessageText;
      }
      setNotice(requestMessageText);
      setPassword('');
      setRequestMessage('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your access request could not be submitted.');
    } finally { setWorking(false); }
  };

  const sendReset = async () => {
    if (!client || !email.trim()) return;
    setWorking(true); setError(''); setNotice('');
    try {
      const redirectTo = getIbsAuthRedirectUrl({
        previewTesterProgramme: Boolean(config?.previewTesterProgramme),
        origin: window.location.origin,
        pathname: window.location.pathname,
        purpose: 'reset'
      });
      const result = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (result.error) throw new Error(result.error.message);
      setNotice('Password reset instructions have been sent, if the account exists.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Password reset could not be requested.');
    } finally { setWorking(false); }
  };

  const saveNewPassword = async () => {
    if (!client || newPassword.length < 10) {
      setError('Use a password with at least 10 characters.');
      return;
    }
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await client.auth.updateUser({ password: newPassword });
      if (result.error) throw new Error(result.error.message);

      if (recoveryPurpose === 'invite' && config?.previewTesterProgramme) {
        const inviteEmail = String(result.data.user?.email || session?.user?.email || email).trim().toLowerCase();
        if (!inviteEmail) throw new Error('Your invitation email could not be identified. Please sign in using the email address to which the invitation was sent.');
        const signIn = await client.auth.signInWithPassword({ email: inviteEmail, password: newPassword });
        if (signIn.error || !signIn.data.session?.access_token) {
          throw new Error('Your password was created, but sign-in could not be completed. Please use the sign-in form with your new password. ' + (signIn.error?.message || ''));
        }
        const acceptedSession = signIn.data.session;
        const { error: activationError } = await client.functions.invoke('ibs-preview-registration-admin', {
          body: { action: 'activate' },
          headers: { Authorization: 'Bearer ' + acceptedSession.access_token }
        });
        if (activationError) throw new Error(activationError.message || 'Your invitation could not be activated.');
        await apiRequest('/api/account/activate', acceptedSession.access_token, { method: 'POST', body: '{}' });
        setSession(acceptedSession);
        onInvitationActivated?.(acceptedSession.access_token, acceptedSession.user.id);
        setNewPassword('');
        setPasswordSaved(true);
        setNotice('');
        return;
      }

      const signOutResult = await client.auth.signOut();
      setNewPassword('');
      setMode('login');
      setNotice(signOutResult.error
        ? 'Your password has been saved. Sign out, then sign in with your email and new password to continue.'
        : 'Your password has been saved. Sign in with your email and new password to continue.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Password could not be updated.');
    } finally { setWorking(false); }
  };

  const logout = async () => {
    if (!client) return;
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await client.auth.signOut();
      if (result.error) throw new Error(result.error.message);
      setNotice('You have signed out. Your study data remains saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-out failed.');
    } finally { setWorking(false); }
  };

  const reviewRequest = async (id: string, action: 'invite' | 'decline') => {
    if (!session) return;
    setWorking(true); setReviewingRequest({ id, action }); setError(''); setNotice('');
    setRequestFeedback(current => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    try {
      let reviewMessage = '';
      if (config?.previewTesterProgramme && client) {
        if (action === 'invite') {
          const { data: invitationResult, error: invitationError } = await client.functions.invoke('ibs-preview-registration-admin', {
            body: { action: 'approve', registrationId: id },
            headers: { Authorization: 'Bearer ' + session.access_token }
          });
          if (invitationError) throw new Error(invitationError.message || 'The invitation could not be sent.');
          reviewMessage = (invitationResult as { message?: string } | null)?.message || 'The invitation has been sent.';
        } else {
          const { data: reviewResult, error: reviewError } = await client.rpc('ibs_preview_admin_review_registration', {
            p_registration_id: id,
            p_action: 'decline'
          } as never);
          if (reviewError) throw new Error(reviewError.message);
          reviewMessage = (reviewResult as { message?: string } | null)?.message || 'Registration declined.';
        }

        // The approval RPC may already have committed. Treat a later dashboard
        // refresh failure separately so the administrator is not told approval failed.
        const { data, error: dashboardError } = await client.rpc('ibs_preview_admin_dashboard');
        if (dashboardError) {
          const message = reviewMessage + ' The action completed, but the registration list could not be refreshed. Reload this page to verify the updated status.';
          setNotice(message);
          setRequestFeedback(current => ({
            ...current,
            [id]: { kind: 'success', message: 'The action completed. The list could not be refreshed; reload this page to confirm the updated status.' }
          }));
          return;
        }
        const preview = data as { maxTesters: number; seatsUsed: number; activeTesters: number; invitedTesters?: number; registrations: RequestRecord[]; testers: PreviewTester[] };
        setDashboard({
          maxTesters: preview.maxTesters, seatsUsed: preview.seatsUsed,
          activeTesters: preview.activeTesters, invitedTesters: preview.invitedTesters || 0,
          defaultAiRequestsPerDay: 0, dailyNeuronBudget: 0, testers: []
        });
        setRequests((preview.registrations || []).filter(item => item.status === 'pending'));
        setPreviewTesters(preview.testers || []);
        setNotice(reviewMessage);
      } else {
        const result = await apiRequest<{ message: string }>('/api/admin/access-requests/' + id + '/' + action, session.access_token, { method: 'POST', body: '{}' });
        reviewMessage = result.message || 'The request has been reviewed.';

        // Refresh the queue and dashboard independently. If only one read fails,
        // keep the successful result from the other instead of leaving stale state.
        const [overviewResult, pendingResult] = await Promise.allSettled([
          apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
          apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token)
        ]);
        if (overviewResult.status === 'fulfilled') setDashboard(overviewResult.value.dashboard);
        if (pendingResult.status === 'fulfilled') setRequests(pendingResult.value.requests);

        const refreshFailed = overviewResult.status === 'rejected' || pendingResult.status === 'rejected';
        if (refreshFailed) {
          const message = reviewMessage + ' The approval succeeded, but the administrator view could not fully refresh. Reload this page to confirm the latest status.';
          setNotice(message);
          if (pendingResult.status === 'rejected') {
            setRequestFeedback(current => ({
              ...current,
              [id]: { kind: 'success', message: 'The action completed. The pending list could not be refreshed; reload this page to confirm the updated status.' }
            }));
          }
        } else {
          setNotice(reviewMessage);
        }
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The request could not be reviewed.';
      setRequestFeedback(current => ({ ...current, [id]: { kind: 'error', message } }));
    } finally {
      setWorking(false);
      setReviewingRequest(null);
    }
  };

  const saveTesterSettings = async () => {
    if (!session) return;
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-settings', session.access_token, {
        method: 'POST',
        body: JSON.stringify({
          maxTesters: maxTestersValue,
          defaultAiRequestsPerDay: defaultAiLimitValue,
          dailyNeuronBudget: neuronBudgetValue
        })
      });
      setDashboard(result.dashboard);
      setNotice('Tester programme limits have been updated.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Tester programme limits could not be updated.');
    } finally { setWorking(false); }
  };

  const updateTester = async (id: string, changes: { status?: string; aiRequestsPerDay?: number }) => {
    if (!session) return;
    setWorking(true); setError(''); setNotice('');
    try {
      if (config?.previewTesterProgramme && client) {
        if (!changes.status) throw new Error('Choose a tester account status.');
        const { error: updateError } = await client.rpc('ibs_preview_admin_set_tester_status', {
          p_registration_id: id,
          p_status: changes.status
        } as never);
        if (updateError) throw new Error(updateError.message);
        const { data, error: dashboardError } = await client.rpc('ibs_preview_admin_dashboard');
        if (dashboardError) throw new Error(dashboardError.message);
        const preview = data as { maxTesters: number; seatsUsed: number; activeTesters: number; invitedTesters?: number; registrations: RequestRecord[]; testers: PreviewTester[] };
        setDashboard({
          maxTesters: preview.maxTesters, seatsUsed: preview.seatsUsed,
          activeTesters: preview.activeTesters, invitedTesters: preview.invitedTesters || 0,
          defaultAiRequestsPerDay: 0, dailyNeuronBudget: 0, testers: []
        });
        setRequests((preview.registrations || []).filter(item => item.status === 'pending'));
        setPreviewTesters(preview.testers || []);
        setNotice('Tester account status has been updated.');
      } else {
        const result = await apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-accounts/' + id, session.access_token, {
          method: 'POST',
          body: JSON.stringify(changes)
        });
        setDashboard(result.dashboard);
        setNotice('Tester account settings have been updated.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Tester account could not be updated.');
    } finally { setWorking(false); }
  };

  const updateFeedbackStatus = async (id: string, status: string) => {
    if (!session) return;
    setWorking(true); setError('');
    try {
      await apiRequest('/api/admin/tester-feedback/' + id + '/status', session.access_token, {
        method: 'POST', body: JSON.stringify({ status })
      });
      const result = await apiRequest<{ feedback: FeedbackRecord[] }>('/api/admin/tester-feedback', session.access_token);
      setFeedback(result.feedback);
      setNotice('Feedback status updated.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Feedback status could not be updated.');
    } finally { setWorking(false); }
  };

  const runMigrationAudit = async () => {
    if (!session?.access_token || !isAdmin || config?.storageProvider !== 'azure_sql') return;
    setMigrationAuditLoading(true);
    setMigrationAuditError('');
    try {
      const result = await apiRequest<{
        audit: MigrationAudit;
        recordsChanged: false;
        recordContentsReturned: false;
      }>('/api/storage/migration-audit', session.access_token);
      if (
        result.recordsChanged !== false ||
        result.recordContentsReturned !== false ||
        result.audit?.readOnly !== true ||
        result.audit?.source !== 'azure_sql' ||
        !Array.isArray(result.audit.accounts)
      ) {
        throw new Error('The migration audit returned an unexpected or unsafe response.');
      }
      setMigrationAudit(result.audit);
    } catch (reason) {
      setMigrationAudit(null);
      setMigrationAuditError(reason instanceof Error ? reason.message : 'The migration audit could not be completed.');
    } finally {
      setMigrationAuditLoading(false);
    }
  };

  const runMigrationManifest = async () => {
    if (!session?.access_token || !isAdmin || config?.storageProvider !== 'azure_sql') return;
    setMigrationManifestLoading(true);
    setMigrationManifestError('');
    try {
      const result = await apiRequest<{
        manifest: MigrationManifest;
        recordsChanged: false;
        recordContentsReturned: false;
      }>('/api/storage/migration-manifest', session.access_token);
      if (
        result.recordsChanged !== false ||
        result.recordContentsReturned !== false ||
        result.manifest?.readOnly !== true ||
        result.manifest?.source !== 'azure_sql' ||
        result.manifest?.recordsChanged !== false ||
        result.manifest?.recordContentsReturned !== false ||
        !Array.isArray(result.manifest.accountIds) ||
        !Array.isArray(result.manifest.records?.studies) ||
        !Array.isArray(result.manifest.records?.sermons) ||
        result.manifest.records.studies.length !== result.manifest.totals?.studies ||
        result.manifest.records.sermons.length !== result.manifest.totals?.sermons ||
        result.manifest.records.studies.length + result.manifest.records.sermons.length !== result.manifest.totals?.total
      ) {
        throw new Error('The migration manifest returned an unexpected or unsafe response.');
      }
      setMigrationManifest(result.manifest);
    } catch (reason) {
      setMigrationManifest(null);
      setMigrationManifestError(reason instanceof Error ? reason.message : 'The migration manifest could not be completed.');
    } finally {
      setMigrationManifestLoading(false);
    }
  };

  const deleteUnusedInfoAccountSourceRecords = async () => {
    if (!session?.access_token || !isAdmin || config?.storageProvider !== 'azure_sql') return;
    setInfoAccountCleanupLoading(true);
    setInfoAccountCleanupError('');
    try {
      const response = await apiRequest<{
        result: InfoAccountSourceCleanupResult;
        recordsChanged: true;
      }>('/api/storage/delete-unused-info-account-records', session.access_token, { method: 'POST' });
      if (
        response.recordsChanged !== true ||
        response.result?.source !== 'azure_sql' ||
        response.result?.hardDelete !== true ||
        response.result?.recordsChanged !== true ||
        response.result?.ownerId !== '9288ffb5-f08f-441f-92b4-2730e2d5d8f9' ||
        response.result?.studiesDeleted !== 2 ||
        response.result?.sermonsDeleted !== 2 ||
        response.result?.totalDeleted !== 4 ||
        response.result?.remainingStudies !== 0 ||
        response.result?.remainingSermons !== 0
      ) {
        throw new Error('The source cleanup returned an unexpected result; verify the Azure SQL source before proceeding.');
      }
      setInfoAccountCleanup(response.result);
      await Promise.all([runMigrationAudit(), runMigrationManifest()]);
    } catch (reason) {
      setInfoAccountCleanupError(reason instanceof Error ? reason.message : 'The source cleanup could not be completed.');
    } finally {
      setInfoAccountCleanupLoading(false);
    }
  };

  const migrateRemainingStudiesToSupabase = async () => {
    if (!session?.access_token || !isAdmin || config?.storageProvider !== 'azure_sql') return;
    setStudyMigrationLoading(true);
    setStudyMigrationError('');
    try {
      const response = await apiRequest<{
        migration: PreviewStudyMigrationResult;
        recordsChanged: true;
        recordContentsReturned: false;
        sourceRecordsChanged: false;
      }>('/api/storage/migrate-remaining-ibs-studies', session.access_token, { method: 'POST' });

      if (
        response.recordsChanged !== true ||
        response.recordContentsReturned !== false ||
        response.sourceRecordsChanged !== false ||
        response.migration?.complete !== true ||
        response.migration?.source !== 'azure_sql' ||
        response.migration?.destination !== 'isolated_supabase' ||
        response.migration?.recordsChanged !== true ||
        response.migration?.recordContentsReturned !== false ||
        response.migration?.totals?.studies !== 5 ||
        response.migration?.totals?.sermons !== 0 ||
        response.migration?.totals?.total !== 5 ||
        response.migration?.contentAndTimestampMatchCount !== 5
      ) {
        throw new Error('The migration did not return the expected five-record verification result. Check both inventories before retrying.');
      }
      setStudyMigration(response.migration);
    } catch (reason) {
      setStudyMigrationError(reason instanceof Error ? reason.message : 'The five-study migration could not be completed. Check both inventories before retrying.');
    } finally {
      setStudyMigrationLoading(false);
    }
  };

  const runSupabaseStudyWritePathTest = async () => {
    if (!session?.access_token || config?.storageProvider !== 'azure_sql') return;
    setSupabaseStudyWritePathLoading(true);
    setSupabaseStudyWritePathError('');
    setSupabaseStudyWritePathTest(null);
    try {
      const result = await apiRequest<SupabaseStudyWritePathTest>(
        '/api/storage/test-supabase-study-write-path',
        session.access_token,
        { method: 'POST' }
      );
      if (
        result.complete !== true ||
        !['administrator', 'approved_tester'].includes(result.accountRole) ||
        result.inserted !== true ||
        result.updated !== true ||
        result.readBack !== true ||
        result.crossAccountIsolated !== true ||
        result.cleanup !== true ||
        result.recordsChanged !== false ||
        result.productionStudyRecordsTouched !== false ||
        result.sermonRecordsTouched !== false ||
        result.activeStorageProvider !== 'azure_sql' ||
        result.storageProviderUnchanged !== true
      ) {
        throw new Error('The isolated Supabase write-path test returned an incomplete result. Check the probe table before retrying.');
      }
      setSupabaseStudyWritePathTest(result);
    } catch (reason) {
      setSupabaseStudyWritePathError(reason instanceof Error ? reason.message : 'The isolated Supabase write-path test could not be completed.');
    } finally {
      setSupabaseStudyWritePathLoading(false);
    }
  };

  const runSupabaseStudyReadPathTest = async () => {
    if (!session?.access_token || config?.storageProvider !== 'azure_sql') return;
    setSupabaseStudyReadPathLoading(true);
    setSupabaseStudyReadPathError('');
    try {
      const result = await apiRequest<SupabaseStudyReadPathTest>(
        '/api/storage/test-supabase-study-read-path',
        session.access_token
      );
      if (
        result.complete !== true ||
        result.source !== 'isolated_supabase' ||
        !['administrator', 'approved_tester'].includes(result.accountRole) ||
        result.ownStudyCount !== result.expectedOwnStudyCount ||
        result.crossAccountVisibleCount !== 0 ||
        result.rlsVerified !== true ||
        result.recordsChanged !== false ||
        result.recordContentsReturned !== false ||
        result.activeStorageProvider !== 'azure_sql' ||
        result.storageProviderUnchanged !== true
      ) {
        throw new Error('The authenticated Supabase read-path check returned an unexpected result. No records were changed.');
      }
      setSupabaseStudyReadPathTest(result);
    } catch (reason) {
      setSupabaseStudyReadPathError(reason instanceof Error ? reason.message : 'The Supabase read-path check could not be completed.');
    } finally {
      setSupabaseStudyReadPathLoading(false);
    }
  };

  const refreshFeedback = async () => {
    if (!session) return;
    setAdminLoading(true);
    try {
      const result = await apiRequest<{ feedback: FeedbackRecord[] }>('/api/admin/tester-feedback', session.access_token);
      setFeedback(result.feedback);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Feedback could not be loaded.');
    } finally { setAdminLoading(false); }
  };

  return <div className="release-page account-page">
    <div className="release-page-heading">
      <div className="eyebrow">ACCOUNT &amp; TEST USER ACCESS</div>
      <h1>Account</h1>
      <p>Sign in, request access to the tester programme, or manage your account.</p>
    </div>
    {error && <p className="release-alert release-alert-error" role="alert">{error}</p>}
    {notice && <p className="release-alert release-alert-success" role="status">{notice}</p>}
    {mode === 'recovery' ? <section className="release-card account-auth-card">
      <div className="release-form">
        {passwordSaved ? <>
          <h2>{recoveryPurpose === 'invite' ? 'Your IBS tester account is active' : 'Password saved successfully'}</h2>
          <p>{recoveryPurpose === 'invite'
            ? 'Your password has been created and your tester place is active. Return to the IBS Workspace to begin.'
            : 'Your password has been saved. You can now sign in with your email address and new password.'}</p>
          <button className="primary-button" type="button" onClick={() => { setPasswordSaved(false); setMode('login'); }} disabled={working}>Continue</button>
        </> : <>
          <h2>{recoveryPurpose === 'invite' ? 'Complete your registration' : 'Choose a new password'}</h2>
          <p>{session ? 'Create a password for your approved IBS account.' : 'Open the invitation or password-reset link in this same browser to establish a secure session, then choose your password.'}</p>
          <PasswordField label="New password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={10}/>
          <button className="primary-button" type="button" onClick={saveNewPassword} disabled={!session || working || newPassword.length < 10}>{working ? 'Saving…' : recoveryPurpose === 'invite' ? 'Create account password' : 'Update password'}</button>
        </>}
      </div>
    </section> : !session ? <section className="release-card account-auth-card">
      <div className="release-tabs" role="tablist" aria-label="Account actions">
        <button className={mode === 'login' ? 'selected' : ''} type="button" onClick={() => {setMode('login');setError('');}}>Sign in</button>
        {!config?.previewTesterProgramme && <button className={mode === 'register' ? 'selected' : ''} type="button" onClick={() => {setMode('register');setError('');}}>Create account</button>}
        <button className={mode === 'request' ? 'selected' : ''} type="button" onClick={() => {setMode('request');setError('');}}>Request access</button>
        <button className={mode === 'reset' ? 'selected' : ''} type="button" onClick={() => {setMode('reset');setError('');}}>Reset password</button>
      </div>
      {mode === 'register' ? <div className="release-form">
        <h2>Create your IBS account</h2>
        <p>Register with your own email address and password. Confirm your email address, then wait for the administrator to approve your place in the ten-person test programme.</p>
        <label>Full name<input value={fullName} onChange={event => setFullName(event.target.value)} maxLength={120} autoComplete="name"/></label>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} autoComplete="email"/></label>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" minLength={10}/>
        <PasswordField label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" minLength={10}/>
        <label>Church or ministry <span className="field-optional">Optional</span><input value={ministry} onChange={event => setMinistry(event.target.value)} maxLength={160}/></label>
        <label>Why would you like to test IBS? <span className="field-optional">Optional</span><textarea rows={3} value={requestMessage} onChange={event => setRequestMessage(event.target.value)} maxLength={600}/></label>
        <button className="primary-button" type="button" onClick={submitRegistration} disabled={!client || !config?.testerProgrammeConfigured || working || fullName.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email.trim()) || password.length < 10 || password !== confirmPassword}>{working ? 'Creating account…' : 'Create account and request approval'}</button>
        <p className="release-form-footnote">Email confirmation and administrator approval are both required before the study workspace becomes available.</p>
      </div> : mode === 'request' ? <div className="release-form">
        <h2>Request a test account</h2>
        <p>Test accounts are limited and approved individually. Submitting this form does not create an account. If a place is available and your request is approved, you will receive an invitation email.</p>
        {!config?.testerProgrammeConfigured && <p className="release-alert release-alert-info">The access-request form is enabled on the published IBS site. This isolated preview does not use production registration records.</p>}
        <label>Full name<input value={fullName} onChange={event => setFullName(event.target.value)} maxLength={120} autoComplete="name"/></label>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} autoComplete="email"/></label>
        <label>Church or ministry <span className="field-optional">Optional</span><input value={ministry} onChange={event => setMinistry(event.target.value)} maxLength={160}/></label>
        <label>Why would you like to test IBS? <span className="field-optional">Optional</span><textarea rows={4} value={requestMessage} onChange={event => setRequestMessage(event.target.value)} maxLength={600}/></label>
        <button className="primary-button" type="button" onClick={submitAccessRequest} disabled={working || !config?.testerProgrammeConfigured || fullName.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email.trim())}>{working ? 'Submitting…' : 'Submit access request'}</button>
      </div> : mode === 'reset' ? <div className="release-form">
        <h2>Reset password</h2>
        <p>Enter your account email address. If an account exists, Supabase will send a password-reset link.</p>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email"/></label>
        <button className="primary-button" type="button" onClick={sendReset} disabled={working || !email.trim()}>{working ? 'Sending…' : 'Send reset link'}</button>
      </div> : <div className="release-form">
        <h2>Sign in</h2>
        <p>Use the email address and password you registered with.</p>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username"/></label>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password"/>
        <button className="primary-button" type="button" onClick={submitLogin} disabled={!client || working || !email.trim() || !password}>{working ? 'Signing in…' : 'Sign in'}</button>
      </div>}
      <p className="release-form-footnote">{config?.previewTesterProgramme ? 'Each tester has an individual account. An administrator invitation and password creation are required before workspace access is granted.' : 'Each tester has an individual account. Email confirmation and administrator approval are required before workspace access is granted.'}</p>
    </section> : <div className="account-content-grid">
      <section className="release-card account-profile-card">
        <div className="eyebrow">SIGNED-IN ACCOUNT</div>
        <h2>{session.user.email || 'IBS user'}</h2>
        <p>Your account controls access to your private study workspace and test-user services. On a shared household browser, sign out when you finish so another person can sign in with their own account. IBS keeps each account's browser workspace separate.</p>
        <button className="outline-button" type="button" onClick={logout} disabled={working}>{working ? 'Signing out…' : 'Sign out'}</button>
        {quota && <div className="account-quota">
          <strong>Daily AI allowance</strong>
          <div className="account-quota-numbers"><span>{quota.requests_remaining} of {quota.requests_limit} requests remaining</span><span>{quota.neurons_remaining.toLocaleString()} neurons remaining</span></div>
          <div className="account-quota-meter"><span style={{width: (quota.requests_limit ? (quota.requests_used / quota.requests_limit) * 100 : 0) + '%'}}/></div>
          <small>Usage resets at 00:00 UTC. Your AI allowance is shared with the other approved test users through the programme-wide daily budget.</small>
        </div>}
        {isAdmin && <div className="account-admin-actions"><strong>Administrator</strong><span>You can review registrations and manage tester access below.</span>{!config?.previewTesterProgramme && <button className="outline-button" type="button" onClick={refreshFeedback} disabled={adminLoading}>{adminLoading ? 'Refreshing…' : 'Refresh feedback'}</button>}</div>}
      </section>
      {isAdmin && !config?.previewTesterProgramme && <section className="release-card admin-tester-card">
        <div className="eyebrow">TEST PROGRAMME</div>
        <h2>Approved tester capacity</h2>
        {dashboard ? <>
          <div className="tester-capacity"><strong>{dashboard.seatsUsed} / {dashboard.maxTesters}</strong><span>reserved tester places</span></div>
          <div className="tester-status-row"><span>{dashboard.activeTesters} active</span><span>{dashboard.invitedTesters} invited</span></div>
          <div className="tester-settings-grid">
            <label>Maximum approved testers<input type="number" min={1} max={500} value={maxTestersValue} onChange={event => setMaxTestersValue(Number(event.target.value))}/></label>
            <label>Default AI requests per user/day<input type="number" min={0} max={100} value={defaultAiLimitValue} onChange={event => setDefaultAiLimitValue(Number(event.target.value))}/></label>
            <label>Shared daily neuron budget<input type="number" min={0} max={100000000} value={neuronBudgetValue} onChange={event => setNeuronBudgetValue(Number(event.target.value))}/></label>
          </div>
          <button className="primary-button" type="button" onClick={saveTesterSettings} disabled={working}>Save tester limits</button>
          <p>New invitations are refused when all reserved tester places are in use. The daily AI budget is shared across the approved cohort.</p>
          <h3>Tester accounts</h3>
          <div className="admin-tester-list">{dashboard.testers.map(tester => <article className="admin-tester-item" key={tester.id}>
            <div><strong>{tester.email}</strong><small>{tester.status} · invited {new Date(tester.invitedAt).toLocaleDateString()}</small></div>
            <label>AI requests/day<input aria-label={'AI requests per day for '+tester.email} type="number" min={0} max={100} defaultValue={tester.aiRequestsPerDay} onBlur={event => {
              const value=Number(event.currentTarget.value);
              if(Number.isInteger(value) && value>=0 && value<=100 && value!==tester.aiRequestsPerDay) void updateTester(tester.id,{aiRequestsPerDay:value});
            }}/></label>
            <label>Status<select aria-label={'Account status for '+tester.email} value={tester.status} onChange={event => void updateTester(tester.id,{status:event.target.value})} disabled={working}>
              <option value="invited">Invited</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option>
            </select></label>
          </article>)}</div>
        </> : <p>{adminLoading ? 'Loading tester programme…' : 'Tester programme information is not available.'}</p>}
      </section>}
      {isAdmin && config?.previewTesterProgramme && config?.storageProvider === 'azure_sql' && <section className="release-card admin-migration-audit-card">
        <div className="release-section-heading">
          <div><div className="eyebrow">STORAGE REVIEW</div><h2>Read-only migration audit</h2></div>
        </div>
        <p>This reads aggregate IBS study and Kerygma sermon metadata from the isolated Azure SQL evaluation database. It does not retrieve study notes or sermon content and does not change records.</p>
        <div className="migration-audit-actions">
          <button className="outline-button" type="button" onClick={() => void runMigrationAudit()} disabled={migrationAuditLoading || !session?.access_token}>
            {migrationAuditLoading ? 'Running audit…' : migrationAudit ? 'Refresh audit' : 'Run read-only audit'}
          </button>
          <button className="outline-button" type="button" onClick={() => void runMigrationManifest()} disabled={migrationManifestLoading || !session?.access_token}>
            {migrationManifestLoading ? 'Generating manifest…' : migrationManifest ? 'Refresh record manifest' : 'Generate record manifest'}
          </button>
          {migrationAudit && <span>Completed {formatMigrationAuditTimestamp(migrationAudit.generatedAt)} · No records changed</span>}
        </div>
        {migrationAuditError && <p className="release-alert release-alert-error" role="alert">{migrationAuditError}</p>}
        {migrationManifestError && <p className="release-alert release-alert-error" role="alert">{migrationManifestError}</p>}
        {migrationAudit && <>
          <div className="migration-audit-totals">
            {([
              { label: 'IBS study records', summary: migrationAudit.totals.studies },
              { label: 'Kerygma sermons', summary: migrationAudit.totals.sermons }
            ]).map(item => <article className="migration-audit-total" key={item.label}>
              <strong>{item.label}</strong>
              <div className="migration-audit-total-count">{item.summary.totalRows.toLocaleString()}</div>
              <span>{item.summary.activeRows.toLocaleString()} active · {item.summary.softDeletedRows.toLocaleString()} soft-deleted</span>
              <small>Updated {formatMigrationAuditTimestamp(item.summary.oldestUpdatedAt)} to {formatMigrationAuditTimestamp(item.summary.newestUpdatedAt)}</small>
            </article>)}
          </div>
          <h3>Per-account inventory ({migrationAudit.accounts.length})</h3>
          {migrationAudit.accounts.length ? <div className="migration-audit-account-list">
            {migrationAudit.accounts.map(account => <article className="migration-audit-account" key={account.userId}>
              <div className="migration-audit-owner"><strong>Account UUID</strong><code>{account.userId}</code></div>
              {([
                { label: 'Studies', summary: account.studies },
                { label: 'Sermons', summary: account.sermons }
              ]).map(item => <div className="migration-audit-account-stat" key={item.label}>
                <strong>{item.label}: {item.summary.totalRows.toLocaleString()}</strong>
                <span>{item.summary.activeRows.toLocaleString()} active · {item.summary.softDeletedRows.toLocaleString()} soft-deleted</span>
                <small>Updated {formatMigrationAuditTimestamp(item.summary.oldestUpdatedAt)} to {formatMigrationAuditTimestamp(item.summary.newestUpdatedAt)}</small>
              </div>)}
            </article>)}
          </div> : <p className="release-empty">No study or sermon records were found in the Azure SQL source.</p>}
        </>}
        <div className="migration-source-cleanup">
          <div>
            <h3>Unused info@ account records</h3>
            <p>Permanently removes only the two reviewed IBS studies (Genesis 1 and Obadiah 1) and two Kerygma sermons belonging to info@woordvanlewe.co.za from the original Azure SQL evaluation database. This cannot be undone. Other accounts and the Supabase destination are not affected.</p>
          </div>
          {infoAccountCleanupError && <p className="release-alert release-alert-error" role="alert">{infoAccountCleanupError}</p>}
          {infoAccountCleanup ? <p className="migration-source-cleanup-success" role="status">Permanent deletion verified: {infoAccountCleanup.studiesDeleted} IBS studies and {infoAccountCleanup.sermonsDeleted} Kerygma sermons deleted. No records remain for this account.</p> : <button className="migration-source-delete-button" type="button" onClick={() => void deleteUnusedInfoAccountSourceRecords()} disabled={infoAccountCleanupLoading || !session?.access_token}>
            {infoAccountCleanupLoading ? 'Deleting the four reviewed records…' : 'Permanently delete the four info@ records from Azure SQL'}
          </button>}
        </div>
        <div className="migration-study-copy">
          <div>
            <h3>Move the five remaining IBS studies to isolated Supabase</h3>
            <p>Copies the three administrator studies and two approved-tester studies, preserving the original owner UUIDs, complete sections JSON, active stage and timestamps. This is insert-only: it will not overwrite existing destination records.</p>
            <p className="migration-study-copy-note">Azure SQL remains unchanged as the source. Kerygma is not included, and the active storage provider will not be switched by this operation.</p>
          </div>
          {studyMigrationError && <p className="release-alert release-alert-error" role="alert">{studyMigrationError}</p>}
          {studyMigration ? <p className="migration-study-copy-success" role="status">
            Migration verified: {studyMigration.totals.studies} IBS studies inserted. All five sections payloads and timestamps match the Azure SQL source. The original source records remain unchanged.
          </p> : <button className="migration-study-copy-button" type="button" onClick={() => void migrateRemainingStudiesToSupabase()} disabled={studyMigrationLoading || !session?.access_token}>
            {studyMigrationLoading ? 'Migrating and verifying five IBS studies…' : 'Migrate five IBS studies to isolated Supabase'}
          </button>}
        </div>
        {migrationManifest && <>
          <div className="migration-manifest-heading">
            <h3>Record-level manifest ({migrationManifest.totals.total} records)</h3>
            <span>Generated {formatMigrationAuditTimestamp(migrationManifest.generatedAt)} · Read-only · No record contents returned</span>
          </div>
          <p className="release-form-footnote">Owner UUIDs in this manifest are the original Azure SQL user IDs. Each record is listed by its stable key and timestamps only.</p>
          <h3>IBS study keys ({migrationManifest.totals.studies})</h3>
          {migrationManifest.records.studies.length ? <div className="migration-manifest-table-wrap">
            <table className="migration-manifest-table">
              <thead><tr><th>Owner UUID</th><th>Passage key</th><th>Updated</th><th>State</th></tr></thead>
              <tbody>{migrationManifest.records.studies.map((record, index) => <tr key={record.userId + ':' + record.book + ':' + record.chapter + ':' + index}>
                <td><code>{record.userId}</code></td>
                <td>{record.book} {record.chapter}</td>
                <td>{formatMigrationAuditTimestamp(record.updatedAt)}</td>
                <td>{record.deletedAt ? 'Soft-deleted' : 'Active'}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="release-empty">No IBS study records were found.</p>}
          <h3>Kerygma sermon keys ({migrationManifest.totals.sermons})</h3>
          {migrationManifest.records.sermons.length ? <div className="migration-manifest-table-wrap">
            <table className="migration-manifest-table">
              <thead><tr><th>Owner UUID</th><th>Sermon key</th><th>Updated</th><th>State</th></tr></thead>
              <tbody>{migrationManifest.records.sermons.map((record, index) => <tr key={record.userId + ':' + record.sermonId + ':' + index}>
                <td><code>{record.userId}</code></td>
                <td><code>{record.sermonId}</code></td>
                <td>{formatMigrationAuditTimestamp(record.updatedAt)}</td>
                <td>{record.deletedAt ? 'Soft-deleted' : 'Active'}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="release-empty">No Kerygma sermon records were found.</p>}
        </>}
      </section>}
      {config?.previewTesterProgramme && config?.storageProvider === 'azure_sql' &&
        ['732da16a-b1df-4260-9f1d-e1af43252522', 'c2f1e009-cd12-4527-8f90-53fd798110cc'].includes(String(session?.user?.id || '').toLowerCase()) &&
        <section className="release-card admin-migration-audit-card">
          <div className="release-section-heading">
            <div><div className="eyebrow">SUPABASE VERIFICATION</div><h2>Authenticated study read-path test</h2></div>
          </div>
          <p>This checks whether the signed-in account can read its own migrated study metadata from the isolated Supabase project through its authenticated session and Row Level Security (RLS). It also checks that the other account's studies are not visible. Study notes and sermon content are not retrieved. Azure SQL remains the active storage provider, and no records are changed.</p>
          <div className="migration-audit-actions">
            <button className="outline-button" type="button" onClick={() => void runSupabaseStudyReadPathTest()} disabled={supabaseStudyReadPathLoading || !session?.access_token}>
              {supabaseStudyReadPathLoading ? 'Checking authenticated access…' : supabaseStudyReadPathTest ? 'Run test again' : 'Test Supabase study access'}
            </button>
            {supabaseStudyReadPathTest && <span>Completed · Read-only · Azure SQL remains active</span>}
          </div>
          {supabaseStudyReadPathError && <p className="release-alert release-alert-error" role="alert">{supabaseStudyReadPathError}</p>}
          {supabaseStudyReadPathTest && <div className="migration-study-copy-success" role="status">
            RLS read-path test passed for the {supabaseStudyReadPathTest.accountRole === 'administrator' ? 'administrator' : 'approved tester'} account. {supabaseStudyReadPathTest.ownStudyCount} of {supabaseStudyReadPathTest.expectedOwnStudyCount} expected studies are visible: {supabaseStudyReadPathTest.ownPassages.join(' · ')}. Cross-account studies visible: 0. No records changed; Azure SQL remains the active storage provider.
          </div>}
        </section>}
      {config?.previewTesterProgramme && config?.storageProvider === 'azure_sql' &&
        ['732da16a-b1df-4260-9f1d-e1af43252522', 'c2f1e009-cd12-4527-8f90-53fd798110cc'].includes(String(session?.user?.id || '').toLowerCase()) &&
        <section className="release-card admin-migration-audit-card">
  <div className="release-section-heading">
    <div><div className="eyebrow">SUPABASE VERIFICATION</div><h2>Authenticated study write-path test</h2></div>
  </div>
  <p>This creates a temporary synthetic probe in a dedicated Supabase table, updates it, reads it back, checks cross-account isolation, and deletes the probe. It does not write to study_records or Kerygma sermons. Azure SQL remains the active storage provider.</p>
  <div className="migration-audit-actions">
    <button className="outline-button" type="button" onClick={() => void runSupabaseStudyWritePathTest()} disabled={supabaseStudyWritePathLoading || !session?.access_token}>
      {supabaseStudyWritePathLoading ? 'Testing Supabase writes…' : supabaseStudyWritePathTest ? 'Run test again' : 'Test Supabase write access'}
    </button>
    {supabaseStudyWritePathTest && <span>Completed · Temporary probe deleted · Azure SQL remains active</span>}
  </div>
  {supabaseStudyWritePathError && <p className="release-alert release-alert-error" role="alert">{supabaseStudyWritePathError}</p>}
  {supabaseStudyWritePathTest && <div className="migration-study-copy-success" role="status">
    Supabase write-path test passed for the {supabaseStudyWritePathTest.accountRole === 'administrator' ? 'administrator' : 'approved tester'} account. Insert, update, read-back, cross-account isolation and probe cleanup all passed. No study or sermon records changed; Azure SQL remains the active storage provider.
  </div>}
</section>}
      {isAdmin && <section className="release-card admin-requests-card">
        <div className="release-section-heading"><div><div className="eyebrow">REGISTRATION</div><h2>Pending registrations and access requests</h2></div><span className="release-count">{requests.length}</span></div>
        {config?.previewTesterProgramme && dashboard && <p className="release-form-footnote">Reserved tester places: {dashboard.seatsUsed} / {dashboard.maxTesters}. {dashboard.invitedTesters} invitation(s) awaiting account activation. Workspace access starts only after the applicant creates a password.</p>}
        {requests.length ? requests.map(item => <article className="admin-request-item" key={item.id}>
          <div><strong>{item.full_name}</strong><span>{item.email}</span><small>{item.church_or_ministry || 'No ministry supplied'} · {new Date(item.created_at).toLocaleDateString()}</small><p>{item.message || 'No message supplied.'}</p></div>
          <div className="admin-request-actions"><button type="button" className="primary-button" onClick={() => reviewRequest(item.id, 'invite')} disabled={working || !!dashboard && dashboard.seatsUsed >= dashboard.maxTesters}>{working && reviewingRequest?.id === item.id && reviewingRequest.action === 'invite' ? 'Approving…' : config?.previewTesterProgramme ? 'Approve account' : 'Approve account / send invitation'}</button><button type="button" className="outline-button" onClick={() => reviewRequest(item.id, 'decline')} disabled={working}>{working && reviewingRequest?.id === item.id && reviewingRequest.action === 'decline' ? 'Declining…' : 'Decline'}</button></div>
          {requestFeedback[item.id] && <p className={`release-alert ${requestFeedback[item.id].kind === 'error' ? 'release-alert-error' : 'release-alert-success'}`} role={requestFeedback[item.id].kind === 'error' ? 'alert' : 'status'}>{requestFeedback[item.id].message}</p>}
        </article>) : <p className="release-empty">There are no pending access requests.</p>}

        {config?.previewTesterProgramme && previewTesters.length > 0 && <div className="admin-tester-list">
          <h3>Invited and active tester accounts</h3>
          {previewTesters.map(tester => <article className="admin-tester-item" key={tester.id}>
            <div><strong>{tester.email}</strong><small>{tester.status}{tester.invited_at ? ' · invitation sent ' + new Date(tester.invited_at).toLocaleDateString() : ''}{tester.activated_at ? ' · first activated ' + new Date(tester.activated_at).toLocaleDateString() : ''}</small></div>
            <label>Access status<select aria-label={'Access status for ' + tester.email} value={tester.status} onChange={event => void updateTester(tester.id, { status: event.target.value })} disabled={working}>
              <option value="invited" disabled>Invited — awaiting password setup</option><option value="approved" disabled={!tester.activated_at}>Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option>
            </select></label>
          </article>)}
        </div>}
        {dashboard && dashboard.seatsUsed >= dashboard.maxTesters && <p className="release-alert release-alert-info">The tester cohort is full. Increase the cohort limit only after reviewing AI capacity.</p>}
      </section>}
      {isAdmin && !config?.previewTesterProgramme && <section className="release-card admin-feedback-card">
        <div className="release-section-heading"><div><div className="eyebrow">TESTER SUPPORT</div><h2>Recent test-user feedback</h2></div><span className="release-count">{feedback.length}</span></div>
        {feedback.length ? feedback.map(item => <article className="admin-feedback-item" key={item.id}>
          <div><strong>{item.subject}</strong><span>{item.user_email || 'Test user'} · {item.category.replace(/_/g, ' ')} · {new Date(item.created_at).toLocaleString()}</span><p>{item.description}</p><small>{item.app_version} · {item.page_context || 'No page specified'}</small></div>
          <label>Workflow status<select value={item.status} onChange={event => void updateFeedbackStatus(item.id,event.target.value)} disabled={working}>
            <option value="new">New</option><option value="reviewing">Reviewing</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
          </select></label>
        </article>) : <p className="release-empty">No feedback submissions have been received.</p>}
      </section>}
    </div>}
  </div>;
}
