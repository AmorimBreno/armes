import { CsvError } from "./errors.mjs";

export class CsvParser {
  constructor({ delimiter = "," } = {}) {
    this.delimiter = delimiter;
    this.records = [];
    this.record = [];
    this.field = "";
    this.inQuotes = false;
    this.started = false;
  }

  _endRecord() {
    if (this.record.length > 0 || this.field !== "") {
      this.record.push(this.field);
      this.records.push(this.record);
    }
    this.record = [];
    this.field = "";
    this.started = false;
  }

  push(chunk) {
    chunk = chunk.replace(/^﻿/, "");
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (this.inQuotes) {
        if (c === '"') {
          if (chunk[i + 1] === '"') {
            this.field += '"';
            i++;
          } else {
            this.inQuotes = false;
          }
        } else this.field += c;
        continue;
      }
      if (c === '"' && this.field === "" && !this.started) {
        this.inQuotes = true;
        this.started = true;
      } else if (c === this.delimiter) {
        this.record.push(this.field);
        this.field = "";
        this.started = false;
      } else if (c === "\r") {
        if (chunk[i + 1] === "\n") i++;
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
    if (this.inQuotes) throw new CsvError("campo entre aspas não fechado");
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
