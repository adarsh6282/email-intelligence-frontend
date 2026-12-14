import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios'
import type {
  AnswerHistoryItem, AnswerResponse, EmailDetails, EmailListItem, ProcessingProgress, SourceUnit, ThreadSegment, UploadResult,
} from '../types/email.types.ts'

export const isCancelled = axios.isCancel

export class EmailApiError extends Error {
  readonly status: number | undefined

  constructor(status: number | undefined, message: string) {
    super(message)
    this.status = status
  }
}

const safeErrors: Record<number, string> = {
  400: 'Check the request and try again.',
  401: 'Local workspace authorization failed. Restart the workspace with npm run dev.',
  403: 'Open the workspace at the local address shown by npm run dev.',
  404: 'This item is unavailable.',
  409: 'The request conflicts with the current processing state. Refresh and try again.',
  413: 'The file exceeds the backend upload limit.',
  415: 'The backend accepts .eml files only.',
  429: 'The backend is busy. Try again after the current request finishes.',
  503: 'A local backend dependency is unavailable. Check the backend and Ollama.',
  504: 'The request timed out. You can retry it.',
}

export function errorMessage(error: unknown) {
  return error instanceof EmailApiError ? error.message : 'Something went wrong. Please try again.'
}

interface Envelope<T> { success: boolean; data: T }
const segment = encodeURIComponent

export function createEmailApi(transport: AxiosInstance = axios.create({
  baseURL: '/api/emails', timeout: 30_000,
})) {
  async function request<T>(config: AxiosRequestConfig, failedAnswerFor?: string): Promise<T> {
    try {
      const response = await transport.request<T>({ ...config, headers: { 'X-Email-Workspace': '1' } })
      return response.data
    } catch (error) {
      if (axios.isCancel(error)) throw error
      if (!axios.isAxiosError(error)) throw new EmailApiError(undefined, 'Could not contact the local backend.')
      const status = error.response?.status
      const response = error.response?.data
      if (failedAnswerFor && status !== 401 && status !== 403 && response?.status === 'FAILED' &&
          response.emailId === failedAnswerFor && typeof response.question === 'string' &&
          Array.isArray(response.claims) && Array.isArray(response.citations)) return response as T
      throw new EmailApiError(status, status === undefined
        ? (error.code === 'ECONNABORTED' ? 'The request timed out. You can retry it.' : 'Could not contact the local backend. Check that it is running.')
        : safeErrors[status] ?? 'The backend could not complete the request. Please try again.')
    }
  }

  async function read<T>(url: string, signal?: AbortSignal, params?: object) {
    const result = await request<Envelope<T>>({ url, signal, params })
    if (result?.success !== true || result.data == null) throw new EmailApiError(undefined, 'The local backend did not return the requested data.')
    return result.data
  }

  return {
    listEmails: (offset = 0, signal?: AbortSignal) =>
      read<{ emails: EmailListItem[]; nextOffset: number | null; maxUploadBytes?: number; workspaceProfile?: 'existing' | 'e2e' }>('/', signal, { limit: 20, offset }),
    details: (emailId: string, signal?: AbortSignal) => read<EmailDetails>('/' + segment(emailId), signal),
    status: (emailId: string, signal?: AbortSignal) => read<ProcessingProgress>('/' + segment(emailId) + '/status', signal),
    async upload(file: File, onProgress: (percent: number | null) => void, signal?: AbortSignal) {
      const data = new FormData()
      data.append('file', file)
      return (await request<Envelope<UploadResult>>({
        method: 'POST', url: '/upload', data, signal, timeout: 180_000,
        onUploadProgress: ({ loaded, total }) => onProgress(total ? Math.min(100, Math.round(loaded / total * 100)) : null),
      })).data
    },
    ask: (emailId: string, question: string, signal?: AbortSignal) => request<AnswerResponse>({
      method: 'POST', url: '/' + segment(emailId) + '/ask', data: { question }, signal, timeout: 315_000,
    }, emailId),
    history: (emailId: string, offset = 0, signal?: AbortSignal) => request<{ answers: AnswerHistoryItem[]; nextOffset: number | null }>({
      url: '/' + segment(emailId) + '/answers', params: { limit: 12, offset }, signal,
    }),
    answer: (emailId: string, id: string, signal?: AbortSignal) => request<AnswerResponse>({
      url: '/' + segment(emailId) + '/answers/' + segment(id), signal,
    }),
    pdf: (emailId: string, attachmentId: string, signal?: AbortSignal) => request<Blob>({
      url: '/' + segment(emailId) + '/attachments/' + segment(attachmentId) + '/pdf',
      responseType: 'blob', signal, timeout: 120_000,
    }),
    source: (emailId: string, sourceId: string, signal?: AbortSignal) =>
      read<SourceUnit>('/' + segment(emailId) + '/sources/' + segment(sourceId), signal),
    thread: (emailId: string, segmentId: string, signal?: AbortSignal) =>
      read<ThreadSegment>('/' + segment(emailId) + '/thread-segments/' + segment(segmentId), signal),
  }
}

export type EmailApi = ReturnType<typeof createEmailApi>
