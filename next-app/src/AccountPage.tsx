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
  suspendedTesters: number;
  revokedTesters: number;
  defaultAiRequestsPerDay: number;
  dailyNeuronBudget: number;
  testers: Array<{ id: string; email: string; status: string; hasUserAccount: boolean; aiRequestsPerDay: number; invitedAt: string; activatedAt?: string | null }>;
};

type AiQuota = {
  requests_used: number;
  requests_limit: number;
  neurons_used: number;
  neurons_limit: number;
  requests_remaining: number;
  neurons_remaining: number;
};

type Props = { onFeedback?: () => void; initialRecoveryPurpose?: 'invite' | 'reset'; onContinueToWorkspace?: (session: SupabaseSession) => void };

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

export default function AccountPage({ onFeedback, initialRecoveryPurpose, onContinueToWorkspace }: Props) {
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
  const [inviteActivated, setInviteActivated] = useState(false);
  const [inviteSession, setInviteSession] = useState<SupabaseSession | null>(null);
  const [inviteActivationError, setInviteActivationError] = useState('');
  const [fullName, setFullName] = useState('');
  const [ministry, setMinistry] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [dashboard, setDashboard] = useState<TesterDashboard | null>(null);
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [maxTestersValue, setMaxTestersValue] = useState(12);
  const [defaultAiLimitValue, setDefaultAiLimitValue] = useState(5);
  const [neuronBudgetValue, setNeuronBudgetValue] = useState(10000);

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
    if (!client || !session?.access_token || !config?.testerProgrammeConfigured || mode === 'recovery') return;
    let cancelled = false;
    const loadAccount = async () => {
      try {
        const admin = await apiRequest<{ isAdmin: boolean; passwordAuthenticated: boolean }>('/api/admin/status', session.access_token);
        if (cancelled) return;
        setIsAdmin(admin.isAdmin);
        if (!admin.passwordAuthenticated) return;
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
            setMaxTestersValue(overview.dashboard.maxTesters);
            setDefaultAiLimitValue(overview.dashboard.defaultAiRequestsPerDay);
            setNeuronBudgetValue(overview.dashboard.dailyNeuronBudget);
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
  }, [client, session?.access_token, config?.testerProgrammeConfigured, mode]);

  const submitLogin = async () => {
    if (!client) return;
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        if (result.error.code === 'invalid_credentials') {
          throw new Error('Email address or password is incorrect. Use Reset password if you cannot remember your password.');
        }
        throw new Error(result.error.message);
      }
      if (!result.data.session) throw new Error('Sign-in did not return a session.');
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
      const redirectTo = new URL(window.location.origin + window.location.pathname);
      const registration = await client.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: redirectTo.toString()
        }
      });
      if (registration.error) throw new Error(registration.error.message);
      if (!registration.data.user) throw new Error('The registration service did not return an account. Please try again.');

      const request = await apiRequest<{ message: string }>('/api/access-requests', undefined, {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email: normalizedEmail,
          churchOrMinistry: ministry,
          message: requestMessage
        })
      });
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
      const redirectTo = new URL(window.location.origin + window.location.pathname);
      redirectTo.searchParams.set('ibs_auth', 'reset');
      const result = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo.toString() });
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
    setWorking(true); setError(''); setNotice(''); setInviteActivationError('');
    try {
      const result = await client.auth.updateUser({ password: newPassword });
      if (result.error) throw new Error(result.error.message);

      if (recoveryPurpose === 'invite') {
        // An invitation callback has an invite-authenticated session, not a
        // password-authenticated session. Sign in with the password just set
        // so the server can securely verify password AMR and activate the
        // reserved tester seat.
        const inviteEmail = String(result.data.user?.email || session?.user?.email || email).trim().toLowerCase();
        if (!inviteEmail) throw new Error('Your invitation email could not be identified. Please sign in using the email address to which the invitation was sent.');
        const signIn = await client.auth.signInWithPassword({ email: inviteEmail, password: newPassword });
        if (signIn.error) throw new Error('Your password was created, but sign-in could not be completed. Please use the sign-in form with your new password. ' + signIn.error.message);
        const acceptedSession = signIn.data.session;
        if (!acceptedSession?.access_token) throw new Error('Your password was created, but IBS did not receive a sign-in session. Please sign in with your new password.');

        setSession(acceptedSession);
        try {
          await apiRequest('/api/account/activate', acceptedSession.access_token, {
            method: 'POST',
            body: '{}'
          });
          setInviteSession(acceptedSession);
          setInviteActivated(true);
        } catch (activationError) {
          setInviteActivationError(activationError instanceof Error
            ? activationError.message
            : 'Your password was created, but tester activation could not be completed. Please contact the IBS administrator.');
        }
      }

      // Keep the recovery screen mounted until the user chooses Continue to IBS.
      // The access gate ignores the invitation callback until this explicit hand-off.
      setNewPassword('');
      setPasswordSaved(true);
      setNotice('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Password could not be updated.');
    } finally { setWorking(false); }
  };

  const returnToSignIn = async () => {
    if (!client) return;
    setWorking(true); setError('');
    try {
      const result = await client.auth.signOut();
      if (result.error) throw new Error(result.error.message);
      // The access gate observes SIGNED_OUT and returns to the normal sign-in form.
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not return to sign in.');
      setWorking(false);
    }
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

  const sendTesterInvitation = async () => {
    if (!session) return;
    const normalizedEmail = inviteEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError('Enter a valid email address for the tester invitation.');
      return;
    }
    setWorking(true); setError(''); setNotice('');
    try {
      const result = await apiRequest<{ message: string; dashboard?: TesterDashboard }>('/api/admin/invite', session.access_token, {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail })
      });
      setInviteEmail('');
      setNotice(result.message || 'The tester invitation has been processed.');
      const [overview, pending] = await Promise.all([
        apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
        apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token)
      ]);
      setDashboard(overview.dashboard);
      setMaxTestersValue(overview.dashboard.maxTesters);
      setDefaultAiLimitValue(overview.dashboard.defaultAiRequestsPerDay);
      setNeuronBudgetValue(overview.dashboard.dailyNeuronBudget);
      setRequests(pending.requests);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The tester invitation could not be sent.');
    } finally { setWorking(false); }
  };

  const refreshProgramme = async () => {
    if (!session) return;
    setAdminLoading(true); setError('');
    try {
      const [overview, pending, submissions] = await Promise.all([
        apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-dashboard', session.access_token),
        apiRequest<{ requests: RequestRecord[] }>('/api/admin/access-requests', session.access_token),
        apiRequest<{ feedback: FeedbackRecord[] }>('/api/admin/tester-feedback', session.access_token)
      ]);
      setDashboard(overview.dashboard);
      setMaxTestersValue(overview.dashboard.maxTesters);
      setDefaultAiLimitValue(overview.dashboard.defaultAiRequestsPerDay);
      setNeuronBudgetValue(overview.dashboard.dailyNeuronBudget);
      setRequests(pending.requests);
      setFeedback(submissions.feedback);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Tester programme information could not be refreshed.');
    } finally { setAdminLoading(false); }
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
      const result = await apiRequest<{ dashboard: TesterDashboard }>('/api/admin/tester-accounts/' + id, session.access_token, {
        method: 'POST',
        body: JSON.stringify(changes)
      });
      setDashboard(result.dashboard);
      setNotice('Tester account settings have been updated.');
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
    {mode === 'recovery' ? <section className="release-card account-auth-card">
      <div className="release-form">
        {passwordSaved ? <>
          <h2>{recoveryPurpose === 'invite' ? (inviteActivated ? 'Your IBS tester account is active' : 'Password created successfully') : 'Password reset successful'}</h2>
          <p>{recoveryPurpose === 'invite'
            ? inviteActivated
              ? 'Your password has been created, your tester place is active, and you are signed in. Continue to the IBS Workspace to begin.'
              : inviteActivationError || 'Your password has been created. Sign in with your email address and new password to complete tester activation.'
            : 'Your password has been reset successfully. You can now sign in with your email address and new password.'}</p>
          {recoveryPurpose === 'invite' && inviteActivated
            ? <button className="primary-button" type="button" onClick={() => inviteSession && onContinueToWorkspace?.(inviteSession)} disabled={working || !inviteSession || !onContinueToWorkspace}>Continue to IBS Workspace</button>
            : <button className="primary-button" type="button" onClick={returnToSignIn} disabled={working}>{working ? 'Returning…' : 'Continue to sign in'}</button>}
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
        <button className={mode === 'register' ? 'selected' : ''} type="button" onClick={() => {setMode('register');setError('');}}>Create account</button>
        <button className={mode === 'request' ? 'selected' : ''} type="button" onClick={() => {setMode('request');setError('');}}>Request access</button>
        <button className={mode === 'reset' ? 'selected' : ''} type="button" onClick={() => {setMode('reset');setError('');}}>Reset password</button>
      </div>
      {mode === 'register' ? <div className="release-form">
        <h2>Create your IBS account</h2>
        <p>Register with your own email address and password. Confirm your email address, then wait for the administrator to approve your place in the limited tester programme.</p>
        {!config?.testerProgrammeConfigured && <p className="release-alert release-alert-info">Self-registration is enabled on the published IBS service. This isolated preview does not create production tester accounts.</p>}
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
        <p>Use the email address that received your approved test invitation.</p>
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username"/></label>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password"/>
        <button className="primary-button" type="button" onClick={submitLogin} disabled={!client || working || !email.trim() || !password}>{working ? 'Signing in…' : 'Sign in'}</button>
      </div>}
      <p className="release-form-footnote">Every tester has an individual account. Email confirmation and administrator approval are required before workspace access is granted.</p>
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
        {isAdmin && <div className="account-admin-actions"><strong>Administrator</strong><span>Manage tester invitations, review access requests, control access and review feedback.</span><div className="account-admin-action-buttons"><button className="outline-button" type="button" onClick={refreshProgramme} disabled={adminLoading}>{adminLoading ? 'Refreshing…' : 'Refresh tester programme'}</button><button className="outline-button" type="button" onClick={refreshFeedback} disabled={adminLoading}>{adminLoading ? 'Refreshing…' : 'Refresh feedback'}</button></div></div>}
      </section>
      {isAdmin && <section className="release-card admin-tester-card">
        <div className="eyebrow">TEST PROGRAMME</div>
        <h2>Tester programme and access management</h2>
        {dashboard ? <>
          <div className="tester-capacity"><strong>{dashboard.seatsUsed} / {dashboard.maxTesters}</strong><span>reserved tester places</span></div>
          <div className="tester-status-row"><span>{dashboard.activeTesters} active</span><span>{dashboard.invitedTesters} invited</span><span>{dashboard.suspendedTesters} suspended</span><span>{dashboard.revokedTesters} revoked</span></div>
          <div className="tester-invite-panel">
            <div><strong>Invite a tester</strong><p>Direct invitations are for people without an existing IBS sign-in account. Existing account holders must submit the Request access form below and wait for administrator approval.</p></div>
            <div className="tester-invite-row">
              <label>Email address<input type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} maxLength={254} autoComplete="email" placeholder="name@example.com"/></label>
              <button className="primary-button" type="button" onClick={sendTesterInvitation} disabled={working || !/^\S+@\S+\.\S+$/.test(inviteEmail.trim()) || dashboard.seatsUsed >= dashboard.maxTesters}>{working ? 'Sending…' : 'Invite new account'}</button>
            </div>
          </div>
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
              <option value="invited" disabled={!(tester.status === 'invited' || (tester.status === 'suspended' && !tester.hasUserAccount))}>Invited</option><option value="active" disabled={!tester.hasUserAccount || tester.status === 'revoked'}>Active</option><option value="suspended" disabled={tester.status === 'revoked'}>Suspended</option><option value="revoked">Revoked</option>
            </select></label>
          </article>)}</div>
        </> : <p>{adminLoading ? 'Loading tester programme…' : 'Tester programme information is not available.'}</p>}
      </section>}
      {isAdmin && <section className="release-card admin-requests-card">
        <div className="release-section-heading"><div><div className="eyebrow">REGISTRATION</div><h2>Pending registrations and access requests</h2></div><span className="release-count">{requests.length}</span></div>
        {requests.length ? requests.map(item => <article className="admin-request-item" key={item.id}>
          <div><strong>{item.full_name}</strong><span>{item.email}</span><small>{item.church_or_ministry || 'No ministry supplied'} · {new Date(item.created_at).toLocaleDateString()}</small><p>{item.message || 'No message supplied.'}</p></div>
          <div className="admin-request-actions"><button type="button" className="primary-button" onClick={() => reviewRequest(item.id, 'invite')} disabled={working || !!dashboard && dashboard.seatsUsed >= dashboard.maxTesters}>Approve account / send invitation</button><button type="button" className="outline-button" onClick={() => reviewRequest(item.id, 'decline')} disabled={working}>Decline</button></div>
        </article>) : <p className="release-empty">There are no pending access requests.</p>}
        {dashboard && dashboard.seatsUsed >= dashboard.maxTesters && <p className="release-alert release-alert-info">The tester cohort is full. Increase the cohort limit only after reviewing AI capacity.</p>}
      </section>}
      {isAdmin && <section className="release-card admin-feedback-card">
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
