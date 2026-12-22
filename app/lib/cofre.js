// COFRE: fala com o banco e cifra tudo que vai para lá.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export async function redis(...comandos) {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('SEM_BANCO');
  const r = await fetch(`${url}/pipeline`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(comandos), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`banco respondeu ${r.status}`);
  return (await r.json()).map((x) => {
    if (x.error) throw new Error('banco recusou um comando');
    return x.result;
  });
}

// Uma chave diferente para cada uso, todas saídas do segredo que só existe na Vercel.
export function segredo(uso) {
  const s = process.env.SEGREDO_DO_PAINEL;
  if (!s || s.length < 32) throw new Error('SEM_SEGREDO');
  return createHmac('sha256', s).update(uso).digest();
}
// AES-256-GCM. O lugar entra na conta: um valor mudado, ou copiado para outro lugar do banco, não abre.
export function selar(onde, valor) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', segredo('dados'), iv).setAAD(Buffer.from(onde));
  return Buffer.concat([iv, c.update(JSON.stringify(valor), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function abrir(onde, texto) {
  const b = Buffer.from(texto, 'base64');
  const d = createDecipheriv('aes-256-gcm', segredo('dados'), b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(onde)).setAuthTag(b.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8'));
}
export function abrirMapa(onde, lista) {
  const m = Object.create(null);
  for (let i = 0; i < (lista?.length ?? 0); i += 2) m[lista[i]] = abrir(`${onde}:${lista[i]}`, lista[i + 1]);
  return m;
}

export const sortear = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const resumo = (texto) => createHash('sha256').update(String(texto)).digest('hex');
export function igual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// O que muda pouco fica até cinco minutos na memória, para caber no plano grátis do banco.
let guardado = { em: 0 };
export async function ajustes(maximoMs = 300_000) {
  if (Date.now() - guardado.em >= maximoMs) {
    const [dono, avisos, aparelhos, chaves, sessoes] = await redis(['GET', 'dono'], ['GET', 'avisos'], ['HGETALL', 'aparelhos'], ['HGETALL', 'chaves'], ['HGETALL', 'sessoes']);
    guardado = {
      em: Date.now(),
      dono: dono && abrir('dono', dono),
      avisos: avisos ? abrir('avisos', avisos) : {},
      aparelhos: abrirMapa('aparelhos', aparelhos),
      chaves: abrirMapa('chaves', chaves),
      sessoes: abrirMapa('sessoes', sessoes),
    };
  }
  return guardado;
}
