// SERVIDOR do Painel de caça. Recebe o resumo das contas, mostra para o dono e manda as notificações.
// Não existe aqui nenhum caminho de volta para o jogo: nada que chega ao PC é uma ordem.
import { sendNotification } from 'web-push';
import { autorizar, chaveDe, criar, encerrar, entrar, gerarLigacao, ligarConta, Recusa, recuperar, reivindicar, semSessao, sessaoDe, soltar, trocarSenha } from '../lib/acesso.js';
import { abrirMapa, ajustes, redis, selar } from '../lib/cofre.js';
import { limparConta, nomeDeConta, texto } from '../lib/limpar.js';

const MAX_CORPO = 300_000;
const MAX_CONTAS = 4; // limite de contas por pessoa nos Termos do jogo
const SEM_SINAL_MS = 7 * 60_000;
const FUSO = 'America/Sao_Paulo';
const AVISOS = { capturado: true, escapou: true, parou: true, boss: false, resumo: true };
const TITULOS = { capturado: 'Shiny capturado', escapou: 'Shiny escapou', boss: 'Boss derrotado', parou: 'Batalha' };

const resposta = (corpo, status = 200, extra = {}) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store', ...extra } });
const erro = (t, status) => resposta({ erro: t }, status);

async function lerCorpo(req) {
  if (!/^application\/json\b/.test(req.headers.get('content-type') ?? '')) throw new Recusa('Pedido inválido.', 415);
  if (Number(req.headers.get('content-length')) > MAX_CORPO) throw new Recusa('Pedido grande demais.', 413);
  const t = await req.text();
  if (t.length > MAX_CORPO) throw new Recusa('Pedido grande demais.', 413);
  try {
    const d = JSON.parse(t);
    if (d && typeof d === 'object' && !Array.isArray(d)) return d;
  } catch { /* cai no erro abaixo */ }
  throw new Recusa('Pedido inválido.', 400);
}

// ---------------------------------------------------------------- notificações
// Só os serviços dos próprios celulares e navegadores: o servidor não chama nenhum outro endereço.
const SERVICOS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)+notify\.windows\.com)$/;
function lerInscricao(x) {
  try {
    const u = new URL(x.endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || !SERVICOS.test(u.hostname) || u.href.length > 1000) return null;
    if (!/^[\w-]{80,100}=*$/.test(x.keys.p256dh) || !/^[\w-]{20,30}=*$/.test(x.keys.auth)) return null;
    return { endpoint: u.href, keys: { p256dh: x.keys.p256dh, auth: x.keys.auth } };
  } catch {
    return null;
  }
}
// O conteúdo vai cifrado até o aparelho: Google e Apple entregam, mas não leem.
async function notificar(req, avisos, aparelhos) {
  const a = await ajustes();
  const alvo = Object.entries(aparelhos ?? a.aparelhos);
  const mortos = new Set();
  let entregues = 0;
  await Promise.all(alvo.flatMap(([id, inscricao]) => avisos.map(async (aviso) => {
    try {
      await sendNotification(inscricao, JSON.stringify(aviso), {
        vapidDetails: { subject: new URL(req.url).origin, publicKey: a.dono.push.publicKey, privateKey: a.dono.push.privateKey },
        TTL: 86_400, urgency: 'high', timeout: 8000,
      });
      entregues++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) mortos.add(id); // o app foi desinstalado
      else console.error('notificação não entregue:', e.statusCode ?? e.code ?? 'sem resposta');
    }
  })));
  if (mortos.size) { await redis(['HDEL', 'aparelhos', ...mortos]); await ajustes(0); }
  return entregues;
}

// ---------------------------------------------------------------- o que o app do celular usa
async function porta(acao, req) {
  const d = await lerCorpo(req);
  const r = await { criar, entrar, recuperar }[acao](req, d);
  if (r.falhou) {
    if (r.alertar) await notificar(req, [{ titulo: 'Tentativas de entrar no painel', texto: 'Alguém errou o acesso várias vezes. Ninguém entrou. Se não foi você, não passe nenhum código a ninguém.', aba: 'seguranca' }]);
    return erro(acao === 'entrar' ? 'Senha ou código incorretos.' : 'Código de recuperação incorreto.', 401);
  }
  if (acao === 'entrar') await notificar(req, [{ titulo: 'Novo aparelho no painel', texto: `${r.nome} acabou de entrar. Se não foi você, abra Segurança e toque em Sair de todos.`, aba: 'seguranca' }]);
  return resposta({ ok: true, ...(r.recuperacao && { recuperacao: r.recuperacao }) }, 200, r.cookie);
}

const estado = (a, sessao) => ({
  avisos: { ...AVISOS, ...a.avisos }, notifica: Boolean(a.aparelhos[sessao]),
  acessos: Object.entries(a.sessoes).map(([id, s]) => ({ id: id.slice(0, 16), nome: s.nome, criada: s.criada, vista: s.vista, este: id === sessao })).sort((x, y) => y.vista - x.vista),
});
async function dados(sessao) {
  const [contas] = await redis(['HGETALL', 'contas']);
  const a = await ajustes();
  return resposta({ agora: Date.now(), contas: abrirMapa('contas', contas), chavePush: a.dono.push.publicKey, ...estado(a, sessao) });
}

async function configurar(req, sessao) {
  const d = await lerCorpo(req);
  const a = await ajustes();
  const extra = {};
  let cabecalho;
  if (d.acao === 'avisos') {
    const antes = { ...AVISOS, ...a.avisos };
    await redis(['SET', 'avisos', selar('avisos', Object.fromEntries(Object.keys(AVISOS).map((k) => [k, typeof d.avisos?.[k] === 'boolean' ? d.avisos[k] : antes[k]])))]);
  } else if (d.acao === 'ligarAparelho') {
    const inscricao = lerInscricao(d.inscricao);
    if (!inscricao) return erro('Este navegador não oferece notificações compatíveis.', 400);
    if (d.testar && !await notificar(req, [{ titulo: 'Notificações ligadas', texto: 'Os avisos das suas contas vão chegar assim.', aba: 'avisos' }], { [sessao]: inscricao })) return erro('A notificação de teste não saiu. Tente de novo em instantes.', 502);
    await redis(['HSET', 'aparelhos', sessao, selar(`aparelhos:${sessao}`, inscricao)]);
  } else if (d.acao === 'desligarAparelho') await redis(['HDEL', 'aparelhos', sessao]);
  else if (d.acao === 'gerarLigacao') extra.codigo = await gerarLigacao();
  else if (d.acao === 'autorizar') extra.autorizacao = await autorizar(req, d);
  else if (d.acao === 'trocarSenha') cabecalho = await trocarSenha(req, d);
  else if (d.acao === 'encerrar') await encerrar(Object.keys(a.sessoes).filter((id) => id !== sessao && id.slice(0, 16) === d.id));
  else if (d.acao === 'sairDeTodos') { await encerrar(Object.keys(a.sessoes).filter((id) => id !== sessao)); await redis(['DEL', 'autorizacao'], ['DEL', 'pareamento']); }
  else if (d.acao === 'removerConta') {
    const nome = nomeDeConta(d.conta);
    if (!nome) return erro('Pedido inválido.', 400);
    await soltar(nome);
    await redis(['HDEL', 'contas', nome], ['HDEL', 'sinal', nome]);
  } else return erro('Pedido inválido.', 400);
  return resposta({ ok: true, ...estado(await ajustes(0), sessao), ...extra }, 200, cabecalho);
}

// ---------------------------------------------------------------- o que a extensão usa
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' };
const diaEm = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(ms);
const horaEm = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(ms));
const n = (x) => Math.round(Number(x) || 0).toLocaleString('pt-BR');

function relatorioDoDia(contas, hoje) {
  const linhas = Object.entries(contas).map(([nome, c]) => [nome, c.dias?.[hoje] ?? {}]);
  const soma = (k) => linhas.reduce((t, [, d]) => t + (Number(d[k]) || 0), 0);
  return [`Shinys vistos: ${n(soma('vistos'))}, capturados: ${n(soma('pegos'))}`,
    `${n(soma('abates'))} abates, ${n(soma('xp'))} XP, ${n(soma('ouro'))} coins`,
    ...linhas.map(([nome, d]) => `${nome}: ${n(d.abates)} abates, ${n(d.vistos)} shinys vistos`)].join('\n');
}

async function enviar(req) {
  const chave = await chaveDe(req);
  if (!chave) return erro('Esta conta foi desligada do app. Gere um código novo em Avisos.', 401);
  const d = await lerCorpo(req);
  const nome = nomeDeConta(d.conta);
  if (!nome || !d.dados || typeof d.dados !== 'object') return erro('Pedido inválido.', 400);

  const agora = Date.now();
  const sinal = abrirMapa('sinal', (await redis(['HGETALL', 'sinal']))[0]);
  if (!sinal[nome] && Object.keys(sinal).length >= MAX_CONTAS) return erro('O painel já tem 4 contas. Remova uma no app para trocar.', 409);
  await reivindicar(chave, nome);

  const a = await ajustes();
  const quer = { ...AVISOS, ...a.avisos };
  const lista = [];
  const avisar = (titulo, t, aba) => lista.push({ titulo, texto: t, aba });
  for (const v of Array.isArray(d.novidades) ? d.novidades.slice(0, 20) : []) {
    const t = typeof v?.texto === 'string' ? v.texto.split('\n').slice(0, 3).map((x) => texto(x, 160) ?? '').join('\n') : '';
    if (t && Object.hasOwn(TITULOS, v.tipo) && quer[v.tipo]) avisar(`${TITULOS[v.tipo]}, ${nome}`, t, ['capturado', 'escapou'].includes(v.tipo) ? 'shinys' : 'agora');
  }
  const mudancas = [nome, selar(`sinal:${nome}`, { em: agora })];
  if (sinal[nome]?.avisado && quer.parou) avisar(`${nome} voltou`, 'A conta voltou a dar sinal.', 'agora');
  // As contas vigiam umas às outras: quem ainda está de pé avisa sobre a que sumiu.
  for (const [outra, s] of Object.entries(sinal)) {
    if (outra === nome || s.avisado || agora - s.em < SEM_SINAL_MS) continue;
    mudancas.push(outra, selar(`sinal:${outra}`, { ...s, avisado: true }));
    if (quer.parou) avisar(`${outra} está sem sinal`, `Nada chega dessa conta há ${Math.round((agora - s.em) / 60_000)} minutos. Confira no PC.`, 'agora');
  }
  await redis(['HSET', 'contas', nome, selar(`contas:${nome}`, { ...limparConta(d.dados), recebido: agora })], ['HSET', 'sinal', ...mudancas]);

  if (Object.keys(a.aparelhos).length) {
    if (quer.resumo && horaEm(agora) >= 21) {
      const hoje = diaEm(agora);
      const [primeiro] = await redis(['SET', `relatorio:${hoje}`, '1', 'NX', 'EX', 172_800]);
      if (primeiro) avisar('Relatório de hoje', relatorioDoDia(abrirMapa('contas', (await redis(['HGETALL', 'contas']))[0]), hoje), 'relatorio');
    }
    // Muita coisa de uma vez vira um aviso só, para o celular não apitar sem parar.
    const avisos = lista.length > 3 ? [{ titulo: `${lista.length} novidades, ${nome}`, texto: lista.map((x) => x.titulo).join('\n').slice(0, 1000), aba: 'agora' }] : lista;
    if (avisos.length) await notificar(req, avisos);
  }
  return resposta({ ok: true });
}

// ---------------------------------------------------------------- caminhos
const DA_EXTENSAO = { enviar, ligar: async (req) => resposta({ chave: await ligarConta(req) }) };

// Outro site aberto no mesmo navegador não consegue pedir nada em nome do dono.
function deOutroSite(req) {
  const origem = req.headers.get('origin');
  const de = req.headers.get('sec-fetch-site');
  if (de && de !== 'same-origin' && de !== 'none') return true;
  return origem !== null && origem !== new URL(req.url).origin;
}
async function escolher(acao, req) {
  const post = req.method === 'POST';
  if (Object.hasOwn(DA_EXTENSAO, acao)) return post ? DA_EXTENSAO[acao](req) : erro('Não encontrado.', 404);
  if (deOutroSite(req)) return erro('Pedido de outro site recusado.', 403);
  if (acao === 'inicio' && !post) return resposta({ logado: Boolean(await sessaoDe(req)), temDono: Boolean((await ajustes()).dono ?? (await ajustes(3000)).dono) });
  if (post && ['criar', 'entrar', 'recuperar'].includes(acao)) return porta(acao, req);
  const sessao = await sessaoDe(req);
  if (!sessao) return erro('Entre para continuar.', 401);
  if (acao === 'dados' && !post) return dados(sessao);
  if (acao === 'configurar' && post) return configurar(req, sessao);
  if (acao === 'sair' && post) { await encerrar([sessao]); return resposta({ ok: true }, 200, semSessao); }
  return erro('Não encontrado.', 404);
}
async function atender(req) {
  const acao = new URL(req.url).pathname.split('/').pop();
  const externa = Object.hasOwn(DA_EXTENSAO, acao);
  if (externa && req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  let r;
  try {
    r = await escolher(acao, req);
  } catch (e) {
    if (e instanceof Recusa) r = erro(e.message, e.status);
    else {
      console.error('falha no servidor:', e.message);
      r = e.message === 'SEM_BANCO' ? erro('Falta ligar o banco de dados na Vercel.', 503) : e.message === 'SEM_SEGREDO' ? erro('Falta a chave de segurança do painel na Vercel.', 503) : erro('O servidor falhou. Tente de novo em instantes.', 500);
    }
  }
  if (externa) for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
}
export const GET = atender;
export const POST = atender;
export const OPTIONS = atender;
