// Upload a new document version (designers). A drop zone that is also a normal,
// keyboard-accessible file input. The server re-checks role, organisation,
// file type, content and size; these client checks only give faster feedback.
import { useId, useRef, useState } from 'react';
import { uploadDocument } from '../services/documentService.js';
import { useToast } from '../context/useToast.js';
import { formatFileSize, formatVersion } from '../utils/format.js';
import Button from './ui/Button.jsx';
import Icon from './ui/Icon.jsx';

const ALLOWED = ['.txt', '.pdf'];

function problemWith(file) {
  if (!file) return 'Choose a TXT or PDF file first.';
  if (!ALLOWED.some((ext) => file.name.toLowerCase().endsWith(ext))) return 'Only .txt and .pdf files are supported.';
  if (file.size === 0) return 'This file is empty.';
  return null;
}

export default function DocumentUpload({ projectId, onUploaded }) {
  const toast = useToast();
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'uploading' | 'processing'
  const [error, setError] = useState('');

  const busy = phase !== 'idle';

  function choose(next) {
    setFile(next ?? null);
    setError(next ? problemWith(next) ?? '' : '');
  }

  async function submit(event) {
    event.preventDefault();
    const problem = problemWith(file);
    if (problem) {
      setError(problem);
      return;
    }
    setPhase('uploading');
    setProgress(0);
    setError('');
    try {
      const doc = await uploadDocument(projectId, file, (pct) => {
        setProgress(pct);
        if (pct >= 100) setPhase('processing');
      });
      toast.success(`Uploaded as ${formatVersion(doc.version)}`, doc.fileName);
      choose(null);
      if (inputRef.current) inputRef.current.value = '';
      onUploaded?.(doc);
    } catch (err) {
      setError(err.details?.[0]?.message || err.message);
    } finally {
      setPhase('idle');
    }
  }

  return (
    <form className="panel" onSubmit={submit} aria-labelledby={`${inputId}-title`}>
      <div className="panel__header">
        <div>
          <h2 id={`${inputId}-title`} className="panel__title">
            Upload new version
          </h2>
          <p className="panel__subtitle">TXT or text-based PDF</p>
        </div>
      </div>
      <div className="panel__body stack">
        <label
          htmlFor={inputId}
          className={`dropzone${dragging ? ' dropzone--active' : ''}${busy ? ' dropzone--disabled' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!busy) choose(e.dataTransfer.files?.[0]);
          }}
        >
          <span className="dropzone__icon">
            <Icon name="upload" />
          </span>
          {file ? (
            <span className="dropzone__file">
              <span className="text-strong text-wrap">{file.name}</span>
              <span className="text-xs text-muted">{formatFileSize(file.size)} · click to choose another file</span>
            </span>
          ) : (
            <span className="dropzone__text">
              <span className="text-strong">Choose a file</span> or drag it here
              <span className="text-xs text-muted">Scanned (image-only) PDFs can't be read</span>
            </span>
          )}
          <input
            ref={inputRef}
            id={inputId}
            className="sr-only"
            type="file"
            accept=".txt,.pdf,text/plain,application/pdf"
            disabled={busy}
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? 'true' : undefined}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>

        {phase === 'uploading' && (
          <div className="progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span className="progress__fill" style={{ width: `${progress}%` }} />
          </div>
        )}

        {error && (
          <p id={errorId} className="field__error" role="alert">
            <Icon name="alert" />
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          icon="upload"
          block
          loading={busy}
          loadingText={phase === 'processing' ? 'Extracting text…' : `Uploading… ${progress}%`}
          disabled={!file || Boolean(error)}
        >
          Upload version
        </Button>
      </div>
    </form>
  );
}
