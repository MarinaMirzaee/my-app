import { useAuth } from "../context/useAuth";
import Link from "next/link";
import { useMarkNotificationRead, useNotifications } from "../hooks/useNotifications";

function DashboardNavbar() {
  const { user, logout } = useAuth();
  const notificationsQuery = useNotifications();
  const readMutation = useMarkNotificationRead();
  const notifications = notificationsQuery.data || [];
  const unread = notifications.filter((notification) => !notification.readAt);

  return (
    <header className="flex items-center justify-between bg-white px-6 py-4 shadow">
      <div>
        <h1 className="font-semibold text-gray-800">
          Dashboard
          {user ? ` · ${user.name}` : ""}
        </h1>

        {user && <p className="text-xs text-gray-500">Role: {user.role}</p>}
      </div>

      <div className="flex items-center gap-4">
        <Link href="/dashboard/notifications" className="text-sm text-indigo-600 hover:underline">All notifications</Link>
        <details className="relative">
          <summary className="cursor-pointer list-none rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100">
            Notifications{unread.length ? ` (${unread.length})` : ""}
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-80 rounded bg-white p-3 shadow-lg">
            {notifications.length === 0 ? (
              <p className="text-sm text-gray-500">No notifications.</p>
            ) : (
              notifications.slice(0, 8).map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => !notification.readAt && readMutation.mutate(notification.id)}
                  className={`block w-full border-b p-2 text-left text-sm last:border-0 ${notification.readAt ? "text-gray-500" : "font-medium text-gray-800"}`}
                >
                  <span className="block">{notification.title}</span>
                  <span className="block text-xs text-gray-500">{notification.message}</span>
                </button>
              ))
            )}
          </div>
        </details>
        <button
          onClick={logout}
          className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100"
        >
          Sign Out
        </button>
      </div>
    </header>
  );
}

export default DashboardNavbar;
