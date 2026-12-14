import type { AnswerResponse, AnswerStatus, Citation, Claim, ProcessingProgress } from '../types/email.types.ts'

export const defaultMaxUploadBytes = 100 * 1024 * 1024
export const maxQuestionLength = 512

export function validateEml(file: Pick<File, 'name' | 'size'>, limit: number) {
  if (!/^.+\.eml$/is.test(file.name) || /[/\\]/.test(file.name)) return 'Choose a file with the .eml extension.'
  if (!file.size) return 'The selected file is empty.'
  if (file.size >= limit) return `Choose a file smaller than ${formatUploadLimit(limit)}.`
  return null
}

export function formatUploadLimit(limit: number) {
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(limit / 1024 ** 2)} MiB`
}

export const stageLabels: Record<string, string> = {
  RECEIVED: 'Received', QUARANTINED: 'Quarantined', QUEUED: 'Queued', SCANNING: 'Malware scanning',
  SCAN_FAILED: 'Scan failed', INFECTED: 'Blocked by malware scan', SCANNED_CLEAN: 'Scan passed',
  UPLOADING_TO_S3: 'File storage', STORED: 'Stored', EXTRACTING: 'PDF extraction', CLEANING: 'Normalization',
  VALIDATING: 'Validation', CHUNKING: 'Chunking', EMBEDDING: 'Embedding', INDEXING: 'Indexing',
  READY: 'Ready', FAILED: 'Failed',
}

export function stageLabel(status?: string) {
  return (status && stageLabels[status]) || 'Awaiting status'
}

export function isTerminal(status: string) {
  return ['READY', 'FAILED', 'SCAN_FAILED', 'INFECTED'].includes(status)
}

export function canAsk(progress: ProcessingProgress | null) {
  return progress?.status === 'READY' && progress.retrievalEligible === true
}

export function formatDate(value?: string | null, includeTime = false) {
  if (!value) return 'Unavailable'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Unavailable'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...(includeTime ? { timeStyle: 'short' } : {}) }).format(date)
}

export const answerLabels: Record<AnswerStatus, { title: string; tone: string; detail: string }> = {
  SUPPORTED: { title: 'Supported', tone: 'green', detail: 'The answer is supported by the cited evidence.' },
  REVIEW_REQUIRED: { title: 'Review required', tone: 'amber', detail: 'Review the source and extraction warnings before relying on this answer.' },
  PARTIAL: { title: 'Partial answer', tone: 'amber', detail: 'The sources support part of this question.' },
  INSUFFICIENT_EVIDENCE: { title: 'Insufficient evidence', tone: 'neutral', detail: 'The available sources do not establish an answer to this question.' },
  FAILED: { title: 'Request failed', tone: 'red', detail: 'The local backend could not complete this answer. You can retry the question.' },
}

export function failureMessage(code: AnswerResponse['failureCode']) {
  if (code === 'BUSY') return 'The answer service is busy. Try again shortly.'
  if (code === 'TIMEOUT') return 'The answer request timed out. You can retry it.'
  if (code === 'CANCELLED') return 'The answer request was cancelled.'
  if (code === 'MODEL_UNAVAILABLE') return 'The local answer model is unavailable. Check Ollama and retry.'
  return answerLabels.FAILED.detail
}

const currencySymbols: Record<string, string> = { GBP: '£', USD: '$', EUR: '€', JPY: '¥' }
const scaleLabels: Record<string, string> = { '1000': 'thousand', '1000000': 'million', '1000000000': 'billion', '1000000000000': 'trillion' }

export function formatFinancialValue(claim: Claim) {
  const raw = claim.rawValue
  const numeric = claim.numericValue
  if (claim.claimType !== 'NUMERIC' || !numeric || !claim.currency || !/^[+-]?\d+(?:\.\d+)?$/.test(numeric)) return raw
  const scale = claim.scale && scaleLabels[claim.scale]
  if (claim.scale && claim.scale !== '1' && !scale) return raw
  const sign = /^[+-]/.test(numeric) ? numeric[0] : ''
  const [integer, decimal] = numeric.slice(sign.length).split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const display = `${sign}${currencySymbols[claim.currency] ?? claim.currency + ' '}${grouped}${decimal === undefined ? '' : '.' + decimal}`
  return [claim.approximate && 'approximately', display, scale].filter(Boolean).join(' ')
}

export function resolveCitation(answer: AnswerResponse, id: string) {
  return answer.citations.find(citation => citation.citationId === id)
}

export function citationKind(citation: Citation) {
  return citation.emailSegmentId ? 'email' : 'pdf'
}

export function appendUnique<T>(current: T[], added: T[], key: (item: T) => string) {
  return [...current, ...added.filter(item => !current.some(existing => key(existing) === key(item)))]
}
