#!/usr/bin/env node
// Captura "do lado do cliente": a CLI usa este processo como HTTPS_PROXY. Para api.anthropic.com ele termina o TLS com uma CA local (passada à CLI por NODE_EXTRA_CA_CERTS),
// grava a requisição exatamente como a CLI a envia (corpo descompactado; credenciais redigidas no log) e repassa tudo, inclusive credenciais, ao proxy de saída do ambiente.
// Os demais hosts passam por túnel cru. Uso: node mitm.mjs <porta> <pasta-saída> <ca-dir>
import http from 'node:http'; import tls from 'node:tls'; import net from 'node:net'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [port, out, caDir] = [+process.argv[2], process.argv[3], process.argv[4]]; fs.mkdirSync(out, { recursive: true });
const up = new URL(process.env.REAL_HTTPS_PROXY || process.env.HTTPS_PROXY); let n = 0;
const ctx = tls.createSecureContext({ key: fs.readFileSync(path.join(caDir, 'srv.key')), cert: fs.readFileSync(path.join(caDir, 'srv.crt')) });
const REDACT = /^(authorization|x-api-key|cookie|proxy-authorization)$/i;
const connectUp = (target) => new Promise((res, rej) => { const c = http.request({ host: up.hostname, port: up.port, method: 'CONNECT', path: target, headers: { host: target } }); c.on('connect', (r, s) => r.statusCode === 200 ? res(s) : rej(new Error('CONNECT ' + r.statusCode))); c.on('error', rej); c.end(); });
const inner = http.createServer(async (req, res) => {
  const id = String(++n).padStart(3, '0'); const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks); let body = raw;
  if (/gzip/.test(req.headers['content-encoding'] || '')) try { body = zlib.gunzipSync(raw); } catch {}
  const hdr = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, REDACT.test(k) ? `<redigido:${String(v).split(' ')[0]}:${String(v).length}>` : v]));
  fs.writeFileSync(path.join(out, `${id}-req.json`), JSON.stringify({ t: Date.now(), method: req.method, url: req.url, headers: hdr, bodyBytes: raw.length }, null, 1));
  if (body.length) fs.writeFileSync(path.join(out, `${id}-req.body`), body);
  try {
    const s = tls.connect({ host: 'api.anthropic.com', port: 443, servername: 'api.anthropic.com' }) /* a CLI fala direto com a API (api.anthropic.com está em NO_PROXY no ambiente) */; const h = { ...req.headers, connection: 'close' };
    s.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n'); s.write(raw);
    const rc = []; s.on('data', d => { rc.push(d); req.socket.write(d); });
    s.on('end', () => { req.socket.end(); const all = Buffer.concat(rc); const i = all.indexOf('\r\n\r\n'); fs.writeFileSync(path.join(out, `${id}-res.head`), all.subarray(0, i)); fs.writeFileSync(path.join(out, `${id}-res.raw`), all.subarray(i + 4)); });
    s.on('error', () => req.socket.destroy());
  } catch (e) { res.statusCode = 502; res.end(String(e)); }
});
http.createServer().on('connect', async (req, cs, head) => {
  const [host] = req.url.split(':');
  if (host === 'api.anthropic.com') { cs.write('HTTP/1.1 200 Connection Established\r\n\r\n'); const t = new tls.TLSSocket(cs, { isServer: true, secureContext: ctx }); inner.emit('connection', t); t.on('error', () => {}); }
  else { try { const s = await connectUp(req.url); cs.write('HTTP/1.1 200 Connection Established\r\n\r\n'); s.write(head); s.pipe(cs); cs.pipe(s); s.on('error', () => cs.destroy()); cs.on('error', () => s.destroy()); } catch { cs.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } }
}).listen(port, '127.0.0.1', () => console.log('mitm em', port));
