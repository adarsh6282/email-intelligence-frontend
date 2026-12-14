import { useEffect, useState } from 'react'
import { EmailApiError, errorMessage, isCancelled, type EmailApi } from '../services/email.services'
import type { ProcessingProgress } from '../types/email.types'
import { isTerminal } from '../utils/presentation'

export function useEmailStatus(api: EmailApi, emailId: string) {
  const [progress, setProgress] = useState<ProcessingProgress | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const result = await api.status(emailId, controller.signal)
        if (controller.signal.aborted) return
        if (result.emailId !== emailId) throw new EmailApiError(undefined, 'The backend returned status for a different email.')
        setProgress(result)
        setError('')
        if (!isTerminal(result.status)) {
          timer = setTimeout(poll, result.status === 'SCANNED_CLEAN' || result.status === 'STORED' ? 12_000 : 4_000)
        }
      } catch (issue) {
        if (controller.signal.aborted || isCancelled(issue)) return
        setError(errorMessage(issue))
        if (!(issue instanceof EmailApiError && [401, 403, 404].includes(issue.status ?? 0))) timer = setTimeout(poll, 12_000)
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, emailId, revision])

  return { progress, error, refresh: () => setRevision(value => value + 1) }
}
