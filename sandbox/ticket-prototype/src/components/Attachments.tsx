import { useCallback, useEffect, useState } from "react";
import type { Ticket, TicketAttachment } from "../types/ticket";
import {
  deleteAttachment,
  downloadAttachment,
  getTicketWithReplies,
  uploadAttachment,
} from "../services/api";
import { ACCEPT, checkFile, formatSize } from "../utils/attachments";
import ConfirmModal from "./ConfirmModal";
import FilePreview from "./FilePreview";
import { useAppSelector } from "../store/hooks";
import { selectCurrentUser } from "../store/authSlice";

type Props = {
  ticket: Ticket;
};

// The files on a ticket + a button to add more.
//   GET  /tickets/:ticketNumber              -> loads the list
//   POST /tickets/:ticketNumber/attachments  -> uploads one file
//   GET  /attachments/:id                    -> views (preview) or downloads one file
//   DELETE /attachments/:id                  -> deletes one file
function Attachments({ ticket }: Props) {
  const [items, setItems] = useState<TicketAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // The file open in the preview popup (null = closed)
  const [previewing, setPreviewing] = useState<TicketAttachment | null>(null);
  const closePreview = useCallback(() => setPreviewing(null), []);

  // The file waiting for "Are you sure?" (null = popup closed)
  const [toDelete, setToDelete] = useState<TicketAttachment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Same rule as the backend: Admin, or the person who uploaded the file
  const currentUser = useAppSelector(selectCurrentUser);
  const canDelete = (item: TicketAttachment) =>
    currentUser?.role === "Admin" || item.uploadedById === currentUser?.id;

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteAttachment(toDelete.id);
      setItems((previous) => previous.filter((item) => item.id !== toDelete.id));
      setToDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the file.");
    } finally {
      setDeleting(false);
    }
  };

  const cancelDelete = () => {
    setToDelete(null);
    setDeleteError("");
  };

  // Load the list when the ticket opens
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getTicketWithReplies(ticket.ticketNumber)
      .then(({ attachments }) => {
        if (!cancelled) setItems(attachments);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the files.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ticket.ticketNumber]);

  // Upload the picked files one by one
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // so the same file can be picked again
    setError(null);

    for (const file of picked) {
      const problem = checkFile(file);
      if (problem) {
        setError(problem);
        return;
      }
    }

    setUploading(true);
    for (const file of picked) {
      try {
        const saved = await uploadAttachment(ticket.ticketNumber, file);
        setItems((previous) => [...previous, saved]);
      } catch (err) {
        setError(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`);
      }
    }
    setUploading(false);
  };

  const onDownload = (item: TicketAttachment) => {
    setError(null);
    downloadAttachment(item.id, item.originalName).catch((err) =>
      setError(err instanceof Error ? err.message : "Download failed."),
    );
  };

  return (
    <div className="card">
      <h3 className="card-title">
        Attachments {items.length > 0 && <span className="text-muted">({items.length})</span>}
      </h3>

      {loading ? (
        <p className="text-muted">Loading files…</p>
      ) : items.length === 0 ? (
        <p className="text-muted">No files yet.</p>
      ) : (
        <ul className="file-list">
          {items.map((item) => (
            <li key={item.id}>
              {/* Clicking the name also opens the preview */}
              <button
                type="button"
                className="file-name file-name-link"
                title={`View ${item.originalName}`}
                onClick={() => setPreviewing(item)}
              >
                {item.originalName}
              </button>
              <span className="text-muted">
                {formatSize(item.size)} · {item.uploadedBy}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewing(item)}>
                View
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDownload(item)}>
                Download
              </button>
              {canDelete(item) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-danger-text"
                  aria-label={`Delete ${item.originalName}`}
                  onClick={() => setToDelete(item)}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      )}

      <div className="file-actions">
        <label className={`btn btn-ghost btn-sm${uploading ? " is-disabled" : ""}`}>
          {uploading ? "Uploading…" : "+ Add file"}
          <input
            type="file"
            multiple
            accept={ACCEPT}
            onChange={onPick}
            disabled={uploading}
            hidden
          />
        </label>
        <span className="text-muted">JPG, PNG, PDF or MP4 · max 10 MB each</span>
      </div>

      <FilePreview file={previewing} onClose={closePreview} onDownload={onDownload} />

      <ConfirmModal
        open={toDelete !== null}
        title="Delete file?"
        message={`"${toDelete?.originalName ?? ""}" will be removed from this ticket. This cannot be undone.`}
        confirmLabel="Delete"
        loading={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}

export default Attachments;
