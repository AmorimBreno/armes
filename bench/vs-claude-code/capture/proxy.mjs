#!/usr/bin/env node
// Proxy local de captura: grava cada requisição que a CLI `claude` faz à API (cabeçalhos sem credenciais + corpo descompactado) e a resposta SSE bruta,
// e repassa ao api.anthropic.com pelo proxy de saída do ambiente. Uso: node proxy.mjs <porta> <pasta-saída>; depois ANTHROPIC_BASE_URL=http://127.0.0.1:<porta> claude -p ...
import http from 'node:http'; import tls from 'node:tls'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const port = +process.argv[2], out = process.argv[3]; fs.mkdirSync(out, { recursive: true });
const up = new URL(process.env.HTTPS_PROXY); let n = 0;
const REDACT = /^(authorization|x-api-key|cookie|proxy-authorization)$/i;
function upstreamSocket() {
  return new Promise((res, rej) => {
    const c = http.request({ host: up.hostname, port: up.port, method: 'CONNECT', path: 'api.anthropic.com:443', headers: { host: 'api.anthropic.com:443' } });
    c.on('connect', (r, sock) => { if (r.statusCode !== 200) return rej(new Error('CONNECT ' + r.statusCode)); const t = tls.connect({ socket: sock, servername: 'api.anthropic.com', ALPNProtocols: ['http/1.1'] }); t.on('secureConnect', () => res(t)); t.on('error', rej); });
    c.on('error', rej); c.end();
  });
}
http.createServer(async (req, res) => {
  const id = String(++n).padStart(3, '0'); const chunks = []; for await (const c of req) chunks.push(c); let raw = Buffer.concat(chunks);
  let body = raw; if (/gzip/.test(req.headers['content-encoding'] || '')) { try { body = zlib.gunzipSync(raw); } catch {} }
  const hdr = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, REDACT.test(k) ? '<redigido:' + String(v).split(' ')[0] + ':' + String(v).length + '>' : v]));
  fs.writeFileSync(path.join(out, `${id}-req.json`), JSON.stringify({ method: req.method, url: req.url, headers: hdr, bodyBytes: raw.length }, null, 1));
  if (body.length) fs.writeFileSync(path.join(out, `${id}-req.body`), body);
  try {
    const s = await upstreamSocket(); const h = { ...req.headers, host: 'api.anthropic.com', connection: 'close' }; delete h['proxy-connection'];
    s.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n'); s.write(raw); 
    const rc = []; s.on('data', d => { rc.push(d); res.socket?.write(d); }); // repasse cru (HTTP/1.1 já formatado)
    s.on('end', () => { try { res.socket?.end(); } catch {} const all = Buffer.concat(rc); const i = all.indexOf('\r\n\r\n'); fs.writeFileSync(path.join(out, `${id}-res.raw`), all.subarray(i + 4)); fs.writeFileSync(path.join(out, `${id}-res.head`), all.subarray(0, i)); });
    s.on('error', () => { try { res.socket?.destroy(); } catch {} });
  } catch (e) { res.statusCode = 502; res.end(String(e)); }
}).listen(port, '127.0.0.1', () => console.log('captura em', port, '->', out));
