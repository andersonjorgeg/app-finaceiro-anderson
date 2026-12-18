import { chaveFav, SEM } from './categorias.js';
// Cálculos do dashboard (puros, valores em centavos).
export const ehFatura = (t) => t.tipo === 'PAGAMENTO CARTAO CREDITO';
export const ehJurosIof = (t) => t.tipo === 'JUROS SALDO UTILIZ' || t.tipo === 'IOF';
export const doMes = (txs, mes) => txs.filter((t) => t.data.startsWith(mes));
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

// Séries para os gráficos mês a mês (últimos n meses). A cor segue a categoria (ranking no período), não a posição no mês.
export function serieMensal(txs, catDe, n = 12) {
  const meses = listaMeses(txs).slice(-n);
  const res = meses.map((m) => resumo(txs, m));
  const porMes = meses.map((m) => new Map(gastosPorCategoria(txs, m, catDe).map((c) => [c.categoria, c.total])));
  const total = new Map();
  porMes.forEach((m) => m.forEach((v, k) => total.set(k, (total.get(k) || 0) + v)));
  const ordem = [...total].filter(([k]) => k !== SEM).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const categorias = ordem.slice(0, 6).map((nome, i) => ({ nome, classe: `s${i + 1}`, valores: porMes.map((m) => m.get(nome) || 0) }));
  const resto = ordem.slice(6);
  if (resto.length) categorias.push({ nome: 'Outras', classe: 'neutro2', valores: porMes.map((m) => resto.reduce((a, k) => a + (m.get(k) || 0), 0)) });
  if (total.has(SEM)) categorias.push({ nome: SEM, classe: 'neutro', valores: porMes.map((m) => m.get(SEM) || 0) });
  return { meses, entradas: res.map((r) => r.entradas), gastos: res.map((r) => r.gastos), saldo: res.map((r) => r.saldo), jurosIof: res.map((r) => r.jurosIof), categorias };
}
