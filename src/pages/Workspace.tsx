import { useCallback, useEffect, useRef, useState } from 'react'
import { EmailSidebar } from '../components/EmailSidebar'
import { UploadDialog } from '../components/UploadDialog'
import { errorMessage, type EmailApi } from '../services/email.services'
import type { UploadResult } from '../types/email.types'
import { appendUnique, defaultMaxUploadBytes } from '../utils/presentation'
import { EmailWorkspace } from './EmailWorkspace'

function initialEmail() {
  const emailId = new URLSearchParams(window.location.search).get('email')
  return emailId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(emailId) ? emailId.toLowerCase() : null
}

export function Workspace({ api, firstPage, mobileSidebar, closeSidebar }: {
  api: EmailApi; firstPage: Awaited<ReturnType<EmailApi['listEmails']>>; mobileSidebar: boolean; closeSidebar: () => void
}) {
  const [selected, setSelected] = useState(initialEmail)
  const [emails, setEmails] = useState(firstPage.emails)
  const [next, setNext] = useState(firstPage.nextOffset)
  const [maxBytes, setMaxBytes] = useState(firstPage.maxUploadBytes ?? defaultMaxUploadBytes)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const [uploadNotice, setUploadNotice] = useState('')
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  const listRequest = useRef<AbortController | null>(null)
  useEffect(() => () => listRequest.current?.abort(), [])

  async function load(offset: number) {
    listRequest.current?.abort()
    const controller = new AbortController()
    listRequest.current = controller
    setLoading(true)
    setError('')
    try {
      const result = await api.listEmails(offset, controller.signal)
      if (controller.signal.aborted) return
      setEmails(current => offset === 0 ? result.emails : appendUnique(current, result.emails, email => email.id))
      setNext(result.nextOffset)
      if (result.maxUploadBytes !== undefined) setMaxBytes(result.maxUploadBytes)
      setStatuses(current => {
        const updated = { ...current }
        for (const email of result.emails) delete updated[email.id]
        return updated
      })
    } catch (issue) {
      if (!controller.signal.aborted) setError(errorMessage(issue))
    } finally {
      if (!controller.signal.aborted) { listRequest.current = null; setLoading(false) }
    }
  }

  const onStatus = useCallback((emailId: string, status: string) => setStatuses(current =>
    current[emailId] === status ? current : { ...current, [emailId]: status }), [])
  const displayedEmails = emails.map(email => statuses[email.id] ? { ...email, job: { status: statuses[email.id] } } : email)

  function select(emailId: string) {
    setSelected(emailId)
    setUploadNotice('')
    closeSidebar()
    const url = new URL(window.location.href)
    url.searchParams.set('email', emailId)
    window.history.replaceState(null, '', url)
  }

  function uploaded(result: UploadResult) {
    const alreadyListed = emails.some(email => email.id === result.emailId)
    select(result.emailId)
    setUploadNotice(alreadyListed ? 'This email was already uploaded. Its existing workspace is open.' : 'The backend accepted the email. Its workspace is open.')
    setShowUpload(false)
    void load(0)
  }

  return <div className={`app-body ${mobileSidebar ? 'sidebar-open' : ''}`}>
    <EmailSidebar emails={displayedEmails} selected={selected} loading={loading} error={error} hasMore={next !== null}
      onSelect={select} onUpload={() => setShowUpload(true)} onRefresh={() => void load(0)} onMore={() => { if (next !== null) void load(next) }} />
    {selected ? <EmailWorkspace key={selected} api={api} emailId={selected} fallbackTitle={emails.find(email => email.id === selected)?.subject ?? undefined}
      uploadNotice={uploadNotice} onStatus={onStatus} /> :
      <main className="welcome workspace-welcome" id="main-content"><section className="card welcome-card">
        <span className="empty-icon" aria-hidden="true">✉</span><h1>Open an email workspace</h1>
        <p className="muted">Select an uploaded email to check its processing status, ask a question, or revisit a cited answer.</p>
        <div className="inline-actions"><button className="button primary" type="button" onClick={() => setShowUpload(true)}>Upload email</button>
          {emails[0] && <button className="button secondary" type="button" onClick={() => select(emails[0].id)}>Open latest email</button>}</div>
      </section></main>}
    {showUpload && <UploadDialog api={api} maxBytes={maxBytes} onClose={() => setShowUpload(false)} onUploaded={uploaded} />}
  </div>
}
