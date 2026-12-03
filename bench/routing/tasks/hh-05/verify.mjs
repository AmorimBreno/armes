import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
const fails = [];
const check = (n, f) => { try { f(); } catch (e) { if (fails.length < 12) fails.push(n + ": " + String(e && e.message).split("\n")[0].slice(0, 260)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const load = (p) => import(pathToFileURL(resolve(p)).href + "?t=" + Math.random());
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((kk) => [kk, v[kk]])) : v));
const hash = (x) => createHash("sha1").update(canon(x)).digest("hex").slice(0, 10);
function makeCases() {
  const R = rng(20250607);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const item = (i) => ({ sku: "S" + i, qty: pick([1, 1, 2, 3, 5, 9, 10, 11, 20, 49, 50, 51, 120]), unitCents: pick([0, 99, 250, 1000, 1999, 4990, 12500]), category: pick([undefined, "general", "bulk", "bulk", "heavy", "book"]) });
  const order = () => {
    const o = { items: Array.from({ length: ri(1, 5) }, (_, i) => item(i)) };
    if (R() < 0.85) o.customer = { id: "c" + ri(1, 99), tier: pick([undefined, "gold", "silver", "bronze", "platinum"]), state: pick(["SP", "rj", "MG", "BA", "", undefined, "sp"]), isCompany: R() < 0.3, ordersCount: pick([0, 0, 1, 5, undefined]), taxExempt: pick([undefined, false, true, "yes"]) };
    if (R() < 0.8) o.shipping = { method: pick(["standard", "standard", "express", "pickup", undefined]), zone: pick([undefined, 1, 2, 3, 5]) };
    if (R() < 0.55) o.coupon = pick(["WELCOME10", "welcome10", "BULK5", "FREESHIP", "freeship", "FREESHIP", "BOGUS", ""]);
    return o;
  };
  const orders = [];
  for (let i = 0; i < 520; i++) {
    const o = order();
    const k = R();
    if (k < 0.02) orders.push(null);
    else if (k < 0.04) orders.push({ ...o, items: [] });
    else if (k < 0.06) { o.items[0].qty = pick([0, -1, 1.5, "3"]); orders.push(o); }
    else if (k < 0.08) { o.items[o.items.length - 1].unitCents = pick([-5, 10.5, "9"]); orders.push(o); }
    else if (k < 0.1) { o.shipping = { method: pick(["drone", "standard"]), zone: pick([0, 2.5, -1, 1]) }; orders.push(o); }
    else orders.push(o);
  }
  const quotes = Array.from({ length: 160 }, () => (R() < 0.05 ? undefined : Array.from({ length: ri(0, 4) }, (_, i) => ({ sku: "Q" + i, qty: pick([1, 5, 10, 11, 50, 51, 100]), unitCents: pick([100, 333, 1999]) }))));
  const descs = Array.from({ length: 200 }, () => { const o = order(); if (R() < 0.08) o.items = []; if (R() < 0.05) o.items[0].qty = 0; return R() < 0.03 ? null : o; });
  const batches = Array.from({ length: 10 }, () => Array.from({ length: 12 }, () => (R() < 0.15 ? { items: [] } : order())));
  const tail = order();
  return { orders, quotes, descs, batches, tail };
}
function runAll(api) {
  const { priceOrder, resetInvoiceCounter, quoteItems, renderInvoice, dailyReport, describeCoupon } = api;
  const c = makeCases();
  const out = [];
  resetInvoiceCounter();
  for (const o of c.orders) {
    let r; try { r = priceOrder(o); r = [r, renderInvoice(r)]; } catch (e) { r = { error: e.message }; }
    out.push(r);
  }
  for (const q of c.quotes) { let r; try { r = quoteItems(q); } catch (e) { r = { error: e.message }; } out.push(r); }
  for (const d of c.descs) { let r; try { r = describeCoupon(d); } catch (e) { r = { error: e.message }; } out.push(r); }
  for (const b of c.batches) out.push(dailyReport(b));
  resetInvoiceCounter();
  out.push(priceOrder(c.tail));
  out.push(priceOrder(c.tail));
  return out;
}

const GOLDEN = ["01138c7ecc","92c12cf91d","618b8fd237","1b7a714e45","3146ef1383","31eb6c1420","1dc4b0adf9","c36d9f5d60","14285b06f0","eba61032c9","7c09dad5b4","fe6ba8216d","3ec3b1be0e","e832804969","f34f3b986f","0b7153e28e","494714c0bc","8df17fd5ea","fdcc8dc0c4","7c100ec17e","7a49b9044f","04095a39bc","194ee4e4b0","9131a80280","5faab5e4b6","2d2395172d","92c12cf91d","47d4f6eb23","477b6c887f","457a96e0c8","3c98e0b58d","e51ecb21cb","138bb7ec5a","df1182fb93","3bde5741fd","6bf828be63","b77766ec49","c1fcba66ec","618b8fd237","ff23b12532","08a2207939","2d521d9724","9b8f5b1259","9402cf0f0d","5c198931f5","86302876a1","92c12cf91d","e90d017fe2","552683646d","85a332c24e","4c311f688a","63e3199394","5277db0a2d","52ba1a0068","8e6b2fa6b0","119f27f40b","c90329202f","991fc5d635","618b8fd237","0556c55df1","614952cbfe","1190a5226d","021d236e5d","3b3ed1a59e","618b8fd237","6ee2ca182b","f89a1300fb","60cdd24788","92c12cf91d","92c12cf91d","aa46672bec","2caa3bd76e","3e59e91f53","b1c3173f09","8eab6bcfd2","c54c910e37","07af740486","cb0ba1556e","e8ba721c28","9e16cadadd","86aac41231","fb9f8733df","d777b380d1","8cda89c567","b704e4a37d","168522b901","5fa1fb6239","6bf828be63","92c12cf91d","8057e3ebec","1ef65a8127","11ce96fefb","517d3c1c3b","868090a66c","755c6d1888","da3ddf81aa","5af74501b3","f44ecfb53c","92c12cf91d","9890714310","24a4a2f4b6","02cb625af9","4a87c09aa1","4041d7aaac","f84d0f4806","a9b2f56658","7747f62dcb","2957d255ec","40c3a5b9f6","8d99b219a8","8177f06cc7","8579d9f8ca","56c39aea20","6bf828be63","4013b919d9","231ca8a589","04f4ee7b07","e46e5df039","be81b9adef","70663eff52","abfb7b5fd9","f0bd2a7136","9af51a1086","e9fd18a19b","065f26c029","3f79d1bb29","0e4d0142c4","618b8fd237","da256a1cba","52fd328f85","856ac34479","861585c3dc","618b8fd237","413f707e09","6dc37e7d7d","8b527bed89","92c12cf91d","5caba54958","1c4c9ad0d4","1726db5bce","87a4cd18be","11fc5d9b1d","14afbc972f","a8b051a687","1b8f1271af","84170de13d","aa2a58ecc6","4dd613dbbf","fca2cd4c7f","11aa6f9136","38f00e3caf","715d725490","618b8fd237","de842d5ce5","4b4699a59b","558ae3b43d","618b8fd237","fbf6ff0ac7","df927aa82b","bca9371a55","8ca7034a68","0a7f8d528e","92c12cf91d","92c12cf91d","238ba86237","d8c7254955","f2fe898f0c","7c6a6fb136","6a946649a0","9dba22c76b","552683646d","270f57727d","db252b1b9b","29c6e61869","9c8fd42b56","3210532ec7","618b8fd237","c036557679","92c12cf91d","ff37ddaf06","d87f4494f1","f1488b186b","6989c11a05","efb3e91012","618b8fd237","e0786d6448","7594e47dd1","32aeb32da7","8ad686d911","bb7826d289","2673de3805","c54c910e37","618b8fd237","0deaf300ab","edb6b2bd24","92c12cf91d","c872062215","fbef884f84","89709e271d","2c3dbf421b","e053ef70e1","e51d463f01","8d6f35e4c7","e287933216","2435728525","def6602ae1","8a65726d84","af07e9d504","618b8fd237","ff41e661a1","618b8fd237","549e7ef83d","3154249fb2","ae24f873bf","f80695404e","64302817d8","06bf7bd240","cf210586a5","0f86bd1347","4aba48dc0d","43a7583e42","67f3da4393","d79d3f240f","3646c39849","d83a8ee1a5","618b8fd237","d27bae5635","69d8bb41b9","009cd0f756","46a9d9f440","0afab93cc0","f4aa72b07a","e661e44e80","75203539b7","41c9aeaac6","a68b76679c","43cb7811e7","9b79cbb15e","40310a4b37","7c29a85ef0","d680a921ef","6bf828be63","92c12cf91d","f2407941c0","b5bb6a7538","618b8fd237","3ee19af2b9","d790f69e97","44c6b1fb93","618b8fd237","3979dcf7da","618b8fd237","a4d47a1c6e","88d74b8428","675df3f6c6","ec361b6001","77e29eaabd","0567edde2c","595513018c","4c085a66f6","6bf828be63","830b99723d","618b8fd237","e8d2324595","6f984f36ec","32afa31117","93eb7a43a6","678593aca3","65cb115b87","c2f2c9a83c","b32c452d0a","149b7946de","df78d85a84","6bf828be63","857f232192","ecff24fb08","86f80f43af","552683646d","ff4f46bf7d","37d0436671","a664ef7c7e","496d430a05","3a646fdf0c","301769dafa","45b7775d03","888a20c3aa","9ebd4cd153","c738d63ec0","058e6c9706","b684ec3160","2506e89efc","476501108f","32b55a21f9","92c12cf91d","6bf828be63","817c837d85","7f037f890e","29242f8da8","8bf82339f3","c850812a08","618b8fd237","315345283c","6098566380","265d24bb0c","5b56f69b83","c8b4aaa6b0","bd038164ef","c22d1d0970","69f5f80bef","dbd489c5a8","6c30880302","d84c53e7d8","530d940977","618b8fd237","4dd2bf507c","f308d93b5e","ba97da2f0b","bded40b7d8","38ff42cc08","c8307e1d69","fa2d7f6ecd","c299cc6608","8e25663903","c22d1d0970","5e58cfe6b3","4b69eecb61","fe055a2a9b","cc9ab58053","596d0a9a0b","168d50743c","71a4678dcf","e1ac7f0455","a762cd4d70","7747381b26","796c0a3a87","62dd12bbb2","f57fc0b6fb","5d2a5f3e9e","38d0defea4","4cd78f69fb","636bb2f2d4","92c12cf91d","ca586f7685","8b65f96018","eb0223bb62","1b8f1271af","df4afbdfdf","cf2d132790","2875be2a34","1b8f1271af","87f4a2feec","e3edd216d0","9eb7e7f16b","09c50c9068","8a9cd0588b","92c12cf91d","f7a011bc07","6c121f3cd0","e19332ba04","f918cf4d7b","618b8fd237","618b8fd237","c54c910e37","ff473bbe75","618b8fd237","0df00d14ef","6d796daa2b","6bf828be63","b2f8f9d656","2b6953760c","4aa6855831","45c6ba7804","10b65c5b14","8f11f7509f","40a8fc9f96","13b161cb1d","b32d715342","cb99040e2a","6bf828be63","c2fb84c68d","eab5b41aee","3fd9587bff","4c909b4aea","479261cb0e","965f0ad545","618b8fd237","92c12cf91d","1b4a47a914","92c12cf91d","618b8fd237","fb18a8ccfd","568855d99b","8954fa877a","6d9f9a4602","d1a87f2fa5","684355b4c3","32896f1eaf","97c808302f","dabd293f09","6bf828be63","d98f55bee7","4f815f06d3","618b8fd237","78da2d3585","04b61d13da","92c12cf91d","618b8fd237","bb63b5416b","df40985d55","7b73f4f56f","618b8fd237","92c12cf91d","230db4821f","1a2fe9155e","4935b81804","6bf828be63","618b8fd237","618b8fd237","bf7071a95b","92c12cf91d","e66a1c3774","6bf828be63","54636f146e","668b2ee788","4ac998e5f3","57f6f4ad85","a550f400f2","618b8fd237","734f0a0549","a885d5a471","6bf828be63","9766a5fdd9","5e16ce3639","a0389daed3","622d2c6b09","368c3a85cd","89280b68a5","9e9cccaed8","90efa360ce","6bf828be63","9aed92110b","618b8fd237","989146a64d","c5da9388ad","e2ad154d19","92c12cf91d","618b8fd237","3697b3299d","92c12cf91d","c99426ea0e","fe8d1d8d6c","fb4b857e78","5caba54958","319726e3f5","4b2a19c0ae","df05efda4c","c0e25caedf","6a26e9ce3b","a3977aae44","618b8fd237","864d861813","d01615f14b","5ae2f87221","93542982ba","7cccca1019","1139e63e34","f3ec166238","5270414bf4","45e6c78ad1","d3714fa319","4df869c8db","d545f092d5","92c12cf91d","618b8fd237","0972139eb4","f00d0e7ddd","618b8fd237","38c4122224","c54c910e37","05429f53e4","784c142927","96402c6ef3","6bf828be63","c83b1b0c1a","2e8a0eb86e","d04fa6ffd6","618b8fd237","92dc702b4d","694fd27312","d787f5d6c6","5dfcbc87cb","6da6456483","c22d1d0970","1faa8dcd8f","ecd7386443","8e5ce3f6eb","0ad1b14ba8","06cc1d1810","957a12eab4","3cb0cd7e93","1b8f1271af","e836d11bf7","1a0ab0ecaf","92c12cf91d","8f1994562f","a2840a6bb8","784c0a64c4","45928f11b2","3a646fdf0c","2dcb1f3601","5585ac0b30","5da9f4e25f","1454584722","350ee0074a","f42c20224a","296bd53494","a5d73a9632","af9ebf8cc8","48dce9d0c1","1b8f1271af","424897e1c3","424897e1c3","424897e1c3","2d44c93569","3bccef7ba3","838cc27615","189ae75dcb","5a38e7bb9c","e81f8be39f","ee51727954","7c4e64d63d","409adf00fe","8a37762b18","424897e1c3","2a27e348b7","055dd2b6ef","3e7db73a0b","f093866982","f55ed73407","05a6d68b70","22b6fffb79","bd26f2b1d6","ef3cfd184d","7a0bd01229","95f927595f","79e5e61b98","35810f94d9","683300f52c","d90bb06df0","5a0c82d727","424897e1c3","19dd37331c","424897e1c3","424897e1c3","1cfdda8e54","0dee58b824","424897e1c3","5c2f168f5f","79a790347c","84fb094108","e07340dc4f","424897e1c3","41487270d7","d6b4de6f57","97226a8b38","32a8d7f85f","2252e94295","6fd2579ee8","a2340e2ca3","86f686969e","424897e1c3","f5b0a56a25","ed64caae37","2a6285a336","6ce7addcdd","424897e1c3","bb93d154c7","424897e1c3","97e7fc4eb2","424897e1c3","09ae245cd8","424897e1c3","357f2b679c","424897e1c3","7b52ac4889","eb2ef53411","8a45c29304","6ce3b368cb","424897e1c3","d8b19dc0d7","ad5fbb60a3","0c7232223d","c12d36d483","4fbae0d93a","424897e1c3","61fd399003","37e54f24a9","b869e36150","b21a166719","4c15bf084a","db3963933a","9040792eeb","3d81bc7a7b","65da2867f3","424897e1c3","a7cd1a4203","ed5265bccc","efd50fe80a","424897e1c3","748dbec54b","424897e1c3","a7cd1a4203","bf9ecfb750","51bc9c0f3b","52262d7e72","340776d8fb","424897e1c3","a46e706354","99b2eb5681","0c7232223d","1c9c08981c","6dabc210dd","db9555f505","c685589737","7a0bd01229","2c550137ff","7a0bd01229","7a0bd01229","bade0f9dfa","35810f94d9","db522184be","d207224a1f","f68345991b","91a7605367","9403442250","f3a2698117","ec3eb61d34","424897e1c3","2f5b9a9afa","c74783cf52","424897e1c3","424897e1c3","424897e1c3","1c9c08981c","d396dbaf97","d33ae2b0e5","357f2b679c","788d4e176a","48df2f79bc","424897e1c3","424897e1c3","8e32072ae0","2cd67e9795","5cf5989eb6","958944a7e8","4a946fa681","8415b8afc6","100553e016","bdd7e36861","424897e1c3","71405bf7b5","3ea96c9afa","424897e1c3","641517508f","41a28ddb0b","424897e1c3","424897e1c3","35810f94d9","099e077a28","a9ff502a0f","424897e1c3","424897e1c3","de756469b0","424897e1c3","4125f9b140","424897e1c3","e28c7bc67d","a5a08e2e32","24a327706a","424897e1c3","6af7d2cea7","b3420d6fc7","a3b4ba1505","6af7d2cea7","0dd4d8ecaf","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","0d8a9f0dbc","2d78120da1","6af7d2cea7","cb8936e9dc","a3b4ba1505","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","0d8a9f0dbc","cb8936e9dc","40abc9db31","a3b4ba1505","b3420d6fc7","6af7d2cea7","0d8a9f0dbc","6af7d2cea7","6af7d2cea7","a3b4ba1505","6af7d2cea7","1141cd405f","6af7d2cea7","96ecc62cc8","6af7d2cea7","6af7d2cea7","6af7d2cea7","a3b4ba1505","a3b4ba1505","b3420d6fc7","a3b4ba1505","6af7d2cea7","9ed4e44dd8","0d8a9f0dbc","099d5d8e10","6af7d2cea7","6af7d2cea7","b3420d6fc7","6af7d2cea7","6af7d2cea7","88cece6874","6af7d2cea7","6af7d2cea7","c7ef7b7581","a3b4ba1505","6af7d2cea7","c1f637944d","a3b4ba1505","0d8a9f0dbc","cb8936e9dc","6af7d2cea7","6af7d2cea7","a3b4ba1505","0d8a9f0dbc","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","9ed4e44dd8","2d78120da1","6af7d2cea7","9ed4e44dd8","6af7d2cea7","a3b4ba1505","cb8936e9dc","6af7d2cea7","c1f637944d","6af7d2cea7","6af7d2cea7","c1f637944d","2d78120da1","6af7d2cea7","9ed4e44dd8","6af7d2cea7","099d5d8e10","6af7d2cea7","6af7d2cea7","6af7d2cea7","c1f637944d","6af7d2cea7","a3b4ba1505","6af7d2cea7","647bc7452c","6af7d2cea7","19dd042d91","a3b4ba1505","6af7d2cea7","b3420d6fc7","6af7d2cea7","6af7d2cea7","af88838a68","6af7d2cea7","a3b4ba1505","c1f637944d","6af7d2cea7","ff8e682472","2d78120da1","6af7d2cea7","7e94ef93c2","8c67a01385","6af7d2cea7","6af7d2cea7","6af7d2cea7","a3b4ba1505","6af7d2cea7","6af7d2cea7","6af7d2cea7","a3b4ba1505","6af7d2cea7","6af7d2cea7","b3420d6fc7","6af7d2cea7","6af7d2cea7","6af7d2cea7","2d78120da1","b3420d6fc7","6af7d2cea7","c1f637944d","a3b4ba1505","c7ef7b7581","6af7d2cea7","6af7d2cea7","6af7d2cea7","c1f637944d","6a73fc1303","6af7d2cea7","6af7d2cea7","6af7d2cea7","cb8936e9dc","6af7d2cea7","6af7d2cea7","a3b4ba1505","aaa14589e0","6af7d2cea7","6af7d2cea7","32b2b4aec2","6af7d2cea7","f0eab7161f","6af7d2cea7","6af7d2cea7","a3b4ba1505","6af7d2cea7","6af7d2cea7","6af7d2cea7","099d5d8e10","2d78120da1","6af7d2cea7","6af7d2cea7","6af7d2cea7","6af7d2cea7","8c67a01385","6af7d2cea7","a3b4ba1505","b3420d6fc7","722625cf4d","6af7d2cea7","a3b4ba1505","6af7d2cea7","6af7d2cea7","a3b4ba1505","6af7d2cea7","6af7d2cea7","7097b3c251","2d78120da1","c1f637944d","6af7d2cea7","8c67a01385","2d78120da1","6af7d2cea7","73886509bd","a3b4ba1505","9ed4e44dd8","6af7d2cea7","cb8936e9dc","6af7d2cea7","6af7d2cea7","cb8936e9dc","2d78120da1","6af7d2cea7","27e6df1433","4986456a1c","6af7d2cea7","6af7d2cea7","6af7d2cea7","a3b4ba1505","c78a2cdd18","b3420d6fc7","6af7d2cea7","6af7d2cea7","cff7dcc727","2e0eba9cef","99dd17eb8c","2c3e90be2e","ff8e2c47c9","19d9659a93","e1f86e672b","3b440b9867","d5d00d734d","7c3e042dc7","0074c269ef","d2c66c9c8c"];

const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) { console.log("testes visíveis falham"); process.exit(1); }

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const srcFiles = walk("src").filter((f) => f.endsWith(".mjs"));
const readAll = () => srcFiles.map((f) => [f, readFileSync(f, "utf8")]);

// ---- comportamento observável idêntico
let api;
try { api = await load("src/index.mjs"); } catch (e) { console.log("import: " + e.message); process.exit(1); }
for (const n of ["priceOrder", "resetInvoiceCounter", "quoteItems", "renderInvoice", "dailyReport", "describeCoupon"]) check("export " + n, () => ok(typeof api[n] === "function", "src/index.mjs deve continuar exportando " + n));
let got = null;
try { got = runAll(api); } catch (e) { fails.push("execução: " + e.message); }
if (got) {
  const names = ["priceOrder", "quoteItems", "describeCoupon", "dailyReport", "numeração após reset"];
  const bounds = [520, 680, 880, 890, 892];
  let bad = 0;
  for (let i = 0; i < GOLDEN.length; i++) {
    if (hash(got[i]) !== GOLDEN[i] && bad++ < 4) {
      const grp = bounds.findIndex((b) => i < b);
      fails.push(`comportamento mudou (${names[grp]}, caso ${i}): ${JSON.stringify(got[i]).slice(0, 220)}`);
    }
  }
}

// ---- estrutura pedida
check("regras em src/rules", () => {
  ok(existsSync("src/rules"), "falta src/rules/");
  const files = readdirSync("src/rules").filter((f) => f.endsWith(".mjs") && f !== "index.mjs");
  ok(files.length >= 6, "esperava >= 6 arquivos de regra em src/rules/, achei " + files.length);
});
await (async () => {
  try {
    const idx = await load("src/rules/index.mjs");
    check("rules/index.mjs", () => {
      ok(Array.isArray(idx.rules) && idx.rules.length >= 6, "src/rules/index.mjs deve exportar `rules` (array com >= 6 regras)");
      const ids = idx.rules.map((r) => r.id);
      ok(ids.every((i) => typeof i === "string" && i), "toda regra precisa de `id` string");
      ok(new Set(ids).size === ids.length, "ids de regra repetidos");
      ok(idx.rules.every((r) => typeof r.apply === "function"), "toda regra precisa de `apply` função");
    });
    const files = readdirSync("src/rules").filter((f) => f.endsWith(".mjs") && f !== "index.mjs");
    for (const f of files) {
      const m = await load("src/rules/" + f);
      check("regra " + f, () => ok(m.default && typeof m.default.id === "string" && typeof m.default.apply === "function", f + " deve ter export default { id, apply }"));
    }
  } catch (e) { fails.push("src/rules/index.mjs: " + e.message); }
})();
await (async () => {
  try {
    const p = await load("src/pricing.mjs");
    check("createPricer", () => {
      ok(typeof p.createPricer === "function" && typeof p.priceOrder === "function" && typeof p.resetInvoiceCounter === "function", "pricing.mjs deve exportar createPricer, priceOrder, resetInvoiceCounter");
      const a = p.createPricer(), b = p.createPricer();
      const o = { items: [{ sku: "A", qty: 1, unitCents: 100 }] };
      ok(a.priceOrder(o).invoice === "INV-000001" && a.priceOrder(o).invoice === "INV-000002" && b.priceOrder(o).invoice === "INV-000001", "cada createPricer() deve ter contador próprio");
      a.resetInvoiceCounter();
      ok(a.priceOrder(o).invoice === "INV-000001", "resetInvoiceCounter do pricer");
      p.resetInvoiceCounter();
      ok(p.priceOrder(o).invoice === "INV-000001" && p.priceOrder(o).invoice === "INV-000002", "pricer padrão");
      let threw = false; const c = p.createPricer(); try { c.priceOrder({ items: [] }); } catch { threw = true; }
      ok(threw && c.priceOrder(o).invoice === "INV-000002", "pedido recusado também consome número");
    });
  } catch (e) { fails.push("src/pricing.mjs: " + e.message); }
})();
check("pricing.mjs enxuto e sem regra de negócio", () => {
  const src = readFileSync("src/pricing.mjs", "utf8");
  const lines = src.split("\n").filter((l) => l.trim() && !l.trim().startsWith("//")).length;
  ok(lines <= 60, "src/pricing.mjs deve ter no máximo 60 linhas de código, tem " + lines);
  ok(!/WELCOME10|BULK5|FREESHIP|express|pickup|taxExempt|isCompany|TAX_RATES/.test(src), "src/pricing.mjs ainda contém regra de negócio");
});
check("sem estado mutável no nível do módulo", () => {
  for (const [f, s] of readAll()) ok(!/^(let|var)\s/m.test(s), f + " tem let/var no nível do módulo");
});
check("lógica não duplicada", () => {
  const all = readAll().map(([, s]) => s.replace(/\/\/.*$/gm, "")).join("\n");
  const count = (re) => (all.match(re) || []).length;
  ok(count(/\bWELCOME10\b/g) <= 1, "regra do cupom WELCOME10 aparece em mais de um lugar");
  ok(count(/\bFREESHIP\b/g) <= 1, "regra do cupom FREESHIP aparece em mais de um lugar");
  ok(count(/TIER_RATES\[|TIER_RATES\.|TIER_RATES\)/g) <= 1, "cálculo de fidelidade duplicado");
  ok(count(/0\.05\b/g) <= 2, "desconto por volume duplicado (0.05 aparece " + count(/0\.05\b/g) + "x)");
  ok(count(/Math\.floor\([^)]*\*\s*0\.1\)/g) <= 1, "desconto por volume (10%) duplicado");
});
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
