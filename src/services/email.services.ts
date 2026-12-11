import { api } from "./axios.services";
import type { UploadResponse } from "../types/email.types";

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
      onUploadProgress: (event:any) => {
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