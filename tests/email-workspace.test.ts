import assert from 'node:assert/strict'
import test from 'node:test'
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { createEmailApi, EmailApiError, isCancelled } from '../src/services/email.services.ts'
import type { AnswerHistoryItem, AnswerResponse, Citation, Claim, ProcessingProgress } from '../src/types/email.types.ts'
import { answerLabels, appendUnique, canAsk, citationKind, failureMessage, formatFinancialValue, isTerminal, resolveCitation, validateEml } from '../src/utils/presentation.ts'

const emailId = 'email-id'
const now = '2026-12-13T12:00:00.000Z'
const envelope = <T>(data: T) => ({ success: true, data })

function mockApi(reply: (request: InternalAxiosRequestConfig) => { data: unknown; status?: number } | Promise<{ data: unknown; status?: number }>) {
  const transport = axios.create({
    adapter: async config => {
      assert.equal(config.headers.get('X-Email-Workspace'), '1')
      assert.equal(config.headers.has('Authorization'), false)
      const { data, status = 200 } = await reply(config)
      const response = { data, status, config, headers: {}, statusText: '' }
      if (status >= 400) throw new AxiosError('mock HTTP failure', 'ERR_BAD_RESPONSE', config, undefined, response)
      return response
    },
  })
  return createEmailApi(transport)
}

const claim: Claim = {
  text: 'A source-backed amount', claimType: 'NUMERIC', evidenceIds: ['E1'], rawValue: '(12.3400)', numericValue: '-12.3400',
  currency: 'GBP', scale: '1000000', financialYear: '2024-25', financialScope: 'DEPARTMENTAL_GROUP',
  approximate: true, restated: true, requirementId: 'req-1', needsReview: false, independentlyVerifiedCalculationInput: false,
}
const pdf: Citation = {
  citationId: 'E1', documentId: 'document-id', attachmentId: 'attachment-id', filename: 'Report.pdf', physicalPages: [9],
  chunkId: 'chunk-id', excerpt: 'Extracted evidence', sourceUnitIds: ['source-id'], numericOffsets: null, boundingBoxes: [],
  emailSegmentId: null, financialRecordId: 'record-id', visualExtractionId: null, reviewWarnings: [],
}
const thread: Citation = { ...pdf, citationId: 'E2', emailSegmentId: 'segment-id', physicalPages: [] }
const answer: AnswerResponse = {
  emailId, answerId: 'answer-id', question: 'What is the amount?', status: 'SUPPORTED', answer: 'A source-backed amount [E1]',
  claims: [claim], citations: [pdf], warnings: [], missingEvidence: [], calculationAllowed: false,
  timings: { retrievalMs: 3, generationMs: 0, verificationMs: 2, totalMs: 5 },
}
const progress: ProcessingProgress = {
  id: 'job-id', emailId, documentId: 'document-id', status: 'EMBEDDING', currentStage: 'EMBEDDING',
  completedStages: ['EMAIL_SCAN', 'MIME', 'STORAGE', 'EXTRACTION', 'NORMALIZATION', 'VALIDATION', 'CHUNKING'],
  totalPages: 9, extractedPages: 9, normalizedBatches: 2, generatedChunks: 14, indexedChunks: 6,
  validationStatus: 'REVIEW_REQUIRED', reviewIssueCount: 3, retrievalEligible: false, error: null, createdAt: now, updatedAt: now,
}

test('EML selection uses a case-insensitive extension and the backend byte limit', () => {
  const maxBytes = 2 * 1024 * 1024
  assert.equal(validateEml({ name: 'sample.EML', size: maxBytes - 1 }, maxBytes), null)
  assert.match(validateEml({ name: 'sample.eml.pdf', size: 9 }, maxBytes) ?? '', /extension/)
  assert.match(validateEml({ name: '.eml', size: 9 }, maxBytes) ?? '', /extension/)
  assert.match(validateEml({ name: 'sample.eml', size: 0 }, maxBytes) ?? '', /empty/)
  assert.match(validateEml({ name: 'sample.eml', size: maxBytes }, maxBytes) ?? '', /smaller than 2 MiB/)
})

test('upload uses the multipart file, reports transfer bytes, and opens the canonical duplicate ID', async () => {
  const file = new File(['Subject: Example'], 'sample.eml')
  const api = mockApi(config => {
    assert.equal(config.url, '/upload')
    assert.equal(config.method, 'post')
    assert.ok(config.data instanceof FormData)
    assert.equal((config.data.get('file') as File).name, 'sample.eml')
    config.onUploadProgress?.({ loaded: 50, bytes: 50, lengthComputable: false })
    config.onUploadProgress?.({ loaded: 75, total: 100, bytes: 25, lengthComputable: true })
    return { status: 202, data: envelope({ emailId, fileId: 'existing-file', jobId: 'job', status: 'READY', sha256: 'sha' }) }
  })
  const transfer: (number | null)[] = []
  const result = await api.upload(file, value => transfer.push(value))
  assert.deepEqual(transfer, [null, 75])
  assert.equal(result.emailId, emailId)
})

test('upload errors are safe and actionable', async () => {
  const api = mockApi(() => ({ status: 413, data: { message: '/private/path or credential' } }))
  await assert.rejects(api.upload(new File(['data'], 'sample.eml'), () => {}), error =>
    error instanceof EmailApiError && error.status === 413 && error.message === 'The file exceeds the backend upload limit.')
})

test('processing counts, validation, terminal states and READY eligibility use committed status', async () => {
  const api = mockApi(config => {
    assert.equal(config.url, '/email-id/status')
    return { data: envelope(progress) }
  })
  assert.deepEqual(await api.status(emailId), progress)
  assert.equal(canAsk(progress), false)
  assert.equal(canAsk({ ...progress, retrievalEligible: true }), false)
  assert.equal(canAsk({ ...progress, status: 'READY' }), false)
  assert.equal(canAsk({ ...progress, status: 'READY', retrievalEligible: true }), true)
  for (const state of ['READY', 'FAILED', 'INFECTED', 'SCAN_FAILED']) assert.equal(isTerminal(state), true)
  for (const state of ['SCANNED_CLEAN', 'STORED', 'INDEXING']) assert.equal(isTerminal(state), false)
})

const states: AnswerResponse[] = [
  answer,
  { ...answer, status: 'PARTIAL', missingEvidence: ['2023-24 is unresolved'] },
  { ...answer, status: 'REVIEW_REQUIRED', warnings: ['The source row requires review'] },
  { ...answer, status: 'INSUFFICIENT_EVIDENCE', answer: 'The requested subject is unsupported', claims: [], citations: [] },
]
for (const expected of states) test(`ask preserves ${expected.status} and its verified evidence payload`, async () => {
  const api = mockApi(config => {
    assert.equal(config.url, '/email-id/ask')
    assert.equal(config.method, 'post')
    assert.deepEqual(JSON.parse(config.data), { question: expected.question })
    return { data: expected }
  })
  assert.deepEqual(await api.ask(emailId, expected.question), expected)
  assert.ok(answerLabels[expected.status].title)
})

test('non-2xx technical answers preserve status, and asks can be cancelled', async () => {
  const failed: AnswerResponse = { ...answer, status: 'FAILED', failureCode: 'BUSY', claims: [], citations: [] }
  const api = mockApi(() => ({ status: 429, data: failed }))
  assert.equal((await api.ask(emailId, failed.question)).status, 'FAILED')
  assert.match(failureMessage(failed.failureCode), /busy/)
  await assert.rejects(api.ask('other-email', failed.question), (error: unknown) => error instanceof EmailApiError && error.status === 429)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(api.ask(emailId, answer.question, controller.signal), isCancelled)
})

test('citation selection prioritizes an email segment over residual PDF metadata', async () => {
  const cited = { ...answer, citations: [pdf, thread] }
  assert.equal(resolveCitation(cited, 'E1'), pdf)
  assert.equal(resolveCitation(cited, 'E2'), thread)
  assert.equal(resolveCitation(cited, 'E3'), undefined)
  assert.equal(citationKind(pdf), 'pdf')
  assert.equal(citationKind(thread), 'email')
  const api = mockApi(config => {
    if (config.url === '/email-id/thread-segments/segment-id') return { data: envelope({ id: 'segment-id', rawText: 'Thread evidence' }) }
    if (config.url === '/email-id/sources/source-id') return { data: envelope({ id: 'source-id', rawText: 'Extracted evidence' }) }
    assert.equal(config.url, '/email-id/attachments/attachment-id/pdf')
    assert.equal(config.responseType, 'blob')
    return { data: new Blob(['%PDF-'], { type: 'application/pdf' }) }
  })
  assert.equal((await api.thread(emailId, thread.emailSegmentId!)).rawText, 'Thread evidence')
  assert.equal((await api.source(emailId, pdf.sourceUnitIds[0])).rawText, 'Extracted evidence')
  assert.equal((await api.pdf(emailId, pdf.attachmentId)).type, 'application/pdf')
})

test('financial formatting retains exact signed decimal digits, magnitude and non-scalar units', () => {
  assert.equal(formatFinancialValue(claim), 'approximately -£12.3400 million')
  assert.equal(formatFinancialValue({ ...claim, approximate: false, numericValue: '900719925474099300000.0001', scale: '1' }), '£900,719,925,474,099,300,000.0001')
  assert.equal(formatFinancialValue({ ...claim, currency: undefined, rawValue: '2:1', numericValue: undefined }), '2:1')
  assert.equal(formatFinancialValue({ ...claim, currency: undefined, rawValue: '-1.25%', numericValue: '-1.25' }), '-1.25%')
  assert.equal(formatFinancialValue({ ...claim, rawValue: '(1–3)', numericValue: undefined }), '(1–3)')
  assert.equal(formatFinancialValue({ ...claim, scale: 'unrecognized' }), claim.rawValue)
})

test('answer history paginates and reopens by email and answer ID', async () => {
  const item: AnswerHistoryItem = { ...answer, answerId: 'answer-id', createdAt: now }
  const other: AnswerHistoryItem = { ...item, answerId: 'other-answer' }
  const api = mockApi(config => {
    if (config.url === '/email-id/answers/answer-id') return { data: answer }
    assert.equal(config.url, '/email-id/answers')
    assert.equal(config.params.limit, 12)
    return { data: config.params.offset ? { answers: [item, other], nextOffset: null } : { answers: [item], nextOffset: 12 } }
  })
  const first = await api.history(emailId)
  const second = await api.history(emailId, first.nextOffset!)
  assert.equal(second.nextOffset, null)
  assert.deepEqual(appendUnique(first.answers, second.answers, entry => entry.answerId), [item, other])
  assert.deepEqual(await api.answer(emailId, item.answerId), answer)
})

test('protected requests surface authorization errors and keep raw failures private', async () => {
  for (const status of [401, 403]) {
    const api = mockApi(() => ({ status, data: { message: 'private authorization failure' } }))
    await assert.rejects(api.listEmails(), error => error instanceof EmailApiError && error.status === status && !error.message.includes('private'))
  }
  const api = mockApi(config => {
    assert.equal(config.url, '/')
    assert.deepEqual(config.params, { limit: 20, offset: 20 })
    return { data: envelope({ emails: [], nextOffset: null, maxUploadBytes: 10_485_760 }) }
  })
  assert.equal((await api.listEmails(20)).maxUploadBytes, 10_485_760)
})
