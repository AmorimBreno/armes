import { CsvError } from "./errors.mjs";

export class CsvParser {
  constructor({ delimiter = "," } = {}) {
    this.delimiter = delimiter;
    this.records = [];
    this.record = [];
    this.field = "";
    this.inQuotes = false;
    this.quoteSeen = false;
    this.started = false;
    this.skipLF = false;
    this.consumed = false;
  }

  _endRecord() {
    if (this.record.length > 0 || this.started) {
      this.record.push(this.field);
      this.records.push(this.record);
    }
    this.record = [];
    this.field = "";
    this.started = false;
  }

  push(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (!this.consumed) {
        this.consumed = true;
        if (c === "﻿") continue;
      }
      if (this.skipLF) {
        this.skipLF = false;
        if (c === "\n") continue;
      }
      if (this.inQuotes) {
        if (this.quoteSeen) {
          this.quoteSeen = false;
          if (c === '"') {
            this.field += '"';
            continue;
          }
          this.inQuotes = false;
        } else if (c === '"') {
          this.quoteSeen = true;
          continue;
        } else {
          this.field += c;
          continue;
        }
      }
      if (c === '"' && !this.started) {
        this.inQuotes = true;
        this.started = true;
      } else if (c === this.delimiter) {
        this.record.push(this.field);
        this.field = "";
        this.started = false;
      } else if (c === "\r") {
        this.skipLF = true;
        this._endRecord();
      } else if (c === "\n") {
        this._endRecord();
      } else {
        this.field += c;
        this.started = true;
      }
    }
    const out = this.records;
    this.records = [];
    return out;
  }

  end() {
    if (this.inQuotes && !this.quoteSeen) throw new CsvError("campo entre aspas não fechado");
    this.inQuotes = false;
    this.quoteSeen = false;
    this._endRecord();
    const out = this.records;
    this.records = [];
    return out;
  }
}

export function parseAll(text, opts) {
  const p = new CsvParser(opts);
  return [...p.push(text), ...p.end()];
}
