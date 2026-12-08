"use client";
import { useState } from "react";
import { useAuth } from "../context/useAuth";
import { useComments, useCreateComment, useDeleteComment } from "../hooks/useComments";

export default function TaskComments({ taskId, users = [] }) {
  const { user } = useAuth();
  const query = useComments(taskId);
  const create = useCreateComment();
  const remove = useDeleteComment();
  const [body, setBody] = useState("");
  const [mentionQuery, setMentionQuery] = useState("");
  const suggestions = mentionQuery ? users.filter((candidate) => `${candidate.name} ${candidate.email}`.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 5) : [];
  function changeBody(event) {
    const value = event.target.value;
    setBody(value);
    const match = value.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    setMentionQuery(match ? match[1] : "");
  }
  function mention(candidate) {
    const handle = candidate.email.split("@")[0];
    setBody((value) => value.replace(/@[a-zA-Z0-9._-]*$/, `@${handle} `));
    setMentionQuery("");
  }
  async function submit(event) {
    event.preventDefault();
    if (!body.trim()) return;
    await create.mutateAsync({ taskId, body });
    setBody("");
  }
  return <section className="mt-3 rounded border bg-gray-50 p-4">
    <h3 className="mb-3 font-semibold">Comments</h3>
    <div className="mb-3 space-y-2">{query.data?.length ? query.data.map((comment) => <div key={comment.id} className="rounded bg-white p-3 shadow-sm"><div className="flex justify-between text-xs text-gray-500"><span>{comment.author?.name}</span><span>{new Date(comment.createdAt).toLocaleString()}</span></div><p className="mt-1 text-sm">{comment.body}</p>{(comment.authorId === user?.id || user?.role === "admin") && <button onClick={() => remove.mutate({ taskId, commentId: comment.id })} className="mt-2 text-xs text-red-600 hover:underline">Delete</button>}</div>) : <p className="text-sm text-gray-500">No comments yet.</p>}</div>
    <form onSubmit={submit} className="relative flex gap-2"><div className="min-w-0 flex-1"><input value={body} onChange={changeBody} placeholder="Write a comment... Use @ to mention" className="w-full rounded border px-3 py-2 text-sm" />{suggestions.length > 0 && <div className="absolute bottom-11 left-0 z-10 w-64 rounded border bg-white shadow">{suggestions.map((candidate) => <button type="button" key={candidate.id} onClick={() => mention(candidate)} className="block w-full px-3 py-2 text-left text-sm hover:bg-indigo-50">{candidate.name} <span className="text-gray-500">@{candidate.email.split("@")[0]}</span></button>)}</div>}</div><button disabled={create.isPending} className="rounded bg-indigo-600 px-3 py-2 text-sm text-white disabled:opacity-50">Add</button></form>
  </section>;
}
