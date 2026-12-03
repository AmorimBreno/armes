import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
const checkA = async (n, f) => { try { await f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 200)); } };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20240607);
const ri = (n) => Math.floor(R() * n);
const pick = (a) => a[ri(a.length)];
const load = (p) => import(pathToFileURL(process.cwd() + "/" + p).href + "?t=" + Math.random());
const O = await import("data:text/javascript;base64,Y29uc3Qgb3duID0gKG8sIGspID0+IE9iamVjdC5wcm90b3R5cGUuaGFzT3duUHJvcGVydHkuY2FsbChvLCBrKTsKY29uc3QgaXNPYmogPSAodikgPT4gdiAhPT0gbnVsbCAmJiB0eXBlb2YgdiA9PT0gIm9iamVjdCIgJiYgIUFycmF5LmlzQXJyYXkodik7CmNvbnN0IElEWCA9IC9eKDB8WzEtOV1bMC05XSopJC87CgpmdW5jdGlvbiBmYWlsKG1zZykgeyBjb25zdCBlID0gbmV3IEVycm9yKG1zZyk7IGUubmFtZSA9ICJQYXRjaEVycm9yIjsgdGhyb3cgZTsgfQoKZnVuY3Rpb24gc2V0T3duKG8sIGssIHYpIHsgT2JqZWN0LmRlZmluZVByb3BlcnR5KG8sIGssIHsgdmFsdWU6IHYsIHdyaXRhYmxlOiB0cnVlLCBlbnVtZXJhYmxlOiB0cnVlLCBjb25maWd1cmFibGU6IHRydWUgfSk7IH0KCmZ1bmN0aW9uIGNsb25lKHYpIHsKICBpZiAoQXJyYXkuaXNBcnJheSh2KSkgcmV0dXJuIHYubWFwKGNsb25lKTsKICBpZiAoaXNPYmoodikpIHsgY29uc3QgbyA9IHt9OyBmb3IgKGNvbnN0IGsgb2YgT2JqZWN0LmtleXModikpIHNldE93bihvLCBrLCBjbG9uZSh2W2tdKSk7IHJldHVybiBvOyB9CiAgcmV0dXJuIHY7Cn0KCmZ1bmN0aW9uIGVxdWFsKGEsIGIpIHsKICBpZiAoYSA9PT0gYikgcmV0dXJuIHRydWU7CiAgaWYgKEFycmF5LmlzQXJyYXkoYSkpIHJldHVybiBBcnJheS5pc0FycmF5KGIpICYmIGEubGVuZ3RoID09PSBiLmxlbmd0aCAmJiBhLmV2ZXJ5KCh4LCBpKSA9PiBlcXVhbCh4LCBiW2ldKSk7CiAgaWYgKGlzT2JqKGEpKSB7CiAgICBpZiAoIWlzT2JqKGIpKSByZXR1cm4gZmFsc2U7CiAgICBjb25zdCBrYSA9IE9iamVjdC5rZXlzKGEpLCBrYiA9IE9iamVjdC5rZXlzKGIpOwogICAgcmV0dXJuIGthLmxlbmd0aCA9PT0ga2IubGVuZ3RoICYmIGthLmV2ZXJ5KChrKSA9PiBvd24oYiwgaykgJiYgZXF1YWwoYVtrXSwgYltrXSkpOwogIH0KICByZXR1cm4gZmFsc2U7Cn0KCmZ1bmN0aW9uIHB0cihwKSB7CiAgaWYgKHR5cGVvZiBwICE9PSAic3RyaW5nIikgZmFpbCgicG9pbnRlciBtdXN0IGJlIGEgc3RyaW5nIik7CiAgaWYgKHAgPT09ICIiKSByZXR1cm4gW107CiAgaWYgKHBbMF0gIT09ICIvIikgZmFpbCgicG9pbnRlciBtdXN0IHN0YXJ0IHdpdGggLyIpOwogIHJldHVybiBwLnNsaWNlKDEpLnNwbGl0KCIvIikubWFwKCh0KSA9PiB7CiAgICBpZiAoL34oPyFbMDFdKS8udGVzdCh0KSkgZmFpbCgiYmFkIGVzY2FwZSIpOwogICAgcmV0dXJuIHQucmVwbGFjZSgvfjEvZywgIi8iKS5yZXBsYWNlKC9+MC9nLCAifiIpOwogIH0pOwp9CgpmdW5jdGlvbiBzdGVwKGN1ciwgdG9rKSB7CiAgaWYgKEFycmF5LmlzQXJyYXkoY3VyKSkgewogICAgaWYgKCFJRFgudGVzdCh0b2spIHx8IE51bWJlcih0b2spID49IGN1ci5sZW5ndGgpIGZhaWwoImJhZCBpbmRleCAiICsgdG9rKTsKICAgIHJldHVybiBjdXJbTnVtYmVyKHRvayldOwogIH0KICBpZiAoaXNPYmooY3VyKSkgeyBpZiAoIW93bihjdXIsIHRvaykpIGZhaWwoIm1pc3Npbmcga2V5ICIgKyB0b2spOyByZXR1cm4gY3VyW3Rva107IH0KICBmYWlsKCJjYW5ub3QgdHJhdmVyc2UgYSBwcmltaXRpdmUiKTsKfQoKZnVuY3Rpb24gZ2V0KHJvb3QsIHRva3MpIHsgbGV0IGMgPSByb290OyBmb3IgKGNvbnN0IHQgb2YgdG9rcykgYyA9IHN0ZXAoYywgdCk7IHJldHVybiBjOyB9CgpmdW5jdGlvbiBhZGQocm9vdCwgdG9rcywgdmFsdWUpIHsKICBpZiAoIXRva3MubGVuZ3RoKSByZXR1cm4gdmFsdWU7CiAgY29uc3QgcGFyZW50ID0gZ2V0KHJvb3QsIHRva3Muc2xpY2UoMCwgLTEpKSwgayA9IHRva3NbdG9rcy5sZW5ndGggLSAxXTsKICBpZiAoQXJyYXkuaXNBcnJheShwYXJlbnQpKSB7CiAgICBpZiAoayA9PT0gIi0iKSBwYXJlbnQucHVzaCh2YWx1ZSk7CiAgICBlbHNlIHsKICAgICAgaWYgKCFJRFgudGVzdChrKSB8fCBOdW1iZXIoaykgPiBwYXJlbnQubGVuZ3RoKSBmYWlsKCJiYWQgaW5kZXggIiArIGspOwogICAgICBwYXJlbnQuc3BsaWNlKE51bWJlcihrKSwgMCwgdmFsdWUpOwogICAgfQogIH0gZWxzZSBpZiAoaXNPYmoocGFyZW50KSkgc2V0T3duKHBhcmVudCwgaywgdmFsdWUpOwogIGVsc2UgZmFpbCgiY2Fubm90IGFkZCBpbnRvIGEgcHJpbWl0aXZlIik7CiAgcmV0dXJuIHJvb3Q7Cn0KCmZ1bmN0aW9uIHJlbW92ZShyb290LCB0b2tzKSB7CiAgaWYgKCF0b2tzLmxlbmd0aCkgZmFpbCgiY2Fubm90IHJlbW92ZSByb290Iik7CiAgY29uc3QgcGFyZW50ID0gZ2V0KHJvb3QsIHRva3Muc2xpY2UoMCwgLTEpKSwgayA9IHRva3NbdG9rcy5sZW5ndGggLSAxXTsKICBzdGVwKHBhcmVudCwgayk7CiAgaWYgKEFycmF5LmlzQXJyYXkocGFyZW50KSkgcGFyZW50LnNwbGljZShOdW1iZXIoayksIDEpOyBlbHNlIGRlbGV0ZSBwYXJlbnRba107CiAgcmV0dXJuIHJvb3Q7Cn0KCmNvbnN0IGhhcyA9IChvLCBrKSA9PiBrIGluIG8gJiYgT2JqZWN0LnByb3RvdHlwZS5oYXNPd25Qcm9wZXJ0eS5jYWxsKG8sIGspOwpjb25zdCBuZWVkID0gKG8sIGspID0+IHsgaWYgKCFoYXMobywgaykgfHwgb1trXSA9PT0gdW5kZWZpbmVkKSBmYWlsKCJtaXNzaW5nICIgKyBrKTsgcmV0dXJuIG9ba107IH07CgpleHBvcnQgZnVuY3Rpb24gYXBwbHlQYXRjaChkb2MsIHBhdGNoKSB7CiAgaWYgKCFBcnJheS5pc0FycmF5KHBhdGNoKSkgZmFpbCgicGF0Y2ggbXVzdCBiZSBhbiBhcnJheSIpOwogIGxldCByb290ID0gY2xvbmUoZG9jKTsKICBmb3IgKGNvbnN0IG8gb2YgcGF0Y2gpIHsKICAgIGlmICghaXNPYmoobykpIGZhaWwoIm9wZXJhdGlvbiBtdXN0IGJlIGFuIG9iamVjdCIpOwogICAgY29uc3QgdG9rcyA9IHB0cihuZWVkKG8sICJwYXRoIikpOwogICAgc3dpdGNoIChvLm9wKSB7CiAgICAgIGNhc2UgImFkZCI6IHJvb3QgPSBhZGQocm9vdCwgdG9rcywgY2xvbmUobmVlZChvLCAidmFsdWUiKSkpOyBicmVhazsKICAgICAgY2FzZSAicmVtb3ZlIjogcm9vdCA9IHJlbW92ZShyb290LCB0b2tzKTsgYnJlYWs7CiAgICAgIGNhc2UgInJlcGxhY2UiOiB7CiAgICAgICAgY29uc3QgdiA9IGNsb25lKG5lZWQobywgInZhbHVlIikpOwogICAgICAgIGlmICghdG9rcy5sZW5ndGgpIHsgcm9vdCA9IHY7IGJyZWFrOyB9CiAgICAgICAgY29uc3QgcGFyZW50ID0gZ2V0KHJvb3QsIHRva3Muc2xpY2UoMCwgLTEpKSwgayA9IHRva3NbdG9rcy5sZW5ndGggLSAxXTsKICAgICAgICBzdGVwKHBhcmVudCwgayk7CiAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkocGFyZW50KSkgcGFyZW50W051bWJlcihrKV0gPSB2OyBlbHNlIHNldE93bihwYXJlbnQsIGssIHYpOwogICAgICAgIGJyZWFrOwogICAgICB9CiAgICAgIGNhc2UgIm1vdmUiOiBjYXNlICJjb3B5IjogewogICAgICAgIGNvbnN0IGZyb20gPSBwdHIobmVlZChvLCAiZnJvbSIpKTsKICAgICAgICBjb25zdCB2YWwgPSBnZXQocm9vdCwgZnJvbSk7CiAgICAgICAgaWYgKG8ub3AgPT09ICJjb3B5IikgeyByb290ID0gYWRkKHJvb3QsIHRva3MsIGNsb25lKHZhbCkpOyBicmVhazsgfQogICAgICAgIGlmIChmcm9tLmxlbmd0aCA9PT0gdG9rcy5sZW5ndGggJiYgZnJvbS5ldmVyeSgodCwgaSkgPT4gdCA9PT0gdG9rc1tpXSkpIGJyZWFrOwogICAgICAgIGlmIChmcm9tLmxlbmd0aCA8IHRva3MubGVuZ3RoICYmIGZyb20uZXZlcnkoKHQsIGkpID0+IHQgPT09IHRva3NbaV0pKSBmYWlsKCJjYW5ub3QgbW92ZSBpbnRvIG93biBjaGlsZCIpOwogICAgICAgIHJvb3QgPSBhZGQocmVtb3ZlKHJvb3QsIGZyb20pLCB0b2tzLCB2YWwpOwogICAgICAgIGJyZWFrOwogICAgICB9CiAgICAgIGNhc2UgInRlc3QiOiBpZiAoIWVxdWFsKGdldChyb290LCB0b2tzKSwgbmVlZChvLCAidmFsdWUiKSkpIGZhaWwoInRlc3QgZmFpbGVkIik7IGJyZWFrOwogICAgICBkZWZhdWx0OiBmYWlsKCJ1bmtub3duIG9wIik7CiAgICB9CiAgfQogIHJldHVybiByb290Owp9Cg==");
let S;
try { S = await load("src/jsonpatch.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const J = (s) => JSON.parse(s);
const outcome = (m, doc, patch) => { const d = J(JSON.stringify(doc)); try { return canon(m.applyPatch(d, patch)); } catch (e) { return "ERR"; } };
// RFC 6902 apêndice A (e variações)
const rfc = [
  ['{"foo":"bar"}', '[{"op":"add","path":"/baz","value":"qux"}]', '{"baz":"qux","foo":"bar"}'],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/1","value":"qux"}]', '{"foo":["bar","qux","baz"]}'],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/2","value":"qux"}]', '{"foo":["bar","baz","qux"]}'],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/3","value":"qux"}]', "ERR"],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/01","value":"qux"}]', "ERR"],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/-1","value":"qux"}]', "ERR"],
  ['{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/-","value":"qux"}]', '{"foo":["bar","baz","qux"]}'],
  ['{"foo":["bar"]}', '[{"op":"add","path":"/-/x","value":1}]', "ERR"],
  ['{"foo":"bar"}', '[{"op":"add","path":"/a/b","value":1}]', "ERR"],
  ['{"baz":"qux","foo":"bar"}', '[{"op":"remove","path":"/baz"}]', '{"foo":"bar"}'],
  ['{"foo":["bar","qux","baz"]}', '[{"op":"remove","path":"/foo/1"}]', '{"foo":["bar","baz"]}'],
  ['{"foo":["bar"]}', '[{"op":"remove","path":"/foo/1"}]', "ERR"],
  ['{"foo":["bar"]}', '[{"op":"remove","path":"/foo/-"}]', "ERR"],
  ['{"a":1}', '[{"op":"remove","path":""}]', "ERR"],
  ['{"baz":"qux","foo":"bar"}', '[{"op":"replace","path":"/baz","value":"boo"}]', '{"baz":"boo","foo":"bar"}'],
  ['{"baz":"qux"}', '[{"op":"replace","path":"/nope","value":"boo"}]', "ERR"],
  ['{"a":[1,2]}', '[{"op":"replace","path":"/a/2","value":9}]', "ERR"],
  ['{"a":[1,2]}', '[{"op":"replace","path":"/a/1","value":9}]', '{"a":[1,9]}'],
  ['{"a":1}', '[{"op":"replace","path":"","value":[1]}]', '[1]'],
  ['{"foo":{"bar":"baz","waldo":"fred"},"qux":{"corge":"grault"}}', '[{"op":"move","from":"/foo/waldo","path":"/qux/thud"}]', '{"foo":{"bar":"baz"},"qux":{"corge":"grault","thud":"fred"}}'],
  ['{"foo":["all","grass","cows","eat"]}', '[{"op":"move","from":"/foo/1","path":"/foo/3"}]', '{"foo":["all","cows","eat","grass"]}'],
  ['{"foo":["all","grass","cows","eat"]}', '[{"op":"move","from":"/foo/3","path":"/foo/0"}]', '{"foo":["eat","all","grass","cows"]}'],
  ['{"foo":["a","b"]}', '[{"op":"move","from":"/foo/0","path":"/foo/2"}]', "ERR"],
  ['{"foo":["a","b"]}', '[{"op":"move","from":"/foo/0","path":"/foo/-"}]', '{"foo":["b","a"]}'],
  ['{"a":{"b":1}}', '[{"op":"move","from":"/a","path":"/a/c"}]', "ERR"],
  ['{"a":{"b":1}}', '[{"op":"move","from":"/a","path":"/a"}]', '{"a":{"b":1}}'],
  ['{"a":{"b":1}}', '[{"op":"move","from":"/zz","path":"/zz"}]', "ERR"],
  ['{"a":{"b":1}}', '[{"op":"move","from":"/a/b","path":"/a"}]', '{"a":1}'],
  ['{"a":{"b":1}}', '[{"op":"move","from":"","path":"/x"}]', "ERR"],
  ['{"a":{"b":1}}', '[{"op":"move","from":"/a","path":""}]', '{"b":1}'],
  ['{"a":[1,2,3]}', '[{"op":"move","from":"/a/0","path":"/a/-"}]', '{"a":[2,3,1]}'],
  ['{"a":["x","y"]}', '[{"op":"move","from":"/a/0","path":"/b"}]', '{"a":["y"],"b":"x"}'],
  ['{"a":{"b":[1]}}', '[{"op":"move","from":"/a/b","path":"/a/b/0"}]', "ERR"],
  ['{"foo":"bar"}', '[{"op":"copy","from":"/foo","path":"/baz"}]', '{"baz":"bar","foo":"bar"}'],
  ['{"a":{"b":[1]}}', '[{"op":"copy","from":"/a","path":"/c"},{"op":"add","path":"/c/b/-","value":2}]', '{"a":{"b":[1]},"c":{"b":[1,2]}}'],
  ['{"a":{"b":[1]}}', '[{"op":"copy","from":"","path":"/self"}]', '{"a":{"b":[1]},"self":{"a":{"b":[1]}}}'],
  ['{"a":1}', '[{"op":"copy","from":"/zz","path":"/b"}]', "ERR"],
  ['{"baz":"qux","foo":["a",2,"c"]}', '[{"op":"test","path":"/baz","value":"qux"},{"op":"test","path":"/foo/1","value":2}]', '{"baz":"qux","foo":["a",2,"c"]}'],
  ['{"baz":"qux"}', '[{"op":"test","path":"/baz","value":"bar"}]', "ERR"],
  ['{"baz":"qux"}', '[{"op":"test","path":"/missing","value":null}]', "ERR"],
  ['{"a":null}', '[{"op":"test","path":"/a","value":null}]', '{"a":null}'],
  ['{"a":1}', '[{"op":"test","path":"/a","value":"1"}]', "ERR"],
  ['{"a":{"x":1,"y":[1,{"z":2}]}}', '[{"op":"test","path":"/a","value":{"y":[1,{"z":2}],"x":1}}]', '{"a":{"x":1,"y":[1,{"z":2}]}}'],
  ['{"a":[1,2]}', '[{"op":"test","path":"/a","value":[2,1]}]', "ERR"],
  ['{"a":{"x":1}}', '[{"op":"test","path":"/a","value":{"x":1,"y":2}}]', "ERR"],
  ['{"a":[]}', '[{"op":"test","path":"/a","value":{}}]', "ERR"],
  ['{"a":0}', '[{"op":"test","path":"/a","value":-0}]', '{"a":0}'],
  ['{"a":1}', '[{"op":"test","path":"/a","value":1.0}]', '{"a":1}'],
  ['{"/":9,"~1":8,"a~b":7,"":6," ":5}', '[{"op":"test","path":"/~01","value":8},{"op":"test","path":"/~1","value":9},{"op":"test","path":"/a~0b","value":7},{"op":"test","path":"/","value":6},{"op":"test","path":"/ ","value":5}]', '{"":6," ":5,"/":9,"a~b":7,"~1":8}'],
  ['{"a":1}', '[{"op":"test","path":"/a~2","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"/a~","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"a","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"","value":{"a":1}}]', '{"a":1}'],
  ['{"a":1}', '[{"op":"add","path":"","value":{"b":2}}]', '{"b":2}'],
  ['{"a":1}', '[{"op":"add","path":"/b"}]', "ERR"],
  ['{"a":1}', '[{"op":"add","path":"/b","value":null}]', '{"a":1,"b":null}'],
  ['{"a":1}', '[{"op":"replace","path":"/a"}]', "ERR"],
  ['{"a":1}', '[{"op":"move","path":"/b"}]', "ERR"],
  ['{"a":1}', '[{"op":"copy","path":"/b"}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"/a"}]', "ERR"],
  ['{"a":1}', '[{"op":"add","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"frobnicate","path":"/a"}]', "ERR"],
  ['{"a":1}', '[{"path":"/a","value":1}]', "ERR"],
  ['{"a":1}', '[1]', "ERR"],
  ['{"a":1}', '[null]', "ERR"],
  ['{"a":1}', '{"op":"add"}', "ERR"],
  ['{"a":1}', '[]', '{"a":1}'],
  ['[1,2,3]', '[{"op":"add","path":"/0","value":0},{"op":"remove","path":"/3"}]', '[0,1,2]'],
  ['[1,2,3]', '[{"op":"add","path":"/1e0","value":0}]', "ERR"],
  ['[1,2,3]', '[{"op":"add","path":"/ 1","value":0}]', "ERR"],
  ['[1,2,3]', '[{"op":"add","path":"/+1","value":0}]', "ERR"],
  ['[1,2,3]', '[{"op":"add","path":"/1.0","value":0}]', "ERR"],
  ['[1,2,3]', '[{"op":"add","path":"/length","value":0}]', "ERR"],
  ['[1,2,3]', '[{"op":"replace","path":"/length","value":0}]', "ERR"],
  ['{"a":"str"}', '[{"op":"add","path":"/a/0","value":1}]', "ERR"],
  ['{"a":"str"}', '[{"op":"remove","path":"/a/0"}]', "ERR"],
  ['{"a":null}', '[{"op":"add","path":"/a/b","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"remove","path":"/toString"}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"/constructor","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"replace","path":"/hasOwnProperty","value":1}]', "ERR"],
  ['{"a":1}', '[{"op":"test","path":"/a/b","value":1}]', "ERR"],
  ['{"a":[{"b":1},{"b":2}]}', '[{"op":"remove","path":"/a/0/b"},{"op":"add","path":"/a/1/c","value":[]},{"op":"add","path":"/a/1/c/-","value":{"d":1}}]', '{"a":[{},{"b":2,"c":[{"d":1}]}]}'],
  // atomicidade: o 3º falha, nada fica
  ['{"a":[1,2,3],"b":{}}', '[{"op":"remove","path":"/a/0"},{"op":"add","path":"/b/x","value":1},{"op":"test","path":"/a/0","value":1}]', "ERR"],
];
for (const [d, p, e] of rfc) {
  const doc = J(d), patch = J(p);
  check(`${d} ${p} -> ${e}`, () => assert.equal(outcome(S, doc, patch), e));
  check(`[oráculo] ${d} ${p}`, () => assert.equal(outcome(O, doc, patch), e));
}
// __proto__ como chave comum
check("__proto__ add vira chave própria", () => {
  const out = S.applyPatch({}, J('[{"op":"add","path":"/__proto__","value":{"x":1}}]'));
  assert.equal(({}).x, undefined, "poluiu Object.prototype");
  assert.equal(Object.getPrototypeOf(out), Object.prototype, "mudou o protótipo do resultado");
  assert.deepEqual(Object.keys(out), ["__proto__"]);
  assert.equal(JSON.stringify(out), '{"__proto__":{"x":1}}');
});
check("__proto__ aninhado e doc com chave __proto__", () => {
  const doc = J('{"__proto__":{"a":1},"b":2}');
  const out = S.applyPatch(doc, J('[{"op":"add","path":"/__proto__/c","value":3},{"op":"copy","from":"/__proto__","path":"/d"},{"op":"remove","path":"/__proto__/a"}]'));
  assert.equal(JSON.stringify(out), '{"__proto__":{"c":3},"b":2,"d":{"a":1,"c":3}}');
  assert.equal(({}).c, undefined);
});
// imutabilidade e isolamento
check("não muta doc nem compartilha com patch", () => {
  const doc = J('{"a":{"b":[1,2]},"c":1}');
  const before = JSON.stringify(doc);
  const val = { k: [1] };
  const out = S.applyPatch(doc, [{ op: "add", path: "/x", value: val }, { op: "copy", from: "/a", path: "/y" }, { op: "move", from: "/c", path: "/z" }]);
  assert.equal(JSON.stringify(doc), before);
  val.k.push(2);
  assert.deepEqual(out.x, { k: [1] });
  out.y.b.push(99);
  assert.deepEqual(out.a.b, [1, 2]);
  assert.notEqual(out.a, doc.a);
});
check("falha não muta doc (profundo)", () => {
  const doc = J('{"a":{"b":[1,2,3]},"c":{"d":1}}');
  const before = JSON.stringify(doc);
  assert.throws(() => S.applyPatch(doc, J('[{"op":"remove","path":"/a/b/0"},{"op":"move","from":"/c/d","path":"/a/q"},{"op":"add","path":"/a/b/9","value":1}]')), Error);
  assert.equal(JSON.stringify(doc), before);
});
check("patch não mutado", () => {
  const patch = J('[{"op":"add","path":"/a","value":{"x":[1]}},{"op":"copy","from":"/a","path":"/b"}]');
  const b = JSON.stringify(patch);
  const out = S.applyPatch({}, patch);
  out.a.x.push(2);
  assert.equal(JSON.stringify(patch), b);
});
check("raiz primitiva", () => {
  assert.equal(S.applyPatch(5, [{ op: "replace", path: "", value: 6 }]), 6);
  assert.equal(S.applyPatch(null, [{ op: "add", path: "", value: { a: 1 } }]).a, 1);
  assert.throws(() => S.applyPatch(5, [{ op: "add", path: "/a", value: 1 }]), Error);
});
// fuzz
const rv = (d) => { const k = ri(d > 2 ? 4 : 7); if (k === 0) return ri(4); if (k === 1) return pick(["a", "b", "1"]); if (k === 2) return pick([null, true]); if (k === 3) return pick([0, 1.5]); if (k < 6) return Array.from({ length: ri(4) }, () => rv(d + 1)); const o = {}; for (let i = 0, n = ri(4); i < n; i++) o[pick(["a", "b", "c", "a/b", "m~n", "0", "1", "x"])] = rv(d + 1); return o; };
const esc = (t) => String(t).replace(/~/g, "~0").replace(/\//g, "~1");
const paths = (v, p = "", out = []) => { out.push(p); if (Array.isArray(v)) v.forEach((x, i) => paths(x, p + "/" + i, out)); else if (v && typeof v === "object") for (const k of Object.keys(v)) paths(v[k], p + "/" + esc(k), out); return out; };
const rp = (doc) => { const ps = paths(doc); let p = pick(ps); const k = ri(10); if (k === 0) p += "/-"; else if (k === 1) p += "/" + pick(["a", "0", "1", "2", "9", "x"]); else if (k === 2 && p) p = p.slice(0, p.lastIndexOf("/")) + "/" + pick(["0", "1", "2", "3", "-", "b"]); return p; };
const rop = (doc) => { const op = pick(["add", "add", "remove", "replace", "move", "copy", "test", "move"]); const o = { op, path: rp(doc) };
  if (op === "add" || op === "replace") o.value = rv(0); if (op === "test") o.value = ri(3) ? J(JSON.stringify(rv(0))) : rv(0); if (op === "move" || op === "copy") o.from = rp(doc);
  if (op === "test" && ri(2)) { const ps = rp(doc); o.path = ps; } return o; };
let nf = 0, errs = 0;
for (let i = 0; i < 700; i++) {
  const doc = rv(0), len = 1 + ri(4), patch = [];
  let cur = doc; for (let j = 0; j < len; j++) { const o = rop(cur); try { cur = O.applyPatch(J(JSON.stringify(cur)), [o]); patch.push(o); } catch { if (ri(12) === 0) patch.push(o); } } if (!patch.length) patch.push({ op: "test", path: "", value: doc });
  const exp = outcome(O, doc, patch), got = outcome(S, doc, patch);
  if (exp === "ERR") errs++;
  if (got !== exp && nf++ < 4) fails.push(`fuzz doc=${JSON.stringify(doc)} patch=${JSON.stringify(patch)} esperado ${exp}, veio ${got}`);
}

if (process.env.DBG) console.log("errs", errs, "of 700");

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
