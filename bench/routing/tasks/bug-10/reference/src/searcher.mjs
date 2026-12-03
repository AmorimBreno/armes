export function createSearcher(fetchResults) {
  const state = { query: "", results: [], loading: false, error: null };
  const listeners = new Set();
  const emit = () => listeners.forEach((l) => l({ ...state }));
  let latest = 0;

  async function search(query) {
    const id = ++latest;
    state.query = query;
    state.loading = true;
    state.error = null;
    emit();
    try {
      const res = await fetchResults(query);
      if (id !== latest) return;
      state.results = res;
    } catch (e) {
      if (id !== latest) return;
      state.error = e;
    }
    if (id !== latest) return;
    state.loading = false;
    emit();
  }

  return {
    state,
    search,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}
