export function createSearcher(fetchResults) {
  const state = { query: "", results: [], loading: false, error: null };
  const listeners = new Set();
  const emit = () => listeners.forEach((l) => l({ ...state }));

  async function search(query) {
    state.query = query;
    state.loading = true;
    state.error = null;
    emit();
    try {
      state.results = await fetchResults(query);
    } catch (e) {
      state.error = e;
    } finally {
      state.loading = false;
      emit();
    }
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
