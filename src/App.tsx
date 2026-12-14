import { useEffect, useState } from 'react'
import { Workspace } from './pages/Workspace'
import { createEmailApi, errorMessage, type EmailApi } from './services/email.services'

type EmailPage = Awaited<ReturnType<EmailApi['listEmails']>>
const api = createEmailApi()

export default function App() {
  const [firstPage, setFirstPage] = useState<EmailPage | null>(null)
  const [mobileSidebar, setMobileSidebar] = useState(false)
  const [issue, setIssue] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void api.listEmails(0, controller.signal).then(page => {
      if (!controller.signal.aborted) setFirstPage(page)
    }).catch(error => {
      if (!controller.signal.aborted) setIssue(errorMessage(error))
    })
    return () => controller.abort()
  }, [attempt])

  return <>
    {firstPage && <a className="skip-link" href="#main-content">Skip to workspace</a>}
    <header className="app-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">✉</span><div><strong>Email to Answer</strong><span>Document intelligence</span></div></div>
      {firstPage && <div className="inline-actions">
        <button className="button secondary mobile-menu" type="button" aria-controls="email-sidebar" aria-expanded={mobileSidebar} onClick={() => setMobileSidebar(value => !value)}>Emails</button>
        <span className={firstPage.workspaceProfile === 'e2e' ? 'test-workspace' : 'connection'}><span className="status-dot" />
          {firstPage.workspaceProfile === 'e2e' ? 'E2E test workspace' : 'Local workspace'}</span>
      </div>}
    </header>
    {firstPage ? <Workspace api={api} firstPage={firstPage} mobileSidebar={mobileSidebar} closeSidebar={() => setMobileSidebar(false)} /> :
      <main className="welcome" id="main-content">
        <section className="card welcome-card" aria-labelledby="workspace-title">
          <h1 id="workspace-title">{issue ? 'Workspace unavailable' : 'Opening your workspace'}</h1>
          {issue ? <>
            <p className="notice error" role="alert">{issue}</p>
            <button className="button primary" type="button" onClick={() => { setIssue(''); setAttempt(value => value + 1) }}>Retry connection</button>
          </> : <p className="muted" role="status">Loading uploaded emails…</p>}
        </section>
      </main>}
  </>
}
