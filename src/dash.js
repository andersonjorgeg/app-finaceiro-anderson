import { chaveFav, SEM } from './categorias.js';
// Cálculos do dashboard (puros, valores em centavos).
export const ehFatura = (t) => t.tipo === 'PAGAMENTO CARTAO CREDITO';
export const ehJurosIof = (t) => t.tipo === 'JUROS SALDO UTILIZ' || t.tipo === 'IOF';
const mesDe = (t) => t.mes ?? t.data.slice(0, 7); // mês financeiro (se atribuído) ou o do calendário
export const doMes = (txs, mes) => txs.filter((t) => mesDe(t) === mes);
const gasto = (t) => t.valor < 0 && !ehFatura(t); // fatura fica fora: evita contar duas vezes

export const listaMeses = (txs) => [...new Set(txs.map(mesDe))].sort();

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

export const CARTAO = 'Cartão de crédito';
// comFatura: o pagamento da fatura vira a categoria "Cartão de crédito" (as compras do cartão não vêm no extrato da conta).
export function gastosPorCategoria(txs, mes, catDe, comFatura = false) {
  const m = new Map();
  for (const t of doMes(txs, mes).filter((x) => comFatura ? x.valor < 0 : gasto(x))) {
    const c = ehFatura(t) ? CARTAO : catDe(t);
    m.set(c, (m.get(c) || 0) - t.valor);
  }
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
    const x = m.get(k) || { chave: k, nome: t.favorecido || t.descricao, qtd: 0, total: 0 };
    x.qtd++; x.total -= t.valor;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

// Séries para os gráficos mês a mês (últimos n meses). "gastos" = tudo que saiu da conta, com a fatura (categoria "Cartão de crédito"). A cor segue a categoria (ranking no período), não a posição no mês.
export function serieMensal(txs, catDe, n = 12) {
  const meses = listaMeses(txs).slice(-n);
  const res = meses.map((m) => resumo(txs, m));
  const porMes = meses.map((m) => new Map(gastosPorCategoria(txs, m, catDe, true).map((c) => [c.categoria, c.total])));
  const total = new Map();
  porMes.forEach((m) => m.forEach((v, k) => total.set(k, (total.get(k) || 0) + v)));
  const ordem = [...total].filter(([k]) => k !== SEM).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const categorias = ordem.slice(0, 6).map((nome, i) => ({ nome, classe: `s${i + 1}`, valores: porMes.map((m) => m.get(nome) || 0) }));
  const resto = ordem.slice(6);
  if (resto.length) categorias.push({ nome: 'Outras', classe: 'neutro2', valores: porMes.map((m) => resto.reduce((a, k) => a + (m.get(k) || 0), 0)) });
  if (total.has(SEM)) categorias.push({ nome: SEM, classe: 'neutro', valores: porMes.map((m) => m.get(SEM) || 0) });
  return { meses, entradas: res.map((r) => r.entradas), gastos: res.map((r) => r.saidas), saldo: res.map((r) => r.saldo), jurosIof: res.map((r) => r.jurosIof), categorias };
}

// ---- Mês financeiro: começa no dia do salário e leva o nome do mês seguinte (salário de 30/01 abre "fevereiro") ----
// faturaDia: dia em que a fatura do cartão fecha (0 = desligado). Pagamento de fatura até esse dia conta no mês; depois, no mês seguinte.
export const MES_PADRAO = { ativo: true, reserva: 30, faturaDia: 9, ajustes: {} };
const pad = (n) => String(n).padStart(2, '0');
const ultimoDia = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
export const proximoMes = (ym) => (ym.slice(5) === '12' ? `${+ym.slice(0, 4) + 1}-01` : `${ym.slice(0, 5)}${pad(+ym.slice(5) + 1)}`);
export const mesAnterior = (ym) => (ym.slice(5) === '01' ? `${+ym.slice(0, 4) - 1}-12` : `${ym.slice(0, 5)}${pad(+ym.slice(5) - 1)}`);
const diaAntes = (iso) => { const d = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8) - 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Quando começa o mês financeiro que se abre no mês de calendário ym: ajuste manual > 1º "líquido de vencimento" a partir do dia 25 > dia de reserva.
export function inicioDoMes(txs, ym, cfg = MES_PADRAO) {
  if (cfg.ajustes?.[ym]) return { data: cfg.ajustes[ym], origem: 'ajuste' };
  const sal = txs.filter((t) => t.tipo === 'LIQUIDO DE VENCIMENTO' && t.valor > 0 && t.data.startsWith(ym) && +t.data.slice(8) >= 25).map((t) => t.data).sort()[0];
  if (sal) return { data: sal, origem: 'salario' };
  return { data: `${ym}-${pad(Math.min(cfg.reserva, ultimoDia(ym)))}`, origem: 'reserva' };
}

// Devolve cópias com `mes` = mês financeiro. A partir do início do mês de calendário, a transação já é do mês seguinte.
// Pagamento de fatura do cartão segue a regra do fechamento: até o dia `faturaDia` é do mês, depois é do mês seguinte.
export function atribuirMes(txs, cfg = MES_PADRAO) {
  const inicios = new Map();
  const ini = (ym) => { if (!inicios.has(ym)) inicios.set(ym, inicioDoMes(txs, ym, cfg).data); return inicios.get(ym); };
  return txs.map((t) => {
    const ym = t.data.slice(0, 7);
    if (cfg.faturaDia && ehFatura(t)) return { ...t, mes: +t.data.slice(8) <= cfg.faturaDia ? ym : proximoMes(ym) };
    return { ...t, mes: cfg.ativo && t.data >= ini(ym) ? proximoMes(ym) : ym };
  });
}

// Mês financeiro incompleto: falta o extrato do mês de calendário anterior ou do próprio mês.
export function parciais(txs, cfg = MES_PADRAO) {
  if (!cfg.ativo) return new Set();
  const stmt = new Set(txs.map((t) => t.data.slice(0, 7)));
  return new Set(listaMeses(atribuirMes(txs, cfg)).filter((f) => !(stmt.has(f) && stmt.has(mesAnterior(f)))));
}

export function periodo(txs, cfg, mes) {
  return { de: inicioDoMes(txs, mesAnterior(mes), cfg).data, ate: diaAntes(inicioDoMes(txs, mes, cfg).data) };
}

// ---- Comparações (setas, médias e frase do Painel) ----
// Mês com o qual comparar: o mês anterior, só se os dois estiverem completos.
export function mesDeComparacao(txs, mes, parc) {
  const a = mesAnterior(mes);
  return listaMeses(txs).includes(a) && !parc.has(a) && !parc.has(mes) ? a : null;
}

// Variação em % (inteiro). Sem base de comparação (antes <= 0): null.
export const variacao = (atual, antes) => (antes > 0 ? Math.round(((atual - antes) / antes) * 100) : null);

// Média por categoria dos até 3 meses completos antes de `mes`. Só vale com 2 meses ou mais.
export function mediaPorCategoria(txs, mes, catDe, parc, comFatura = false) {
  const ms = listaMeses(txs).filter((m) => m < mes && !parc.has(m)).slice(-3);
  if (ms.length < 2) return new Map();
  const soma = new Map();
  for (const m of ms) for (const c of gastosPorCategoria(txs, m, catDe, comFatura)) soma.set(c.categoria, (soma.get(c.categoria) || 0) + c.total);
  return new Map([...soma].map(([k, v]) => [k, Math.round(v / ms.length)]));
}

// Frase curta do topo do Painel. `anterior` = gastos do mês anterior (ou null); `maior` = {categoria, total} (ou null).
export function fraseResumo(gastos, anterior, maior, fmt, semPct = 0) {
  if (!gastos) return 'Nenhum gasto neste mês.';
  const dif = anterior == null ? '' : gastos === anterior ? ', igual ao mês anterior' : `, ${fmt(Math.abs(gastos - anterior))} ${gastos > anterior ? 'a mais' : 'a menos'} que no mês anterior`;
  const partes = [maior && `Maior classificado: ${maior.categoria} (${fmt(maior.total)})`, semPct && `${semPct}% ainda sem categoria`].filter(Boolean);
  return `Você gastou ${fmt(gastos)}${dif}.${partes.length ? ` ${partes.join('; ')}.` : ''}`;
}

// ---- Saldo da conta dia a dia (linha) ----
// Usa o saldo inicial de cada extrato (guardado ao importar) + os lançamentos do dia. Meses sem saldo guardado ficam de fora.
const DIA_MS = 864e5;
const isoDe = (ms) => new Date(ms).toISOString().slice(0, 10);
export const indiceDia = (t0, iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${t0}T00:00:00Z`)) / DIA_MS);

// saldos: { 'AAAA-MM': { ini, fim } }. Retorna { t0, valores } (valores[i] = saldo no fim do dia t0+i, ou null onde não há extrato).
export function saldoDiario(txs, saldos) {
  const porDia = new Map();
  for (const ym of Object.keys(saldos).sort()) {
    const dias = new Map();
    for (const t of txs) if (t.data.startsWith(ym)) dias.set(t.data, (dias.get(t.data) || 0) + t.valor);
    if (!dias.size) continue;
    const ultimo = Date.parse(`${[...dias.keys()].sort().at(-1)}T00:00:00Z`);
    let acc = saldos[ym].ini;
    porDia.set(isoDe(Date.parse(`${ym}-01T00:00:00Z`) - DIA_MS), acc); // fim do dia anterior = saldo inicial
    for (let d = Date.parse(`${ym}-01T00:00:00Z`); d <= ultimo; d += DIA_MS) { acc += dias.get(isoDe(d)) || 0; porDia.set(isoDe(d), acc); }
  }
  const chaves = [...porDia.keys()].sort();
  if (!chaves.length) return { t0: null, valores: [] };
  const t0 = chaves[0];
  const valores = Array(indiceDia(t0, chaves.at(-1)) + 1).fill(null);
  for (const [iso, v] of porDia) valores[indiceDia(t0, iso)] = v;
  return { t0, valores };
}

// Meses seguidos em que o saldo final de um não é o saldo inicial do próximo (falta extrato ou lançamento).
export function saldosQueNaoFecham(saldos) {
  const ms = Object.keys(saldos).sort();
  return ms.flatMap((m, i) => {
    const prox = ms[i + 1];
    return prox && prox === proximoMes(m) && saldos[m].fim !== saldos[prox].ini ? [{ de: m, para: prox, fim: saldos[m].fim, ini: saldos[prox].ini }] : [];
  });
}
