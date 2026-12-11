import { useState } from "react";
import axios from "axios";
import { uploadEmail } from "../services/email.services";
import type { UploadResult } from "../types/email.types";

const EmailUpload = () => {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);

  const handleFileChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFile = event.target.files?.[0];

    setError("");
    setResult(null);
    setFile(null);
    setProgress(0);

    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith(".eml")) {
      setError("Only EML files are allowed");
      return;
    }

    if (selectedFile.size === 0) {
      setError("File is empty");
      return;
    }

    if (selectedFile.size > 100 * 1024 * 1024) {
      setError("File must be smaller than 100 MB");
      return;
    }

    setFile(selectedFile);
  };

  const handleUpload = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!file || loading) return;

    try {
      setLoading(true);
      setError("");
      setResult(null);
      setProgress(0);

      const response = await uploadEmail(file, setProgress);

      setResult(response.data);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message || "Upload failed"
        );
      } else {
        setError("Something went wrong");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto mt-20 p-8 border rounded-xl">
      <h1 className="text-2xl font-bold">
        Email Intelligence
      </h1>

      <p className="text-gray-500 mt-2">
        Upload an EML file for document analysis.
      </p>

      <form onSubmit={handleUpload}>
        <label className="block border-2 border-dashed rounded-lg p-10 mt-6 text-center cursor-pointer">
          <input
            type="file"
            accept=".eml"
            onChange={handleFileChange}
            disabled={loading}
            className="hidden"
          />

          {file ? file.name : "Click to select an EML file"}
        </label>

        {file && (
          <p className="text-sm mt-3">
            Size: {(file.size / 1024 / 1024).toFixed(2)} MB
          </p>
        )}

        {loading && (
          <div className="mt-4">
            <progress
              value={progress}
              max={100}
              className="w-full"
            />

            <p>{progress}% uploaded</p>

            {progress === 100 && (
              <p>Waiting for server confirmation...</p>
            )}
          </div>
        )}

        {error && (
          <p className="text-red-500 mt-3">{error}</p>
        )}

        <button
          type="submit"
          disabled={!file || loading}
          className="w-full bg-black text-white p-3 rounded-lg mt-5 disabled:opacity-50"
        >
          {loading ? "Uploading..." : "Submit Email"}
        </button>
      </form>

      {result && (
        <div className="mt-6 border rounded-lg p-4">
          <h2 className="font-semibold">
            Upload successful
          </h2>

          <p>Status: {result.status}</p>
          <p className="break-all">
            Email ID: {result.emailId}
          </p>
          <p className="break-all">
            Job ID: {result.jobId}
          </p>
        </div>
      )}
    </div>
  );
};

export default EmailUpload;