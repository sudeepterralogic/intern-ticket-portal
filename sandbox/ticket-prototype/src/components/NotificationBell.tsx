import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import type { AppNotification } from "../types/ticket";
import { getNotifications, markNotificationRead } from "../services/api";
import { getSocket } from "../services/socket";
import Icon from "./Icon";

// "2026-12-09T10:15:00Z" -> "5m ago"
function timeAgo(iso: string) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// The bell in the header.
//   GET  /notifications          -> list + unread count (on load and after a reconnect)
//   socket "notification"        -> a new one arrives live: add it, count + 1
//   POST /notifications/:id/read -> clicking an unread one: count from the server
function NotificationBell() {
  const navigate = useNavigate();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Load the list, and listen for new notifications on the shared socket
  useEffect(() => {
    const socket = getSocket();
    let active = true;

    const load = () => {
      getNotifications()
        .then((data) => {
          if (!active) return;
          setItems(data.items);
          setUnreadCount(data.unreadCount);
          setError(null);
        })
        .catch(() => {
          if (active) setError("Could not load notifications");
        });
    };

    const onNotification = (notification: AppNotification) => {
      setItems((previous) => [notification, ...previous].slice(0, 20));
      setUnreadCount((count) => count + 1);
    };

    load();
    socket.on("notification", onNotification);
    // After a reconnect we may have missed some -> load again
    socket.on("connect", load);

    return () => {
      active = false;
      socket.off("notification", onNotification);
      socket.off("connect", load);
    };
  }, []);

  // Close the dropdown on a click outside it, or on Esc
  useEffect(() => {
    if (!open) return;

    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openNotification = async (notification: AppNotification) => {
    if (!notification.readAt) {
      try {
        const result = await markNotificationRead(notification.id);
        setUnreadCount(result.unreadCount); // the server's number
        setItems((previous) =>
          previous.map((n) =>
            n.id === notification.id ? { ...n, readAt: new Date().toISOString() } : n
          )
        );
      } catch {
        setError("Could not mark it as read");
        return;
      }
    }
    setOpen(false);
    navigate(`/tickets/${notification.ticketId}`);
  };

  return (
    <div className="bell" ref={boxRef}>
      <button
        className="btn btn-ghost bell-button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
      >
        <Icon name="bell" size={18} />
        {unreadCount > 0 && (
          <span className="bell-badge" data-testid="bell-count">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="bell-menu" role="menu">
          <div className="bell-menu-header">
            <strong>Notifications</strong>
            <span className="text-muted">{unreadCount} unread</span>
          </div>

          {error && <p className="field-error bell-error">{error}</p>}

          {items.length === 0 ? (
            <p className="bell-empty text-muted">No notifications yet</p>
          ) : (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    className={`bell-item ${n.readAt ? "" : "unread"}`}
                    onClick={() => openNotification(n)}
                    role="menuitem"
                  >
                    {!n.readAt && <span className="bell-dot" aria-label="unread" />}
                    <span className="bell-message">{n.message}</span>
                    <span className="bell-time">{timeAgo(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
