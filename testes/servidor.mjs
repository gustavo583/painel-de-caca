// A Vercel, o banco e o serviço de notificações, simulados neste computador. Nada sai para a internet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { createRequire } from 'node:module';

const app = path.resolve(import.meta.dirname, '../app');
const ece = createRequire(`${app}/package.json`)('http_ece');

export const banco = new Map(); // o que um ladrão do banco veria
banco.validade = new Map();
const mapa = (k) => banco.get(k) ?? (banco.set(k, new Map()), banco.get(k));
const COMANDOS = {
  GET: (k) => banco.get(k) ?? null,
  SET: (k, v, ...o) => (o.includes('EX') && banco.validade.set(k, o[o.indexOf('EX') + 1]), o.includes('NX') && banco.has(k) ? null : (banco.set(k, v), 'OK')),
  DEL: (k) => Number(banco.delete(k)),
  INCR: (k) => { banco.set(k, Number(banco.get(k) ?? 0) + 1); return banco.get(k); },
  EXPIRE: () => 1,
  HGETALL: (k) => [...(banco.get(k) ?? [])].flat(),
  HSET: (k, ...a) => { for (let i = 0; i < a.length; i += 2) mapa(k).set(a[i], a[i + 1]); return a.length / 2; },
  HDEL: (k, ...a) => a.filter((x) => mapa(k).delete(x)).length,
};
export const uso = { comandos: 0 };
const ler = async (q) => { const p = []; for await (const x of q) p.push(x); return Buffer.concat(p); };

// Celular de mentira: tem as chaves para abrir o que o servidor cifrou.
const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const auth = crypto.randomBytes(16);
export const inscricao = { endpoint: 'https://fcm.googleapis.com/fcm/send/teste', keys: { p256dh: ecdh.getPublicKey('base64url'), auth: auth.toString('base64url') } };
export const codigoInicial = crypto.createHmac('sha256', 'segredo-so-deste-teste-0123456789abcdef').update('criar').digest('base64url').slice(0, 32);
export const push = { recebidas: [], resposta: 201 };

export async function iniciar(chave, cert, porta = 0) {
  const redis = http.createServer(async (q, r) => {
    const lista = JSON.parse(await ler(q));
    uso.comandos += lista.length;
    r.end(JSON.stringify(lista.map(([c, ...a]) => ({ result: COMANDOS[c](...a) }))));
  });
  await new Promise((f) => redis.listen(0, '127.0.0.1', f));
  Object.assign(process.env, { KV_REST_API_URL: `http://127.0.0.1:${redis.address().port}`, KV_REST_API_TOKEN: 'x', SEGREDO_DO_PAINEL: 'segredo-so-deste-teste-0123456789abcdef' });

  const tls = { key: fs.readFileSync(chave), cert: fs.readFileSync(cert) };
  const avisos = https.createServer(tls, async (q, r) => {
    const corpo = await ler(q);
    push.recebidas.push({ autorizacao: q.headers.authorization, ...JSON.parse(ece.decrypt(corpo, { version: 'aes128gcm', privateKey: ecdh, authSecret: auth.toString('base64url') })) });
    r.statusCode = push.resposta;
    r.end();
  });
  await new Promise((f) => avisos.listen(0, '127.0.0.1', f));
  const original = https.request;
  https.request = (o, f) => {
    if (o.hostname !== 'fcm.googleapis.com') throw new Error(`endereço inesperado: ${o.hostname}`);
    return original({ ...o, hostname: '127.0.0.1', port: avisos.address().port, rejectUnauthorized: false }, f);
  };

  const { GET, POST, OPTIONS } = await import(`${app}/api/[acao].js`);
  const cab = Object.fromEntries(JSON.parse(fs.readFileSync(`${app}/vercel.json`)).headers[0].headers.map((h) => [h.key, h.value]));
  const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const srv = https.createServer(tls, async (q, r) => {
    for (const [k, v] of Object.entries(cab)) r.setHeader(k, v);
    const u = new URL(q.url, 'https://seu-painel.vercel.app');
    if (u.pathname.startsWith('/api/')) {
      const corpo = await ler(q);
      const req = new Request(u, { method: q.method, headers: { ...q.headers, 'x-real-ip': '127.0.0.1' }, ...(corpo.length && { body: corpo }) });
      const x = await { GET, POST, OPTIONS }[q.method](req);
      r.writeHead(x.status, Object.fromEntries(x.headers));
      return r.end(Buffer.from(await x.arrayBuffer()));
    }
    const arq = path.join(app, 'public', path.normalize(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!fs.existsSync(arq)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', tipos[path.extname(arq)]);
    r.end(fs.readFileSync(arq));
  });
  await new Promise((f) => srv.listen(porta, '127.0.0.1', f));
  return { porta: srv.address().port, POST, GET, fechar: () => { for (const s of [redis, avisos, srv]) { s.closeAllConnections(); s.close(); } } };
}
