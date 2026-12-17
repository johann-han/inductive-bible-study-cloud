import { useEffect, useState } from 'react';
import { getIbsSupabaseClient, type SupabaseSession } from './lib/ibs-auth';
import AiMarkdown from './AiMarkdown';
import { conversationKey, conversationMessagesForStage, readConversation, writeConversation, type AiGuideMessage, type AiGuideStage } from './lib/ai-guide-storage.mjs';
import { getWorkspaceStorage } from './lib/workspace-storage.mjs';

type Quota = {
  requests_used: number;
  requests_limit: number;
  neurons_used: number;
  neurons_limit: number;
  requests_remaining: number;
  neurons_remaining: number;
};

type Message = AiGuideMessage;

const STAGE_LABELS: Record<AiGuideStage, string> = {
  observe: 'Observation',
  interpret: 'Interpretation',
  doctrine: 'Doctrine',
  apply: 'Discipleship'
};

type Props = {
  book: string;
  chapter: number;
  translation: string;
  stage: AiGuideStage;
  passageReference: string;
  selectedVerses: number[];
  passageText: string;
  notes: string;
  onStageChange: (stage: AiGuideStage) => void;
};

const STAGE_ORDER: AiGuideStage[] = ['observe', 'interpret', 'doctrine', 'apply'];

export default function AiStudyGuidePage({ book, chapter, translation, stage, passageReference, selectedVerses, passageText, notes, onStageChange }: Props) {
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [previewAiMode, setPreviewAiMode] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadedConversationKey, setLoadedConversationKey] = useState('');
  const storageKey = conversationKey(session?.user?.id || '', book, chapter, translation);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    fetch('/api/config', { cache: 'no-store' })
      .then(async response => {
        const config = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(config.error || 'AI configuration could not be loaded.');
        setAiConfigured(Boolean(config.aiConfigured && config.aiProvider === 'cloudflare'));
        const isPreviewAiMode = config.previewAiMode === true;
        setPreviewAiMode(isPreviewAiMode);
        if (isPreviewAiMode) {
          setQuota({ requests_used: 0, requests_limit: 8, neurons_used: 0, neurons_limit: 0, requests_remaining: 8, neurons_remaining: 0 });
        }
        if (!config.supabaseUrl || !config.supabaseAnonKey) return;
        const client = getIbsSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
        const result = await client.auth.getSession();
        if (result.error) throw new Error(result.error.message);
        if (cancelled) return;
        setSession(result.data.session);
        const listener = client.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
        unsubscribe = () => listener.data.subscription.unsubscribe();
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'AI guide setup failed.'); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    if (!storageKey) {
      setMessages([]);
      setLoadedConversationKey('');
      return;
    }
    setMessages(readConversation(getWorkspaceStorage(), storageKey));
    setLoadedConversationKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    const refreshConversation = () => {
      setMessages(readConversation(getWorkspaceStorage(), storageKey));
      setLoadedConversationKey(storageKey);
    };
    window.addEventListener('ibs-ai-guide-conversations-updated', refreshConversation);
    return () => window.removeEventListener('ibs-ai-guide-conversations-updated', refreshConversation);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || loadedConversationKey !== storageKey) return;
    writeConversation(getWorkspaceStorage(), storageKey, messages);
  }, [messages, storageKey, loadedConversationKey]);

  useEffect(() => {
    if (!session?.access_token || previewAiMode) return;
    let cancelled = false;
    fetch('/api/account/limits', { headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store' })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'AI allowance is unavailable.');
        if (!cancelled) setQuota(result.quota || null);
      })
      .catch(reason => { if (!cancelled) setNotice(reason instanceof Error ? reason.message : 'AI allowance could not be loaded.'); });
    return () => { cancelled = true; };
  }, [session?.access_token, previewAiMode]);

  const submitQuestion = async () => {
    if (!session || !question.trim() || working || !aiConfigured) return;
    const userMessage = question.trim().slice(0, 5000);
    const prior = conversationMessagesForStage(messages, stage).slice(-6);
    setQuestion('');
    setError('');
    setNotice('');
    setMessages(current => [...current, { role: 'user', content: userMessage, stage }]);
    setWorking(true);
    try {
      const response = await fetch('/api/ibs/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.access_token
        },
        body: JSON.stringify({
          question: userMessage,
          context: {
            book,
            chapter,
            translation,
            activeStudyStage: stage,
            passageReference,
            selectedVerses,
            passageText,
            notes
          },
          history: prior
        })
      });
      const result = await response.json().catch(() => ({}));
      if (result.quota) setQuota(result.quota);
      if (!response.ok) throw new Error(result.error || 'The AI request could not be completed.');
      setMessages(current => [...current, { role: 'assistant', content: result.answer, stage }]);
      setQuota(result.quota || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The AI request failed.');
    } finally {
      setWorking(false);
    }
  };

  return <div className="release-page ai-guide-page">
    <div className="release-page-heading">
      <div className="eyebrow">INDUCTIVE STUDY SUPPORT</div>
      <h1>AI Study Guide</h1>
      <p>Ask a focused question about the passage. The guide uses the current Bible reference, study stage and available notes as context. It should help you examine the text rather than replace your own observation and interpretation.</p>
    </div>
    {!aiConfigured && <p className="release-alert release-alert-info">Cloudflare Workers AI is not enabled in this environment. The isolated Azure SQL preview does not use production AI credentials.</p>}
    {!session && <section className="release-card"><h2>Sign in to use the AI Study Guide</h2><p>AI access is available only to approved test users. Open Account &amp; Registration to sign in or request access.</p></section>}
    {session && <section className="release-card ai-chat-card">
      <div className="ai-context-strip"><strong>{passageReference || book + ' ' + chapter}</strong><span>{translation} · {STAGE_LABELS[stage]}</span><span>{notes.trim() ? 'Study notes included' : 'No study notes entered yet'}</span></div>
      <nav className="ai-stage-navigation" aria-label="Study stage navigation">
        <button className="outline-button" type="button" onClick={() => onStageChange(STAGE_ORDER[STAGE_ORDER.indexOf(stage) - 1])} disabled={STAGE_ORDER.indexOf(stage) === 0 || working}>← Previous stage</button>
        <div className="ai-stage-navigation-progress" aria-live="polite"><strong>{STAGE_LABELS[stage]}</strong><span>Stage {STAGE_ORDER.indexOf(stage) + 1} of 4</span></div>
        <button className="primary-button" type="button" onClick={() => onStageChange(STAGE_ORDER[STAGE_ORDER.indexOf(stage) + 1])} disabled={STAGE_ORDER.indexOf(stage) === STAGE_ORDER.length - 1 || working}>Next stage →</button>
      </nav>
      <p className="ai-stage-history-note">Only messages from {STAGE_LABELS[stage]} are sent as AI conversation context. Messages from other stages remain in your transcript but are not deleted or sent with this stage's questions.</p>
      {quota && <div className="ai-quota-line"><span>{quota.requests_remaining} of {quota.requests_limit} {previewAiMode ? 'preview test requests remaining this hour' : 'AI requests remaining today'}</span>{!previewAiMode && <span>{quota.neurons_remaining.toLocaleString()} shared neurons remaining</span>}</div>}
      {notice && <p className="release-alert release-alert-info" role="status">{notice}</p>}
      <div className="ai-chat-messages" aria-live="polite">
        {!messages.length && <div className="ai-chat-welcome"><strong>Begin with the text.</strong><p>Ask one question about the wording, structure, repeated ideas, linking words or meaning of {passageReference || book + ' ' + chapter}.</p></div>}
        {messages.map((message,index) => <article className={'ai-chat-message '+message.role} key={index}><strong>{message.role === 'user' ? 'You' : 'IBS Study Guide'} · {message.stage ? STAGE_LABELS[message.stage] : 'Earlier history · stage not recorded'}</strong>{message.role === 'assistant' ? <div className="ai-markdown"><AiMarkdown content={message.content}/></div> : <p>{message.content}</p>}</article>)}
        {working && <div className="ai-chat-message assistant"><strong>IBS Study Guide</strong><p>Examining your question…</p></div>}
      </div>
      {error && <p className="release-alert release-alert-error" role="alert">{error}</p>}
      <label className="ai-question-label">Your question<textarea rows={4} value={question} onChange={event => setQuestion(event.target.value)} maxLength={5000} placeholder="What does the repeated contrast in this passage contribute to the author's argument?"/></label>
      <div className="release-form-footer"><span>{previewAiMode ? 'Preview testing is limited to eight AI requests per hour for the administrator.' : 'Each submitted question uses one daily AI request.'}</span><button className="primary-button" type="button" onClick={submitQuestion} disabled={!aiConfigured || !question.trim() || working || !quota?.requests_remaining}>{working ? 'Working…' : 'Ask the Study Guide'}</button></div>
    </section>}
  </div>;
}
