// Demo only: after you reply to a demo friend, ask the server to have them
// answer in the same thread a moment later, so you see a reply notification
// arrive. A real app doesn't need this; real people reply on their own.
export function askForReplyBack(commentId: string) {
  fetch("/api/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reply", comment_id: commentId }),
  }).catch(() => {});
}
