export function holds(when, { userId, attrs }) {
  if (!when) return true;
  if ("owner" in when) {
    const isOwner = attrs.owner === userId;
    if (isOwner !== when.owner) return false;
  }
  return true;
}
