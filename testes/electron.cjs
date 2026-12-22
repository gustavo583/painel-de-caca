// Jogo simulado dentro de um app Electron, como o IdleDeck. Uso: electron testes/electron.cjs <chave.pem> <cert.pem> <imagem.png>
const { app, BrowserWindow, session } = require('electron');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { pasta, abrir } = require('./copia.cjs');
const assert = require('node:assert/strict');
const { WebSocketServer } = require('ws');
const [chave, cert, imagem] = process.argv.slice(-3);
const PORTA = 18443;
app.commandLine.appendSwitch('host-resolver-rules', `MAP pokeidle.io 127.0.0.1:${PORTA}`);
app.setPath('userData', fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'um-'))); // perfil novo a cada teste
app.commandLine.appendSwitch('ignore-certificate-errors');
app.commandLine.appendSwitch('no-proxy-server');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('FALHOU: tempo esgotado'); app.exit(1); }, 40000);

app.whenReady().then(async () => {
  const recebidas = [];
  let jogo;
  const srv = https.createServer({ key: fs.readFileSync(chave), cert: fs.readFileSync(cert) }, (q, r) => {
    r.setHeader('content-type', 'text/html');
    // CSP rígida de propósito: o painel não pode depender da página do jogo.
    r.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'nonce-a'; style-src 'self'; connect-src wss://pokeidle.io");
    r.end(`<title>jogo</title><body><script nonce="a">window.cliques=0;addEventListener('click',()=>cliques++);const w=new WebSocket('wss://pokeidle.io/ws');w.onopen=()=>w.send('ola')</script>`);
  });
  new WebSocketServer({ server: srv }).on('connection', (s) => { jogo = s; s.on('message', (m) => recebidas.push(String(m))); });
  await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
  const ses = session.fromPartition('persist:slot-teste');
  await ses.clearStorageData();
  const ext = await ses.extensions.loadExtension(pasta);
  console.log('extensão carregada:', ext.version, 'Electron', process.versions.electron);
  const w = new BrowserWindow({ width: 1000, height: 800, show: true, webPreferences: { session: ses } });
  w.webContents.on('console-message', (e) => console.log('console:', e.message));
  await w.loadURL('https://pokeidle.io/app');
  while (!recebidas.length) await espera(50);
  const manda = (o) => jogo.send(JSON.stringify(o));
  const ivs = { hp: 20, atk: 30, def: 18, spAtk: 21, spDef: 15, speed: 27 };
  manda({ t: 'welcome', estado: { cheio: true, nick: 'Teste', level: 10, orbs: 50, pokemons: [] } });
  for (let i = 0; i < 50; i++) manda({ t: 'batalha', ev: [{ k: 'morte', quem: 'selvagem', ouro: 1, xp: 1 }] });
  manda({ t: 'batalha', ev: [{ k: 'fugiu', nome: 'Onix', level: 4, shiny: true }, { k: 'capturado', pokemon: { id: 3, speciesId: 149, nome: 'Dragonite', level: 100, shiny: true, potencia: 2, nota: 5, ivs } }] });
  await espera(1500);
  const js = (c) => w.webContents.executeJavaScript(c, true);
  assert.equal(await js("document.body.children.length === 1 && document.body.firstElementChild.tagName === 'SCRIPT'"), true, 'algo foi desenhado na tela do jogo');
  const painel = await abrir(BrowserWindow, ses, ext);
  const pj = (c) => painel.webContents.executeJavaScript(c, true);
  await espera(1200);
  const texto = await pj('document.body.innerText');
  console.log(texto.slice(0, 260));
  for (const t of ['Teste', 'Caçando agora', 'shinys vistos', '1 capturado', '1 escapou', 'Abates\n50', 'Dragonite']) assert.ok(texto.includes(t), `faltou: ${t}`);
  fs.writeFileSync(imagem, (await painel.webContents.capturePage()).toPNG());
  // Recarregar o jogo mantém os números.
  await w.webContents.reload(); await espera(1500);
  assert.ok((await pj('document.body.innerText')).includes('Abates\n50'), 'perdeu os dados ao recarregar');
  assert.deepEqual(recebidas, ['ola', 'ola']);
  console.log('OK: Electron');
  app.exit(0);
}).catch((e) => { console.error('FALHOU', e); app.exit(1); });
