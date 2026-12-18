import { chaveFav, SEM } from './categorias.js';
// Cálculos do dashboard (puros, valores em centavos).
export const ehFatura = (t) => t.tipo === 'PAGAMENTO CARTAO CREDITO';
export const ehJurosIof = (t) => t.tipo === 'JUROS SALDO UTILIZ' || t.tipo === 'IOF';
const doMes = (txs, mes) => txs.filter((t) => t.data.startsWith(mes));
const gasto = (t) => t.valor < 0 && !ehFatura(t); // fatura fica fora: evita contar duas vezes

export const listaMeses = (txs) => [...new Set(txs.map((t) => t.data.slice(0, 7)))].sort();

export function resumo(txs, mes) {
  const r = { entradas: 0, saidas: 0, gastos: 0, jurosIof: 0, fatura: 0 };
  for (const t of doMes(txs, mes)) {
    if (t.valor > 0) r.entradas += t.valor; else r.saidas -= t.valor;
    if (gasto(t)) r.gastos -= t.valor;
    if (ehJurosIof(t)) r.jurosIof -= t.valor;
    if (ehFatura(t)) r.fatura -= t.valor;
  }
  return { ...r, saldo: r.entradas - r.saidas };
}

export function gastosPorCategoria(txs, mes, catDe) {
  const m = new Map();
  for (const t of doMes(txs, mes).filter(gasto)) m.set(catDe(t), (m.get(catDe(t)) || 0) - t.valor);
  return [...m].map(([categoria, total]) => ({ categoria, total })).sort((a, b) => b.total - a.total);
}

export const maioresGastos = (txs, mes, n = 5) =>
  doMes(txs, mes).filter(gasto).sort((a, b) => a.valor - b.valor).slice(0, n);

export const comparacaoMensal = (txs) => listaMeses(txs).map((mes) => ({ mes, ...resumo(txs, mes) }));
export const transacoesDoMes = doMes;

// Favorecidos de gastos ainda sem categoria, agrupados (para o usuário atribuir uma vez).
export function semCategoria(txs, catDe) {
  const m = new Map();
  for (const t of txs.filter(gasto)) {
    const k = chaveFav(t);
    if (!k || catDe(t) !== SEM) continue;
    const x = m.get(k) || { chave: k, nome: t.favorecido, qtd: 0, total: 0 };
    x.qtd++; x.total -= t.valor;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
