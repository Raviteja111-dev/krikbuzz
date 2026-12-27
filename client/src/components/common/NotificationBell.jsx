import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import { useNotificationSocket } from '../../hooks/useNotificationSocket.js';
import { getNotifications } from '../../services/api.js';

export const NOTIFICATION_EVENT = 'krikbuzz:notification';

function showBrowserNotification(notification) {
  try {
    if (typeof Notification !== 'function' || Notification.permission !== 'granted') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') return;
    new Notification(notification.title || 'Krikbuzz notification', {
      body: notification.body || '',
      tag: notification.id ? `krikbuzz-${notification.id}` : undefined,
    });
  } catch {
    // Browser notifications are optional and may be blocked by the browser.
  }
}

export default function NotificationBell({ createSocket }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!token) {
      setUnread(0);
      return;
    }
    try {
      const data = await getNotifications(token, { limit: 1 });
      setUnread(Number(data?.unread) || 0);
    } catch {
      // Keep the last known badge count when the service is unreachable.
    }
  }, [token]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  useEffect(() => {
    if (!token) return undefined;
    const handleEvent = (event) => {
      const notification = event?.detail;
      const unreadFlag =
        notification && typeof notification === 'object' && 'read_at' in notification
          ? !notification.read_at
          : true;
      if (unreadFlag) setUnread((previous) => previous + 1);
      if (notification) showBrowserNotification(notification);
    };
    window.addEventListener(NOTIFICATION_EVENT, handleEvent);
    return () => window.removeEventListener(NOTIFICATION_EVENT, handleEvent);
  }, [token]);

  useNotificationSocket({
    token,
    enabled: Boolean(token),
    createSocket,
    onNotification: useCallback((notification) => {
      window.dispatchEvent(new CustomEvent(NOTIFICATION_EVENT, { detail: notification }));
    }, []),
  });

  if (!token) return null;

  return (
    <Link
      to="/notifications"
      aria-label={
        unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
      }
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-india-line bg-white text-slate-700 shadow-sm transition hover:border-india-blue/40 hover:bg-india-blue/5 hover:text-india-blue"
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
