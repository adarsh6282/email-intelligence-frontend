import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { getAnswer, getEmailStatus, submitAnswer } from "../services/email.services";
import type { AnswerRun, UploadResult } from "../types/email.types";

const stopped = ["READY", "FAILED", "INFECTED", "SCAN_FAILED"];
const statusMessages: Record<string, string> = {
  STORED: "Preparing evidence",
  SCANNED_CLEAN: "Scanning passed. Confirm that archival storage is enabled to continue.",
  READY: "Evidence is ready",
  INFECTED: "The scanner rejected this upload.",
  SCAN_FAILED: "Scanning could not verify the upload.",
  FAILED: "Email processing failed. Ask the operator to check the worker logs.",
};

export default function EmailAnswers({ upload }: { upload: UploadResult }) {
  const { emailId } = upload;
  const [status, setStatus] = useState(upload.status);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AnswerRun | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [answerError, setAnswerError] = useState("");

  // SCANNED_CLEAN can be a brief transition while the worker begins archival.
  useEffect(() => {
    if (stopped.includes(status)) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await getEmailStatus(emailId, controller.signal);
        setStatus(next);
        setStatusError("");
        if (next !== status) return;
      } catch {
        if (controller.signal.aborted) return;
        setStatusError("Could not refresh email status. Retrying.");
      }
      timer = window.setTimeout(poll, 1500);
    }
    timer = window.setTimeout(poll, 1500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [emailId, status]);

  const pendingId = answer?.status === "PENDING" ? answer.id : undefined;
  useEffect(() => {
    if (!pendingId) return;
    const controller = new AbortController();
    let timer: number;
    async function poll(answerId: string) {
      try {
        const result = await getAnswer(emailId, answerId, controller.signal);
        setAnswer(result);
        setAnswerError("");
        if (result.status !== "PENDING") return;
      } catch {
        if (controller.signal.aborted) return;
        setAnswerError("Could not refresh the answer. Retrying.");
      }
      timer = window.setTimeout(() => void poll(answerId), 1500);
    }
    timer = window.setTimeout(() => void poll(pendingId), 1500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [emailId, pendingId]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || submitting || pendingId) return;
    setSubmitting(true);
    setAnswerError("");
    try {
      setAnswer(await submitAnswer(emailId, question.trim()));
    } catch (error) {
      setAnswerError(axios.isAxiosError(error) ? error.response?.data?.message || "Question submission failed." : "Question submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mt-6 border rounded-lg p-4">
      <p role="status">{statusError || statusMessages[status] || `Processing email (${status.toLowerCase().replaceAll("_", " ")})`}</p>
      {status === "READY" && (
        <form onSubmit={ask} className="mt-4">
          <label htmlFor="evidence-question" className="block font-medium">Question about this email</label>
          <textarea id="evidence-question" className="w-full mt-2 p-2 border rounded" value={question}
            onChange={event => setQuestion(event.target.value)} required maxLength={2000} />
          <button className="mt-2 bg-black text-white py-2 px-4 rounded disabled:opacity-50" disabled={submitting || Boolean(pendingId) || !question.trim()}>
            {submitting ? "Submitting…" : "Ask question"}
          </button>
        </form>
      )}
      {answerError && <p role="alert" className="mt-3">{answerError}</p>}
      {answer && (
        <div className="mt-4" aria-live="polite">
          <h2 className="font-semibold">{answer.question}</h2>
          {answer.status === "PENDING" && <p>Preparing your answer…</p>}
          {answer.status === "FAILED" && <p>Answer generation failed.</p>}
          {answer.status === "INSUFFICIENT_EVIDENCE" && <p>The available evidence does not answer this question.</p>}
          {answer.claims?.map((claim, index) => (
            <div key={index} className="mt-3">
              <p>{claim.text}</p>
              <ul className="list-disc pl-5 text-sm">
                {claim.sources.map(source => (
                  <li key={source.chunkId}>
                    {source.emailSegmentId ? `Email segment ${source.emailSegmentId}` :
                      source.pageNumbers.length ? `PDF page ${source.pageNumbers.join(", ")}` : `Source ${source.chunkId}`}
                    {source.visualExtractionId && ` · visual extraction ${source.visualExtractionId}`}
                    {source.needsReview && " · flagged for review"}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
