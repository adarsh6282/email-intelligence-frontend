import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage, type EmailApi } from '../services/email.services'
import type { AnswerHistoryItem } from '../types/email.types'
import { appendUnique } from '../utils/presentation'

export function useAnswerHistory(api: EmailApi, emailId: string) {
  const [entries, setEntries] = useState<AnswerHistoryItem[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  const load = useCallback(async (offset: number) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const result = await api.history(emailId, offset, controller.signal)
      if (controller.signal.aborted) return
      const rows = result.answers.filter(row => row.emailId === emailId)
      setEntries(current => offset === 0 ? rows : appendUnique(current, rows, row => row.answerId))
      setNext(result.nextOffset)
    } catch (issue) {
      if (!controller.signal.aborted) setError(errorMessage(issue))
    } finally {
      if (!controller.signal.aborted) { request.current = null; setLoading(false) }
    }
  }, [api, emailId])

  useEffect(() => () => request.current?.abort(), [])

  return { entries, loading, error, load, next }
}
