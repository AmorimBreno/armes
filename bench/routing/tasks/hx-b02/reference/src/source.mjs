export function fromArray(items, { onClose } = {}) {
  return {
    [Symbol.asyncIterator]() {
      return (async function* () {
        try {
          for (const item of items) yield typeof item === "function" ? await item() : item;
        } finally {
          onClose?.();
        }
      })();
    },
  };
}
