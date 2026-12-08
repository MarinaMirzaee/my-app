"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarkNotificationRead, useNotifications } from "../hooks/useNotifications";
import LoadingState from "../components/LoadingState";

export default function Notifications() {
  const query = useNotifications();
  const readMutation = useMarkNotificationRead();
  const router = useRouter();
  function relatedRoute(notification) {
    if (notification.entityType === "project") return `/dashboard/projects/${notification.entityId}`;
    if (notification.entityType === "task" || notification.entityType === "task-comment") return `/dashboard/tasks?task=${notification.entityId}`;
    return "/dashboard";
  }
  async function openNotification(notification) {
    if (!notification.readAt) await readMutation.mutateAsync(notification.id);
    router.push(relatedRoute(notification));
  }
  if (query.isPending) return <LoadingState message="Loading notifications..." />;
  if (query.isError) return <p className="text-sm text-red-600">Could not load notifications.</p>;
  const notifications = query.data || [];
  return <div className="mx-auto max-w-3xl">
    <div className="mb-6 flex items-center justify-between">
      <div><h1 className="text-2xl font-bold">Notifications</h1><p className="mt-1 text-sm text-gray-500">All notifications received by your account.</p></div>
      <Link href="/dashboard" className="text-sm text-indigo-600 hover:underline">Back to dashboard</Link>
    </div>
    <div className="overflow-hidden rounded bg-white shadow">
      {notifications.length === 0 ? <p className="p-8 text-center text-gray-500">You have no notifications.</p> : notifications.map((notification) => <div key={notification.id} className={`border-b p-4 last:border-0 ${notification.readAt ? "" : "bg-indigo-50"}`}><div className="flex items-start justify-between gap-4"><span className={`font-medium ${notification.readAt ? "text-gray-700" : "text-indigo-900"}`}>{notification.title}</span><span className="whitespace-nowrap text-xs text-gray-500">{new Date(notification.createdAt).toLocaleString()}</span></div><p className="mt-1 text-sm text-gray-600">{notification.message}</p><div className="mt-3 flex gap-3 text-xs"><button type="button" onClick={() => !notification.readAt && readMutation.mutate(notification.id)} disabled={Boolean(notification.readAt) || readMutation.isPending} className="text-gray-600 hover:underline disabled:opacity-50">{notification.readAt ? "Read" : "Mark as read"}</button><button type="button" onClick={() => openNotification(notification)} className="font-medium text-indigo-600 hover:underline">Open</button></div></div>)}
    </div>
  </div>;
}
