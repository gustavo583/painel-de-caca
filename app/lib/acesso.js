// ACESSO: senha, aparelhos autorizados, sessões e as chaves das contas do PC.
import { createHmac, randomInt, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import { generateVAPIDKeys } from 'web-push';
import { abrir, ajustes, igual, redis, resumo, segredo, selar, sortear } from './cofre.js';

const scrypt = promisify(scryptCb);
const DIA = 86_400_000;
const SESSAO_MAX = 90 * DIA; // depois disso, entra de novo
const SESSAO_PARADA = 30 * DIA; // um mês sem abrir encerra o acesso
const MAX_SESSOES = 6;
const LIGAR_MIN = 15;
const COOKIE = '__Host-sessao';

export class Recusa extends Error {
  constructor(texto, status) { super(texto); this.status = status; }
}

// Mínimo recomendado pela OWASP para scrypt (128 MB por tentativa), com a chave da Vercel misturada:
// quem roubasse só o banco não teria nem por onde começar a adivinhar.
const embaralhar = async (senha, sal) => (await scrypt(createHmac('sha256', segredo('senha')).update(senha).digest(), sal, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 })).toString('hex');

function conferirNova(senha) {
  if (typeof senha !== 'string' || senha.length < 12 || senha.length > 200) throw new Recusa('Use uma senha com pelo menos 12 caracteres.', 400);
  if (new Set(senha).size < 6 || /123456|qwerty|pokeidle|senha123|password/i.test(senha)) throw new Recusa('Essa senha é fácil de adivinhar. Misture palavras diferentes.', 400);
}

// ---------------------------------------------------------------- freio contra tentativas
const naMemoria = new Map(); // corta repetição antes de gastar o banco
const ipDe = (req) => req.headers.get('x-real-ip') ?? (req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
async function frear(req) {
  const ip = ipDe(req);
  const agora = Date.now();
  if (naMemoria.size > 5000) naMemoria.clear();
  const m = naMemoria.get(ip);
  const atual = m && agora < m.ate ? m : { n: 0, ate: agora + 900_000 };
  naMemoria.set(ip, atual);
  if (++atual.n > 12) throw new Recusa('Muitas tentativas. Espere 15 minutos.', 429);
  const quem = `tentativas:${resumo(ip).slice(0, 24)}`;
  const [n, , todas] = await redis(['INCR', quem], ['EXPIRE', quem, 900, 'NX'], ['INCR', 'tentativas'], ['EXPIRE', 'tentativas', 900, 'NX']);
  if (n > 10 || todas > 60) throw new Recusa('Muitas tentativas. Espere 15 minutos.', 429);
  return { todas, acertou: () => { naMemoria.delete(ip); return redis(['DEL', quem]); } };
}

// ---------------------------------------------------------------- sessões
function nomeDoAparelho(req) {
  const ua = req.headers.get('user-agent') ?? '';
  const onde = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Outro aparelho';
  const com = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : null;
  return com ? `${onde}, ${com}` : onde;
}
const valida = (s) => Date.now() - s.criada < SESSAO_MAX && Date.now() - s.vista < SESSAO_PARADA;
const biscoito = (valor, segundos) => ({ 'set-cookie': `${COOKIE}=${valor}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${segundos}` });
export const semSessao = biscoito('', 0);

async function abrirSessao(req, sessoes) {
  const senhaDaSessao = sortear();
  const id = resumo(senhaDaSessao); // o banco só conhece o resumo: ele não serve para entrar
  const agora = Date.now();
  const velhas = Object.entries(sessoes).filter(([, s]) => valida(s)).sort((a, b) => b[1].vista - a[1].vista).slice(MAX_SESSOES - 1).map(([k]) => k);
  const fora = [...velhas, ...Object.keys(sessoes).filter((k) => !valida(sessoes[k]))];
  if (fora.length) await encerrar(fora);
  await redis(['HSET', 'sessoes', id, selar(`sessoes:${id}`, { criada: agora, vista: agora, nome: nomeDoAparelho(req) })]);
  await ajustes(0);
  return biscoito(senhaDaSessao, SESSAO_MAX / 1000);
}
export async function encerrar(ids) {
  // O aviso no celular é do mesmo aparelho: sai junto.
  if (ids.length) await redis(['HDEL', 'sessoes', ...ids], ['HDEL', 'aparelhos', ...ids]);
  await ajustes(0);
}
export async function sessaoDe(req) {
  const cru = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.get('cookie') ?? '')?.[1];
  if (!cru) return null; // sem o formato certo, nem consulta o banco
  const id = resumo(cru);
  // Cookie inventado consulta o banco no máximo a cada 3 segundos; o verdadeiro, sempre.
  const a = await ajustes((await ajustes()).sessoes[id] ? 0 : 3000);
  const s = a.sessoes[id];
  if (!a.dono || !s || !valida(s)) return null;
  if (Date.now() - s.vista > DIA / 4) await redis(['HSET', 'sessoes', id, selar(`sessoes:${id}`, { ...s, vista: Date.now() })]);
  return id;
}

// ---------------------------------------------------------------- criar, entrar e recuperar
// Só quem recebeu o link com este código consegue criar a senha do painel.
const codigoInicial = () => segredo('criar').toString('base64url').slice(0, 32);
const novaRecuperacao = () => Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')).join('-');
const limpo = (x) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function criar(req, d) {
  const { dono } = await ajustes(0);
  if (dono) throw new Recusa('O painel já tem dono. Entre com a senha.', 409);
  await frear(req);
  if (!igual(d?.codigo ?? '', codigoInicial())) throw new Recusa('Código de criação inválido. Abra o link completo que você recebeu.', 403);
  conferirNova(d.senha);
  const sal = sortear(16);
  const recuperacao = novaRecuperacao();
  const novo = { sal, hash: await embaralhar(d.senha, sal), recuperacao: resumo(limpo(recuperacao)), push: generateVAPIDKeys() };
  // NX: se dois tentarem ao mesmo tempo, só o primeiro vira dono.
  const [ok] = await redis(['SET', 'dono', selar('dono', novo), 'NX']);
  if (!ok) throw new Recusa('O painel já tem dono. Entre com a senha.', 409);
  return { recuperacao, cookie: await abrirSessao(req, {}) };
}

// Entrar pede duas coisas: a senha e um código que só um aparelho já autorizado mostra.
// A resposta é a mesma quando qualquer uma das duas está errada.
export async function entrar(req, d) {
  const freio = await frear(req);
  const a = await ajustes(0);
  if (!a.dono) throw new Recusa('O painel ainda não foi criado.', 409);
  const senhaOk = igual(await embaralhar(String(d?.senha ?? '').slice(0, 200), a.dono.sal), a.dono.hash);
  const [guardada] = await redis(['GET', 'autorizacao']);
  const codigoOk = Boolean(guardada) && igual(resumo(String(d?.autorizacao ?? '').replace(/\D/g, '')), abrir('autorizacao', guardada).codigo);
  if (!senhaOk || !codigoOk) return { falhou: true, alertar: freio.todas === 5 };
  const [usou] = await redis(['DEL', 'autorizacao']); // vale uma vez
  if (!usou) return { falhou: true };
  await freio.acertou();
  return { cookie: await abrirSessao(req, a.sessoes), nome: nomeDoAparelho(req) };
}

export async function recuperar(req, d) {
  const freio = await frear(req);
  const a = await ajustes(0);
  if (!a.dono || !igual(resumo(limpo(d?.recuperacao)), a.dono.recuperacao)) return { falhou: true, alertar: freio.todas === 5 };
  conferirNova(d.senha);
  const { recuperacao } = await trocarDono(a, d.senha, true);
  await freio.acertou();
  return { recuperacao, cookie: await abrirSessao(req, {}) };
}
async function trocarDono(a, senha, comRecuperacao) {
  const sal = sortear(16);
  const recuperacao = comRecuperacao ? novaRecuperacao() : null;
  await redis(['SET', 'dono', selar('dono', { ...a.dono, sal, hash: await embaralhar(senha, sal), ...(recuperacao && { recuperacao: resumo(limpo(recuperacao)) }) })],
    ['DEL', 'sessoes'], ['DEL', 'aparelhos'], ['DEL', 'autorizacao'], ['DEL', 'pareamento']);
  await ajustes(0);
  return { recuperacao };
}
async function pedirSenha(req, senha) {
  const freio = await frear(req);
  const { dono } = await ajustes(0);
  if (!igual(await embaralhar(String(senha ?? '').slice(0, 200), dono.sal), dono.hash)) throw new Recusa('Senha incorreta.', 403);
  await freio.acertou();
}
export async function trocarSenha(req, d) {
  await pedirSenha(req, d.senha);
  conferirNova(d.nova);
  await trocarDono(await ajustes(0), d.nova, false);
  return abrirSessao(req, {});
}
// Mostra 8 números que deixam UM aparelho novo entrar, por 10 minutos.
export async function autorizar(req, d) {
  await pedirSenha(req, d.senha);
  const codigo = String(randomInt(1e8)).padStart(8, '0');
  await redis(['SET', 'autorizacao', selar('autorizacao', { codigo: resumo(codigo) }), 'EX', 600]);
  return codigo;
}

// ---------------------------------------------------------------- contas do PC
// O código de ligação dura pouco e vira uma chave própria de cada conta. A chave só envia dados daquela conta.
export async function gerarLigacao() {
  const codigo = sortear();
  await redis(['SET', 'pareamento', selar('pareamento', { codigo: resumo(codigo) }), 'EX', LIGAR_MIN * 60], ['DEL', 'pareamento:usos']);
  return codigo;
}
const portador = (req) => /^Bearer ([\w.-]{43,90})$/.exec(req.headers.get('authorization') ?? '')?.[1];
const ultimaLigacao = new Map();
export async function ligarConta(req) {
  const codigo = portador(req);
  if (!codigo) throw new Recusa('Código vencido ou inválido. Gere outro no app.', 401);
  // Um palpite por segundo por endereço: o código tem 256 bits, isto só poupa o banco.
  const ip = ipDe(req);
  if (ultimaLigacao.size > 5000) ultimaLigacao.clear();
  if (Date.now() - (ultimaLigacao.get(ip) ?? 0) < 1000) throw new Recusa('Espere um instante e tente de novo.', 429);
  ultimaLigacao.set(ip, Date.now());
  const [guardado] = await redis(['GET', 'pareamento']);
  if (!guardado || !igual(resumo(codigo), abrir('pareamento', guardado).codigo)) throw new Recusa('Código vencido ou inválido. Gere outro no app.', 401);
  const [usos] = await redis(['INCR', 'pareamento:usos'], ['EXPIRE', 'pareamento:usos', LIGAR_MIN * 60]);
  if (usos > 4) throw new Recusa('Este código já ligou 4 contas. Gere outro no app.', 401);
  const { chaves } = await ajustes(0);
  const largadas = Object.keys(chaves).filter((k) => !chaves[k].contas.length && Date.now() - chaves[k].criada > DIA);
  if (largadas.length) await redis(['HDEL', 'chaves', ...largadas]);
  const id = sortear(9);
  const senha = sortear();
  await redis(['HSET', 'chaves', id, selar(`chaves:${id}`, { resumo: resumo(senha), contas: [], criada: Date.now() })]);
  await ajustes(0);
  return `${id}.${senha}`;
}
export async function chaveDe(req) {
  const [id, senha] = portador(req)?.split('.') ?? [];
  if (!senha) return null;
  const chave = (await ajustes()).chaves[id] ?? (await ajustes(3000)).chaves[id];
  return chave && igual(resumo(senha), chave.resumo) ? { id, ...chave } : null;
}
// Uma conta pertence a uma chave. Só uma chave recém-criada por você pode assumir a conta de outra.
export async function reivindicar(chave, nome) {
  if (chave.contas.includes(nome)) return;
  const { chaves } = await ajustes(0);
  const antiga = Object.keys(chaves).find((k) => chaves[k].contas.includes(nome));
  if (!chaves[chave.id] || chaves[chave.id].contas.length >= 4) throw new Recusa('Esta ligação não pode enviar mais contas.', 403);
  if (antiga && antiga !== chave.id) {
    if (Date.now() - chave.criada > 3_600_000) throw new Recusa('Esta conta já está ligada por outro lugar.', 403);
    await soltar(nome);
  }
  const { criada, resumo: r, contas } = (await ajustes(0)).chaves[chave.id];
  if (!contas.includes(nome)) await redis(['HSET', 'chaves', chave.id, selar(`chaves:${chave.id}`, { resumo: r, criada, contas: [...contas, nome] })]);
  await ajustes(0);
}
export async function soltar(nome) {
  const { chaves } = await ajustes(0);
  for (const [id, c] of Object.entries(chaves)) {
    if (!c.contas.includes(nome)) continue;
    const contas = c.contas.filter((x) => x !== nome);
    await redis(contas.length ? ['HSET', 'chaves', id, selar(`chaves:${id}`, { ...c, contas })] : ['HDEL', 'chaves', id]);
  }
  await ajustes(0);
}
