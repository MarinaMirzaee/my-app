"use client";
import { useState } from "react";
import { useAuth } from "../context/useAuth";
import { useComments, useCreateComment, useDeleteComment } from "../hooks/useComments";

export default function TaskComments({ taskId }) {
  const { user } = useAuth();
  const query = useComments(taskId);
  const create = useCreateComment();
  const remove = useDeleteComment();
  const [body, setBody] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (!body.trim()) return;
    await create.mutateAsync({ taskId, body });
    setBody("");
  }
  return <section className="mt-3 rounded border bg-gray-50 p-4">
    <h3 className="mb-3 font-semibold">Comments</h3>
    <div className="mb-3 space-y-2">{query.data?.length ? query.data.map((comment) => <div key={comment.id} className="rounded bg-white p-3 shadow-sm"><div className="flex justify-between text-xs text-gray-500"><span>{comment.author?.name}</span><span>{new Date(comment.createdAt).toLocaleString()}</span></div><p className="mt-1 text-sm">{comment.body}</p>{(comment.authorId === user?.id || user?.role === "admin") && <button onClick={() => remove.mutate({ taskId, commentId: comment.id })} className="mt-2 text-xs text-red-600 hover:underline">Delete</button>}</div>) : <p className="text-sm text-gray-500">No comments yet.</p>}</div>
    <form onSubmit={submit} className="flex gap-2"><input value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a comment..." className="min-w-0 flex-1 rounded border px-3 py-2 text-sm" /><button disabled={create.isPending} className="rounded bg-indigo-600 px-3 py-2 text-sm text-white disabled:opacity-50">Add</button></form>
  </section>;
}
