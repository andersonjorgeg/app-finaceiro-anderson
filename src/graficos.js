// Gráficos de colunas em SVG (texto). Cores vêm de classes CSS (s1…s6, neutro, neutro2, negativo, alerta),
// assim o modo claro/escuro troca em um lugar só. Valores em centavos.
const H = 200, ML = 40, MR = 6, MT = 16, MB = 22, BANDA = 56; // BANDA: largura de cada mês (cabem ~5 na tela)
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const f = (x) => Math.round(x * 10) / 10;

// Eixo com ~3 divisões, passo 1/2/5 × 10^k. Aceita tudo zero.
export function escala(min, max) {
  min = Math.min(0, min); max = Math.max(0, max);
  const bruto = (max - min || 100) / 3;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 5, 10].map((x) => x * pot).find((p) => p >= bruto);
  const lo = Math.floor(min / passo) * passo;
  let hi = Math.ceil(max / passo) * passo;
  if (hi === lo) hi = lo + passo;
  const ticks = [];
  for (let v = lo; v <= hi + passo / 2; v += passo) ticks.push(v);
  return { lo, hi, ticks };
}

// Coluna com a ponta de dados arredondada (4px) e a base reta no zero.
function coluna(x, w, yBase, yPonta, cls) {
  const h = Math.abs(yPonta - yBase);
  if (h < 0.5) return '';
  const r = Math.min(4, h / 2, w / 2), up = yPonta < yBase, s = up ? 1 : -1;
  const d = `M${f(x)},${f(yBase)}V${f(yPonta + s * r)}Q${f(x)},${f(yPonta)} ${f(x + r)},${f(yPonta)}H${f(x + w - r)}Q${f(x + w)},${f(yPonta)} ${f(x + w)},${f(yPonta + s * r)}V${f(yBase)}Z`;
  return `<path class="b ${cls}" d="${d}"/>`;
}

// Rótulo curto de valor em cima da coluna: "5,2k" (2 séries lado a lado) ou "5,2 mil" (1 série).
const curto = (v, estreito) => {
  const r = Math.abs(v) / 100, sinal = v < 0 ? '−' : '';
  if (r < 1000) return `${sinal}${Math.round(r)}`;
  const k = (r / 1000).toFixed(1).replace('.', ',').replace(',0', '');
  return `${sinal}${k}${estreito ? 'k' : ' mil'}`;
};

// series: [{ nome, classe, valores, classeNeg? }]. empilhado: soma as séries (só valores >= 0).
// parcial: [bool por mês] (mês incompleto fica mais claro). O eixo de valores fica fixo e as colunas rolam para o lado.
export function graficoColunas({ rotulos, meses, series, empilhado = false, sel = -1, descricao = '', parcial = [] }) {
  const n = rotulos.length;
  const totais = rotulos.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.valores[i]), 0));
  const todos = empilhado ? totais : series.flatMap((s) => s.valores);
  const { lo, hi, ticks } = escala(Math.min(...todos, 0), Math.max(...todos, 0));
  const y = (v) => MT + (H - MT - MB) * (1 - (v - lo) / (hi - lo));
  const banda = Math.min(90, Math.max(BANDA, 290 / n));
  const larg = banda * n + MR;
  const estreito = series.length > 1;
  let eixo = `<svg class="graf eixoy" width="${ML}" height="${H}" viewBox="0 0 ${ML} ${H}" aria-hidden="true">`;
  let svg = `<svg class="graf plot" width="${f(larg)}" height="${H}" viewBox="0 0 ${f(larg)} ${H}" role="img" aria-label="${descricao}">`;
  for (const t of ticks) {
    svg += `<line class="${t === 0 ? 'zero' : 'grade'}" x1="0" x2="${f(larg)}" y1="${f(y(t))}" y2="${f(y(t))}"/>`;
    eixo += `<text class="eixo" x="${ML - 4}" y="${f(y(t) + 3.5)}" text-anchor="end">${compacto.format(t / 100)}</text>`;
  }
  for (let i = 0; i < n; i++) {
    const x0 = banda * i;
    if (i === sel) svg += `<rect class="sel" x="${f(x0)}" y="${MT}" width="${f(banda)}" height="${H - MT - MB}"/>`;
    svg += `<g class="${parcial[i] ? 'parc' : ''}">`;
    if (empilhado) {
      const w = Math.min(banda * 0.6, 34), x = x0 + (banda - w) / 2;
      let acima = 0;
      const ativas = series.filter((s) => s.valores[i] > 0);
      ativas.forEach((s, k) => {
        const de = acima, ate = acima + s.valores[i];
        acima = ate;
        svg += k === ativas.length - 1
          ? coluna(x, w, y(de), y(ate), `${s.classe} seg`)
          : `<rect class="b seg ${s.classe}" x="${f(x)}" y="${f(y(ate))}" width="${f(w)}" height="${f(y(de) - y(ate))}"/>`;
      });
      if (totais[i] > 0) svg += `<text class="val" x="${f(x0 + banda / 2)}" y="${f(y(totais[i]) - 3)}" text-anchor="middle">${curto(totais[i], false)}</text>`;
    } else {
      const gw = Math.min(banda * 0.86, series.length * 24), bw = (gw - (series.length - 1) * 2) / series.length;
      series.forEach((s, k) => {
        const v = s.valores[i], x = x0 + (banda - gw) / 2 + k * (bw + 2);
        svg += coluna(x, bw, y(0), y(v), v < 0 && s.classeNeg ? s.classeNeg : s.classe);
        if (Math.abs(v) >= 100) svg += `<text class="val" x="${f(x + bw / 2)}" y="${f(v < 0 ? y(v) + 10 : y(v) - 3)}" text-anchor="middle">${curto(v, estreito)}</text>`;
      });
    }
    svg += '</g>';
    svg += `<text class="eixo${i === sel ? ' forte' : ''}" x="${f(x0 + banda / 2)}" y="${H - 6}" text-anchor="middle">${rotulos[i]}</text>`;
    svg += `<rect class="hit" data-mes="${meses[i]}" x="${f(x0)}" y="${MT}" width="${f(banda)}" height="${H - MT}"/>`; // alvo de toque maior que a coluna
  }
  return `<div class="grafbox">${eixo}</svg><div class="rolagem" data-centro="${f((sel + 0.5) * banda)}">${svg}</svg></div></div>`;
}

// Linha do saldo dentro de cada mês (cada mês recomeça em 0). DIA = largura de um dia em px (~2 meses por tela).
// A parte acima do zero usa a cor normal e a abaixo usa a cor de negativo (duas cópias da linha, cada uma cortada num lado do zero).
const DIA = 5.5;
export function graficoLinha({ segmentos, dias, porDia, t0, sel = -1, rotulos, descricao = '' }) {
  const todos = segmentos.flatMap((s) => s.pontos.map((p) => p.saldo));
  const { lo, hi, ticks } = escala(Math.min(...todos, 0), Math.max(...todos, 0));
  const y = (v) => MT + (H - MT - MB) * (1 - (v - lo) / (hi - lo));
  const larg = (dias + 2) * DIA, x = (d) => d * DIA;
  let eixo = `<svg class="graf eixoy" width="${ML}" height="${H}" viewBox="0 0 ${ML} ${H}" aria-hidden="true">`;
  let svg = `<svg class="graf plot linha" width="${f(larg)}" height="${H}" viewBox="0 0 ${f(larg)} ${H}" role="img" aria-label="${descricao}" data-dia="${DIA}" data-t0="${t0}" data-v="${porDia.map((d) => (d ? `${d.mes}:${d.saldo}` : '')).join(',')}">`;
  svg += `<defs><clipPath id="cima"><rect x="0" y="0" width="${f(larg)}" height="${f(y(0))}"/></clipPath><clipPath id="baixo"><rect x="0" y="${f(y(0))}" width="${f(larg)}" height="${H}"/></clipPath></defs>`;
  for (const t of ticks) {
    svg += `<line class="${t === 0 ? 'zero' : 'grade'}" x1="0" x2="${f(larg)}" y1="${f(y(t))}" y2="${f(y(t))}"/>`;
    eixo += `<text class="eixo" x="${ML - 4}" y="${f(y(t) + 3.5)}" text-anchor="end">${compacto.format(t / 100)}</text>`;
  }
  segmentos.forEach((sg, i) => {
    const de = x(sg.pontos[0].dia), ate = x(sg.pontos.at(-1).dia + 1);
    if (i === sel) svg += `<rect class="sel" x="${f(de)}" y="${MT}" width="${f(ate - de)}" height="${H - MT - MB}"/>`;
    else if (i % 2) svg += `<rect class="faixa" x="${f(de)}" y="${MT}" width="${f(ate - de)}" height="${H - MT - MB}"/>`;
    const pts = sg.pontos.map((p) => `${f(x(p.dia + 0.5))},${f(y(p.saldo))}`).join(' ');
    svg += `<polyline class="ln s1" clip-path="url(#cima)" points="${pts}"/><polyline class="ln negativo" clip-path="url(#baixo)" points="${pts}"/>`;
    const u = sg.pontos.at(-1);
    svg += `<circle class="pt ${u.saldo < 0 ? 'negativo' : 's1'}" cx="${f(x(u.dia + 0.5))}" cy="${f(y(u.saldo))}" r="3"/>`;
    svg += `<text class="val" x="${f(x(u.dia + 0.5) - 5)}" y="${f(y(u.saldo) - 6)}" text-anchor="end">${curto(u.saldo, false)}</text>`;
    svg += `<text class="eixo${i === sel ? ' forte' : ''}" x="${f(de + 3)}" y="${H - 6}">${rotulos[i]}</text>`;
  });
  const centro = sel >= 0 ? (x(segmentos[sel].pontos[0].dia) + x(segmentos[sel].pontos.at(-1).dia + 1)) / 2 : larg;
  return `<div class="grafbox">${eixo}</svg><div class="rolagem lin" data-centro="${f(centro)}">${svg}</svg></div></div>`;
}
