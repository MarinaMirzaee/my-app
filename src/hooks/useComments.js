import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createComment, deleteComment, getComments } from "../api/comments";

export function useComments(taskId) {
  return useQuery({ queryKey: ["comments", taskId], queryFn: () => getComments(taskId), enabled: Boolean(taskId) });
}

export function useCreateComment() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ taskId, body }) => createComment(taskId, body), onSuccess: (_, { taskId }) => queryClient.invalidateQueries({ queryKey: ["comments", taskId] }) });
}

export function useDeleteComment() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ taskId, commentId }) => deleteComment(taskId, commentId), onSuccess: (_, { taskId }) => queryClient.invalidateQueries({ queryKey: ["comments", taskId] }) });
}
