export function createResources(tree = {}) {
  const map = new Map(Object.entries(tree));
  return {
    attrs(path) {
      const parts = path.split("/");
      const out = {};
      for (let i = 1; i <= parts.length; i++) {
        const own = map.get(parts.slice(0, i).join("/"));
        if (!own) continue;
        for (const [k, v] of Object.entries(own)) {
          if (v === null) delete out[k];
          else out[k] = v;
        }
      }
      return out;
    },
  };
}
