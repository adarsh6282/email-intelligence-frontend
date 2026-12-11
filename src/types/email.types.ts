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