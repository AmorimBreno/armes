import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(4242);
const pick = (a) => a[Math.floor(R() * a.length)];
const ri = (n) => Math.floor(R() * n);
const ORIG = JSON.parse(Buffer.from("eyJyZXBvcnRfdGV4dC5weSI6ICJpbXBvcnQgcmVcbmZyb20gZGF0ZXRpbWUgaW1wb3J0IGRhdGVcbmZyb20gZGVjaW1hbCBpbXBvcnQgRGVjaW1hbCwgSW52YWxpZE9wZXJhdGlvbiwgUk9VTkRfSEFMRl9VUFxuXG5cbmRlZiBfcGFyc2VfZGF0ZShzKTpcbiAgICBzID0gcy5zdHJpcCgpXG4gICAgbSA9IHJlLmZ1bGxtYXRjaChyXCIoXFxkezR9KS0oXFxkezJ9KS0oXFxkezJ9KVwiLCBzKVxuICAgIGlmIG06XG4gICAgICAgIHksIG1vLCBkID0gbWFwKGludCwgbS5ncm91cHMoKSlcbiAgICBlbHNlOlxuICAgICAgICBtID0gcmUuZnVsbG1hdGNoKHJcIihcXGR7Mn0pLyhcXGR7Mn0pLyhcXGR7NH0pXCIsIHMpXG4gICAgICAgIGlmIG5vdCBtOlxuICAgICAgICAgICAgcmV0dXJuIE5vbmVcbiAgICAgICAgZCwgbW8sIHkgPSBtYXAoaW50LCBtLmdyb3VwcygpKVxuICAgIHRyeTpcbiAgICAgICAgcmV0dXJuIGRhdGUoeSwgbW8sIGQpXG4gICAgZXhjZXB0IFZhbHVlRXJyb3I6XG4gICAgICAgIHJldHVybiBOb25lXG5cblxuZGVmIF9wYXJzZV9hbW91bnQocyk6XG4gICAgcyA9IHMuc3RyaXAoKVxuICAgIG5lZyA9IEZhbHNlXG4gICAgaWYgcy5lbmRzd2l0aChcIi1cIik6XG4gICAgICAgIG5lZyA9IFRydWVcbiAgICAgICAgcyA9IHNbOi0xXS5zdHJpcCgpXG4gICAgaWYgcy5zdGFydHN3aXRoKFwiLVwiKTpcbiAgICAgICAgbmVnID0gVHJ1ZVxuICAgICAgICBzID0gc1sxOl0uc3RyaXAoKVxuICAgIGlmIHMudXBwZXIoKS5zdGFydHN3aXRoKFwiUiRcIik6XG4gICAgICAgIHMgPSBzWzI6XS5zdHJpcCgpXG4gICAgaWYgXCIsXCIgaW4gcyBhbmQgXCIuXCIgaW4gczpcbiAgICAgICAgaWYgcy5yZmluZChcIixcIikgPiBzLnJmaW5kKFwiLlwiKTpcbiAgICAgICAgICAgIHMgPSBzLnJlcGxhY2UoXCIuXCIsIFwiXCIpLnJlcGxhY2UoXCIsXCIsIFwiLlwiKVxuICAgICAgICBlbHNlOlxuICAgICAgICAgICAgcyA9IHMucmVwbGFjZShcIixcIiwgXCJcIilcbiAgICBlbGlmIFwiLFwiIGluIHM6XG4gICAgICAgIHMgPSBzLnJlcGxhY2UoXCIsXCIsIFwiLlwiKVxuICAgIGVsaWYgcy5jb3VudChcIi5cIikgPiAxOlxuICAgICAgICBzID0gcy5yZXBsYWNlKFwiLlwiLCBcIlwiKVxuICAgIGVsaWYgXCIuXCIgaW4gcyBhbmQgbGVuKHMuc3BsaXQoXCIuXCIpWzFdKSA9PSAzOlxuICAgICAgICBzID0gcy5yZXBsYWNlKFwiLlwiLCBcIlwiKVxuICAgIHRyeTpcbiAgICAgICAgdiA9IERlY2ltYWwocylcbiAgICBleGNlcHQgSW52YWxpZE9wZXJhdGlvbjpcbiAgICAgICAgcmV0dXJuIE5vbmVcbiAgICBpZiBub3Qgdi5pc19maW5pdGUoKTpcbiAgICAgICAgcmV0dXJuIE5vbmVcbiAgICBjZW50cyA9IGludCgodiAqIDEwMCkucXVhbnRpemUoRGVjaW1hbCgxKSwgcm91bmRpbmc9Uk9VTkRfSEFMRl9VUCkpXG4gICAgcmV0dXJuIC1jZW50cyBpZiBuZWcgZWxzZSBjZW50c1xuXG5cbmRlZiBfY2F0ZWdvcnkoZGVzYywgY2VudHMpOlxuICAgIGQgPSBkZXNjLmxvd2VyKClcbiAgICBpZiBcInViZXJcIiBpbiBkIG9yIFwidGF4aVwiIGluIGQgb3IgXCI5OVwiIGluIGQ6XG4gICAgICAgIHJldHVybiBcInRyYW5zcG9ydGVcIlxuICAgIGlmIFwibWVyY2Fkb1wiIGluIGQgb3IgXCJzdXBlclwiIGluIGQgb3IgXCJwYWRhcmlhXCIgaW4gZCBvciBcImZlaXJhXCIgaW4gZDpcbiAgICAgICAgcmV0dXJuIFwiYWxpbWVudGFjYW9cIlxuICAgIGlmIFwiYWx1Z3VlbFwiIGluIGQgb3IgXCJjb25kb21pbmlvXCIgaW4gZDpcbiAgICAgICAgcmV0dXJuIFwibW9yYWRpYVwiXG4gICAgaWYgXCJzYWxhcmlvXCIgaW4gZDpcbiAgICAgICAgcmV0dXJuIFwicmVuZGFcIlxuICAgIHJldHVybiBcInJlY2VpdGFcIiBpZiBjZW50cyA+PSAwIGVsc2UgXCJvdXRyb3NcIlxuXG5cbmRlZiBfbW9uZXkoYyk6XG4gICAgc2lnbiA9IFwiLVwiIGlmIGMgPCAwIGVsc2UgXCJcIlxuICAgIHJlYWlzID0gZlwie2FicyhjKSAvLyAxMDA6LH1cIi5yZXBsYWNlKFwiLFwiLCBcIi5cIilcbiAgICByZXR1cm4gZlwie3NpZ259UiQge3JlYWlzfSx7YWJzKGMpICUgMTAwOjAyZH1cIlxuXG5cbmRlZiB0ZXh0X3JlcG9ydCh0ZXh0KTpcbiAgICByb3dzID0gW11cbiAgICBlcnJvcnMgPSAwXG4gICAgZm9yIHJhdyBpbiB0ZXh0LnNwbGl0bGluZXMoKTpcbiAgICAgICAgbGluZSA9IHJhdy5zdHJpcCgpXG4gICAgICAgIGlmIG5vdCBsaW5lIG9yIGxpbmUuc3RhcnRzd2l0aChcIiNcIik6XG4gICAgICAgICAgICBjb250aW51ZVxuICAgICAgICBwYXJ0cyA9IFtwLnN0cmlwKCkgZm9yIHAgaW4gbGluZS5zcGxpdChcIjtcIildXG4gICAgICAgIGlmIHBhcnRzWzBdLmxvd2VyKCkgaW4gKFwiZGF0ZVwiLCBcImRhdGFcIik6XG4gICAgICAgICAgICBjb250aW51ZVxuICAgICAgICBpZiBsZW4ocGFydHMpIG5vdCBpbiAoMywgNCk6XG4gICAgICAgICAgICBlcnJvcnMgKz0gMVxuICAgICAgICAgICAgY29udGludWVcbiAgICAgICAgZCA9IF9wYXJzZV9kYXRlKHBhcnRzWzBdKVxuICAgICAgICBhID0gX3BhcnNlX2Ftb3VudChwYXJ0c1syXSlcbiAgICAgICAgaWYgZCBpcyBOb25lIG9yIGEgaXMgTm9uZTpcbiAgICAgICAgICAgIGVycm9ycyArPSAxXG4gICAgICAgICAgICBjb250aW51ZVxuICAgICAgICByb3dzLmFwcGVuZCgoZCwgcGFydHNbMV0sIGEpKVxuICAgIGlmIG5vdCByb3dzIGFuZCBub3QgZXJyb3JzOlxuICAgICAgICByZXR1cm4gXCJOZW5odW1hIHRyYW5zYVx1MDBlN1x1MDBlM28uXFxuXCJcbiAgICBjYXRzID0ge31cbiAgICBncmFuZCA9IDBcbiAgICBmb3IgZCwgZGVzYywgY2VudHMgaW4gcm93czpcbiAgICAgICAgbW9udGggPSBmXCJ7ZC55ZWFyOjA0ZH0te2QubW9udGg6MDJkfVwiXG4gICAgICAgIHNsb3QgPSBjYXRzLnNldGRlZmF1bHQoX2NhdGVnb3J5KGRlc2MsIGNlbnRzKSwge30pLnNldGRlZmF1bHQobW9udGgsIFswLCAwXSlcbiAgICAgICAgc2xvdFswXSArPSAxXG4gICAgICAgIHNsb3RbMV0gKz0gY2VudHNcbiAgICAgICAgZ3JhbmQgKz0gY2VudHNcbiAgICB0b3RhbHMgPSB7Yzogc3VtKHZbMV0gZm9yIHYgaW4gbW9udGhzLnZhbHVlcygpKSBmb3IgYywgbW9udGhzIGluIGNhdHMuaXRlbXMoKX1cbiAgICBvdXQgPSBbXVxuICAgIGZvciBjIGluIHNvcnRlZChjYXRzLCBrZXk9bGFtYmRhIGM6ICgtYWJzKHRvdGFsc1tjXSksIGMpKTpcbiAgICAgICAgb3V0LmFwcGVuZChmXCI9PSB7Y30gKHtzdW0odlswXSBmb3IgdiBpbiBjYXRzW2NdLnZhbHVlcygpKX0pID09XCIpXG4gICAgICAgIGZvciBtb250aCBpbiBzb3J0ZWQoY2F0c1tjXSk6XG4gICAgICAgICAgICBuLCB0b3RhbCA9IGNhdHNbY11bbW9udGhdXG4gICAgICAgICAgICBvdXQuYXBwZW5kKGZcIiAge21vbnRofSAge246PjN9ICB7X21vbmV5KHRvdGFsKTo+MTR9XCIpXG4gICAgICAgIG91dC5hcHBlbmQoXCJcIilcbiAgICBvdXQuYXBwZW5kKGZcIlRPVEFMIHtfbW9uZXkoZ3JhbmQpfVwiKVxuICAgIGlmIGVycm9yczpcbiAgICAgICAgb3V0LmFwcGVuZChmXCJMaW5oYXMgaWdub3JhZGFzOiB7ZXJyb3JzfVwiKVxuICAgIHJldHVybiBcIlxcblwiLmpvaW4ob3V0KSArIFwiXFxuXCJcbiIsICJfX2luaXRfXy5weSI6ICJmcm9tIC5yZXBvcnRfY3N2IGltcG9ydCBjc3ZfcmVwb3J0XG5mcm9tIC5yZXBvcnRfanNvbiBpbXBvcnQganNvbl9yZXBvcnRcbmZyb20gLnJlcG9ydF90ZXh0IGltcG9ydCB0ZXh0X3JlcG9ydFxuXG5fX2FsbF9fID0gW1wiY3N2X3JlcG9ydFwiLCBcImpzb25fcmVwb3J0XCIsIFwidGV4dF9yZXBvcnRcIl1cbiIsICJyZXBvcnRfanNvbi5weSI6ICJpbXBvcnQganNvblxuaW1wb3J0IHJlXG5mcm9tIGRhdGV0aW1lIGltcG9ydCBkYXRlXG5mcm9tIGRlY2ltYWwgaW1wb3J0IERlY2ltYWwsIEludmFsaWRPcGVyYXRpb24sIFJPVU5EX0hBTEZfVVBcblxuX0RBVEUgPSByZS5jb21waWxlKHJcIihcXGR7NH0pLShcXGR7Mn0pLShcXGR7Mn0pKD86W1QgXVxcZHsyfTpcXGR7Mn0oPzo6XFxkezJ9KT8pP1wiKVxuXG5cbmRlZiBfcGFyc2VfZGF0ZShzKTpcbiAgICBtID0gX0RBVEUuZnVsbG1hdGNoKHMuc3RyaXAoKSlcbiAgICBpZiBub3QgbTpcbiAgICAgICAgcmV0dXJuIE5vbmVcbiAgICB5LCBtbywgZCA9IG1hcChpbnQsIG0uZ3JvdXBzKCkpXG4gICAgdHJ5OlxuICAgICAgICByZXR1cm4gZGF0ZSh5LCBtbywgZClcbiAgICBleGNlcHQgVmFsdWVFcnJvcjpcbiAgICAgICAgcmV0dXJuIE5vbmVcblxuXG5kZWYgX3BhcnNlX2Ftb3VudChzKTpcbiAgICBzID0gcy5zdHJpcCgpXG4gICAgbmVnID0gRmFsc2VcbiAgICBpZiBzLnN0YXJ0c3dpdGgoXCItXCIpOlxuICAgICAgICBuZWcgPSBUcnVlXG4gICAgICAgIHMgPSBzWzE6XS5zdHJpcCgpXG4gICAgaWYgcy51cHBlcigpLnN0YXJ0c3dpdGgoXCJSJFwiKTpcbiAgICAgICAgcyA9IHNbMjpdLnN0cmlwKClcbiAgICBpZiBcIixcIiBpbiBzIGFuZCBcIi5cIiBpbiBzOlxuICAgICAgICBpZiBzLnJmaW5kKFwiLFwiKSA+IHMucmZpbmQoXCIuXCIpOlxuICAgICAgICAgICAgcyA9IHMucmVwbGFjZShcIi5cIiwgXCJcIikucmVwbGFjZShcIixcIiwgXCIuXCIpXG4gICAgICAgIGVsc2U6XG4gICAgICAgICAgICBzID0gcy5yZXBsYWNlKFwiLFwiLCBcIlwiKVxuICAgIGVsaWYgXCIsXCIgaW4gczpcbiAgICAgICAgcyA9IHMucmVwbGFjZShcIixcIiwgXCIuXCIpXG4gICAgZWxpZiBzLmNvdW50KFwiLlwiKSA+IDE6XG4gICAgICAgIHMgPSBzLnJlcGxhY2UoXCIuXCIsIFwiXCIpXG4gICAgdHJ5OlxuICAgICAgICB2ID0gRGVjaW1hbChzKVxuICAgIGV4Y2VwdCBJbnZhbGlkT3BlcmF0aW9uOlxuICAgICAgICByZXR1cm4gTm9uZVxuICAgIGlmIG5vdCB2LmlzX2Zpbml0ZSgpOlxuICAgICAgICByZXR1cm4gTm9uZVxuICAgIGNlbnRzID0gaW50KCh2ICogMTAwKS5xdWFudGl6ZShEZWNpbWFsKDEpLCByb3VuZGluZz1ST1VORF9IQUxGX1VQKSlcbiAgICByZXR1cm4gLWNlbnRzIGlmIG5lZyBlbHNlIGNlbnRzXG5cblxuZGVmIF9jYXRlZ29yeShkZXNjLCBjZW50cyk6XG4gICAgaWYgcmUuc2VhcmNoKHJcIlxcYih1YmVyfHRheGl8OTkpXFxiXCIsIGRlc2MsIHJlLkkpOlxuICAgICAgICByZXR1cm4gXCJ0cmFuc3BvcnRlXCJcbiAgICBpZiByZS5zZWFyY2goclwiXFxiKG1lcmNhZG98c3VwZXJ8cGFkYXJpYSlcXGJcIiwgZGVzYywgcmUuSSk6XG4gICAgICAgIHJldHVybiBcImFsaW1lbnRhY2FvXCJcbiAgICBpZiByZS5zZWFyY2goclwiXFxiKGFsdWd1ZWx8Y29uZG9taW5pbylcXGJcIiwgZGVzYywgcmUuSSk6XG4gICAgICAgIHJldHVybiBcIm1vcmFkaWFcIlxuICAgIGlmIHJlLnNlYXJjaChyXCJcXGIoZmFybWFjaWF8ZHJvZ2FyaWEpXFxiXCIsIGRlc2MsIHJlLkkpOlxuICAgICAgICByZXR1cm4gXCJzYXVkZVwiXG4gICAgaWYgcmUuc2VhcmNoKHJcIlxcYnNhbFthXHUwMGUxXXJpb1xcYlwiLCBkZXNjLCByZS5JKTpcbiAgICAgICAgcmV0dXJuIFwicmVuZGFcIlxuICAgIHJldHVybiBcInJlY2VpdGFcIiBpZiBjZW50cyA+IDAgZWxzZSBcIm91dHJvc1wiXG5cblxuZGVmIGpzb25fcmVwb3J0KHRleHQpOlxuICAgIHJvd3MgPSBbXVxuICAgIGVycm9ycyA9IDBcbiAgICBzZWVuID0gc2V0KClcbiAgICBmb3IgcmF3IGluIHRleHQuc3BsaXRsaW5lcygpOlxuICAgICAgICBsaW5lID0gcmF3LnN0cmlwKClcbiAgICAgICAgaWYgbm90IGxpbmUgb3IgbGluZS5zdGFydHN3aXRoKFwiI1wiKTpcbiAgICAgICAgICAgIGNvbnRpbnVlXG4gICAgICAgIGlmIGxpbmUubG93ZXIoKS5zdGFydHN3aXRoKFwiZGF0ZVwiKTpcbiAgICAgICAgICAgIGNvbnRpbnVlXG4gICAgICAgIHBhcnRzID0gW3Auc3RyaXAoKSBmb3IgcCBpbiBsaW5lLnNwbGl0KFwiO1wiKV1cbiAgICAgICAgaWYgbGVuKHBhcnRzKSA8IDM6XG4gICAgICAgICAgICBlcnJvcnMgKz0gMVxuICAgICAgICAgICAgY29udGludWVcbiAgICAgICAgZCA9IF9wYXJzZV9kYXRlKHBhcnRzWzBdKVxuICAgICAgICBhID0gX3BhcnNlX2Ftb3VudChwYXJ0c1stMV0pXG4gICAgICAgIGlmIGQgaXMgTm9uZSBvciBhIGlzIE5vbmU6XG4gICAgICAgICAgICBlcnJvcnMgKz0gMVxuICAgICAgICAgICAgY29udGludWVcbiAgICAgICAgZGVzYyA9IFwiO1wiLmpvaW4ocGFydHNbMTotMV0pXG4gICAgICAgIGtleSA9IChkLCBkZXNjLCBhKVxuICAgICAgICBpZiBrZXkgaW4gc2VlbjpcbiAgICAgICAgICAgIGNvbnRpbnVlXG4gICAgICAgIHNlZW4uYWRkKGtleSlcbiAgICAgICAgcm93cy5hcHBlbmQoKGQsIGRlc2MsIGEpKVxuICAgIGNhdHMgPSB7fVxuICAgIGdyYW5kID0gMFxuICAgIGZvciBkLCBkZXNjLCBjZW50cyBpbiByb3dzOlxuICAgICAgICBtb250aCA9IGZcIntkLnllYXI6MDRkfS17ZC5tb250aDowMmR9XCJcbiAgICAgICAgc2xvdCA9IGNhdHMuc2V0ZGVmYXVsdChfY2F0ZWdvcnkoZGVzYywgY2VudHMpLCB7fSkuc2V0ZGVmYXVsdChtb250aCwge1wiY291bnRcIjogMCwgXCJ0b3RhbFwiOiAwfSlcbiAgICAgICAgc2xvdFtcImNvdW50XCJdICs9IDFcbiAgICAgICAgc2xvdFtcInRvdGFsXCJdICs9IGNlbnRzXG4gICAgICAgIGdyYW5kICs9IGNlbnRzXG4gICAgcmVzdWx0ID0ge1wiY2F0ZWdvcmllc1wiOiBjYXRzLCBcImNvdW50XCI6IGxlbihyb3dzKSwgXCJncmFuZF90b3RhbFwiOiBncmFuZCwgXCJza2lwcGVkXCI6IGVycm9yc31cbiAgICByZXR1cm4ganNvbi5kdW1wcyhyZXN1bHQsIHNvcnRfa2V5cz1UcnVlLCBpbmRlbnQ9MiwgZW5zdXJlX2FzY2lpPUZhbHNlKVxuIiwgInJlcG9ydF9jc3YucHkiOiAiaW1wb3J0IHJlXG5mcm9tIGRhdGV0aW1lIGltcG9ydCBkYXRlXG5mcm9tIGRlY2ltYWwgaW1wb3J0IERlY2ltYWwsIEludmFsaWRPcGVyYXRpb24sIFJPVU5EX0hBTEZfRVZFTlxuXG5cbmRlZiBfcGFyc2VfZGF0ZShzKTpcbiAgICBzID0gcy5zdHJpcCgpXG4gICAgbSA9IHJlLmZ1bGxtYXRjaChyXCIoXFxkezR9KS0oXFxkezJ9KS0oXFxkezJ9KVwiLCBzKVxuICAgIGlmIG06XG4gICAgICAgIHksIG1vLCBkID0gbWFwKGludCwgbS5ncm91cHMoKSlcbiAgICBlbHNlOlxuICAgICAgICBtID0gcmUuZnVsbG1hdGNoKHJcIihcXGR7Mn0pLyhcXGR7Mn0pLyhcXGR7NH0pXCIsIHMpXG4gICAgICAgIGlmIG5vdCBtOlxuICAgICAgICAgICAgcmV0dXJuIE5vbmVcbiAgICAgICAgZCwgbW8sIHkgPSBtYXAoaW50LCBtLmdyb3VwcygpKVxuICAgIHRyeTpcbiAgICAgICAgcmV0dXJuIGRhdGUoeSwgbW8sIGQpXG4gICAgZXhjZXB0IFZhbHVlRXJyb3I6XG4gICAgICAgIHJldHVybiBOb25lXG5cblxuZGVmIF9wYXJzZV9hbW91bnQocyk6XG4gICAgcyA9IHMuc3RyaXAoKVxuICAgIG5lZyA9IEZhbHNlXG4gICAgaWYgcy5zdGFydHN3aXRoKFwiKFwiKSBhbmQgcy5lbmRzd2l0aChcIilcIik6XG4gICAgICAgIG5lZyA9IFRydWVcbiAgICAgICAgcyA9IHNbMTotMV0uc3RyaXAoKVxuICAgIGlmIHMuc3RhcnRzd2l0aChcIi1cIik6XG4gICAgICAgIG5lZyA9IFRydWVcbiAgICAgICAgcyA9IHNbMTpdLnN0cmlwKClcbiAgICBpZiBzLnVwcGVyKCkuc3RhcnRzd2l0aChcIlIkXCIpOlxuICAgICAgICBzID0gc1syOl0uc3RyaXAoKVxuICAgIGlmIFwiLFwiIGluIHMgYW5kIFwiLlwiIGluIHM6XG4gICAgICAgIGlmIHMucmZpbmQoXCIsXCIpID4gcy5yZmluZChcIi5cIik6XG4gICAgICAgICAgICBzID0gcy5yZXBsYWNlKFwiLlwiLCBcIlwiKS5yZXBsYWNlKFwiLFwiLCBcIi5cIilcbiAgICAgICAgZWxzZTpcbiAgICAgICAgICAgIHMgPSBzLnJlcGxhY2UoXCIsXCIsIFwiXCIpXG4gICAgZWxpZiBcIixcIiBpbiBzOlxuICAgICAgICBzID0gcy5yZXBsYWNlKFwiLFwiLCBcIi5cIilcbiAgICBlbGlmIHMuY291bnQoXCIuXCIpID4gMTpcbiAgICAgICAgcyA9IHMucmVwbGFjZShcIi5cIiwgXCJcIilcbiAgICBlbGlmIFwiLlwiIGluIHMgYW5kIGxlbihzLnNwbGl0KFwiLlwiKVsxXSkgPT0gMzpcbiAgICAgICAgcyA9IHMucmVwbGFjZShcIi5cIiwgXCJcIilcbiAgICB0cnk6XG4gICAgICAgIHYgPSBEZWNpbWFsKHMpXG4gICAgZXhjZXB0IEludmFsaWRPcGVyYXRpb246XG4gICAgICAgIHJldHVybiBOb25lXG4gICAgaWYgbm90IHYuaXNfZmluaXRlKCk6XG4gICAgICAgIHJldHVybiBOb25lXG4gICAgY2VudHMgPSBpbnQoKHYgKiAxMDApLnF1YW50aXplKERlY2ltYWwoMSksIHJvdW5kaW5nPVJPVU5EX0hBTEZfRVZFTikpXG4gICAgcmV0dXJuIC1jZW50cyBpZiBuZWcgZWxzZSBjZW50c1xuXG5cbmRlZiBfY2F0ZWdvcnkoZGVzYywgY2VudHMpOlxuICAgIGQgPSBkZXNjLmxvd2VyKClcbiAgICBpZiBcInBpeFwiIGluIGQ6XG4gICAgICAgIHJldHVybiBcInRyYW5zZmVyZW5jaWFcIlxuICAgIGlmIFwidWJlclwiIGluIGQgb3IgXCJ0YXhpXCIgaW4gZCBvciBcIjk5XCIgaW4gZDpcbiAgICAgICAgcmV0dXJuIFwidHJhbnNwb3J0ZVwiXG4gICAgaWYgXCJtZXJjYWRvXCIgaW4gZCBvciBcInN1cGVyXCIgaW4gZCBvciBcInBhZGFyaWFcIiBpbiBkOlxuICAgICAgICByZXR1cm4gXCJhbGltZW50YWNhb1wiXG4gICAgaWYgXCJhbHVndWVsXCIgaW4gZCBvciBcImNvbmRvbWluaW9cIiBpbiBkOlxuICAgICAgICByZXR1cm4gXCJtb3JhZGlhXCJcbiAgICBpZiBcInNhbGFyaW9cIiBpbiBkIG9yIFwic2FsXHUwMGUxcmlvXCIgaW4gZDpcbiAgICAgICAgcmV0dXJuIFwicmVuZGFcIlxuICAgIHJldHVybiBcInJlY2VpdGFcIiBpZiBjZW50cyA+IDAgZWxzZSBcIm91dHJvc1wiXG5cblxuZGVmIF9mbXQoYyk6XG4gICAgc2lnbiA9IFwiLVwiIGlmIGMgPCAwIGVsc2UgXCJcIlxuICAgIHJldHVybiBmXCJ7c2lnbn17YWJzKGMpIC8vIDEwMH0ue2FicyhjKSAlIDEwMDowMmR9XCJcblxuXG5kZWYgY3N2X3JlcG9ydCh0ZXh0KTpcbiAgICByb3dzID0gW11cbiAgICBlcnJvcnMgPSAwXG4gICAgZm9yIHJhdyBpbiB0ZXh0LnNwbGl0bGluZXMoKTpcbiAgICAgICAgbGluZSA9IHJhdy5zdHJpcCgpXG4gICAgICAgIGlmIG5vdCBsaW5lIG9yIGxpbmUuc3RhcnRzd2l0aChcIiNcIik6XG4gICAgICAgICAgICBjb250aW51ZVxuICAgICAgICBpZiBsaW5lLmxvd2VyKCkuc3RhcnRzd2l0aChcImRhdGU7XCIpOlxuICAgICAgICAgICAgY29udGludWVcbiAgICAgICAgcGFydHMgPSBbcC5zdHJpcCgpIGZvciBwIGluIGxpbmUuc3BsaXQoXCI7XCIpXVxuICAgICAgICBpZiBsZW4ocGFydHMpICE9IDM6XG4gICAgICAgICAgICBlcnJvcnMgKz0gMVxuICAgICAgICAgICAgY29udGludWVcbiAgICAgICAgZCA9IF9wYXJzZV9kYXRlKHBhcnRzWzBdKVxuICAgICAgICBhID0gX3BhcnNlX2Ftb3VudChwYXJ0c1syXSlcbiAgICAgICAgaWYgZCBpcyBOb25lIG9yIGEgaXMgTm9uZTpcbiAgICAgICAgICAgIGVycm9ycyArPSAxXG4gICAgICAgICAgICBjb250aW51ZVxuICAgICAgICByb3dzLmFwcGVuZCgoZCwgcGFydHNbMV0sIGEpKVxuICAgIGFnZyA9IHt9XG4gICAgZ3JhbmQgPSAwXG4gICAgZm9yIGQsIGRlc2MsIGNlbnRzIGluIHJvd3M6XG4gICAgICAgIGtleSA9IChfY2F0ZWdvcnkoZGVzYywgY2VudHMpLCBmXCJ7ZC55ZWFyOjA0ZH0te2QubW9udGg6MDJkfVwiKVxuICAgICAgICBzbG90ID0gYWdnLnNldGRlZmF1bHQoa2V5LCBbMCwgMF0pXG4gICAgICAgIHNsb3RbMF0gKz0gMVxuICAgICAgICBzbG90WzFdICs9IGNlbnRzXG4gICAgICAgIGdyYW5kICs9IGNlbnRzXG4gICAgb3V0ID0gW1wiY2F0ZWdvcnksbW9udGgsY291bnQsdG90YWxcIl1cbiAgICBmb3IgKGNhdCwgbW9udGgpIGluIHNvcnRlZChhZ2cpOlxuICAgICAgICBuLCB0b3RhbCA9IGFnZ1soY2F0LCBtb250aCldXG4gICAgICAgIG91dC5hcHBlbmQoZlwie2NhdH0se21vbnRofSx7bn0se19mbXQodG90YWwpfVwiKVxuICAgIG91dC5hcHBlbmQoZlwiVE9UQUwsLHtsZW4ocm93cyl9LHtfZm10KGdyYW5kKX1cIilcbiAgICBpZiBlcnJvcnM6XG4gICAgICAgIG91dC5hcHBlbmQoZlwiIyBza2lwcGVkIHtlcnJvcnN9XCIpXG4gICAgcmV0dXJuIFwiXFxuXCIuam9pbihvdXQpICsgXCJcXG5cIlxuIn0=", "base64").toString("utf8"));
const work = mkdtempSync(join(tmpdir(), "h14-"));
mkdirSync(join(work, "orig", "ledger"), { recursive: true });
for (const [n, c] of Object.entries(ORIG)) writeFileSync(join(work, "orig", "ledger", n), c);
// ---------- fuzz
const DATES = ["2024-03-01", "2024-03-15", "2024-04-02", "2023-12-31", "2024-02-29", "01/03/2024", "15/04/2024", "31/12/2023", "2024-03-01T12:00", "2024-03-02 08:30:15", "2024-04-05T23:59:59", "2024-02-30", "31/04/2024", "2024-13-01", "ontem", "", " 2024-03-09 ", "2024/03/09", "1/3/2024", "29/02/2023"];
const DESCS = ["Uber", "UBER TRIP", "taxi99", "pop99", "99 taxi", "Mercado Livre", "supermercado", "Padaria do Ze", "Feira livre", "Aluguel", "Condominio", "condomínio", "salario", "Salário", "SALÁRIO", "salarios", "Pix Joao", "PIX", "farmacia Sao Joao", "Drogaria", "Netflix", "x;y", "", "mercado pix", "uber pix", "Presente", "a;b;c", "taxi", "Super Mercado", "pix salario", "feira pix"];
const AMTS = ["12", "-12,50", "(12,50)", "1.234,56", "1,234.56", "1.234", "12.345", "1.234.567", "R$ 45,90", "r$10", "-R$ 5,5", "12,50-", "0", "0,00", "0,005", "0,015", "0,125", "2,5", "2,505", "abc", "", "1e3", "NaN", "Infinity", "1,2,3", "--5", "+7", "12 ,5", "(R$ 3,00)", "1.5", "100.00", "7,999", "-0,004", "1.000", "10.50", "-1.234,5", "(1.000)", "5-", "-5-", "R$-9"];
const gen = () => {
  const lines = [];
  const n = ri(26);
  for (let i = 0; i < n; i++) {
    const r = R();
    if (r < 0.04) lines.push(pick(["date;description;amount", "Date;Description;Amount", "data;descricao;valor", "dates;x;1", "DATE; d; a"]));
    else if (r < 0.07) lines.push(pick(["# comentario", "", "   ", "  # x;y;z"]));
    else if (r < 0.14 && lines.length) lines.push(lines[ri(lines.length)]);
    else if (r < 0.2) lines.push([pick(DATES), pick(DESCS), pick(AMTS), "nota"].join(";"));
    else if (r < 0.24) lines.push([pick(DATES), pick(AMTS)].join(";"));
    else if (r < 0.27) lines.push(pick(["lixo", ";;", "a;b;c;d;e"]));
    else lines.push(pick(["", "  "]) + [pick(DATES), pick(DESCS), pick(AMTS)].join(pick([";", " ; ", ";"])) + pick(["", " "]));
  }
  return lines.join(pick(["\n", "\n", "\r\n"])) + pick(["", "\n"]);
};
const texts = Array.from({ length: 900 }, gen);
texts.push("", "\n", "date;description;amount\n", "# so comentario\n", "2024-03-01;Uber;-1\n2024-03-01;Uber;-1\n2024-03-01;Uber;-1,00\n");
const driver = `
import sys, json
sys.path.insert(0, sys.argv[1])
from ledger import csv_report, json_report, text_report
texts = json.load(sys.stdin)
out = []
for t in texts:
    r = []
    for f in (csv_report, json_report, text_report):
        try: r.append(f(t))
        except BaseException as e: r.append("ERR:" + type(e).__name__)
    out.append(r)
print(json.dumps(out))
`;
writeFileSync(join(work, "driver.py"), driver);
const runDriver = (root, input) => {
  const r = spawnSync("python3", [join(work, "driver.py"), root], { input: JSON.stringify(input), encoding: "utf8", timeout: 40000, maxBuffer: 1 << 28 });
  if (r.status !== 0) fail("python falhou: " + (r.stderr || "").split("\n").slice(-4).join(" "));
  return JSON.parse(r.stdout);
};
const ut = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests"], { encoding: "utf8", timeout: 30000 });
if (ut.status !== 0) fail("testes visíveis falham");
const A = runDriver(join(work, "orig"), texts), B = runDriver(process.cwd(), texts);
const names = ["csv", "json", "text"];
for (let i = 0; i < texts.length; i++) for (let k = 0; k < 3; k++) if (A[i][k] !== B[i][k]) fail(`${names[k]}_report diverge do original para a entrada ${JSON.stringify(texts[i]).slice(0, 400)}\n--- esperado\n${A[i][k].slice(0, 500)}\n--- obtido\n${B[i][k].slice(0, 500)}`);
// ---------- estrutura: nenhuma palavra-chave fora de categories.py
const lit = /padaria|condominio|farmacia|drogaria|aluguel|mercado/i;
for (const f of readdirSync("ledger")) if (f.endsWith(".py") && f !== "categories.py" && lit.test(readFileSync(join("ledger", f), "utf8"))) fail(`palavras-chave de categoria fora de categories.py: ledger/${f}`);
// ---------- extensão via registro
const ext = `
import sys, json
sys.path.insert(0, sys.argv[1])
from ledger import csv_report, json_report, text_report
from ledger import categories as C
T = "\\n".join(["2024-03-01;uber zzz;-10,00", "2024-03-02;zzz mercado;-5,00", "2024-03-03;plain;-1,00", "2024-03-04;zzz alone;-3,00", "2024-03-05;zzz plus;4,00", "2024-03-06;zero;0", "2024-03-07;Aluguel;-1500,00", "2024-03-08;Big thing;-1500,00"]) + "\\n"
def rep(): return [csv_report(T), json_report(T), text_report(T)]
out = {"base": rep()}
out["fmt"] = None
C.register("zzzcat", lambda tx: "zzz" in tx.description.lower(), priority=1000)
out["hi"] = rep()
C.unregister("zzzcat"); out["back1"] = rep()
C.register("zzzcat", lambda tx: "zzz" in tx.description.lower(), priority=-1000)
out["lo"] = rep()
C.unregister("zzzcat"); out["back2"] = rep()
C.register("zzzcat", lambda tx: "zzz" in tx.description.lower(), 1000, formats=("json",))
out["onlyjson"] = rep()
C.unregister("zzzcat")
C.register("big", lambda tx: tx.cents <= -100000 and tx.date.month == 3 and tx.description.startswith("Big"), 5)
out["big"] = rep()
C.unregister("big")
C.register("first", lambda tx: tx.description == "plain", 7)
C.register("second", lambda tx: tx.description == "plain", 7)
C.register("third", lambda tx: tx.description == "plain", 8, ("text",))
out["ties"] = rep()
C.unregister("first"); C.unregister("second"); C.unregister("third")
out["back3"] = rep()
try: C.register("bad", lambda tx: True, 0, formats=("xml",)); out["badfmt"] = "no error"
except ValueError: out["badfmt"] = "ValueError"
out["back4"] = rep()
print(json.dumps(out))
`;
writeFileSync(join(work, "ext.py"), ext);
const er = spawnSync("python3", [join(work, "ext.py"), process.cwd()], { encoding: "utf8", timeout: 30000 });
if (er.status !== 0) fail("registro: " + (er.stderr || "").split("\n").slice(-4).join(" "));
const E = JSON.parse(er.stdout);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const k of ["back1", "back2", "back3", "back4"]) if (!same(E[k], E.base)) fail(`unregister não restaurou o comportamento (${k})`);
if (E.badfmt !== "ValueError") fail("register com formato desconhecido deve levantar ValueError");
const j = (s) => JSON.parse(s);
const cat = (r, f) => j(r[1]).categories[f];
const csvCats = (r) => r[0].split("\n").slice(1).filter((l) => l && !l.startsWith("TOTAL")).map((l) => l.split(",")[0]);
// prioridade alta: zzz vence tudo, nos três formatos
{
  const r = E.hi;
  if (!r[0].includes("zzzcat,2024-03,4,-14.00")) fail("prioridade alta: csv sem zzzcat agregando 4 linhas -> " + r[0]);
  const z = cat(r, "zzzcat")["2024-03"];
  if (z.count !== 4 || z.total !== -1000 - 500 - 300 + 400) fail("prioridade alta: json zzzcat incorreto " + JSON.stringify(z));
  if (!r[2].includes("== zzzcat (4) ==")) fail("prioridade alta: text sem zzzcat");
  if (cat(r, "transporte") || cat(r, "alimentacao")) fail("prioridade alta: uber/mercado não deveriam sobrar");
}
// prioridade baixa: só substitui o fallback
{
  const r = E.lo;
  const z = cat(r, "zzzcat")["2024-03"];
  if (z.count !== 2 || z.total !== -300 + 400) fail("prioridade baixa: json " + JSON.stringify(z));
  if (!cat(r, "transporte") || !cat(r, "alimentacao")) fail("prioridade baixa não deve superar categorias existentes");
  if (!r[0].includes("zzzcat,2024-03,2,1.00")) fail("prioridade baixa: csv " + r[0]);
  if (!r[2].includes("== zzzcat (2) ==")) fail("prioridade baixa: text");
}
// só json
{
  const r = E.onlyjson;
  if (!same([r[0], r[2]], [E.base[0], E.base[2]])) fail("formats=('json',) alterou csv/text");
  if (!cat(r, "zzzcat")) fail("formats=('json',) não valeu no json");
}
// predicado com cents/date
for (const k of ["big"]) {
  const r = E[k];
  if (!csvCats(r).includes("big") || !cat(r, "big")) fail("predicado com cents/date/description não aplicado");
  if (r[0].split("\n").filter((l) => l.startsWith("big,")).length !== 1) fail("big deveria aparecer uma vez no csv");
}
// empates
{
  const r = E.ties;
  if (!csvCats(r).includes("first") || csvCats(r).includes("second")) fail("empate de prioridade: vence o primeiro registrado (csv)");
  if (!cat(r, "first") || cat(r, "second")) fail("empate de prioridade (json)");
  if (!r[2].includes("== third (1) ==") || r[2].includes("first")) fail("prioridade 8 só em text deveria vencer lá");
}
