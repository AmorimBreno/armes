export function createResources(tree = {}) {
  const map = new Map(Object.entries(tree));
  return {
    attrs(path) {
      return { ...(map.get(path) ?? {}) };
    },
  };
}
