export function abortError() {
  return new DOMException("The operation was aborted", "AbortError");
}
