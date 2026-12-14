import { useState, type FormEvent } from 'react'
import type { AnswerResponse, Citation, Claim } from '../types/email.types'
import { answerLabels, failureMessage, formatFinancialValue, maxQuestionLength, resolveCitation } from '../utils/presentation'

const scopeLabels: Record<string, string> = {
  DEPARTMENTAL_GROUP: 'Departmental Group',
  CORE_DEPARTMENT: 'Core Department',
  CORE_AND_AGENCIES: 'Core Department and Agencies',
  AMBIGUOUS_GROUP: 'Group (scope unresolved)',
}

export function QuestionForm({ ready, pending, onAsk, onCancel }: {
  ready: boolean; pending: boolean; onAsk: (question: string) => void; onCancel: () => void
}) {
  const [draft, setDraft] = useState('')
  const disabled = !ready || pending
  function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!disabled && question) onAsk(question)
  }
  return <form className="question-form" onSubmit={submit}>
    <label htmlFor="question">Ask a question</label>
    <textarea id="question" rows={3} value={draft} maxLength={maxQuestionLength} disabled={disabled}
      aria-describedby="question-hint" placeholder={ready ? 'Ask about this email or its document…' : 'Available when retrieval is ready'}
      onChange={event => setDraft(event.currentTarget.value)}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          if (!event.repeat) event.currentTarget.form?.requestSubmit()
        }
      }} />
    <div className="composer-footer">
      <span className="muted" id="question-hint">{ready ? 'Each question is answered independently.' : 'Waiting for retrieval eligibility.'}</span>
      <div className="inline-actions"><span className="muted character-count">{draft.length}/{maxQuestionLength}</span>
        {pending ? <button type="button" className="button secondary" onClick={onCancel}>Cancel request</button>
          : <button type="submit" className="button primary" disabled={disabled || !draft.trim()}>Ask <span aria-hidden="true">↑</span></button>}
      </div>
    </div>
  </form>
}

export function FinancialContext({ claim, showRaw = false }: { claim: Claim; showRaw?: boolean }) {
  const value = formatFinancialValue(claim)
  const scope = claim.financialScope && (scopeLabels[claim.financialScope] ?? claim.financialScope)
  const labels = [value, claim.currency, claim.financialYear, scope, claim.restated && 'Restated',
    claim.approximate && !value?.startsWith('approximately') && 'Approximate', claim.needsReview && 'Review required'].filter(Boolean)
  return <>
    {!!labels.length && <ul className="tag-list">{labels.map((label, index) => <li className="badge neutral" key={index}>{label}</li>)}</ul>}
    {showRaw && claim.rawValue && <p className="raw-value">Raw source value <code>{claim.rawValue}</code></p>}
  </>
}

export function AnswerCard({ answer, selected, onCitation, onRetry }: {
  answer: AnswerResponse; selected?: string; onCitation: (citation: Citation) => void; onRetry?: () => void
}) {
  const status = answerLabels[answer.status]
  function reference(citation: Citation) {
    return <button type="button" className="citation" key={citation.citationId} aria-pressed={selected === citation.citationId}
      aria-label={`View citation ${citation.citationId}`} onClick={() => onCitation(citation)}>{citation.citationId}</button>
  }
  const citedByClaims = new Set(answer.claims.flatMap(claim => claim.evidenceIds))
  const otherCitations = answer.citations.filter(citation => !citedByClaims.has(citation.citationId))
  return <article className="answer-card" aria-label="Answer">
    <p className="question-bubble">{answer.question}</p>
    <div className="section-heading"><h3>Answer</h3><span className={`badge ${status.tone}`}>{status.title}</span></div>
    {answer.status === 'FAILED' ? <>
      <p className="notice error">{failureMessage(answer.failureCode)}</p>
      {onRetry && <button type="button" className="button secondary" onClick={onRetry}>Retry question</button>}
    </> : <>
      {answer.status !== 'SUPPORTED' && <p className="notice">{status.detail}</p>}
      {!answer.claims.length && answer.status !== 'INSUFFICIENT_EVIDENCE' && answer.answer && <p className="answer-text">{answer.answer}</p>}
      {!!answer.claims.length && <div className="claim-list">
        {answer.status === 'PARTIAL' && <h4>Supported claims</h4>}
        {answer.claims.map((claim, index) => <div key={index} className="claim">
          <p>{claim.text}</p>
          <FinancialContext claim={claim} />
          <div className="references">{claim.evidenceIds.map(id => resolveCitation(answer, id)).map(citation => citation && reference(citation))}</div>
        </div>)}
      </div>}
      {!!otherCitations.length && <div className="references">{otherCitations.map(reference)}</div>}
      {(answer.status === 'PARTIAL' || !!answer.missingEvidence.length) && <div className="answer-notes">
        <h4>Unresolved information</h4>
        {answer.missingEvidence.length ? <ul>{answer.missingEvidence.map((item, index) => <li key={index}>{item}</li>)}</ul>
          : <p>Some parts of the question lack verified source evidence.</p>}
      </div>}
      {!!answer.warnings.length && <div className="answer-notes notice warning"><h4>Evidence warnings</h4><ul>{answer.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
      {!answer.calculationAllowed && <p className="muted calculation-note">Financial calculations require independently verified inputs.</p>}
    </>}
  </article>
}
