"use client";
import Link from "next/link";
import { useMarkNotificationRead, useNotifications } from "../hooks/useNotifications";
import LoadingState from "../components/LoadingState";

export default function Notifications() {
  const query = useNotifications();
  const readMutation = useMarkNotificationRead();
  if (query.isPending) return <LoadingState message="Loading notifications..." />;
  if (query.isError) return <p className="text-sm text-red-600">Could not load notifications.</p>;
  const notifications = query.data || [];
  return <div className="mx-auto max-w-3xl">
    <div className="mb-6 flex items-center justify-between">
      <div><h1 className="text-2xl font-bold">Notifications</h1><p className="mt-1 text-sm text-gray-500">All notifications received by your account.</p></div>
      <Link href="/dashboard" className="text-sm text-indigo-600 hover:underline">Back to dashboard</Link>
    </div>
    <div className="overflow-hidden rounded bg-white shadow">
      {notifications.length === 0 ? <p className="p-8 text-center text-gray-500">You have no notifications.</p> : notifications.map((notification) => <button key={notification.id} type="button" onClick={() => !notification.readAt && readMutation.mutate(notification.id)} className={`block w-full border-b p-4 text-left last:border-0 hover:bg-gray-50 ${notification.readAt ? "" : "bg-indigo-50"}`}><div className="flex items-start justify-between gap-4"><span className={`font-medium ${notification.readAt ? "text-gray-700" : "text-indigo-900"}`}>{notification.title}</span><span className="whitespace-nowrap text-xs text-gray-500">{new Date(notification.createdAt).toLocaleString()}</span></div><p className="mt-1 text-sm text-gray-600">{notification.message}</p><p className="mt-2 text-xs text-gray-400">{notification.readAt ? "Read" : "Unread — click to mark as read"}</p></button>)}
    </div>
  </div>;
}
