// Tudo junto: 4 contas no Electron, servidor simulado e o app aberto num "celular".
// Uso: node testes/ponta-a-ponta.mjs <chave.pem> <cert.pem> <electron> <pasta-de-imagens>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { codigoInicial, iniciar, inscricao, push, uso } from './servidor.mjs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, chave, cert, electron, imagens] = process.argv;
const s = await iniciar(chave, cert);
const U = 'https://seu-painel.vercel.app';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--no-proxy-server', `--host-resolver-rules=MAP seu-painel.vercel.app 127.0.0.1:${s.porta}`, '--ignore-certificate-errors'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ignoreHTTPSErrors: true, permissions: ['notifications', 'clipboard-read', 'clipboard-write'] });
ctx.setDefaultTimeout(10000);
const erros = [];
const pg = await ctx.newPage();
pg.on('pageerror', (e) => erros.push(String(e)));
pg.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
// O registro no Google não existe neste teste: usa a inscrição do celular de mentira.
await pg.addInitScript((i) => {
  let atual = null;
  const falsa = { endpoint: i.endpoint, toJSON: () => i, unsubscribe: async () => { atual = null; return true; } };
  PushManager.prototype.subscribe = async (o) => { if (!o.userVisibleOnly || o.applicationServerKey.length < 80) throw new Error('chave'); return (atual = falsa); };
  PushManager.prototype.getSubscription = async () => atual;
}, inscricao);
const foto = (n) => pg.screenshot({ path: `${imagens}/${n}.png` });
const ir = async (a) => { await pg.click(`nav button:has-text("${a}")`); await pg.waitForSelector(`nav button[aria-current]:has-text("${a}")`); };
const tela = () => pg.innerText('#tela');
await pg.goto(U);
await pg.waitForSelector('text=Código de criação');
await pg.goto('about:blank');
await pg.goto(`${U}/#criar=${codigoInicial}`);
await pg.fill('#senha', 'girassol trem azul 42');
await pg.fill('#senha2', 'diferente');
await pg.click('.acao');
assert.match(await pg.innerText('#erro'), /iguais/);
await foto('1-senha');
await pg.fill('#senha2', 'girassol trem azul 42');
await pg.click('.acao');
await pg.waitForSelector('text=Guarde este código');
const recuperacao = await pg.innerText('.codigo');
assert.match(recuperacao, /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
await foto('1b-recuperacao');
await pg.click('text=Já guardei');
await pg.waitForSelector('text=Esperando a primeira conta');
await foto('2-vazio');
await pg.click('text=Pegar o código');
await pg.click('text=Ligar notificações');
await pg.waitForSelector('text=Ligadas neste aparelho');
assert.equal(push.recebidas[0].titulo, 'Notificações ligadas');
await pg.click('text=Gerar código');
await pg.waitForSelector('#codigo');
const codigo = await pg.innerText('#codigo');
await foto('3-avisos');

const p = spawn('xvfb-run', ['-a', electron, '--no-sandbox', 'testes/quatro-contas.cjs', chave, cert], { env: { ...process.env, CODIGO: codigo, APP_PORTA: String(s.porta) } });
let saida = '';
p.stdout.on('data', (d) => { saida += d; });
p.stderr.on('data', (d) => { saida += d; });
const fim = await new Promise((r) => p.on('close', r));
console.log(saida.split('\n').filter((l) => /Conta|OK|FALHOU|Assert|faltou/.test(l)).join('\n'));
assert.equal(fim, 0, saida.slice(-1500));

const shinys = push.recebidas.filter((x) => x.titulo.startsWith('Shiny capturado'));
assert.deepEqual(shinys.map((x) => x.titulo).sort(), [1, 2, 3, 4].map((i) => `Shiny capturado, Conta${i}`));
console.log('notificação:', shinys[0]);

await ir('Agora');
await pg.reload();
await pg.waitForSelector('text=Suas contas');
let t = await tela();
for (let i = 1; i <= 4; i++) assert.ok(t.includes(`Conta${i}`));
assert.match(t, /4 contas caçando/); assert.match(t, /7\s*shinys vistos/); assert.match(t, /5 capturados/); assert.match(t, /2 escaparam/);
for (const x of [/61\.988\s*abates para o Ao2/, /211\.988\s*abates para o TM/, /já é Ao2/, /88\.000\s*abates para o TM/, /já é TM/, /150\.000\s*abates para o Ao2/]) assert.match(t, x);
assert.equal(t.match(/para o Ao2/g).length, 2); assert.equal(t.match(/para o TM/g).length, 3);
assert.equal(await pg.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth || i.src.endsWith('bola.png')).length), 0, 'faltou desenho');
await foto('4-agora');
await pg.evaluate(() => { document.getElementById('tela').scrollTop = 560; }); await foto('4b-agora'); await pg.click('#contas button:has-text("Conta2")'); await foto('4c-conta'); await pg.click('#contas button:has-text("Todas")');
await ir('Relatório');
t = await tela();
assert.match(t, /Relatório das 4 contas/); assert.match(t, /Abates\s*12\.540/); assert.match(t, /Desde sempre[\s\S]*Abates\s*400\.028/);
await foto('5-relatorio');
await pg.click('#contas button:has-text("Conta3")');
t = await tela();
assert.match(t, /Relatório de Conta3/); assert.match(t, /Abates\s*180/);
await pg.screenshot({ path: `${imagens}/6-individual.png` });
await ir('Shinys');
await foto('6b-shinys'); await pg.click('#tela ul button');
assert.match(await pg.innerText('#ficha'), /131 de 192/);
await foto('7-ficha');
await pg.click('#fechar');
for (const a of ['agora', 'shinys', 'relatorio', 'avisos']) {
  await pg.goto(`${U}/#${a}`);
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('tela').scrollWidth <= innerWidth), `rolagem de lado em ${a}`);
}

// O service worker mostra a notificação de verdade.
const cdp = await ctx.newCDPSession(pg);
const reg = new Promise((r) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && r(e.registrations[0].registrationId)));
await cdp.send('ServiceWorker.enable');
await cdp.send('ServiceWorker.deliverPushMessage', { origin: U, registrationId: await reg, data: JSON.stringify(shinys[0]) });
await pg.waitForTimeout(800);
const vistas = await pg.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body]));
assert.deepEqual(vistas, [[shinys[0].titulo, shinys[0].texto]]);

// Nome malicioso vindo do jogo não vira HTML.
await s.POST(new Request(`${U}/api/configurar`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join() }, body: '{"acao":"removerConta","conta":"Conta4"}' }));
const mau = '<img src=x onerror=alert(1)>"\'';
await new Promise((f) => setTimeout(f, 1100));
const nova = await s.POST(new Request(`${U}/api/configurar`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join() }, body: '{"acao":"gerarLigacao"}' })).then((x) => x.json());
const { chave: outra } = await s.POST(new Request(`${U}/api/ligar`, { method: 'POST', headers: { authorization: `Bearer ${nova.codigo}` } })).then((x) => x.json());
await s.POST(new Request(`${U}/api/enviar`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${outra}` }, body: JSON.stringify({ conta: mau, dados: { situacao: 'caçando', jogador: { level: 1 }, dias: { [new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })]: { abates: 9, drops: { [mau]: 3 } } }, shinys: [{ quando: Date.now(), pego: true, nome: mau, nivel: 1, pokemon: { id: 1, nome: mau, nivel: mau, potencia: mau, ivs: {}, valor: { valor: 10, menor: 5, maior: 20, vendas: 3, confianca: mau } } }], colecao: [], atividade: [{ quando: Date.now(), tipo: 'x', texto: mau }] } }) }));
await pg.goto(`${U}/#agora`); await pg.reload();
await pg.click('#contas button:has-text("<img")');
for (const a of ['Shinys', 'Relatório', 'Agora']) { await ir(a); assert.equal(await pg.locator('img:not(.poke), img[onerror]').count(), 0); }
await pg.click('.semana button'); assert.equal(await pg.locator('img:not(.poke), img[onerror]').count(), 0); await pg.click('#fechar');

// Sem internet: abre com os últimos dados.
await ctx.setOffline(true);
await pg.reload();
await pg.waitForSelector('text=Sem internet');
await ctx.setOffline(false);
assert.deepEqual(erros.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
await pg.emulateMedia({ colorScheme: 'dark' });
await pg.reload(); await pg.waitForSelector('text=Suas contas'); await foto('8-noite');
await pg.goto(`${U}/#seguranca`);
await pg.waitForSelector('text=Aparelhos com acesso');
await pg.emulateMedia({ colorScheme: 'light' });
await pg.fill('#confirma', 'girassol trem azul 42');
await pg.click('text=Gerar o código');
const numeros = await pg.innerText('#autorizacao');
await foto('9-seguranca');
assert.ok(await pg.evaluate(() => document.getElementById('tela').scrollWidth <= innerWidth));
// Um segundo aparelho: sem o código não entra, com ele entra, e o primeiro é avisado.
const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
const p2 = await ctx2.newPage();
await p2.goto(U);
await p2.fill('#senha', 'girassol trem azul 42');
await p2.fill('#autorizacao', '0000 0000');
await p2.click('.acao');
await p2.waitForSelector('text=Senha ou código incorretos');
await p2.screenshot({ path: `${imagens}/10-entrar.png` });
await p2.fill('#autorizacao', numeros);
await p2.click('.acao');
await p2.waitForSelector('nav button');
assert.equal(push.recebidas.at(-1).titulo, 'Novo aparelho no painel');
await pg.reload();
await pg.waitForSelector('text=este aqui');
await pg.click('#tela li button:has-text("Tirar")');
await pg.waitForFunction(() => document.querySelectorAll('#tela li').length === 1);
await p2.reload();
await p2.waitForSelector('text=Entre para ver');
// Perdeu tudo: o código de recuperação troca a senha e derruba o resto.
await p2.click('text=Perdi a senha');
await p2.fill('#recuperacao', recuperacao.toLowerCase());
await p2.fill('#senha', 'cadeira vento mel 77');
await p2.fill('#senha2', 'cadeira vento mel 77');
await p2.click('.acao');
await p2.waitForSelector('text=Guarde este código');
await pg.reload();
await pg.waitForSelector('text=Entre para ver');
console.log('OK: ponta a ponta. Comandos no banco:', uso.comandos, 'erros de recurso:', erros.length);
await b.close(); s.fechar();
