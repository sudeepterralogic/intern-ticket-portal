import { useEffect, useState } from "react";
import type { TicketAttachment } from "../types/ticket";
import { getAttachmentBlob } from "../services/api";
import { formatSize } from "../utils/attachments";

type Props = {
  // The file to show (null = popup closed)
  file: TicketAttachment | null;
  onClose: () => void;
  onDownload: (file: TicketAttachment) => void;
};

// A big popup that shows a file inside the page:
//   image (jpg/png) -> picture,  pdf -> PDF viewer,  mp4 -> video player.
// The file is fetched with the login token (GET /attachments/:id), turned into
// a temporary "blob:" link, and that link is shown in <img>/<iframe>/<video>.
function FilePreview({ file, onClose, onDownload }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the file when the popup opens; free the memory when it closes
  useEffect(() => {
    if (!file) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);
    setLoading(true);

    getAttachmentBlob(file.id, file.mimeType)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open the file.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Esc closes the popup
  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [file, onClose]);

  if (!file) return null;

  const type = file.mimeType;

  return (
    // Clicking the dark area outside the box also closes it
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of ${file.originalName}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="preview-header">
          <div className="preview-title">
            <strong>{file.originalName}</strong>
            <span className="text-muted">
              {formatSize(file.size)} · {file.uploadedBy}
            </span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDownload(file)}>
            Download
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close preview">
            ✕
          </button>
        </div>

        <div className="preview-body">
          {loading && <p className="text-muted">Opening file…</p>}
          {error && <p className="alert alert-error">{error}</p>}

          {url && type.startsWith("image/") && <img src={url} alt={file.originalName} />}
          {url && type === "application/pdf" && <iframe src={url} title={file.originalName} />}
          {url && type.startsWith("video/") && <video src={url} controls autoPlay />}
          {url &&
            !type.startsWith("image/") &&
            type !== "application/pdf" &&
            !type.startsWith("video/") && (
              <p className="text-muted">This file can't be previewed. Please download it.</p>
            )}
        </div>
      </div>
    </div>
  );
}

export default FilePreview;
