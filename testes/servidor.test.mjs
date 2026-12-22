// Ataques e regras do servidor. Uso: CHAVE=chave.pem CERT=cert.pem node --test testes/servidor.test.mjs
import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { banco, codigoInicial, iniciar, inscricao, push } from './servidor.mjs';

const s = await iniciar(process.env.CHAVE, process.env.CERT);
after(() => s.fechar());
const U = 'https://seu-painel.vercel.app/api/';
const SENHA = 'girassol trem azul 42';
let ip = 1;
class Aparelho {
  cookie = '';
  async pedir(acao, corpo, h = {}) {
    const r = await (corpo ? s.POST : s.GET)(new Request(U + acao, { method: corpo ? 'POST' : 'GET', headers: { cookie: this.cookie, 'x-real-ip': `10.0.0.${ip}`, ...(corpo && { 'content-type': 'application/json' }), ...h }, ...(corpo && { body: JSON.stringify(corpo) }) }));
    const c = r.headers.get('set-cookie');
    if (c) { this.cookie = c.split(';')[0]; this.cru = c; }
    return { status: r.status, ...(await r.json()) };
  }
  configurar(acao, resto) { return this.pedir('configurar', { acao, ...resto }); }
}
const dono = new Aparelho();
const estranho = new Aparelho();
let agora = new Date('2026-12-22T15:00:00Z').getTime();
mock.timers.enable({ apis: ['Date'], now: agora });
const passar = (ms) => { agora += ms; mock.timers.setTime(agora); };
const ligar = async () => {
  const { codigo } = await dono.configurar('gerarLigacao');
  passar(1100);
  return (await estranho.pedir('ligar', {}, { authorization: `Bearer ${codigo}` })).chave;
};
const enviar = (chave, conta, novidades = [], dados = {}) => estranho.pedir('enviar', { conta, dados, novidades }, { authorization: `Bearer ${chave}` });
let recuperacao;
const K = {};

test('sem entrar não se vê nem se muda nada', async () => {
  for (const [a, c] of [['dados'], ['configurar', { acao: 'gerarLigacao' }], ['configurar', { acao: 'removerConta', conta: 'A' }], ['sair', {}]]) assert.equal((await estranho.pedir(a, c)).status, 401, a);
  assert.equal((await estranho.pedir('toString')).status, 401);
});
test('só o link certo cria o dono, com senha forte, uma vez', async () => {
  assert.equal((await estranho.pedir('criar', { senha: SENHA })).status, 403);
  assert.equal((await estranho.pedir('criar', { senha: SENHA, codigo: 'x'.repeat(32) })).status, 403);
  assert.equal((await dono.pedir('criar', { senha: 'curta', codigo: codigoInicial })).status, 400);
  assert.equal((await dono.pedir('criar', { senha: 'aaaaaaaaaaaaaa', codigo: codigoInicial })).status, 400);
  const r = await dono.pedir('criar', { senha: SENHA, codigo: codigoInicial });
  assert.equal(r.status, 200);
  recuperacao = r.recuperacao;
  assert.match(dono.cru, /^__Host-sessao=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await estranho.pedir('criar', { senha: SENHA, codigo: codigoInicial })).status, 409, 'o link valeu duas vezes');
  assert.ok(!JSON.stringify(await dono.pedir('dados')).includes('privateKey'));
});
test('senha certa sozinha não basta; código vale uma vez e vence', async () => {
  assert.equal((await estranho.pedir('entrar', { senha: SENHA })).status, 401);
  assert.equal((await dono.configurar('autorizar', { senha: 'errada' })).status, 403);
  const { autorizacao } = await dono.configurar('autorizar', { senha: SENHA });
  assert.match(autorizacao, /^\d{8}$/);
  const a = await estranho.pedir('entrar', { senha: 'errada', autorizacao });
  const b = await estranho.pedir('entrar', { senha: SENHA, autorizacao: '1' });
  assert.deepEqual(a, b, 'a resposta conta qual dos dois está errado');
  const outro = new Aparelho();
  assert.equal((await outro.pedir('entrar', { senha: SENHA, autorizacao })).status, 200);
  assert.equal((await estranho.pedir('entrar', { senha: SENHA, autorizacao })).status, 401, 'código reaproveitado');
  // Tirar o acesso vale no servidor: a cópia do cookie morre junto.
  const { acessos } = await dono.pedir('dados');
  await dono.configurar('encerrar', { id: acessos.find((x) => !x.este).id });
  assert.equal((await outro.pedir('dados')).status, 401);
});
test('sair mata o cookie roubado', async () => {
  ip++;
  await dono.configurar('ligarAparelho', { inscricao });
  const { autorizacao } = await dono.configurar('autorizar', { senha: SENHA });
  const outro = new Aparelho();
  await outro.pedir('entrar', { senha: SENHA, autorizacao });
  assert.equal(push.recebidas.at(-1)?.titulo, 'Novo aparelho no painel');
  const roubado = new Aparelho();
  roubado.cookie = outro.cookie;
  assert.equal((await roubado.pedir('dados')).status, 200);
  await outro.pedir('sair', {});
  assert.equal((await roubado.pedir('dados')).status, 401);
});
test('recusa outro site, formulário comum e corpo enorme', async () => {
  assert.equal((await dono.pedir('configurar', { acao: 'gerarLigacao' }, { origin: 'https://exemplo.com' })).status, 403);
  assert.equal((await dono.pedir('configurar', { acao: 'gerarLigacao' }, { origin: 'null' })).status, 403);
  assert.equal((await dono.pedir('dados', null, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await dono.pedir('configurar', { acao: 'gerarLigacao' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await dono.pedir('configurar', { acao: 'x'.repeat(300_001) })).status, 413);
});
test('código de ligação vence, e a chave só envia a própria conta', async () => {
  const { codigo } = await dono.configurar('gerarLigacao');
  passar(1100);
  assert.equal((await estranho.pedir('ligar', {}, { authorization: `Bearer ${'x'.repeat(43)}` })).status, 401);
  assert.equal(banco.validade.get('pareamento'), 900);
  assert.equal(banco.validade.get('autorizacao'), 600);
  for (const c of ['A', 'B']) K[c] = await ligar();
  assert.equal((await enviar(codigo, 'A')).status, 401, 'o código serviu para enviar');
  assert.equal((await enviar(K.A, 'A')).status, 200);
  assert.equal((await enviar(K.B, 'B')).status, 200);
  assert.equal((await estranho.pedir('dados', null, { authorization: `Bearer ${K.A}` })).status, 401, 'a chave abriu o painel');
  passar(3_700_000);
  assert.equal((await enviar(K.A, 'B')).status, 403, 'uma conta escreveu na outra');
  assert.equal((await enviar(K.A, '__proto__')).status, 400);
});
test('só guarda campos conhecidos', async () => {
  await enviar(K.A, 'A', [], { token: 'SEGREDO', situacao: '<b>', jogador: { level: 5, email: 'SEGREDO' }, dias: { '2026-12-22': { abates: '9<', drops: { constructor: 1, 'Poção': 2 } }, ruim: {} }, shinys: [{ quando: 1, pego: true, nome: 'x'.repeat(999), pokemon: { id: 1, nota: 'SEGREDO', extra: 'SEGREDO' } }, 'lixo', null] });
  const { A } = (await dono.pedir('dados')).contas;
  assert.ok(!JSON.stringify(A).includes('SEGREDO'));
  assert.equal(A.situacao, 'sem sinal');
  assert.deepEqual(A.dias, { '2026-12-22': { abates: 0, capturas: 0, vistos: 0, pegos: 0, xp: 0, ouro: 0, desmaios: 0, bosses: 0, ativoMs: 0, drops: { 'Poção': 2 } } });
  assert.equal(A.shinys[0].nome.length, 40);
});
test('ladrão do banco não lê nem altera', async () => {
  await enviar(K.A, 'A', [], { atividade: [{ quando: 1, tipo: 'x', texto: 'TEXTO-SECRETO' }] });
  await dono.configurar('ligarAparelho', { inscricao });
  const tudo = JSON.stringify([...banco].map(([k, v]) => [k, v instanceof Map ? [...v] : v]));
  for (const x of ['TEXTO-SECRETO', 'privateKey', 'fcm.googleapis', K.A.split('.')[1], recuperacao, dono.cookie.split('=')[1]]) assert.ok(!tudo.includes(x), x);
  const contas = banco.get('contas');
  const certo = contas.get('B');
  contas.set('B', contas.get('A'));
  assert.equal((await dono.pedir('dados')).status, 500, 'valor trocado de lugar foi aceito');
  contas.set('B', `${certo.slice(0, 30)}${certo[30] === 'A' ? 'B' : 'A'}${certo.slice(31)}`);
  assert.equal((await dono.pedir('dados')).status, 500, 'valor adulterado foi aceito');
  contas.set('B', certo);
  assert.equal((await dono.pedir('dados')).status, 200);
});
test('só chama serviços de notificação conhecidos', async () => {
  for (const endpoint of ['https://exemplo.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.exemplo.com/x', 'https://evilpush.apple.com/x', 'https://a@fcm.googleapis.com/x', 'https://169.254.169.254/']) {
    assert.equal((await dono.configurar('ligarAparelho', { inscricao: { ...inscricao, endpoint } })).status, 400, endpoint);
  }
  assert.equal((await dono.configurar('ligarAparelho', { inscricao, testar: true })).notifica, true);
  assert.equal(push.recebidas.at(-1).titulo, 'Notificações ligadas');
});
test('avisa o que está ligado e respeita o que está desligado', async () => {
  push.recebidas.length = 0;
  await enviar(K.A, 'A', [{ tipo: 'capturado', texto: 'Dragonite, nível 100' }, { tipo: 'boss', texto: 'x' }, { tipo: 'constructor', texto: 'x' }]);
  assert.deepEqual(push.recebidas.map((x) => [x.titulo, x.texto, x.aba]), [['Shiny capturado, A', 'Dragonite, nível 100', 'shinys']]);
  await dono.configurar('avisos', { avisos: { capturado: false } });
  await enviar(K.A, 'A', [{ tipo: 'capturado', texto: 'x' }]);
  assert.equal(push.recebidas.length, 1);
  await dono.configurar('avisos', { avisos: { capturado: true } });
  await enviar(K.A, 'A', Array.from({ length: 6 }, () => ({ tipo: 'capturado', texto: 'x' })));
  assert.match(push.recebidas[1].titulo, /^6 novidades/);
});
test('aparelho desinstalado sai da lista', async () => {
  push.resposta = 410;
  await enviar(K.A, 'A', [{ tipo: 'capturado', texto: 'x' }]);
  assert.equal(banco.get('aparelhos').size, 0);
  push.resposta = 201;
  await dono.configurar('ligarAparelho', { inscricao });
});
test('avisa uma vez quando uma conta some e quando volta', async () => {
  await enviar(K.B, 'B');
  push.recebidas.length = 0;
  passar(8 * 60_000);
  await enviar(K.A, 'A'); await enviar(K.A, 'A');
  assert.deepEqual(push.recebidas.map((x) => x.titulo), ['B está sem sinal']);
  await enviar(K.B, 'B');
  assert.equal(push.recebidas.at(-1).titulo, 'B voltou');
});
test('no máximo 4 contas; remover desliga a chave', async () => {
  for (const c of ['C', 'D']) { K[c] = await ligar(); assert.equal((await enviar(K[c], c)).status, 200); }
  K.E = await ligar();
  assert.equal((await enviar(K.E, 'E')).status, 409);
  await dono.configurar('removerConta', { conta: 'D' });
  assert.equal((await enviar(K.D, 'D')).status, 401, 'a chave removida ainda envia');
  assert.equal((await enviar(K.E, 'E')).status, 200);
  const nova = await ligar(); // reinstalou a extensão: a chave recém-criada assume a conta
  assert.equal((await enviar(nova, 'C')).status, 200);
  assert.equal((await enviar(K.C, 'C')).status, 401);
});
test('relatório uma vez por dia, depois das 21:00 de São Paulo', async () => {
  passar(new Date('2026-12-23T00:05:00Z').getTime() - agora);
  await dono.configurar('avisos', { avisos: { parou: false } });
  push.recebidas.length = 0;
  await enviar(K.A, 'A', [], { dias: { '2026-12-22': { abates: 1500, vistos: 2, pegos: 1 } } });
  await enviar(K.B, 'B');
  assert.equal(push.recebidas.length, 1);
  assert.match(push.recebidas[0].texto, /vistos: 2, capturados: 1\n1\.500 abates/);
});
test('adivinhar a senha é bloqueado e o dono fica sabendo', async () => {
  for (const k of [...banco.keys()]) if (k.startsWith('tentativas')) banco.delete(k);
  push.recebidas.length = 0;
  ip = 50;
  let r;
  for (let i = 0; i < 11; i++) r = await estranho.pedir('entrar', { senha: 'errada', autorizacao: '1' });
  assert.equal(r.status, 429);
  assert.deepEqual(push.recebidas.map((x) => x.titulo), ['Tentativas de entrar no painel']);
  for (let i = 0; i < 60; i++) { ip = 60 + i; r = await estranho.pedir('recuperar', { recuperacao: 'AAAA', senha: SENHA }); }
  assert.equal(r.status, 429, 'trocar de endereço driblou o bloqueio');
  assert.equal((await dono.pedir('dados')).status, 200, 'o ataque derrubou o dono');
});
test('recuperação troca a senha e derruba todos', async () => {
  passar(16 * 60_000);
  for (const k of [...banco.keys()]) if (k.startsWith('tentativas')) banco.delete(k);
  ip = 200;
  const novo = new Aparelho();
  const r = await novo.pedir('recuperar', { recuperacao: recuperacao.toLowerCase(), senha: 'cadeira vento mel 77' });
  assert.equal(r.status, 200);
  assert.equal((await dono.pedir('dados')).status, 401);
  assert.equal((await novo.pedir('dados')).status, 200);
  assert.equal((await estranho.pedir('recuperar', { recuperacao, senha: SENHA })).status, 401, 'código velho ainda vale');
  // 30 dias sem abrir encerra o acesso.
  passar(31 * 86_400_000);
  assert.equal((await novo.pedir('dados')).status, 401);
});
