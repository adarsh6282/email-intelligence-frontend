export interface UploadResult {
  emailId: string;
  fileId: string;
  jobId: string;
  status: string;
  sha256: string;
}

export interface UploadResponse {
  success: boolean;
  message: string;
  data: UploadResult;
}

export interface AnswerRun {
  id: string;
  question: string;
  status: "PENDING" | "ANSWERED" | "INSUFFICIENT_EVIDENCE" | "FAILED";
  claims: {
    text: string;
    sources: {
      chunkId: string;
      pageNumbers: number[];
      emailSegmentId: string | null;
      visualExtractionId: string | null;
      needsReview: boolean;
    }[];
  }[] | null;
}
