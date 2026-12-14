import { useEffect, useState } from 'react'
import { errorMessage, type EmailApi } from '../services/email.services'
import type { Citation, Claim, SourceUnit, ThreadSegment } from '../types/email.types'
import { citationKind, formatDate } from '../utils/presentation'
import { FinancialContext } from './QuestionAnswer'

function Warnings({ items }: { items: string[] }) {
  const unique = [...new Set(items)]
  return !!unique.length && <div className="notice warning">
    <h4>Review warnings</h4><ul>{unique.map(item => <li key={item}>{item}</li>)}</ul>
  </div>
}

function ThreadEvidence({ api, emailId, segmentId }: { api: EmailApi; emailId: string; segmentId: string }) {
  const [thread, setThread] = useState<ThreadSegment | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void api.thread(emailId, segmentId, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (result.id === segmentId) setThread(result)
      else setError('The requested thread segment is unavailable.')
    }).catch(issue => { if (!controller.signal.aborted) setError(errorMessage(issue)) })
    return () => controller.abort()
  }, [api, emailId, segmentId])
  if (error) return <p className="notice error" role="alert">{error}</p>
  if (!thread) return <p className="muted" role="status">Loading thread segment…</p>
  return <section className="source-block">
    <h4>{thread.type === 'CURRENT_MESSAGE' ? 'Current message' : thread.type === 'QUOTED_MESSAGE' ? 'Quoted message' : 'Unattributed message'}</h4>
    <dl className="source-meta">
      {thread.sender && <div><dt>Sender</dt><dd>{thread.sender}</dd></div>}
      {thread.subject && <div><dt>Subject</dt><dd>{thread.subject}</dd></div>}
      {thread.sentAt && <div><dt>Sent</dt><dd>{formatDate(thread.sentAt, true)}</dd></div>}
    </dl>
    <pre className="source-text">{thread.rawText}</pre>
    <Warnings items={thread.reviewReasons.length ? thread.reviewReasons : thread.needsReview ? ['This thread segment requires review.'] : []} />
  </section>
}

function RawSource({ api, emailId, citation, sourceId }: { api: EmailApi; emailId: string; citation: Citation; sourceId: string }) {
  const [source, setSource] = useState<SourceUnit | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void api.source(emailId, sourceId, controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (result?.id === sourceId && result.batch.documentId === citation.documentId && result.batch.document.attachmentId === citation.attachmentId) setSource(result)
      else setError('This source could not be verified for the selected citation.')
    }).catch(issue => { if (!controller.signal.aborted) setError(errorMessage(issue)) })
    return () => controller.abort()
  }, [api, emailId, sourceId, citation])

  if (error) return <p className="notice error" role="alert">{error}</p>
  if (!source) return <p className="muted" role="status">Loading source text…</p>
  const raw = source.rawText
  return <section className="source-block"><h4>{source.label || 'Source unit'}</h4>
    {raw ? <pre className="source-text">{raw}</pre> : <p className="muted">This source unit has no extracted text.</p>}
    <Warnings items={source.reviewReasons.length ? source.reviewReasons : source.needsReview ? ['This source unit requires review.'] : []} />
  </section>
}

function PdfEvidence({ api, emailId, citation }: { api: EmailApi; emailId: string; citation: Citation }) {
  const pages = [...new Set(citation.physicalPages.filter(page => Number.isSafeInteger(page) && page > 0))]
  const [page, setPage] = useState(pages[0])
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [source, setSource] = useState('')
  useEffect(() => {
    if (!citation.attachmentId) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    void api.pdf(emailId, citation.attachmentId, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      if (blob.type !== 'application/pdf') { setError('The backend did not return a PDF.'); return }
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(issue => { if (!controller.signal.aborted) setError(errorMessage(issue)) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [api, emailId, citation.attachmentId])
  const pageUrl = url && page ? `${url}#page=${page}` : url
  return <>
    {pages.length > 1 ? <label className="page-picker">Physical page <select value={page} onChange={event => setPage(Number(event.target.value))}>
      {pages.map(number => <option key={number} value={number}>{number}</option>)}
    </select></label> : <p className="muted">Physical page {page ?? 'unavailable'}</p>}
    {!citation.attachmentId && <p className="muted">The answer has no PDF attachment reference.</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {citation.attachmentId && !url && !error && <p className="muted" role="status">Loading protected PDF…</p>}
    {pageUrl && <div className="pdf-viewer">
      <iframe key={pageUrl} src={pageUrl} title={page ? `Source PDF, physical page ${page}` : 'Source PDF'} />
      <div className="inline-actions"><a className="button secondary" href={pageUrl} target="_blank" rel="noreferrer">Open PDF</a>
        <a className="button secondary" href={url} download={citation.filename || 'source.pdf'}>Download</a></div>
    </div>}
    {!!citation.sourceUnitIds.length && <label className="page-picker">Extracted source text <select value={source} onChange={event => setSource(event.target.value)}>
      <option value="">Select source</option>
      {citation.sourceUnitIds.map((id, index) => <option key={id} value={id}>Source {index + 1}</option>)}
    </select></label>}
    {source && <RawSource key={source} api={api} emailId={emailId} citation={citation} sourceId={source} />}
  </>
}

export function EvidencePanel({ api, emailId, citation, claims }: { api: EmailApi; emailId: string; citation: Citation | null; claims: Claim[] }) {
  if (!citation) return <div className="panel-empty"><span className="empty-icon" aria-hidden="true">◎</span><h3>Evidence inspector</h3><p>Select a citation in an answer to inspect the source.</p></div>
  const emailBased = citationKind(citation) === 'email'
  const identifiers = emailBased ? [['Thread segment', citation.emailSegmentId]] : [
    ['Document', citation.documentId], ['Attachment', citation.attachmentId], ['Chunk', citation.chunkId],
    ['Financial record', citation.financialRecordId], ['Visual extraction', citation.visualExtractionId],
    ...citation.sourceUnitIds.map((id, index) => [`Source unit ${index + 1}`, id]),
  ]
  return <div className="citation-detail">
    <div className="section-heading"><h3>{emailBased ? 'Email Thread' : citation.filename || 'PDF source'}</h3><span className="citation marker">{citation.citationId}</span></div>
    {citation.excerpt && <blockquote className="excerpt">{citation.excerpt}</blockquote>}
    {claims.map((claim, index) => <FinancialContext key={index} claim={claim} showRaw />)}
    <Warnings items={citation.reviewWarnings} />
    {citation.emailSegmentId ? <ThreadEvidence api={api} emailId={emailId} segmentId={citation.emailSegmentId} /> : <PdfEvidence api={api} emailId={emailId} citation={citation} />}
    <details className="inline-details"><summary>Source identifiers</summary><dl className="source-meta">{identifiers.filter(([, value]) => value).map(([name, value]) =>
      <div key={name}><dt>{name}</dt><dd className="identifier">{value}</dd></div>)}</dl></details>
  </div>
}
