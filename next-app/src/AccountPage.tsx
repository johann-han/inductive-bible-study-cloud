import { useEffect, useState } from 'react';
import { getIbsSupabaseClient, type SupabaseBrowserClient, type SupabaseSession } from './lib/ibs-auth';

type AppConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  testerProgrammeConfigured?: boolean;
  aiConfigured?: boolean;
};

type RequestRecord = {
  id: string;
  full_name: string;
  email: string;
  church_or_ministry?: string | null;
  message?: string | null;
  created_at: string;
};

type FeedbackRecord = {
  id: string;
  category: string;
  subject: string;
  description: string;
  app_version: string;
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
};

type AiQuota = {
  requests_used: number;
  requests_limit: number;
  neurons_used: number;
  neurons_limit: number;
  requests_remaining: number;
  neurons_remaining: number;
};

type Props = { onFeedback?: () => void };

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

export default function AccountPage({ onFeedback }: Props) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [client, setClient] = useState<SupabaseBrowserClient | null>(null);
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [mode, setMode] = useState<'login' | 'request' | 'reset' | 'recovery'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [ministry, setMinistry] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [dashboard, setDashboard] = useState<TesterDashboard | null>(null);
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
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
        const result = await supabase.auth.getSession();
        if (result.error) throw new Error(result.error.message);
        if (cancelled) return;
        setSession(result.data.session);
        if (window.location.hash.includes('type=recovery')) setMode('recovery');
        const listener = supabase.auth.onAuthStateChange((event, nextSession) => {
          setSession(nextSession);
          if (event === 'PASSWORD_RECOVERY') setMode('recovery');
          if (!nextSession) {
            setIsAdmin(false);
            setQuota(null);
            setDashboard(null);
            setRequests([]);
            setFeedback([]);
          }
        });
        unsubscribe = () => listener.data.subscription.unsubscribe();
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Account services are unavailable.'); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!client || !session?.access_token || !config?.testerProgrammeConfigured) return;
    let cancelled = false;
    const loadAccount = async () => {
      try {
        const admin = await apiRequest<{ isAdmin: boolean }>('/api/admin/status', session.access_token);
        if (cancelled) return;
        setIsAdmin(admin.isAdmin);
        if (!admin.isAdmin) {
          await apiRequest('/api/account/activate', session.access_token, { method: 'POST', body: '{}' });
          const limits = await apiRequest<{ quota: AiQuota }>('/api/account/limits', session.access_token);
          if (!cancelled) setQuota(limits.quota);
        }
        if (admin.isAdmin) {
          setAdminLoading(true);
          const [overview, pending, submissions] = await Promise.all([
            apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
            apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token),
            apiRequest<{ feedback: FeedbackRecord[] }>('/api/admin/tester-feedback', session.access_token)
          ]);
          if (!cancelled) {
            setDashboard(overview.dashboard);
            setRequests(pending.requests);
            setFeedback(submissions.feedback);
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

  const submitAccessRequest = async () => {
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{ message: string }>('/api/access-requests', undefined, {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email: email.trim(),
          churchOrMinistry: ministry,
          message: requestMessage
        })
      });
      setNotice(result.message || 'Your request has been submitted for review.');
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
      const result = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + window.location.pathname });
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
      setNewPassword('');
      setMode('login');
      setNotice('Your password has been updated. You can continue using the IBS.');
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
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{ message: string }>('/api/admin/access-requests/' + id + '/' + action, session.access_token, { method: 'POST', body: '{}' });
      setNotice(result.message);
      const [overview, pending] = await Promise.all([
        apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
        apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token)
      ]);
      setDashboard(overview.dashboard);
      setRequests(pending.requests);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be reviewed.');
    } finally { setWorking(false); }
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
      <p>Sign in to the Inductive Bible Study workspace, request access to the limited test programme, or manage your account.</p>
    </div>
    {error && <p className="release-alert release-alert-error" role="alert">{error}</p>}
    {notice && <p className="release-alert release-alert-success" role="status">{notice}</p>}
    {!session ? <section className="release-card account-auth-card">
      <div className="release-tabs" role="tablist" aria-label="Account actions">
        <button className={mode === 'login' ? 'selected' : ''} type="button" onClick={() => {setMode('login');setError('');}}>Sign in</button>
        <button className={mode === 'request' ? 'selected' : ''} type="button" onClick={() => {setMode('request');setError('');}}>Request test access</button>
        <button className={mode === 'reset' ? 'selected' : ''} type="button" onClick={() => {setMode('reset');setError('');}}>Reset password</button>
      </div>
      {mode === 'request' ? <div className="release-form">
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
      </div> : mode === 'recovery' ? <div className="release-form">
        <h2>Choose a new password</h2>
        <label>New password<input type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password"/></label>
        <button className="primary-button" type="button" onClick={saveNewPassword} disabled={working || newPassword.length < 10}>{working ? 'Saving…' : 'Update password'}</button>
      </div> : <div className="release-form">
        <h2>Sign in</h2>
        <p>Use the email address that received your approved test invitation.</p>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username"/></label>
        <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password"/></label>
        <button className="primary-button" type="button" onClick={submitLogin} disabled={!client || working || !email.trim() || !password}>{working ? 'Signing in…' : 'Sign in'}</button>
      </div>}
      <p className="release-form-footnote">New accounts are created by administrator invitation only. Public self-registration is disabled.</p>
    </section> : <div className="account-content-grid">
      <section className="release-card account-profile-card">
        <div className="eyebrow">SIGNED-IN ACCOUNT</div>
        <h2>{session.user.email || 'IBS user'}</h2>
        <p>Your account controls access to your private study workspace and test-user services.</p>
        <button className="outline-button" type="button" onClick={logout} disabled={working}>{working ? 'Signing out…' : 'Sign out'}</button>
        {quota && <div className="account-quota">
          <strong>Daily AI allowance</strong>
          <div className="account-quota-numbers"><span>{quota.requests_remaining} of {quota.requests_limit} requests remaining</span><span>{quota.neurons_remaining.toLocaleString()} neurons remaining</span></div>
          <div className="account-quota-meter"><span style={{width: (quota.requests_limit ? (quota.requests_used / quota.requests_limit) * 100 : 0) + '%'}}/></div>
          <small>Usage resets at 00:00 UTC. Your AI allowance is shared with the other approved test users through the programme-wide daily budget.</small>
        </div>}
        {isAdmin && <div className="account-admin-actions"><strong>Administrator</strong><span>You can review access requests and test-user feedback below.</span><button className="outline-button" type="button" onClick={refreshFeedback} disabled={adminLoading}>{adminLoading ? 'Refreshing…' : 'Refresh feedback'}</button></div>}
      </section>
      {isAdmin && <section className="release-card admin-tester-card">
        <div className="eyebrow">TEST PROGRAMME</div>
        <h2>Approved tester capacity</h2>
        {dashboard ? <>
          <div className="tester-capacity"><strong>{dashboard.seatsUsed} / {dashboard.maxTesters}</strong><span>reserved tester places</span></div>
          <div className="tester-status-row"><span>{dashboard.activeTesters} active</span><span>{dashboard.invitedTesters} invited</span></div>
          <p>Default AI allowance: {dashboard.defaultAiRequestsPerDay} requests per user per day. Shared daily allowance: {dashboard.dailyNeuronBudget.toLocaleString()} neurons.</p>
        </> : <p>{adminLoading ? 'Loading tester programme…' : 'Tester programme information is not available.'}</p>}
      </section>}
      {isAdmin && <section className="release-card admin-requests-card">
        <div className="release-section-heading"><div><div className="eyebrow">REGISTRATION</div><h2>Pending access requests</h2></div><span className="release-count">{requests.length}</span></div>
        {requests.length ? requests.map(item => <article className="admin-request-item" key={item.id}>
          <div><strong>{item.full_name}</strong><span>{item.email}</span><small>{item.church_or_ministry || 'No ministry supplied'} · {new Date(item.created_at).toLocaleDateString()}</small><p>{item.message || 'No message supplied.'}</p></div>
          <div className="admin-request-actions"><button type="button" className="primary-button" onClick={() => reviewRequest(item.id, 'invite')} disabled={working || !!dashboard && dashboard.seatsUsed >= dashboard.maxTesters}>Approve &amp; invite</button><button type="button" className="outline-button" onClick={() => reviewRequest(item.id, 'decline')} disabled={working}>Decline</button></div>
        </article>) : <p className="release-empty">There are no pending access requests.</p>}
        {dashboard && dashboard.seatsUsed >= dashboard.maxTesters && <p className="release-alert release-alert-info">The tester cohort is full. Increase the cohort limit only after reviewing AI capacity.</p>}
      </section>}
      {isAdmin && <section className="release-card admin-feedback-card">
        <div className="release-section-heading"><div><div className="eyebrow">TESTER SUPPORT</div><h2>Recent test-user feedback</h2></div><span className="release-count">{feedback.length}</span></div>
        {feedback.length ? feedback.map(item => <article className="admin-feedback-item" key={item.id}>
          <div><strong>{item.subject}</strong><span>{item.category.replace(/_/g, ' ')} · {item.status} · {new Date(item.created_at).toLocaleString()}</span><p>{item.description}</p></div>
        </article>) : <p className="release-empty">No feedback submissions have been received.</p>}
      </section>}
    </div>}
  </div>;
}
