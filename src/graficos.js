// Gráficos de colunas em SVG (texto). Cores vêm de classes CSS (s1…s6, neutro, neutro2, negativo, alerta),
// assim o modo claro/escuro troca em um lugar só. Valores em centavos.
const W = 320, H = 190, ML = 40, MR = 6, MT = 8, MB = 22;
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

// series: [{ nome, classe, valores, classeNeg? }]. empilhado: soma as séries (só valores >= 0).
export function graficoColunas({ rotulos, meses, series, empilhado = false, sel = -1, descricao = '' }) {
  const n = rotulos.length;
  const totais = rotulos.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.valores[i]), 0));
  const todos = empilhado ? totais : series.flatMap((s) => s.valores);
  const { lo, hi, ticks } = escala(Math.min(...todos, 0), Math.max(...todos, 0));
  const y = (v) => MT + (H - MT - MB) * (1 - (v - lo) / (hi - lo));
  const banda = (W - ML - MR) / n;
  let svg = `<svg class="graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="${descricao}">`;
  for (const t of ticks) {
    svg += `<line class="${t === 0 ? 'zero' : 'grade'}" x1="${ML}" x2="${W - MR}" y1="${f(y(t))}" y2="${f(y(t))}"/>`;
    svg += `<text class="eixo" x="${ML - 4}" y="${f(y(t) + 3.5)}" text-anchor="end">${compacto.format(t / 100)}</text>`;
  }
  for (let i = 0; i < n; i++) {
    const x0 = ML + banda * i;
    if (i === sel) svg += `<rect class="sel" x="${f(x0)}" y="${MT}" width="${f(banda)}" height="${H - MT - MB}"/>`;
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
    } else {
      const gw = Math.min(banda * 0.72, series.length * 22), bw = (gw - (series.length - 1) * 2) / series.length;
      series.forEach((s, k) => {
        const v = s.valores[i];
        svg += coluna(x0 + (banda - gw) / 2 + k * (bw + 2), bw, y(0), y(v), v < 0 && s.classeNeg ? s.classeNeg : s.classe);
      });
    }
    svg += `<text class="eixo" x="${f(x0 + banda / 2)}" y="${H - 6}" text-anchor="middle">${rotulos[i]}</text>`;
    svg += `<rect class="hit" data-mes="${meses[i]}" x="${f(x0)}" y="${MT}" width="${f(banda)}" height="${H - MT}"/>`; // alvo de toque maior que a coluna
  }
  return `${svg}</svg>`;
}
