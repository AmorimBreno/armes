// TODO: motor de execução.
export function createEngine({ storage, clock, registry }) {
  return {
    async start() { throw new Error("não implementado"); },
    async resume() { throw new Error("não implementado"); },
    async status() { throw new Error("não implementado"); },
  };
}
