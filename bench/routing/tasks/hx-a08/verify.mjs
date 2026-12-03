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
const O = await import("data:text/javascript;base64,Y29uc3QgUkUgPSAvXigoW146Lz8jXSspOik/KFwvXC8oW14vPyNdKikpPyhbXj8jXSopKFw/KFteI10qKSk/KCMoLiopKT8vczsKCmZ1bmN0aW9uIHNwbGl0KHMpIHsKICBjb25zdCBtID0gUkUuZXhlYyhzKTsKICByZXR1cm4geyBzY2hlbWU6IG1bMl0sIGF1dGhvcml0eTogbVs0XSwgcGF0aDogbVs1XSwgcXVlcnk6IG1bN10sIGZyYWdtZW50OiBtWzldIH07Cn0KCmZ1bmN0aW9uIHJlbW92ZURvdFNlZ21lbnRzKHBhdGgpIHsKICBsZXQgaW5wdXQgPSBwYXRoLCBvdXQgPSAiIjsKICB3aGlsZSAoaW5wdXQubGVuZ3RoKSB7CiAgICBpZiAoaW5wdXQuc3RhcnRzV2l0aCgiLi4vIikpIGlucHV0ID0gaW5wdXQuc2xpY2UoMyk7CiAgICBlbHNlIGlmIChpbnB1dC5zdGFydHNXaXRoKCIuLyIpKSBpbnB1dCA9IGlucHV0LnNsaWNlKDIpOwogICAgZWxzZSBpZiAoaW5wdXQuc3RhcnRzV2l0aCgiLy4vIikpIGlucHV0ID0gaW5wdXQuc2xpY2UoMik7CiAgICBlbHNlIGlmIChpbnB1dCA9PT0gIi8uIikgaW5wdXQgPSAiLyI7CiAgICBlbHNlIGlmIChpbnB1dC5zdGFydHNXaXRoKCIvLi4vIikgfHwgaW5wdXQgPT09ICIvLi4iKSB7CiAgICAgIGlucHV0ID0gaW5wdXQgPT09ICIvLi4iID8gIi8iIDogaW5wdXQuc2xpY2UoMyk7CiAgICAgIG91dCA9IG91dC5zbGljZSgwLCBNYXRoLm1heCgwLCBvdXQubGFzdEluZGV4T2YoIi8iKSkpOwogICAgfSBlbHNlIGlmIChpbnB1dCA9PT0gIi4iIHx8IGlucHV0ID09PSAiLi4iKSBpbnB1dCA9ICIiOwogICAgZWxzZSB7CiAgICAgIGNvbnN0IGkgPSBpbnB1dC5pbmRleE9mKCIvIiwgMSk7CiAgICAgIGNvbnN0IHNlZyA9IGkgPT09IC0xID8gaW5wdXQgOiBpbnB1dC5zbGljZSgwLCBpKTsKICAgICAgb3V0ICs9IHNlZzsKICAgICAgaW5wdXQgPSBpbnB1dC5zbGljZShzZWcubGVuZ3RoKTsKICAgIH0KICB9CiAgcmV0dXJuIG91dDsKfQoKZnVuY3Rpb24gcmVjb21wb3NlKHQpIHsKICBsZXQgcyA9ICIiOwogIGlmICh0LnNjaGVtZSAhPT0gdW5kZWZpbmVkKSBzICs9IHQuc2NoZW1lICsgIjoiOwogIGlmICh0LmF1dGhvcml0eSAhPT0gdW5kZWZpbmVkKSBzICs9ICIvLyIgKyB0LmF1dGhvcml0eTsKICBzICs9IHQucGF0aDsKICBpZiAodC5xdWVyeSAhPT0gdW5kZWZpbmVkKSBzICs9ICI/IiArIHQucXVlcnk7CiAgaWYgKHQuZnJhZ21lbnQgIT09IHVuZGVmaW5lZCkgcyArPSAiIyIgKyB0LmZyYWdtZW50OwogIHJldHVybiBzOwp9CgpleHBvcnQgZnVuY3Rpb24gcmVzb2x2ZShiYXNlLCByZWYpIHsKICBjb25zdCBCID0gc3BsaXQoU3RyaW5nKGJhc2UpKTsKICBpZiAoQi5zY2hlbWUgPT09IHVuZGVmaW5lZCkgdGhyb3cgbmV3IEVycm9yKCJiYXNlIG11c3QgYmUgYWJzb2x1dGUiKTsKICBjb25zdCBSID0gc3BsaXQoU3RyaW5nKHJlZikpOwogIGNvbnN0IFQgPSB7fTsKICBpZiAoUi5zY2hlbWUgIT09IHVuZGVmaW5lZCkgewogICAgVC5zY2hlbWUgPSBSLnNjaGVtZTsgVC5hdXRob3JpdHkgPSBSLmF1dGhvcml0eTsgVC5wYXRoID0gcmVtb3ZlRG90U2VnbWVudHMoUi5wYXRoKTsgVC5xdWVyeSA9IFIucXVlcnk7CiAgfSBlbHNlIHsKICAgIGlmIChSLmF1dGhvcml0eSAhPT0gdW5kZWZpbmVkKSB7CiAgICAgIFQuYXV0aG9yaXR5ID0gUi5hdXRob3JpdHk7IFQucGF0aCA9IHJlbW92ZURvdFNlZ21lbnRzKFIucGF0aCk7IFQucXVlcnkgPSBSLnF1ZXJ5OwogICAgfSBlbHNlIHsKICAgICAgaWYgKFIucGF0aCA9PT0gIiIpIHsKICAgICAgICBULnBhdGggPSBCLnBhdGg7CiAgICAgICAgVC5xdWVyeSA9IFIucXVlcnkgIT09IHVuZGVmaW5lZCA/IFIucXVlcnkgOiBCLnF1ZXJ5OwogICAgICB9IGVsc2UgewogICAgICAgIGlmIChSLnBhdGguc3RhcnRzV2l0aCgiLyIpKSBULnBhdGggPSByZW1vdmVEb3RTZWdtZW50cyhSLnBhdGgpOwogICAgICAgIGVsc2UgewogICAgICAgICAgY29uc3QgbWVyZ2VkID0gQi5hdXRob3JpdHkgIT09IHVuZGVmaW5lZCAmJiBCLnBhdGggPT09ICIiID8gIi8iICsgUi5wYXRoIDogQi5wYXRoLnNsaWNlKDAsIEIucGF0aC5sYXN0SW5kZXhPZigiLyIpICsgMSkgKyBSLnBhdGg7CiAgICAgICAgICBULnBhdGggPSByZW1vdmVEb3RTZWdtZW50cyhtZXJnZWQpOwogICAgICAgIH0KICAgICAgICBULnF1ZXJ5ID0gUi5xdWVyeTsKICAgICAgfQogICAgICBULmF1dGhvcml0eSA9IEIuYXV0aG9yaXR5OwogICAgfQogICAgVC5zY2hlbWUgPSBCLnNjaGVtZTsKICB9CiAgVC5mcmFnbWVudCA9IFIuZnJhZ21lbnQ7CiAgcmV0dXJuIHJlY29tcG9zZShUKTsKfQoKY29uc3QgVU5SRVNFUlZFRCA9IC9eW0EtWmEtejAtOVwtLl9+XSQvOwpmdW5jdGlvbiBwY3QocykgewogIHJldHVybiBzLnJlcGxhY2UoLyUoWzAtOUEtRmEtZl17Mn0pL2csIChtLCBoKSA9PiB7CiAgICBjb25zdCBjID0gU3RyaW5nLmZyb21DaGFyQ29kZShwYXJzZUludChoLCAxNikpOwogICAgcmV0dXJuIFVOUkVTRVJWRUQudGVzdChjKSA/IGMgOiAiJSIgKyBoLnRvVXBwZXJDYXNlKCk7CiAgfSk7Cn0KCmNvbnN0IERFRkFVTFRfUE9SVCA9IHsgaHR0cDogIjgwIiwgaHR0cHM6ICI0NDMiLCB3czogIjgwIiwgd3NzOiAiNDQzIiwgZnRwOiAiMjEiIH07CmNvbnN0IEVNUFRZX1BBVEhfU0xBU0ggPSBuZXcgU2V0KFsiaHR0cCIsICJodHRwcyIsICJ3cyIsICJ3c3MiLCAiZnRwIl0pOwoKZXhwb3J0IGZ1bmN0aW9uIG5vcm1hbGl6ZSh1cmwpIHsKICBjb25zdCBVID0gc3BsaXQoU3RyaW5nKHVybCkpOwogIGlmIChVLnNjaGVtZSA9PT0gdW5kZWZpbmVkKSB0aHJvdyBuZXcgRXJyb3IoInVybCBtdXN0IGJlIGFic29sdXRlIik7CiAgY29uc3Qgc2NoZW1lID0gVS5zY2hlbWUudG9Mb3dlckNhc2UoKTsKICBjb25zdCBUID0geyBzY2hlbWUgfTsKICBpZiAoVS5hdXRob3JpdHkgIT09IHVuZGVmaW5lZCkgewogICAgbGV0IGEgPSBVLmF1dGhvcml0eSwgdXNlcmluZm8gPSAiIjsKICAgIGNvbnN0IGF0ID0gYS5sYXN0SW5kZXhPZigiQCIpOwogICAgaWYgKGF0ICE9PSAtMSkgeyB1c2VyaW5mbyA9IHBjdChhLnNsaWNlKDAsIGF0KSkgKyAiQCI7IGEgPSBhLnNsaWNlKGF0ICsgMSk7IH0KICAgIGxldCBob3N0ID0gYSwgcG9ydCA9ICIiOwogICAgY29uc3QgbSA9IC9eKC4qPykoPzo6KFxkKikpPyQvLmV4ZWMoYSk7CiAgICBpZiAoYS5zdGFydHNXaXRoKCJbIikpIHsKICAgICAgY29uc3QgY2xvc2UgPSBhLmluZGV4T2YoIl0iKTsKICAgICAgaG9zdCA9IGEuc2xpY2UoMCwgY2xvc2UgKyAxKTsKICAgICAgY29uc3QgcmVzdCA9IGEuc2xpY2UoY2xvc2UgKyAxKTsKICAgICAgcG9ydCA9IHJlc3Quc3RhcnRzV2l0aCgiOiIpID8gcmVzdC5zbGljZSgxKSA6ICIiOwogICAgfSBlbHNlIGlmIChtKSB7IGhvc3QgPSBtWzFdOyBwb3J0ID0gbVsyXSA/PyAiIjsgfQogICAgaG9zdCA9IGhvc3QudG9Mb3dlckNhc2UoKTsKICAgIGlmIChwb3J0ID09PSAiIiB8fCAoREVGQVVMVF9QT1JUW3NjaGVtZV0gIT09IHVuZGVmaW5lZCAmJiBOdW1iZXIocG9ydCkgPT09IE51bWJlcihERUZBVUxUX1BPUlRbc2NoZW1lXSkgJiYgL15cZCskLy50ZXN0KHBvcnQpKSkgcG9ydCA9ICIiOwogICAgVC5hdXRob3JpdHkgPSB1c2VyaW5mbyArIGhvc3QgKyAocG9ydCA/ICI6IiArIHBvcnQgOiAiIik7CiAgfQogIGxldCBwYXRoID0gcGN0KFUucGF0aCk7CiAgaWYgKFQuYXV0aG9yaXR5ICE9PSB1bmRlZmluZWQgfHwgcGF0aC5zdGFydHNXaXRoKCIvIikpIHBhdGggPSByZW1vdmVEb3RTZWdtZW50cyhwYXRoKTsKICBpZiAoVC5hdXRob3JpdHkgIT09IHVuZGVmaW5lZCAmJiBwYXRoID09PSAiIiAmJiBFTVBUWV9QQVRIX1NMQVNILmhhcyhzY2hlbWUpKSBwYXRoID0gIi8iOwogIFQucGF0aCA9IHBhdGg7CiAgVC5xdWVyeSA9IFUucXVlcnkgPT09IHVuZGVmaW5lZCA/IHVuZGVmaW5lZCA6IHBjdChVLnF1ZXJ5KTsKICBULmZyYWdtZW50ID0gVS5mcmFnbWVudCA9PT0gdW5kZWZpbmVkID8gdW5kZWZpbmVkIDogcGN0KFUuZnJhZ21lbnQpOwogIHJldHVybiByZWNvbXBvc2UoVCk7Cn0K");
let S;
try { S = await load("src/url.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
const B = "http://a/b/c/d;p?q";
const rfc = [
  ["g:h", "g:h"], ["g", "http://a/b/c/g"], ["./g", "http://a/b/c/g"], ["g/", "http://a/b/c/g/"], ["/g", "http://a/g"], ["//g", "http://g"], ["?y", "http://a/b/c/d;p?y"], ["g?y", "http://a/b/c/g?y"],
  ["#s", "http://a/b/c/d;p?q#s"], ["g#s", "http://a/b/c/g#s"], ["g?y#s", "http://a/b/c/g?y#s"], [";x", "http://a/b/c/;x"], ["g;x", "http://a/b/c/g;x"], ["g;x?y#s", "http://a/b/c/g;x?y#s"],
  ["", "http://a/b/c/d;p?q"], [".", "http://a/b/c/"], ["./", "http://a/b/c/"], ["..", "http://a/b/"], ["../", "http://a/b/"], ["../g", "http://a/b/g"], ["../..", "http://a/"], ["../../", "http://a/"], ["../../g", "http://a/g"],
  ["../../../g", "http://a/g"], ["../../../../g", "http://a/g"], ["/./g", "http://a/g"], ["/../g", "http://a/g"], ["g.", "http://a/b/c/g."], [".g", "http://a/b/c/.g"], ["g..", "http://a/b/c/g.."], ["..g", "http://a/b/c/..g"],
  ["./../g", "http://a/b/g"], ["./g/.", "http://a/b/c/g/"], ["g/./h", "http://a/b/c/g/h"], ["g/../h", "http://a/b/c/h"], ["g;x=1/./y", "http://a/b/c/g;x=1/y"], ["g;x=1/../y", "http://a/b/c/y"],
  ["g?y/./x", "http://a/b/c/g?y/./x"], ["g?y/../x", "http://a/b/c/g?y/../x"], ["g#s/./x", "http://a/b/c/g#s/./x"], ["g#s/../x", "http://a/b/c/g#s/../x"], ["http:g", "http:g"],
  // extras
  ["g?", "http://a/b/c/g?"], ["#", "http://a/b/c/d;p?q#"], ["?", "http://a/b/c/d;p?"], ["//g?", "http://g?"], ["//", "http://"], ["//g/../h", "http://g/h"], ["http://x/a/../b/./c", "http://x/b/c"], ["HTTP://X/a/../b", "HTTP://X/b"],
  ["mailto:a@b.c", "mailto:a@b.c"], ["urn:x:y/../z", "urn:/z"], ["/a/b/c/./../../g", "http://a/a/g"], ["a/b/../../..", "http://a/b/"], ["a/b/../../../..", "http://a/"], ["..//g", "http://a/b//g"], ["g//h", "http://a/b/c/g//h"],
  ["../../../..", "http://a/"], [".//", "http://a/b/c//"], ["/.", "http://a/"], ["/..", "http://a/"], ["g/..", "http://a/b/c/"], ["g/../..", "http://a/b/"], ["%2e/g", "http://a/b/c/%2e/g"], ["a:b/../c", "a:/c"],
  ["g?y#s?z#t", "http://a/b/c/g?y#s?z#t"], ["?a?b", "http://a/b/c/d;p?a?b"], ["/g?q#", "http://a/g?q#"], ["x@y", "http://a/b/c/x@y"], [":g", "http://a/b/c/:g"].slice(0, 1).concat(["http://a/b/c/:g"]),
];
for (const [r, e] of rfc) {
  check(`resolve(${JSON.stringify(B)}, ${JSON.stringify(r)}) = ${e}`, () => assert.equal(S.resolve(B, r), e));
  check(`[oráculo] ${r}`, () => assert.equal(O.resolve(B, r), e));
}
const bases = [
  ["http://a", "g", "http://a/g"], ["http://a", "../g", "http://a/g"], ["http://a", "", "http://a"], ["http://a", "?y", "http://a?y"], ["http://a", "#f", "http://a#f"], ["http://a?q", "#f", "http://a?q#f"],
  ["http://a/b/c/d;p?q#frag", "g", "http://a/b/c/g"], ["http://a/b/c/d;p?q#frag", "", "http://a/b/c/d;p?q"], ["http://a/b/c/d;p?q#frag", "#", "http://a/b/c/d;p?q#"],
  ["mailto:x@y", "z@w", "mailto:z@w"], ["urn:a:b/c", "d", "urn:a:b/d"], ["urn:a:b", "d", "urn:d"], ["file:///a/b/c", "../d", "file:///a/d"], ["file:///a/b/c", "/d", "file:///d"], ["file:///a/b", "//h/x", "file://h/x"],
  ["http://u:p@h:8/a/b", "c", "http://u:p@h:8/a/c"], ["http://h/a/b/", "../../../x", "http://h/x"], ["http://h/a/b/.", "c", "http://h/a/b/c"], ["http://h/a/b/..", "c", "http://h/a/b/c"], ["http://h/a//b", "c", "http://h/a//c"],
  ["x:", "y", "x:y"], ["x:/a/b", "c", "x:/a/c"], ["x:a/b", "c", "x:a/c"], ["x://h", "/p", "x://h/p"], ["x://h?q", "p", "x://h/p"],
];
for (const [b, r, e] of bases) check(`resolve(${JSON.stringify(b)}, ${JSON.stringify(r)}) = ${e}`, () => assert.equal(S.resolve(b, r), e));
for (const bad of ["", "a/b", "//h/x", "/x", "?q", "#f"]) check("base inválida " + JSON.stringify(bad), () => assert.throws(() => S.resolve(bad, "g"), Error));
const norm = [
  ["HTTP://Example.COM:80/a/./b/../c", "http://example.com/a/c"], ["http://example.com", "http://example.com/"], ["http://example.com?x", "http://example.com/?x"], ["http://example.com#f", "http://example.com/#f"],
  ["https://EXAMPLE.com:443/", "https://example.com/"], ["https://example.com:8443/", "https://example.com:8443/"], ["http://example.com:443/", "http://example.com:443/"], ["http://example.com:/p", "http://example.com/p"],
  ["ws://h:80", "ws://h/"], ["wss://h:443/x", "wss://h/x"], ["ftp://h:21/x", "ftp://h/x"], ["ftp://h:80/x", "ftp://h:80/x"],
  ["http://example.com/%7euser/%41b", "http://example.com/~user/Ab"], ["http://example.com/a%2fb", "http://example.com/a%2Fb"], ["http://example.com/a%2Fb%3a", "http://example.com/a%2Fb%3A"],
  ["http://example.com/%e2%82%ac", "http://example.com/%E2%82%AC"], ["http://example.com/%zz%4", "http://example.com/%zz%4"], ["http://example.com/a%20b", "http://example.com/a%20b"], ["http://example.com/%2D%2E%5F%7E", "http://example.com/-._~"],
  ["http://example.com/?q=%7e%2f&r=%41", "http://example.com/?q=~%2F&r=A"], ["http://example.com/#%7e%2f", "http://example.com/#~%2F"], ["http://example.com/?", "http://example.com/?"], ["http://example.com/#", "http://example.com/#"], ["http://example.com?#", "http://example.com/?#"],
  ["http://User%3a:Pa%7es@Example.com/", "http://User%3A:Pa~s@example.com/"], ["http://u@h:80/", "http://u@h/"],
  ["http://[::1]:80/a", "http://[::1]/a"], ["http://[2001:DB8::1]:8080/", "http://[2001:db8::1]:8080/"], ["HTTP://[::FFFF:1.2.3.4]/", "http://[::ffff:1.2.3.4]/"],
  ["http://h/a/b/../../../c", "http://h/c"], ["http://h/a/b/./", "http://h/a/b/"], ["http://h/a/b/.", "http://h/a/b/"], ["http://h/a/b/..", "http://h/a/"], ["http://h//a/../b", "http://h//b"], ["http://h/a?x=/../y", "http://h/a?x=/../y"], ["http://h/a#/../y", "http://h/a#/../y"],
  ["MAILTO:Joe@Example.COM", "mailto:Joe@Example.COM"], ["urn:ISBN:0451450523", "urn:ISBN:0451450523"], ["urn:a/../b", "urn:a/../b"], ["file:///a/./b/../c", "file:///a/c"], ["file://HOST/A", "file://host/A"], ["foo://H/%7e", "foo://h/~"], ["foo://h", "foo://h"],
  ["x:/a/./b", "x:/a/b"], ["x:a/./b", "x:a/./b"], ["http://h/%2e/a/%2E%2E/b", "http://h/b"],
];
for (const [u, e] of norm) {
  check(`normalize(${JSON.stringify(u)}) = ${e}`, () => assert.equal(S.normalize(u), e));
  check(`[oráculo] n ${u}`, () => assert.equal(O.normalize(u), e));
  check(`idempotente ${u}`, () => assert.equal(S.normalize(S.normalize(u)), S.normalize(u)));
}
for (const bad of ["", "a/b", "//h", "/x", "?q"]) check("normalize inválida " + JSON.stringify(bad), () => assert.throws(() => S.normalize(bad), Error));
// fuzz
const seg = () => pick(["a", "b", "..", ".", "c.d", "e;x", "%41", "%7e", "%2e", "g", "", "...", "x y".replace(" ", "")]);
const path = (abs) => (abs ? "/" : "") + Array.from({ length: ri(6) }, seg).join("/") + (ri(3) === 0 ? "/" : "");
const tail = () => (ri(2) ? "?" + pick(["", "q", "a=1&b=%7e", "/./x", "../"]) : "") + (ri(3) === 0 ? "#" + pick(["", "f", "/../x", "%2f"]) : "");
const aut = () => pick(["h", "H.Com", "u:p@h:81", "h:80", "[::1]", "h:", "x%7e"]);
const absU = () => { const k = ri(5); const sc = pick(["http", "HTTPS", "ftp", "x", "urn", "file", "mailto"]); if (k === 0) return sc + ":" + path(ri(2) === 1) + tail(); return sc + "://" + aut() + (ri(6) ? path(true) : "") + tail(); };
const refU = () => { const k = ri(9); if (k === 0) return absU(); if (k === 1) return "//" + aut() + (ri(2) ? path(true) : "") + tail(); if (k === 2) return "?" + pick(["y", "", "a/./b"]) + (ri(2) ? "#s" : ""); if (k === 3) return "#" + pick(["s", "", "/../"]); if (k === 4) return ""; if (k === 5) return path(true) + tail(); return path(false) + tail(); };
let nf = 0;
for (let i = 0; i < 1200; i++) {
  const b = absU(), r = refU();
  let g; try { g = S.resolve(b, r); } catch (e) { g = "THROW " + e.message; }
  const e = O.resolve(b, r);
  if (g !== e && nf++ < 5) fails.push(`fuzz resolve(${JSON.stringify(b)}, ${JSON.stringify(r)}) esperado ${JSON.stringify(e)}, veio ${JSON.stringify(g)}`);
}
for (let i = 0; i < 800; i++) {
  const u = absU() + (ri(5) === 0 ? "%7E" : "");
  let g; try { g = S.normalize(u); } catch (e) { g = "THROW " + e.message; }
  const e = O.normalize(u);
  if (g !== e && nf++ < 8) fails.push(`fuzz normalize(${JSON.stringify(u)}) esperado ${JSON.stringify(e)}, veio ${JSON.stringify(g)}`);
}

if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
