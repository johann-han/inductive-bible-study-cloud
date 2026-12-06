import { useEffect, useState } from 'react';
import { getIbsSupabaseClient, type SupabaseSession } from './lib/ibs-auth';

const categories = [
  { value: 'bug', label: 'Bug or something not working' },
  { value: 'suggestion', label: 'Suggestion or new idea' },
  { value: 'study_workflow', label: 'Bible study workflow' },
  { value: 'ai_response', label: 'AI response or guidance' },
  { value: 'performance', label: 'Performance or loading' },
  { value: 'usability', label: 'Usability or mobile layout' },
  { value: 'other', label: 'Other feedback' }
];

export default function FeedbackPage() {
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [programmeAvailable, setProgrammeAvailable] = useState(false);
  const [category, setCategory] = useState('bug');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [pageContext, setPageContext] = useState('Study workspace');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    fetch('/api/config', { cache: 'no-store' })
      .then(response => response.json())
      .then(config => {
        if (!config.supabaseUrl || !config.supabaseAnonKey) throw new Error('The account service is not configured.');
        setProgrammeAvailable(Boolean(config.testerProgrammeConfigured));
        const client = getIbsSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
        return client.auth.getSession().then(result => {
          if (result.error) throw new Error(result.error.message);
          if (!cancelled) setSession(result.data.session);
          const listener = client.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
          unsubscribe = () => listener.data.subscription.unsubscribe();
        });
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not check your sign-in.'); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  const submit = async () => {
    if (!session) return;
    setWorking(true); setStatus(''); setError('');
    try {
      const response = await fetch('/api/tester/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.access_token
        },
        body: JSON.stringify({
          category,
          subject: subject.trim(),
          description: description.trim(),
          appVersion: 'new-ibs-test-preview',
          pageContext
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Your feedback could not be submitted.');
      setStatus('Thank you. Your feedback has been saved for the IBS development team.');
      setSubject('');
      setDescription('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your feedback could not be submitted.');
    } finally { setWorking(false); }
  };

  return <div className="release-page feedback-page">
    <div className="release-page-heading">
      <div className="eyebrow">TEST USER SUPPORT</div>
      <h1>Send feedback</h1>
      <p>Report a problem, describe your experience or suggest an improvement. Feedback is sent to the IBS development team and is linked to your test account.</p>
    </div>
    {error && <p className="release-alert release-alert-error" role="alert">{error}</p>}
    {status && <p className="release-alert release-alert-success" role="status">{status}</p>}
    {!programmeAvailable ? <section className="release-card"><h2>Feedback is not enabled in this preview</h2><p>The preview uses isolated test authentication and does not write to the production test-user feedback system. The feedback form becomes available on the published IBS test programme.</p></section> :
      !session ? <section className="release-card"><h2>Sign in to submit feedback</h2><p>Feedback submissions are available to approved, signed-in test users. Open Account to sign in.</p></section> :
      <section className="release-card release-form feedback-form">
        <label>Feedback category
          <select value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </label>
        <label>Subject
          <input value={subject} onChange={event => setSubject(event.target.value)} maxLength={160} placeholder="Summarise the issue or suggestion"/>
        </label>
        <label>Where did this happen?
          <select value={pageContext} onChange={event => setPageContext(event.target.value)}>
            <option>Study workspace</option><option>Study library</option><option>Bible reader</option><option>Observe stage</option><option>Interpret stage</option><option>Doctrine stage</option><option>Discipleship stage</option><option>Word studies</option><option>Cross-references</option><option>Cloud synchronisation</option><option>Account and registration</option><option>Other</option>
          </select>
        </label>
        <label>Describe the problem or feedback
          <textarea rows={7} value={description} onChange={event => setDescription(event.target.value)} maxLength={8000} placeholder="What happened? What did you expect to happen? Include the steps you took where relevant."/>
        </label>
        <div className="feedback-form-footer"><span>{description.length.toLocaleString()} / 8,000 characters</span><button className="primary-button" type="button" onClick={submit} disabled={working || subject.trim().length < 3 || description.trim().length < 10}>{working ? 'Submitting…' : 'Submit feedback'}</button></div>
        <p className="release-form-footnote">Your account email, submission date, feedback category and application version are recorded automatically. Do not include passwords or other sensitive information.</p>
      </section>}
  </div>;
}
