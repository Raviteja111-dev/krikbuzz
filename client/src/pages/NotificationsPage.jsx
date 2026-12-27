import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, BellRing } from 'lucide-react';
import { useOptionalAuth } from '../context/AuthContext.jsx';
import { NOTIFICATION_EVENT } from '../components/common/NotificationBell.jsx';
import {
  getFollows,
  getNotificationPreferences,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unfollowMatch,
  updateNotificationPreferences,
} from '../services/api.js';

const PREFERENCE_FIELDS = [
  { key: 'wickets', label: 'Wickets' },
  { key: 'boundaries', label: 'Boundaries (fours and sixes)' },
  { key: 'innings_end', label: 'Innings end' },
  { key: 'match_start', label: 'Match start' },
  { key: 'result', label: 'Match result' },
  { key: 'browser_alerts', label: 'Browser alerts' },
];

const DEFAULT_PREFERENCES = {
  wickets: true,
  boundaries: true,
  innings_end: true,
  match_start: true,
  result: true,
  browser_alerts: false,
};

function matchLink(notification) {
  if (!notification?.match_id) return null;
  const base = notification.source === 'external' ? '/external-match/' : '/match/';
  return `${base}${encodeURIComponent(notification.match_id)}`;
}

export default function NotificationsPage() {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [follows, setFollows] = useState([]);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [permission, setPermission] = useState(() =>
    typeof Notification === 'function' ? Notification.permission : 'unsupported',
  );

  const load = useCallback(async () => {
    if (!token) return;
    setStatus('loading');
    setError(null);
    try {
      const [notificationData, followData, prefData] = await Promise.all([
        getNotifications(token, { limit: 50 }),
        getFollows(token),
        getNotificationPreferences(token),
      ]);
      setNotifications(Array.isArray(notificationData?.notifications) ? notificationData.notifications : []);
      setUnread(Number(notificationData?.unread) || 0);
      setFollows(Array.isArray(followData?.follows) ? followData.follows : []);
      if (prefData?.preferences) setPreferences({ ...DEFAULT_PREFERENCES, ...prefData.preferences });
      setStatus('ready');
    } catch (loadError) {
      setError(loadError?.message || 'Unable to load notifications right now.');
      setStatus('error');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!token) return undefined;
    const handleRealtime = (event) => {
      const incoming = event?.detail;
      if (!incoming || typeof incoming !== 'object') return;
      setNotifications((previous) => {
        if (previous.some((item) => item.id === incoming.id)) return previous;
        return [incoming, ...previous].slice(0, 50);
      });
      setUnread((previous) => previous + 1);
      setNotice(incoming.title ? `New alert: ${incoming.title}` : 'New match alert received.');
    };
    window.addEventListener(NOTIFICATION_EVENT, handleRealtime);
    return () => window.removeEventListener(NOTIFICATION_EVENT, handleRealtime);
  }, [token]);

  async function handleMarkRead(id) {
    if (!token) return;
    try {
      const result = await markNotificationRead(id, token);
      setNotifications((previous) =>
        previous.map((item) => (item.id === id ? result.notification ?? { ...item, read_at: new Date().toISOString() } : item)),
      );
      setUnread((previous) => Math.max(0, previous - 1));
    } catch (markError) {
      setError(markError?.message || 'Unable to mark that notification as read.');
    }
  }

  async function handleMarkAllRead() {
    if (!token) return;
    try {
      await markAllNotificationsRead(token);
      setNotifications((previous) =>
        previous.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })),
      );
      setUnread(0);
    } catch (markError) {
      setError(markError?.message || 'Unable to mark notifications as read.');
    }
  }

  async function handleUnfollow(follow) {
    if (!token) return;
    try {
      await unfollowMatch(follow.match_id, token, follow.source);
      setFollows((previous) =>
        previous.filter(
          (item) => !(item.match_id === follow.match_id && item.source === follow.source),
        ),
      );
    } catch (unfollowError) {
      setError(unfollowError?.message || 'Unable to unfollow that match.');
    }
  }

  function togglePreference(key) {
    setPreferences((previous) => ({ ...previous, [key]: !previous[key] }));
  }

  async function handleSavePreferences() {
    if (!token) return;
    setNotice(null);
    setError(null);
    try {
      if (
        preferences.browser_alerts &&
        typeof Notification === 'function' &&
        Notification.permission === 'default' &&
        typeof Notification.requestPermission === 'function'
      ) {
        const result = await Notification.requestPermission();
        setPermission(result);
      }
      const data = await updateNotificationPreferences(preferences, token);
      if (data?.preferences) setPreferences({ ...DEFAULT_PREFERENCES, ...data.preferences });
      setNotice('Notification preferences saved.');
    } catch (saveError) {
      setError(saveError?.message || 'Unable to save notification preferences.');
    }
  }

  if (!token) {
    return (
      <section className="container-page py-10 sm:py-14" aria-labelledby="notifications-heading">
        <h1 id="notifications-heading" className="section-title">
          Notifications
        </h1>
        <div className="card mt-6 p-6 text-sm text-slate-600">
          <Link to="/login" className="font-semibold text-india-blue hover:underline">
            Log in as a fan
          </Link>{' '}
          to follow matches and manage match alerts.
        </div>
      </section>
    );
  }

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="notifications-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Match alerts</p>
          <h1 id="notifications-heading" className="section-title mt-1">
            Notifications
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {unread > 0 ? `${unread} unread alert${unread === 1 ? '' : 's'}` : 'You are all caught up.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleMarkAllRead}
          disabled={unread === 0}
          className="btn-secondary px-3 py-2 text-xs"
        >
          <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Mark all read
        </button>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700" role="status">
          {notice}
        </p>
      ) : null}

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <article className="card p-5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-india-blue" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
              Recent alerts
            </h2>
          </div>
          {status === 'loading' ? (
            <p className="mt-3 text-sm text-slate-500" role="status">
              Loading notifications...
            </p>
          ) : null}
          {status === 'ready' && notifications.length === 0 ? (
            <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
              No match notifications yet. Follow a match to receive wicket, boundary, innings and result alerts.
            </p>
          ) : null}
          {notifications.length > 0 ? (
            <ul className="mt-3 space-y-2" aria-label="Notifications">
              {notifications.map((notification) => {
                const link = matchLink(notification);
                return (
                  <li
                    key={notification.id}
                    className={`rounded-xl border px-3.5 py-3 text-sm ${
                      notification.read_at
                        ? 'border-slate-200 bg-white'
                        : 'border-india-blue/25 bg-india-blue/[0.04]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {notification.title}
                          {!notification.read_at ? (
                            <span className="ml-2 rounded-full bg-india-blue px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                              New
                            </span>
                          ) : null}
                        </p>
                        {notification.body ? (
                          <p className="mt-1 text-xs text-slate-600">{notification.body}</p>
                        ) : null}
                        <p className="mt-1 text-[11px] text-slate-400">
                          {notification.event_type?.replace(/_/g, ' ')}
                          {notification.created_at
                            ? ` - ${new Date(notification.created_at).toLocaleString()}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        {link ? (
                          <Link to={link} className="btn-ghost px-2 py-1 text-xs">
                            Open match
                          </Link>
                        ) : null}
                        {!notification.read_at ? (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(notification.id)}
                            className="btn-secondary px-2.5 py-1 text-xs"
                          >
                            Mark read
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </article>

        <div className="space-y-5">
          <article className="card p-5">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-india-blue" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
                Alert preferences
              </h2>
            </div>
            <div className="mt-3 space-y-2">
              {PREFERENCE_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm text-slate-700"
                >
                  <span>{field.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(preferences[field.key])}
                    onChange={() => togglePreference(field.key)}
                    className="h-4 w-4 rounded border-slate-300 text-india-blue"
                  />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Browser alert permission: {permission}
            </p>
            <button
              type="button"
              onClick={handleSavePreferences}
              className="btn-primary mt-3 px-4 py-2 text-xs"
            >
              Save preferences
            </button>
          </article>

          <article className="card p-5">
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
              Following
            </h2>
            {follows.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                You are not following any matches yet. Open a match and select Follow match.
              </p>
            ) : (
              <ul className="mt-3 space-y-2" aria-label="Followed matches">
                {follows.map((follow) => (
                  <li
                    key={`${follow.match_id}-${follow.source}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <Link
                      to={`${
                        follow.source === 'external' ? '/external-match/' : '/match/'
                      }${encodeURIComponent(follow.match_id)}`}
                      className="font-semibold text-slate-800 hover:text-india-blue"
                    >
                      {follow.match_id}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleUnfollow(follow)}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      Unfollow
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
