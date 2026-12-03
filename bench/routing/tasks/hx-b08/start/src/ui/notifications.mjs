export function renderBadge({ count }) {
  if (count === 0) return "No new messages";
  return `${count} new message${count === 1 ? "" : "s"}`;
}
