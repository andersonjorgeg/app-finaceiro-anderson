// Parser do Extrato Consolidado Santander PF (texto). Valores em centavos (inteiros).
const MESES = { janeiro: 1, fevereiro: 2, marco: 3, 'março': 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const TIPOS = ['PIX ENVIADO', 'PIX RECEBIDO', 'DEBITO VISA ELECTRON BRASIL', 'PAGAMENTO DE BOLETO',
  'DEBITO AUTOM', 'PAGAMENTO CARTAO CREDITO', 'LIQUIDO DE VENCIMENTO', 'JUROS SALDO UTILIZ', 'IOF'];

const SEM_FAVORECIDO = ['PAGAMENTO CARTAO CREDITO', 'JUROS SALDO UTILIZ', 'IOF', 'LIQUIDO DE VENCIMENTO'];
const M = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})(-)?';
const RE_TX = new RegExp(`^(?:(\\d{2}/\\d{2})\\s+)?(\\S.*?)\\s+(-|\\d+)\\s+${M}(?:\\s+${M})?$`);
const RE_SALDO = new RegExp(`^SALDO EM (\\d{2}/\\d{2})\\s+${M}$`);
const RE_CABECALHO = /^(Extrato_PF|Pagina:|EXTRATO CONSOLIDADO|[A-Za-zçÇ]+\/\d{4}$|Data\s+Descri)/;

const cents = (s, neg) => (neg ? -1 : 1) * Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) * 100);

export function parseExtrato(texto) {
  const linhas = texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()); // PDF e .md dão os mesmos ids
  const avisos = [];
  const t = texto.match(/([A-Za-zçÇ]+)\/(\d{4})/);
  const mesNum = t && MESES[t[1].toLowerCase()];
  if (!mesNum) avisos.push('Mês/ano não encontrado no título.');
  const ano = t ? Number(t[2]) : 0;
  const mes = mesNum ? `${ano}-${String(mesNum).padStart(2, '0')}` : null;
  const iso = (dm, ref) => { // dd/mm -> ISO; compra de dezembro em janeiro cai no ano anterior
    const [d, m] = dm.split('/').map(Number);
    return `${m > ref ? ano - 1 : ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  let saldoInicial = null, saldoFinal = null, dia = null, atual = null, acumulado = 0;
  const brutas = [];
  for (const l of linhas) {
    if (!l || RE_CABECALHO.test(l)) continue;
    const s = l.match(RE_SALDO);
    if (s) {
      if (saldoInicial === null) { saldoInicial = cents(s[2], s[3]); acumulado = saldoInicial; continue; }
      saldoFinal = cents(s[2], s[3]); break;
    }
    if (saldoInicial === null) continue; // antes da Movimentação da conta corrente
    if (/^Saldos por Per/.test(l)) break;
    const m = l.match(RE_TX);
    if (m) {
      if (m[1]) dia = m[1];
      if (!dia) avisos.push(`Transação sem data: ${m[2]}`);
      atual = { dia, desc: m[2], doc: m[3], valor: cents(m[4], m[5]), detalhe: [] };
      acumulado += atual.valor;
      if (m[6] && cents(m[6], m[7]) !== acumulado) {
        avisos.push(`Saldo do dia ${dia} diverge: extrato ${m[6]}${m[7] || ''}, calculado ${acumulado / 100}`);
      }
      brutas.push(atual);
    } else if (atual) atual.detalhe.push(l);
  }
  if (saldoInicial === null || saldoFinal === null) avisos.push('Saldo inicial/final não encontrado.');
  if (!brutas.length) avisos.push('Nenhuma transação encontrada.');
  if (!mes) return { mes, saldoInicial, saldoFinal, transacoes: [], avisos }; // sem mês não há como datar

  const vistos = new Map();
  const transacoes = brutas.map((b) => {
    const ref = mesNum || 12;
    const tipo = TIPOS.find((x) => b.desc.startsWith(x)) || b.desc;
    const resto = b.desc.slice(tipo.length).trim();
    let favorecido = b.detalhe[0] || '', dataCompra;
    if (tipo.startsWith('PIX')) favorecido = resto || favorecido;
    if (/^\d{2}\/\d{2}( \d{2}:\d{2})?$/.test(favorecido)) favorecido = ''; // saque: a linha 2 é só data/hora
    if (SEM_FAVORECIDO.includes(tipo)) favorecido = ''; // a linha 2 é só detalhe (período, CNPJ, cartão)
    const c = tipo.startsWith('DEBITO VISA') && favorecido.match(/^(\d{2}\/\d{2})\s+(.*)$/);
    if (c) { dataCompra = iso(c[1], ref); favorecido = c[2]; }
    const t = { data: iso(b.dia, ref), tipo, descricao: b.desc, favorecido, doc: b.doc, valor: b.valor };
    if (dataCompra) t.dataCompra = dataCompra;
    const chave = [t.data, t.valor, tipo, t.doc, favorecido].join('|');
    const n = (vistos.get(chave) || 0) + 1;
    vistos.set(chave, n);
    return { id: `${chave}|${n}`, ...t };
  });

  const soma = transacoes.reduce((a, t) => a + t.valor, 0);
  if (saldoInicial !== null && saldoFinal !== null && saldoInicial + soma !== saldoFinal) {
    avisos.push(`Saldo não confere: inicial ${saldoInicial / 100} + movimentos ${soma / 100} ≠ final ${saldoFinal / 100}`);
  }
  return { mes, saldoInicial, saldoFinal, transacoes, avisos };
}

// Importar vários meses (ou o mesmo mês de novo) sem duplicar.
export function mesclar(existentes, novas) {
  const mapa = new Map(existentes.map((t) => [t.id, t]));
  for (const t of novas) mapa.set(t.id, t);
  return [...mapa.values()];
}
