import type { ProcessingProgress } from '../types/email.types'
import { canAsk, formatDate, isTerminal, stageLabel } from '../utils/presentation'
import { StatusBadge } from './EmailSidebar'

const milestones = [
  ['EMAIL_SCAN', 'Email malware scan'], ['MIME', 'MIME processing'], ['ATTACHMENT_SCAN', 'Attachment malware scan'],
  ['STORAGE', 'File storage'], ['PDF_INSPECTION', 'PDF inspection'], ['EXTRACTION', 'PDF extraction'],
  ['NORMALIZATION', 'Normalization'], ['QUALITY_ASSESSMENT', 'Quality assessment'], ['FINANCIAL_V6', 'Financial V6'],
  ['EMAIL_THREAD', 'Email thread'], ['VALIDATION', 'Validation'], ['CHUNKING', 'Chunking'], ['INDEX_VERIFIED', 'Index verification'],
]
const validationLabels = { BLOCKED: 'Blocked', REVIEW_REQUIRED: 'Review required', CHECKS_PASSED: 'Checks passed' }

export function ProcessingPanel({ progress, error, refresh }: { progress: ProcessingProgress | null; error: string; refresh: () => void }) {
  return <section className="card processing-card" aria-labelledby="processing-title">
    <div className="section-heading"><h2 id="processing-title">Processing status</h2>
      <div className="inline-actions"><StatusBadge status={progress?.status} /><button type="button" aria-label="Refresh processing status" title="Refresh processing status" className="button icon-button" onClick={refresh}>↻</button></div>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!progress && !error && <p className="muted" role="status">Checking processing status…</p>}
    {progress && <>
      <p className="muted" role="status">{error ? 'Showing the last committed status' : canAsk(progress) ? 'Ready for questions' : progress.status === 'READY' ? 'Retrieval eligibility has not been established' : stageLabel(progress.currentStage)}</p>
      <dl className="metrics">
        <div><dt>Extracted pages</dt><dd>{progress.totalPages ? `${progress.extractedPages} / ${progress.totalPages}` : '—'}</dd></div>
        <div><dt>Normalized batches</dt><dd>{progress.documentId ? progress.normalizedBatches : '—'}</dd></div>
        <div><dt>Chunks</dt><dd>{progress.documentId ? progress.generatedChunks : '—'}</dd></div>
        <div><dt>Indexed chunks</dt><dd>{progress.documentId ? progress.indexedChunks : '—'}</dd></div>
      </dl>
      <div className="processing-summary">
        <span>Embedding coverage <strong>{progress.generatedChunks > 0 ? `${progress.indexedChunks} / ${progress.generatedChunks}` : '—'}</strong></span>
        <span>Validation <strong>{progress.validationStatus ? validationLabels[progress.validationStatus] : 'Pending'}</strong></span>
        <span>Review issues <strong>{progress.reviewIssueCount ?? '—'}</strong></span>
      </div>
      {!!progress.reviewIssueCount && <p className="notice warning">Validation recorded {progress.reviewIssueCount} review {progress.reviewIssueCount === 1 ? 'issue' : 'issues'}. Check the evidence warnings on affected answers.</p>}
      {progress.error && <p className="notice error" role="alert">{progress.error.message} <span className="identifier">{progress.error.code}</span></p>}
      {progress.status === 'SCANNED_CLEAN' && <p className="muted">Waiting for file storage. The local worker must have storage enabled.</p>}
      <details className="inline-details">
        <summary>Completed stages and last update</summary>
        <ul className="tag-list">{milestones.filter(([key]) => progress.completedStages.includes(key)).map(([key, label]) => <li className="badge neutral" key={key}>✓ {label}</li>)}</ul>
        {!milestones.some(([key]) => progress.completedStages.includes(key)) && <p className="muted">No milestones recorded yet.</p>}
        <p className="muted">Updated {formatDate(progress.updatedAt, true)}{isTerminal(progress.status) && ' · Automatic checks stopped'}</p>
      </details>
    </>}
  </section>
}
