import { parseExtrato, mesclar } from './parser.js';
import { criarCategorizador, REGRAS_PADRAO, SEM } from './categorias.js';
import * as D from './dash.js';
import { graficoColunas } from './graficos.js';
import { exportar, lerBackup } from './backup.js';
import { lerTodas, gravar, apagar, lerConfig, gravarConfig } from './store.js';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R = (c) => brl.format(c / 100);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${NOMES[+m.slice(5) - 1]}/${m.slice(0, 4)}`;
const dm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const $ = (id) => document.getElementById(id);
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const aviso = (texto) => `<p class="aviso"><span aria-hidden="true">⚠</span> ${esc(texto)}</p>`;
const st = { txs: [], mes: null, busca: '', filtro: '', aba: 'painel', regras: REGRAS_PADRAO.map((r) => [...r]), memo: {} };
let catDe = criarCategorizador();

// Larguras via CSSOM (a CSP proíbe style="" no HTML).
const larguras = () => document.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; });
const barra = (valor, max, cls = '') => `<div class="trilho"><i class="${cls}" data-w="${max && valor ? Math.max(1.5, (valor / max) * 100).toFixed(1) : 0}"></i></div>`;
const rotuloCat = (t) => (D.ehFatura(t) ? 'Fatura do cartão' : t.valor > 0 ? 'Entrada' : catDe(t));

function mostrar() {
  const vazio = !st.txs.length;
  $('vazio').hidden = !(vazio && st.aba === 'painel');
  $('painel').hidden = vazio || st.aba !== 'painel';
  $('mes').hidden = vazio || st.aba === 'cats';
  $('graficos').hidden = vazio || st.aba !== 'graficos';
  $('cats').hidden = st.aba !== 'cats';
  $('dados').hidden = st.aba !== 'dados';
  document.querySelectorAll('.abas button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.aba === st.aba)));
}

function render() {
  const meses = D.listaMeses(st.txs);
  if (!meses.includes(st.mes)) st.mes = meses.at(-1) ?? null;
  mostrar();
  renderCats();
  renderDados();
  renderGraficos();
  if (!st.txs.length) return;
  $('mes').innerHTML = [...meses].reverse().map((m) => `<option value="${m}">${nomeMes(m)}</option>`).join('');
  $('mes').value = st.mes;

  const r = D.resumo(st.txs, st.mes);
  $('saldo').textContent = R(r.saldo);
  $('saldo').className = `grande ${r.saldo < 0 ? 'neg' : 'pos'}`;
  $('entradas').textContent = R(r.entradas);
  $('saidas').textContent = R(r.saidas);
  $('nota-fatura').textContent = r.fatura ? `inclui ${R(r.fatura)} de fatura` : '';

  $('juros').innerHTML = `<p class="rotulo"><span aria-hidden="true">▲</span> Juros + IOF</p>
    <p class="grande crit">${R(r.jurosIof)}</p>
    <p class="nota">${r.jurosIof ? 'pagos ao banco por usar o limite da conta' : 'nada pago por uso do limite neste mês'}</p>`;

  const cats = D.gastosPorCategoria(st.txs, st.mes, catDe);
  const maxC = cats[0]?.total || 0;
  $('categorias').innerHTML = cats.map((c) => `<li><div class="lin"><span>${esc(c.categoria)}</span><b>${R(c.total)}</b></div>${barra(c.total, maxC, c.categoria === SEM ? 'neutro' : 'c1')}</li>`).join('');
  $('fatura-fora').textContent = r.fatura ? `Pagamento de fatura (${R(r.fatura)}) fica fora das categorias.` : '';

  const comp = D.comparacaoMensal(st.txs);
  const maxM = Math.max(...comp.flatMap((x) => [x.entradas, x.gastos]), 1);
  $('meses').innerHTML = comp.map((x) => `<li><div class="lin"><span>${nomeMes(x.mes)}</span></div>
    <div class="lin pequeno"><span>${R(x.entradas)}</span></div>${barra(x.entradas, maxM, 'c1')}
    <div class="lin pequeno"><span>${R(x.gastos)}</span></div>${barra(x.gastos, maxM, 'c2')}</li>`).join('');

  $('maiores').innerHTML = D.maioresGastos(st.txs, st.mes).map(linha).join('');

  const opcoes = ['Entradas', 'Saídas', ...new Set(D.doMes(st.txs, st.mes).map(rotuloCat))];
  $('filtro').innerHTML = `<option value="">Todas</option>${opcoes.map((o) => `<option>${esc(o)}</option>`).join('')}`;
  $('filtro').value = opcoes.includes(st.filtro) ? st.filtro : '';
  st.filtro = $('filtro').value;
  renderLista();
  larguras();
}

function linha(t) {
  const compra = t.dataCompra && t.dataCompra !== t.data ? ` · compra ${esc(dm(t.dataCompra))}` : '';
  return `<li class="tx"><span class="dia">${dm(t.data)}</span>
    <span class="desc"><b>${esc(t.favorecido || t.descricao)}</b><small>${esc(rotuloCat(t))}${compra}</small></span>
    <span class="valor ${t.valor > 0 ? 'pos' : ''}">${R(t.valor)}</span></li>`;
}

function renderLista() {
  const q = norm(st.busca);
  const f = st.filtro;
  const itens = D.doMes(st.txs, st.mes).filter((t) =>
    (!q || norm(`${t.favorecido} ${t.descricao}`).includes(q)) &&
    (!f || (f === 'Entradas' ? t.valor > 0 : f === 'Saídas' ? t.valor < 0 : rotuloCat(t) === f)))
    .sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id)); // mesma ordem antes e depois de recarregar
  $('lista').innerHTML = itens.map(linha).join('') || '<li class="nota">Nada encontrado.</li>';
}

// ---- Dashboard: gráficos mês a mês ----
const curto = (m) => `${NOMES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}`;
const tabela = (cab, linhas) => `<details><summary>Ver como tabela</summary><div class="tabela"><table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

function renderGraficos() {
  const box = $('graficos');
  if (!st.txs.length) { box.innerHTML = ''; return; }
  const s = D.serieMensal(st.txs, catDe);
  const sel = s.meses.indexOf(st.mes);
  const rotulos = s.meses.map((m) => (s.meses.length > 6 ? NOMES[+m.slice(5) - 1].slice(0, 3) : curto(m)));
  const cartao = (titulo, series, { empilhado = false, descricao, extra = '', legenda = series }) => {
    const i = Math.max(sel, 0);
    const dica = series.filter((x) => x.valores[i]).map((x) => `${x.nome} ${R(x.valores[i])}`).join(' · ') || 'Sem valores neste mês';
    return `<section class="card"><h2>${titulo}</h2>
      <p class="legenda">${legenda.map((x) => `<span class="chave ${x.classe}"></span>${esc(x.nome)}`).join(' ')}</p>
      ${graficoColunas({ rotulos, meses: s.meses, series, empilhado, sel, descricao })}
      <p class="dica" aria-live="polite"><b>${nomeMes(s.meses[i])}:</b> ${esc(dica)}</p>${extra}</section>`;
  };
  const lin = (...cols) => s.meses.map((m, i) => [nomeMes(m), ...cols.map((c) => R(c[i]))]);
  box.innerHTML =
    cartao('Entradas e gastos', [{ nome: 'Entradas', classe: 's1', valores: s.entradas }, { nome: 'Gastos (sem fatura)', classe: 's2', valores: s.gastos }],
      { descricao: 'Entradas e gastos por mês', extra: tabela(['Mês', 'Entradas', 'Gastos'], lin(s.entradas, s.gastos)) }) +
    cartao('Saldo do mês', [{ nome: 'Saldo', classe: 's1', classeNeg: 'negativo', valores: s.saldo }],
      { legenda: [{ nome: 'Sobrou', classe: 's1' }, { nome: 'Faltou', classe: 'negativo' }], descricao: 'Saldo (entradas menos saídas) por mês', extra: tabela(['Mês', 'Saldo'], lin(s.saldo)) }) +
    cartao('Gastos por categoria', s.categorias,
      { empilhado: true, descricao: 'Gastos por categoria, por mês', extra: tabela(['Mês', ...s.categorias.map((c) => c.nome)], s.meses.map((m, i) => [nomeMes(m), ...s.categorias.map((c) => R(c.valores[i]))])) }) +
    cartao('▲ Juros + IOF', [{ nome: 'Juros + IOF', classe: 'alerta', valores: s.jurosIof }],
      { descricao: 'Juros e IOF por mês', extra: tabela(['Mês', 'Juros + IOF'], lin(s.jurosIof)) });
}
$('graficos').addEventListener('click', (e) => {
  const mes = e.target.dataset?.mes;
  if (mes) { st.mes = mes; render(); }
});

// ---- Categorias ----
const nomesCats = () => [...new Set([...st.regras.map((r) => r[1]), ...Object.values(st.memo)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));

function renderCats() {
  const nomes = nomesCats();
  $('lista-cats').innerHTML = nomes.map((n) => `<option value="${esc(n)}">`).join('');
  const opcoes = `<option value="">Escolher…</option>${nomes.map((n) => `<option>${esc(n)}</option>`).join('')}<option value="__nova">Nova categoria…</option>`;
  const sem = D.semCategoria(st.txs, catDe);
  $('sem').innerHTML = sem.map((s) => `<li class="tx2"><span class="desc"><b>${esc(s.nome)}</b><small>${s.qtd}× · ${R(s.total)}</small></span>
    <select data-chave="${esc(s.chave)}" aria-label="Categoria de ${esc(s.nome)}">${opcoes}</select></li>`).join('')
    || '<li class="nota">Tudo categorizado.</li>';
  $('regras').innerHTML = st.regras.map(([kw, cat], i) => `<li class="tx2"><span class="desc"><b>${esc(kw)}</b><small>→ ${esc(cat)}</small></span>
    <button class="x" type="button" data-rm-regra="${i}" aria-label="Remover regra ${esc(kw)}">×</button></li>`).join('');
  $('memo').innerHTML = Object.entries(st.memo).map(([k, cat]) => `<li class="tx2"><span class="desc"><b>${esc(k)}</b><small>→ ${esc(cat)}</small></span>
    <button class="x" type="button" data-rm-memo="${esc(k)}" aria-label="Esquecer ${esc(k)}">×</button></li>`).join('')
    || '<li class="nota">Nenhum ainda.</li>';
}

async function salvarCats() {
  catDe = criarCategorizador(st.regras, st.memo);
  render();
  try { await gravarConfig('regras', st.regras); await gravarConfig('memo', st.memo); }
  catch { $('avisos').innerHTML = aviso('Não consegui salvar as categorias neste aparelho.'); }
}

$('cats').addEventListener('change', async (e) => {
  const chave = e.target.dataset.chave;
  if (!chave || !e.target.value) return;
  let cat = e.target.value;
  if (cat === '__nova') {
    cat = (prompt('Nome da nova categoria') || '').trim();
    if (!cat) { e.target.value = ''; return; }
  }
  st.memo[chave] = cat;
  await salvarCats();
});
$('cats').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.rmRegra !== undefined) st.regras.splice(+b.dataset.rmRegra, 1);
  else if (b?.dataset.rmMemo !== undefined) delete st.memo[b.dataset.rmMemo];
  else return;
  await salvarCats();
});
$('nova-regra').addEventListener('submit', async (e) => {
  e.preventDefault();
  const kw = $('kw').value.trim();
  const cat = $('catnome').value.trim();
  if (!kw || !cat) return;
  st.regras.push([kw, cat]);
  e.target.reset();
  await salvarCats();
});

// ---- Dados: backup e apagar ----
const msg = (t) => { $('dados-msg').textContent = t; };

function renderDados() {
  $('dados-resumo').textContent = `${st.txs.length} transações guardadas neste aparelho.`;
  $('apagar-mes').hidden = !st.mes;
  if (st.mes) $('apagar-mes').textContent = `Apagar ${nomeMes(st.mes)}`;
}

$('exportar').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportar(st.txs, st.regras, st.memo)], { type: 'application/json' }));
  a.download = `backup-financeiro-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  msg('Backup exportado para o arquivo baixado.');
});

$('backup-arq').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const d = lerBackup(await f.text());
    st.txs = mesclar(st.txs, d.transacoes);
    const tem = new Set(st.regras.map((r) => r.join('\u0000')));
    st.regras = [...st.regras, ...d.regras.filter((r) => !tem.has(r.join('\u0000')))]; // junta, não apaga regras locais
    st.memo = { ...st.memo, ...d.memo };
    catDe = criarCategorizador(st.regras, st.memo);
    await gravar(d.transacoes);
    await gravarConfig('regras', st.regras);
    await gravarConfig('memo', st.memo);
    msg(`Backup restaurado: ${d.transacoes.length} transações.`);
  } catch (err) { msg(err.message); }
  render();
});

$('apagar-mes').addEventListener('click', async () => {
  const ids = D.doMes(st.txs, st.mes).map((t) => t.id);
  if (!ids.length || !confirm(`Apagar ${ids.length} transações de ${nomeMes(st.mes)} deste aparelho?`)) return;
  await apagar(ids);
  st.txs = st.txs.filter((t) => !t.data.startsWith(st.mes));
  msg(`${nomeMes(st.mes)} apagado.`);
  render();
});

// ---- Importar extrato, navegação ----
async function importar(arquivos) {
  const avisos = [];
  let todas = st.txs;
  for (const f of arquivos) {
    let texto;
    try {
      texto = /\.pdf$/i.test(f.name) ? await (await import('./pdf.js')).textoDoPdf(await f.arrayBuffer()) : await f.text();
    } catch { avisos.push(`${f.name}: não consegui ler o PDF (protegido por senha ou danificado?).`); continue; }
    const r = parseExtrato(texto);
    r.avisos.forEach((a) => avisos.push(`${f.name}: ${a}`));
    if (r.transacoes.length) {
      todas = mesclar(todas, r.transacoes);
      try { await gravar(r.transacoes); } catch { avisos.push(`${f.name}: não consegui salvar neste aparelho; os dados valem só até fechar a página.`); }
      st.mes = r.mes;
    }
  }
  st.txs = todas;
  $('avisos').innerHTML = avisos.map(aviso).join('');
  st.aba = 'painel';
  render();
}

$('arquivo').addEventListener('change', async (e) => { await importar([...e.target.files]); e.target.value = ''; });
$('mes').addEventListener('change', (e) => { st.mes = e.target.value; render(); });
$('busca').addEventListener('input', (e) => { st.busca = e.target.value; renderLista(); });
$('filtro').addEventListener('change', (e) => { st.filtro = e.target.value; renderLista(); });
document.querySelector('.abas').addEventListener('click', (e) => {
  if (e.target.dataset.aba) { st.aba = e.target.dataset.aba; mostrar(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // só guarda os arquivos do app

(async () => {
  try {
    st.txs = await lerTodas();
    st.regras = (await lerConfig('regras')) ?? st.regras;
    st.memo = (await lerConfig('memo')) ?? {};
    catDe = criarCategorizador(st.regras, st.memo);
  } catch { $('avisos').innerHTML = aviso('Não consegui abrir o armazenamento do aparelho.'); }
  render();
})();
