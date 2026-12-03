import { Emitter } from "./emitter.mjs";

export class Source extends Emitter {
  #items;
  #paused = false;
  #wake = null;
  #closed = false;
  #onClose;

  constructor(items, { onClose } = {}) {
    super();
    this.#items = items;
    this.#onClose = onClose;
  }

  pause() {
    this.#paused = true;
  }

  resume() {
    this.#paused = false;
    if (this.#wake) {
      const w = this.#wake;
      this.#wake = null;
      w();
    }
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    this.resume();
    this.#onClose?.();
  }

  async start() {
    try {
      for (const item of this.#items) {
        while (this.#paused && !this.#closed) await new Promise((r) => (this.#wake = r));
        if (this.#closed) return;
        let value;
        try {
          value = typeof item === "function" ? await item() : item;
        } catch (e) {
          this.close();
          this.emit("error", e);
          return;
        }
        this.emit("data", value);
      }
      this.close();
      this.emit("end");
    } catch (e) {
      this.emit("error", e);
    }
  }
}

export const fromArray = (items, opts) => new Source(items, opts);
