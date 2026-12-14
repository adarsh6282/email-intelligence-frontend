export interface EmailListItem {
  id: string
  originalFilename: string | null
  subject: string | null
  sender: string | null
  sentAt: string | null
  createdAt: string
  job: { status: string } | null
}

export interface EmailDetails extends EmailListItem {
  recipients: string | null
  bodyText: string | null
  attachments: {
    id: string
    filename: string | null
    mediaType: string | null
    document: { id: string; totalPages: number; filename: string | null; sourceSha256: string } | null
  }[]
}

export interface ProcessingProgress {
  id: string
  emailId: string
  status: string
  currentStage: string
  completedStages: string[]
  documentId: string | null
  totalPages: number
  extractedPages: number
  normalizedBatches: number
  generatedChunks: number
  indexedChunks: number
  reviewIssueCount: number | null
  validationStatus: 'BLOCKED' | 'REVIEW_REQUIRED' | 'CHECKS_PASSED' | null
  retrievalEligible: boolean
  error: { code: string; message: string } | null
  createdAt: string
  updatedAt: string
}

export interface UploadResult {
  emailId: string
  fileId: string
  jobId: string
  status: string
  sha256: string
}

export type AnswerStatus = 'SUPPORTED' | 'REVIEW_REQUIRED' | 'PARTIAL' | 'INSUFFICIENT_EVIDENCE' | 'FAILED'
export interface Claim {
  text: string
  evidenceIds: string[]
  claimType: 'NUMERIC' | 'NARRATIVE' | 'EMAIL' | 'CALCULATION'
  rawValue?: string
  numericValue?: string
  currency?: string
  scale?: string
  financialYear?: string
  financialScope?: string
  restated?: boolean
  approximate?: boolean
  requirementId: string
  needsReview: boolean
  independentlyVerifiedCalculationInput: false
}

export interface Citation {
  citationId: string
  chunkId: string | null
  documentId: string
  attachmentId: string
  filename: string | null
  physicalPages: number[]
  sourceUnitIds: string[]
  excerpt: string
  numericOffsets: { sourceUnitId: string | null; start: number; end: number; offsetIn: 'SOURCE_UNIT_RAW_TEXT' | 'CHUNK_CONTENT' } | null
  boundingBoxes: { sourceUnitId: string; physicalPage: number; left: number; top: number; right: number; bottom: number; origin: 'TOPLEFT' | 'BOTTOMLEFT' }[]
  emailSegmentId: string | null
  financialRecordId: string | null
  visualExtractionId: string | null
  reviewWarnings: string[]
}

export interface AnswerResponse {
  answerId?: string
  emailId: string
  question: string
  status: AnswerStatus
  answer: string
  claims: Claim[]
  citations: Citation[]
  missingEvidence: string[]
  warnings: string[]
  calculationAllowed: false
  failureCode?: 'BUSY' | 'TIMEOUT' | 'CANCELLED' | 'RETRIEVAL_FAILED' | 'MODEL_UNAVAILABLE' | 'MODEL_OUTPUT_INVALID' | 'CONTEXT_BUDGET' | 'PERSISTENCE_FAILED'
  timings: { retrievalMs: number; generationMs: number; verificationMs: number; totalMs: number }
}

export interface AnswerHistoryItem extends AnswerResponse {
  answerId: string
  createdAt: string
}

export interface SourceUnit {
  id: string
  type: string
  label: string
  rawText: string | null
  pageNumbers: number[]
  provenanceJson: string
  rowStart: number | null
  rowEnd: number | null
  columnStart: number | null
  columnEnd: number | null
  needsReview: boolean
  reviewReasons: string[]
  batch: { documentId: string; document: { attachmentId: string } }
}

export interface ThreadSegment {
  id: string
  type: 'CURRENT_MESSAGE' | 'QUOTED_MESSAGE' | 'UNATTRIBUTED'
  rawText: string
  sender: string | null
  subject: string | null
  sentAt: string | null
  sourceStart: number
  sourceEnd: number
  sourceSha256: string
  needsReview: boolean
  reviewReasons: string[]
}
