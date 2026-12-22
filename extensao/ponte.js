// PONTE: leva o que o leitor separou, da página do jogo até o fundo da extensão. Só dentro do seu PC.
window.addEventListener('message', (ev) => {
  if (ev.source !== window || ev.origin !== location.origin || ev.data?.painelPokeidle !== 1) return;
  const { tipo, conta, dados } = ev.data;
  // Se a extensão foi atualizada com o jogo aberto, esta ponte fica velha até o próximo F5.
  if (!chrome.runtime?.id) return;
  chrome.runtime.sendMessage({ op: 'leitura', tipo, conta, dados }).catch(() => {});
});
