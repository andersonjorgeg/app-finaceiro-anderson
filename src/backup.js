// Backup JSON: só para arquivo local. lerBackup valida tudo antes de tocar nos dados.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const str = (x) => typeof x === 'string';

export const exportar = (transacoes, regras, memo, inicio, saldos, catTx, extras) => JSON.stringify({ versao: 1, transacoes, regras, memo, inicio, saldos, catTx, extras });

export function lerBackup(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  if (d?.versao !== 1 || !Array.isArray(d.transacoes) || !Array.isArray(d.regras) || !d.memo || typeof d.memo !== 'object' || Array.isArray(d.memo)) {
    throw new Error('O arquivo não é um backup deste app.');
  }
  const tx = (t) => t && str(t.id) && ISO.test(t.data) && Number.isInteger(t.valor) && str(t.tipo) && str(t.descricao) && str(t.favorecido) && (t.dataCompra === undefined || ISO.test(t.dataCompra));
  if (!d.transacoes.every(tx)) throw new Error('Backup com transações inválidas.');
  if (!d.regras.every((r) => Array.isArray(r) && r.length === 2 && r.every(str))) throw new Error('Backup com regras inválidas.');
  if (!Object.values(d.memo).every(str)) throw new Error('Backup com categorias memorizadas inválidas.');
  const i = d.inicio;
  if (i !== undefined && !(typeof i.ativo === 'boolean' && Number.isInteger(i.reserva) && i.reserva >= 25 && i.reserva <= 31
    && (i.faturaDia === undefined || (Number.isInteger(i.faturaDia) && i.faturaDia >= 0 && i.faturaDia <= 28))
    && i.ajustes && typeof i.ajustes === 'object' && Object.values(i.ajustes).every((v) => str(v) && ISO.test(v))
    && (i.movidos === undefined || (i.movidos && typeof i.movidos === 'object' && Object.entries(i.movidos).every(([k, v]) => str(k) && str(v) && /^\d{4}-\d{2}$/.test(v)))))) {
    throw new Error('Backup com início de mês inválido.');
  }
  const sd = d.saldos;
  if (sd !== undefined && !(sd && typeof sd === 'object' && Object.entries(sd).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number.isInteger(v?.ini) && Number.isInteger(v?.fim)))) {
    throw new Error('Backup com saldos inválidos.');
  }
  if (d.catTx !== undefined && !(d.catTx && typeof d.catTx === 'object' && Object.entries(d.catTx).every(([k, v]) => str(k) && str(v)))) {
    throw new Error('Backup com categorias por lançamento inválidas.');
  }
  if (d.extras !== undefined && !(Array.isArray(d.extras) && d.extras.every(str))) throw new Error('Backup com categorias criadas inválidas.');
  return d;
}
