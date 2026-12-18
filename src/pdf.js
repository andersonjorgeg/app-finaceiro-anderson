// Lê o texto de um PDF no próprio aparelho.
// O pdf.js roda na página (sem Worker): assim a CSP connect-src 'none' vale também para ele.

// Junta os pedaços de texto em linhas (mesma altura ±2) e ordena da esquerda para a direita.
export function agruparLinhas(itens) {
  const grupos = [];
  for (const it of itens.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y)) {
    const g = grupos.at(-1);
    if (g && Math.abs(g[0].y - it.y) <= 2) g.push(it); else grupos.push([it]);
  }
  return grupos.map((g) => {
    g.sort((a, b) => a.x - b.x);
    return g.reduce((s, it, i) => {
      if (!i) return it.str;
      const folga = it.x - (g[i - 1].x + g[i - 1].w);
      const espaco = folga > 4 ? '  ' : folga > 0.5 && !/\s$/.test(s) && !/^\s/.test(it.str) ? ' ' : '';
      return s + espaco + it.str;
    }, '');
  });
}

export async function textoDoPdf(buffer) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  globalThis.pdfjsWorker ??= await import('../vendor/pdfjs/pdf.worker.min.mjs');
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  const doc = await tarefa.promise;
  const linhas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    linhas.push(...agruparLinhas(items.filter((i) => 'str' in i).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width }))));
  }
  await tarefa.destroy();
  return linhas.join('\n');
}
