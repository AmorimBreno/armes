export function holds(when, { userId, attrs }) {
  if (!when) return true;
  if ("owner" in when) {
    const isOwner = attrs.owner === userId;
    if (isOwner !== when.owner) return false;
  }
  if (when.attr) {
    for (const [k, v] of Object.entries(when.attr)) {
      if (!Object.hasOwn(attrs, k) || attrs[k] !== v) return false;
    }
  }
  return true;
}
