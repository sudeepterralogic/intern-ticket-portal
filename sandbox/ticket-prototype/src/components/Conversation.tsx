import { useEffect, useState } from "react";
import type { Ticket, TicketReply } from "../types/ticket";
import { getTicketWithReplies, replyToTicket } from "../services/api";
import { RoleBadge } from "./StatusBadge";
import Avatar from "./Avatar";

type Props = {
  ticket: Ticket;
  // Called with the updated ticket after a reply (its status has changed)
  onTicketChange: (ticket: Ticket) => void;
  // Newer replies from a live (socket) update, e.g. someone else replied
  liveReplies?: TicketReply[] | null;
};

const MAX_LENGTH = 2000; // same limit as the backend DTO

// The replies on a ticket + a box to add one.
//   GET  /tickets/:ticketNumber          -> loads the replies
//   POST /tickets/:ticketNumber/replies  -> adds one (backend moves the status)
function Conversation({ ticket, onTicketChange, liveReplies }: Props) {
  const [replies, setReplies] = useState<TicketReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const isClosed = ticket.status === "Closed";

  // Load the replies when the ticket opens
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    getTicketWithReplies(ticket.ticketNumber)
      .then(({ replies: found }) => {
        if (!cancelled) setReplies(found);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load the replies.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ticket.ticketNumber]);

  // A live update brought newer replies -> show them (no "Loading…" flicker)
  useEffect(() => {
    if (liveReplies) {
      setReplies(liveReplies);
      setLoading(false);
      setLoadError(null);
    }
  }, [liveReplies]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim() === "") return;

    setSending(true);
    setSendError(null);
    try {
      const result = await replyToTicket(ticket.ticketNumber, message.trim());
      setReplies(result.replies);
      setMessage("");
      onTicketChange(result.ticket); // e.g. status is now "Waiting on User"
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Could not send the reply.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card conversation">
      <h3 className="card-title">
        Conversation <span className="count-pill">{replies.length}</span>
      </h3>

      {loading ? (
        <p className="text-muted">Loading replies…</p>
      ) : loadError ? (
        <p className="field-error" role="alert">{loadError}</p>
      ) : replies.length === 0 ? (
        <p className="text-muted">No replies yet. Start the conversation below.</p>
      ) : (
        <ol className="reply-list">
          {replies.map((reply) => (
            <li key={reply.id} className="reply">
              <Avatar name={reply.authorName} />
              <div className="reply-body">
                <div className="reply-meta">
                  <strong>{reply.authorName}</strong>
                  <RoleBadge role={reply.authorRole} />
                  <time dateTime={reply.createdAt} className="text-subtle">
                    {new Date(reply.createdAt).toLocaleString()}
                  </time>
                </div>
                <p className="reply-message">{reply.message}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {isClosed ? (
        <p className="reply-closed">This ticket is closed, so no more replies can be added.</p>
      ) : (
        <form className="reply-form" onSubmit={send}>
          <textarea
            id="reply-message"
            aria-label="Your reply"
            rows={3}
            maxLength={MAX_LENGTH}
            placeholder="Write a reply…"
            value={message}
            disabled={sending}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="reply-actions">
            {sendError && <span className="field-error" role="alert">{sendError}</span>}
            <span className="text-subtle reply-count">{message.length}/{MAX_LENGTH}</span>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={sending || message.trim() === ""}
            >
              {sending ? "Sending…" : "Send reply"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default Conversation;
