import { api } from "./axios.services";
import type { AnswerRun, UploadResponse } from "../types/email.types";

export const uploadEmail = async (
  file: File,
  onProgress: (progress: number) => void
): Promise<UploadResponse> => {
  const formData = new FormData();

  formData.append("file", file);

  const response = await api.post<UploadResponse>(
    "/emails/upload",
    formData,
    {
      onUploadProgress: (event) => {
        if (event.total) {
          onProgress(
            Math.round((event.loaded / event.total) * 100)
          );
        }
      },
    }
  );

  return response.data;
};

export async function getEmailStatus(id: string, signal: AbortSignal) {
  const response = await api.get<{ data: { status: string } }>(`/emails/${id}/status`, { signal });
  return response.data.data.status;
}

export async function submitAnswer(id: string, question: string) {
  const response = await api.post<{ data: AnswerRun }>(`/emails/${id}/answers`, { question });
  return response.data.data;
}

export async function getAnswer(id: string, answerId: string, signal: AbortSignal) {
  const response = await api.get<{ data: AnswerRun }>(`/emails/${id}/answers/${answerId}`, { signal });
  return response.data.data;
}
