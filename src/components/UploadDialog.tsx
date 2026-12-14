import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage, isCancelled, type EmailApi } from '../services/email.services'
import type { UploadResult } from '../types/email.types'
import { formatUploadLimit, validateEml } from '../utils/presentation'

export function UploadDialog({ api, maxBytes, onClose, onUploaded }: {
  api: EmailApi; maxBytes: number; onClose: () => void; onUploaded: (result: UploadResult) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { request.current?.abort(); element?.close() }
  }, [])

  function choose(files: FileList | null) {
    if (!files?.length || request.current) return
    const issue = files.length === 1 ? validateEml(files[0], maxBytes) : 'Choose one .eml file at a time.'
    setFile(issue ? null : files[0])
    setError(issue ?? '')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (request.current || !file) return
    const issue = validateEml(file, maxBytes)
    if (issue) { setError(issue); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setProgress(null)
    try {
      const result = await api.upload(file, percent => {
        if (!controller.signal.aborted) setProgress(percent)
      }, controller.signal)
      if (!controller.signal.aborted) onUploaded(result)
    } catch (failure) {
      if (!controller.signal.aborted && !isCancelled(failure)) setError(errorMessage(failure))
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <dialog className="upload-dialog" ref={dialog} aria-labelledby="upload-title" onCancel={event => { event.preventDefault(); onClose() }}>
    <form onSubmit={submit}>
      <div className="section-heading"><h2 id="upload-title">Upload an email</h2><button className="button icon-button" type="button" aria-label="Close upload" onClick={onClose}>×</button></div>
      <div className={`drop-zone ${dragging ? 'dragging' : ''}`}
        onDragEnter={event => { event.preventDefault(); dragDepth.current++; if (!busy) setDragging(true) }}
        onDragOver={event => event.preventDefault()}
        onDragLeave={() => { if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false) } }}
        onDrop={event => { event.preventDefault(); dragDepth.current = 0; setDragging(false); choose(event.dataTransfer.files) }}>
        <span className="drop-icon" aria-hidden="true">↑</span>
        <label className="file-label">Choose an .eml file
          <input type="file" accept=".eml,message/rfc822" disabled={busy} onChange={event => { choose(event.currentTarget.files); event.currentTarget.value = '' }} />
        </label>
        <span className="muted">or drag it here. Limit {formatUploadLimit(maxBytes)}.</span>
      </div>
      {file && <p className="selected-file">{file.name}</p>}
      {busy && <div className="upload-progress" role="status">
        <span>{progress === 100 ? 'Transfer complete. Waiting for the backend…' : progress === null ? 'Uploading…' : `Uploading · ${progress}%`}</span>
        <progress aria-label="File transfer progress" max={100} value={progress ?? undefined} />
      </div>}
      {error && <p role="alert" className="notice error">{error}</p>}
      <div className="dialog-actions"><button className="button secondary" type="button" onClick={onClose}>Cancel</button><button className="button primary" disabled={!file || busy} type="submit">Upload email</button></div>
    </form>
  </dialog>
}
