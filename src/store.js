// IndexedDB local: só o aparelho guarda os dados.
let conexao;
const db = () => (conexao ??= new Promise((ok, erro) => {
  const rq = indexedDB.open('financeiro', 2);
  rq.onupgradeneeded = () => {
    if (!rq.result.objectStoreNames.contains('transacoes')) rq.result.createObjectStore('transacoes', { keyPath: 'id' });
    if (!rq.result.objectStoreNames.contains('config')) rq.result.createObjectStore('config', { keyPath: 'chave' });
  };
  rq.onsuccess = () => ok(rq.result);
  rq.onerror = () => erro(rq.error);
}));
const pedido = (rq) => new Promise((ok, erro) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => erro(rq.error); });
async function escrever(fn) {
  const tx = (await db()).transaction(['transacoes', 'config'], 'readwrite');
  fn(tx);
  return new Promise((ok, erro) => { tx.oncomplete = ok; tx.onerror = () => erro(tx.error); });
}

export async function lerTodas() { return pedido((await db()).transaction('transacoes').objectStore('transacoes').getAll()); }
export async function lerConfig(chave) { return (await pedido((await db()).transaction('config').objectStore('config').get(chave)))?.valor; }
export const gravar = (txs) => escrever((tx) => txs.forEach((t) => tx.objectStore('transacoes').put(t)));
export const apagar = (ids) => escrever((tx) => ids.forEach((i) => tx.objectStore('transacoes').delete(i)));
export const gravarConfig = (chave, valor) => escrever((tx) => tx.objectStore('config').put({ chave, valor }));
