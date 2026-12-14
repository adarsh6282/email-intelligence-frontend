import { useEffect, useRef, useState } from 'react'
import { EvidencePanel } from '../components/EvidencePanel'
import { AnswerCard, QuestionForm } from '../components/QuestionAnswer'
import { ProcessingPanel } from '../components/ProcessingPanel'
import { useAnswerHistory } from '../hooks/use-answer-history'
import { useEmailStatus } from '../hooks/use-email-status'
import { errorMessage, isCancelled, type EmailApi } from '../services/email.services'
import type { AnswerHistoryItem, AnswerResponse, Citation, EmailDetails } from '../types/email.types'
import { answerLabels, canAsk, formatDate } from '../utils/presentation'

interface Props {
  api: EmailApi
  emailId: string
  fallbackTitle?: string
  uploadNotice: string
  onStatus: (emailId: string, status: string) => void
}

function EmailHeader({ email, title, error, onRetry }: { email: EmailDetails | null; title: string; error: string; onRetry: () => void }) {
  return <section className="card email-header" aria-labelledby="email-title">
    <span className="eyebrow">Email workspace</span>
    <h1 id="email-title">{title}</h1>
    {error && <div className="notice error" role="alert">{error} <button className="button secondary" type="button" onClick={onRetry}>Retry details</button></div>}
    {email ? <>
      <p className="email-byline">{email.sender || 'Sender unavailable'}{email.sentAt && <> <span aria-hidden="true">·</span> <time dateTime={email.sentAt}>{formatDate(email.sentAt, true)}</time></>}</p>
      <details className="inline-details email-details">
        <summary>Email details and attachments</summary>
        <dl className="source-meta">
          <div><dt>From</dt><dd>{email.sender || 'Unavailable'}</dd></div>
          <div><dt>To</dt><dd>{email.recipients || 'Unavailable'}</dd></div>
          <div><dt>Sent</dt><dd>{formatDate(email.sentAt, true)}</dd></div>
          <div><dt>Uploaded</dt><dd>{formatDate(email.createdAt, true)}</dd></div>
        </dl>
        <h3>Message</h3>
        {email.bodyText ? <pre className="source-text email-body">{email.bodyText}</pre> : <p className="muted">Plain-text message content is unavailable.</p>}
        <h3>Attachments</h3>
        {email.attachments.length ? <ul className="attachments">{email.attachments.map(attachment => <li key={attachment.id}>
          <strong>{attachment.filename || attachment.document?.filename || 'Unnamed attachment'}</strong>
          <span className="muted">{[attachment.mediaType, attachment.document?.totalPages ? `${attachment.document.totalPages} physical pages` : null].filter(Boolean).join(' · ') || 'Page count unavailable'}</span>
        </li>)}</ul> : <p className="muted">No attachments are available.</p>}
      </details>
    </> : !error && <p className="muted" role="status">Loading email details…</p>}
  </section>
}

export function EmailWorkspace({ api, emailId, fallbackTitle, uploadNotice, onStatus }: Props) {
  const [email, setEmail] = useState<EmailDetails | null>(null)
  const [emailError, setEmailError] = useState('')
  const [emailRevision, setEmailRevision] = useState(0)
  const [answer, setAnswer] = useState<AnswerResponse | null>(null)
  const [openAnswer, setOpenAnswer] = useState<AnswerResponse | null>(null)
  const [citation, setCitation] = useState<Citation | null>(null)
  const [tab, setTab] = useState<'evidence' | 'history'>('evidence')
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [askError, setAskError] = useState('')
  const [lastQuestion, setLastQuestion] = useState('')
  const [readingAnswer, setReadingAnswer] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const historyOpened = useRef(false)
  const askRequest = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  const evidencePanel = useRef<HTMLElement>(null)
  const questionsPanel = useRef<HTMLElement>(null)
  const { progress, error: statusError, refresh } = useEmailStatus(api, emailId)
  const history = useAnswerHistory(api, emailId)
  const stage = progress?.status
  const hasMime = progress?.completedStages.includes('MIME')
  const hasStorage = progress?.completedStages.includes('STORAGE')
  const hasInspection = progress?.completedStages.includes('PDF_INSPECTION')
  const ready = !statusError && canAsk(progress)
  const visibleAnswer = openAnswer ?? answer

  useEffect(() => {
    const controller = new AbortController()
    void api.details(emailId, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (result?.id !== emailId) { setEmailError('The requested email details are unavailable.'); return }
      setEmail(result)
      setEmailError('')
    }).catch(issue => { if (!controller.signal.aborted) setEmailError(errorMessage(issue)) })
    return () => controller.abort()
  }, [api, emailId, hasMime, hasStorage, hasInspection, emailRevision])

  useEffect(() => { if (stage) onStatus(emailId, stage) }, [emailId, stage, onStatus])
  useEffect(() => () => { askRequest.current?.abort(); historyRequest.current?.abort() }, [])

  async function ask(question: string) {
    if (!ready || askRequest.current || !question) return
    historyRequest.current?.abort()
    setReadingAnswer(false)
    const controller = new AbortController()
    askRequest.current = controller
    setLastQuestion(question)
    setPendingQuestion(question)
    setAskError('')
    setAnswer(null)
    setOpenAnswer(null)
    setCitation(null)
    try {
      const result = await api.ask(emailId, question, controller.signal)
      if (controller.signal.aborted) return
      if (result?.emailId !== emailId) { setAskError('No answer was returned for this email.'); return }
      setAnswer(result)
      if (result.answerId && historyOpened.current) void history.load(0)
    } catch (issue) {
      if (!controller.signal.aborted && !isCancelled(issue)) setAskError(errorMessage(issue))
    } finally {
      if (!controller.signal.aborted && askRequest.current === controller) {
        askRequest.current = null
        setPendingQuestion('')
      }
    }
  }

  function cancelAsk() {
    askRequest.current?.abort()
    askRequest.current = null
    setPendingQuestion('')
    setAskError('Request cancelled.')
  }

  async function reopen(item: AnswerHistoryItem) {
    if (askRequest.current) return
    historyRequest.current?.abort()
    const controller = new AbortController()
    historyRequest.current = controller
    setHistoryError('')
    setReadingAnswer(true)
    try {
      const past = await api.answer(emailId, item.answerId, controller.signal)
      if (controller.signal.aborted) return
      if (past?.emailId !== emailId || past.answerId !== item.answerId) { setHistoryError('This answer is unavailable for the selected email.'); return }
      setOpenAnswer(past)
      setCitation(null)
      setAskError('')
      if (window.matchMedia('(max-width: 1050px)').matches) questionsPanel.current?.scrollIntoView({ block: 'start' })
    } catch (issue) {
      if (!controller.signal.aborted) setHistoryError(errorMessage(issue))
    } finally {
      if (!controller.signal.aborted && historyRequest.current === controller) { historyRequest.current = null; setReadingAnswer(false) }
    }
  }

  function chooseCitation(next: Citation) {
    setCitation(next)
    setTab('evidence')
    if (window.matchMedia('(max-width: 1050px)').matches) evidencePanel.current?.scrollIntoView({ block: 'start' })
  }

  function showHistory() {
    setTab('history')
    if (!historyOpened.current) { historyOpened.current = true; void history.load(0) }
  }

  return <div className="workspace">
    <main className="main-column" id="main-content">
      {uploadNotice && <p className="notice success" role="status">{uploadNotice}</p>}
      <EmailHeader email={email} title={email?.subject || email?.originalFilename || fallbackTitle || 'Email details'} error={emailError} onRetry={() => setEmailRevision(value => value + 1)} />
      <ProcessingPanel progress={progress} error={statusError} refresh={refresh} />
      <section className="card questions-card" aria-labelledby="questions-title" ref={questionsPanel}>
        <div className="section-heading"><h2 id="questions-title">Questions & answers</h2></div>
        {openAnswer && <div className="history-banner"><span>Viewing a previous answer</span><button type="button" className="button secondary" onClick={() => { setOpenAnswer(null); setCitation(null) }}>Back to workspace</button></div>}
        {pendingQuestion && <div className="answer-card"><p className="question-bubble">{pendingQuestion}</p><p className="muted" role="status"><span className="spinner" aria-hidden="true" />Finding and verifying evidence…</p></div>}
        {askError && <div className="notice error" role="status">{askError} {ready && lastQuestion && <button type="button" className="button secondary" onClick={() => void ask(lastQuestion)}>Retry question</button>}</div>}
        {visibleAnswer && <AnswerCard answer={visibleAnswer} selected={citation?.citationId} onCitation={chooseCitation} onRetry={ready ? () => void ask(visibleAnswer.question) : undefined} />}
        {!visibleAnswer && !pendingQuestion && !askError && <p className="muted">{ready ? 'Ask about the message, its attachments, or the underlying financial evidence.' : 'Questions become available when the backend confirms retrieval eligibility.'}</p>}
        <QuestionForm ready={ready} pending={!!pendingQuestion} onAsk={question => void ask(question)} onCancel={cancelAsk} />
      </section>
    </main>
    <aside className="inspection-column" ref={evidencePanel} aria-label="Evidence and answer history">
      <div className="card inspector">
        <div className="panel-nav" role="group" aria-label="Choose side panel">
          <button type="button" aria-pressed={tab === 'evidence'} onClick={() => setTab('evidence')}>Evidence</button>
          <button type="button" aria-pressed={tab === 'history'} onClick={showHistory}>History</button>
        </div>
        {tab === 'evidence' ? <EvidencePanel key={citation?.citationId} api={api} emailId={emailId} citation={citation}
          claims={visibleAnswer?.claims.filter(claim => citation && claim.evidenceIds.includes(citation.citationId)) ?? []} /> :
          <section className="history-panel" aria-labelledby="history-title">
            <div className="section-heading"><h3 id="history-title">Answer history</h3><button className="button icon-button" type="button" aria-label="Refresh answer history" title="Refresh answer history" disabled={history.loading} onClick={() => void history.load(0)}>↻</button></div>
            {(historyError || history.error) && <p className="notice error" role="alert">{historyError || history.error}</p>}
            {!history.entries.length && !history.loading && !history.error && <p className="muted">No answers have been saved for this email.</p>}
            {(history.loading || readingAnswer) && <p role="status" className="muted">{readingAnswer ? 'Opening answer…' : 'Loading answer history…'}</p>}
            <ul className="history-list">{history.entries.map(item => <li key={item.answerId}><button className="history-row" type="button"
              disabled={!!pendingQuestion} aria-current={visibleAnswer?.answerId === item.answerId ? 'true' : undefined} onClick={() => void reopen(item)}>
              <strong>{item.question}</strong><span className="email-row-meta"><span className={`badge ${answerLabels[item.status].tone}`}>{answerLabels[item.status].title}</span>
                <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></span></button></li>)}</ul>
            {history.next !== null && <button className="button secondary full-width" type="button" disabled={history.loading} onClick={() => { if (history.next !== null) void history.load(history.next) }}>Load more answers</button>}
          </section>}
      </div>
    </aside>
  </div>
}
