// IndexedDB local: só o aparelho guarda os dados.
const abrir = () => new Promise((ok, erro) => {
  const rq = indexedDB.open('financeiro', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('transacoes', { keyPath: 'id' });
  rq.onsuccess = () => ok(rq.result);
  rq.onerror = () => erro(rq.error);
});
const pedido = (rq) => new Promise((ok, erro) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => erro(rq.error); });

export async function lerTodas() {
  const db = await abrir();
  return pedido(db.transaction('transacoes').objectStore('transacoes').getAll());
}
export async function gravar(txs) {
  const db = await abrir();
  const tx = db.transaction('transacoes', 'readwrite');
  txs.forEach((t) => tx.objectStore('transacoes').put(t));
  return new Promise((ok, erro) => { tx.oncomplete = ok; tx.onerror = () => erro(tx.error); });
}
