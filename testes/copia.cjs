// Abre o painel como o ícone da extensão faz: na página própria dela, na mesma sessão da conta.
const path = require('node:path');
module.exports = { pasta: path.resolve(__dirname, '../extensao'), abrir: async (BrowserWindow, ses, ext) => {
  const w = new BrowserWindow({ width: 480, height: 800, webPreferences: { session: ses } });
  await w.loadURL(`chrome-extension://${ext.id}/painel.html`);
  return w;
} };
