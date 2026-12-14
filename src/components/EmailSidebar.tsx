import type { EmailListItem } from '../types/email.types'
import { formatDate, stageLabel } from '../utils/presentation'

interface Props {
  emails: EmailListItem[]
  selected: string | null
  loading: boolean
  error: string
  hasMore: boolean
  onSelect: (id: string) => void
  onUpload: () => void
  onRefresh: () => void
  onMore: () => void
}

export function StatusBadge({ status }: { status?: string }) {
  const tone = status === 'READY' ? 'green' : ['FAILED', 'SCAN_FAILED', 'INFECTED'].includes(status ?? '') ? 'red' : 'neutral'
  return <span className={`badge ${tone}`}><span className="status-dot" />{stageLabel(status)}</span>
}

export function EmailSidebar(props: Props) {
  return <aside className="sidebar" aria-label="Uploaded emails" id="email-sidebar">
    <button type="button" className="button primary upload-button" onClick={props.onUpload}><span aria-hidden="true">＋</span> Upload email</button>
    <div className="section-heading sidebar-heading">
      <h2>Uploaded emails</h2>
      <button type="button" className="button icon-button" title="Refresh emails" aria-label="Refresh emails" disabled={props.loading} onClick={props.onRefresh}>↻</button>
    </div>
    {props.error && <p role="alert" className="notice error">{props.error}</p>}
    {!props.emails.length && (props.loading ? <p className="muted" role="status">Loading emails…</p> : !props.error && <p className="muted">Uploaded emails will appear here.</p>)}
    <ul className="email-list">
      {props.emails.map(email => <li key={email.id}>
        <button type="button" className={`email-row ${props.selected === email.id ? 'selected' : ''}`} aria-current={props.selected === email.id ? 'true' : undefined} onClick={() => props.onSelect(email.id)}>
          <strong>{email.subject || email.originalFilename || 'Untitled email'}</strong>
          {email.sender && <span className="muted email-sender">{email.sender}</span>}
          <span className="email-row-meta"><StatusBadge status={email.job?.status} /><time dateTime={email.createdAt}>{formatDate(email.createdAt)}</time></span>
        </button>
      </li>)}
    </ul>
    {props.hasMore && <button className="button secondary full-width" type="button" onClick={props.onMore} disabled={props.loading}>{props.loading ? 'Loading…' : 'Load more emails'}</button>}
  </aside>
}
