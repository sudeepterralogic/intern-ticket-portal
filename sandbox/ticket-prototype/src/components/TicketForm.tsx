
import { useEffect, useState } from "react";
import type { Category, CreateTicketInput, TicketPriority } from "../types/ticket";
import { getCategories } from "../services/api";
import { ACCEPT, checkFile, formatSize } from "../utils/attachments";

type Props = {
  // Creates the ticket, then uploads the files.
  // Returns an error message, or null if the ticket was created.
  onAddTicket: (ticket: CreateTicketInput, files: File[]) => Promise<string | null>;
};

const PRIORITIES: TicketPriority[] = ["Low", "Medium", "High"];

function TicketForm({ onAddTicket }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("Medium");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Files the user picked. They stay in the browser until "Create ticket":
  // the upload needs the ticket number, which only exists after creating it.
  const [files, setFiles] = useState<File[]>([]);

  const addFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // so the same file can be picked again later

    for (const file of picked) {
      const problem = checkFile(file);
      if (problem) {
        setError(problem);
        return;
      }
    }

    setError("");
    setFiles((previous) => [...previous, ...picked]);
  };

  const removeFile = (index: number) =>
    setFiles((previous) => previous.filter((_, i) => i !== index));

  // Load the categories for the dropdown from GET /api/categories
  useEffect(() => {
    getCategories()
      .then((list) => {
        setCategories(list);
        if (list.length > 0) setCategoryId(list[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load categories"));
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (!title.trim() || !description.trim()) {
      return;
    }

    if (categoryId === "") {
      setError("Please choose a category.");
      return;
    }

    setSubmitting(true);
    const errorMessage = await onAddTicket(
      {
        title: title.trim(),
        description: description.trim(),
        priority,
        categoryId,
      },
      files,
    );
    setSubmitting(false);

    if (errorMessage) {
      setError(errorMessage);
      return;
    }

    setTitle("");
    setDescription("");
    setPriority("Medium");
    setFiles([]);
  };

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="ticket-title">Title</label>
        <input
          id="ticket-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Laptop won't connect to Wi-Fi"
          required
        />
      </div>

      <div className="field">
        <label htmlFor="ticket-description">Description</label>
        <textarea
          id="ticket-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What happened, and what did you expect?"
          required
        />
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="ticket-category">Category</label>
          <select
            id="ticket-category"
            value={categoryId}
            onChange={(e) => setCategoryId(Number(e.target.value))}
            required
          >
            {categories.length === 0 && <option value="">No categories available</option>}
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <span className="field-label">Priority</span>
          <div className="segmented segmented-full" role="radiogroup" aria-label="Priority">
            {PRIORITIES.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={priority === value}
                className={priority === value ? `active priority-${value.toLowerCase()}` : ""}
                onClick={() => setPriority(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Attachments (optional)</span>

        <label className="file-drop">
          <input type="file" multiple accept={ACCEPT} onChange={addFiles} disabled={submitting} />
          <strong>Click to choose files</strong>
          <span className="text-muted">JPG, PNG, PDF or MP4 · max 10 MB each</span>
        </label>

        {files.length > 0 && (
          <ul className="file-list">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <span className="file-name">{file.name}</span>
                <span className="text-muted">{formatSize(file.size)}</span>
                <button
                  type="button"
                  className="file-remove"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => removeFile(index)}
                  disabled={submitting}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="alert alert-error">{error}</p>}

      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting
            ? files.length > 0
              ? "Creating & uploading..."
              : "Creating..."
            : "Create ticket"}
        </button>
      </div>
    </form>
  );
}

export default TicketForm;
