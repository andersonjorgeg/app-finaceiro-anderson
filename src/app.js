import { parseExtrato, mesclar } from './parser.js';
import { criarCategorizador, chaveFav, renormalizarMemo, mesclarPadrao, REGRAS_PADRAO, SEM } from './categorias.js';
import * as D from './dash.js';
import { graficoColunas, graficoLinha } from './graficos.js';
import { exportar, lerBackup } from './backup.js';
import { lerTodas, gravar, apagar, lerConfig, gravarConfig } from './store.js';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R = (c) => brl.format(c / 100);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const abrev = (m) => `${NOMES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(0, 4)}`;
const nomeMes = (m) => `${NOMES[+m.slice(5) - 1]}/${m.slice(0, 4)}`;
const dm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const $ = (id) => document.getElementById(id);
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const aviso = (texto) => `<p class="aviso"><span aria-hidden="true">⚠</span> ${esc(texto)}</p>`;
const st = { txs: [], mes: null, busca: '', filtro: '', aba: 'painel', regras: REGRAS_PADRAO.map((r) => [...r]), memo: {}, catTx: {}, extras: [], catGraf: null, saldos: {}, abertas: new Set(), mesCfg: structuredClone(D.MES_PADRAO), vis: [], parc: new Set() };
let catDe = criarCategorizador();

// Larguras via CSSOM (a CSP proíbe style="" no HTML).
const larguras = () => { document.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; }); document.querySelectorAll('[data-l]').forEach((el) => { el.style.left = `${el.dataset.l}%`; }); };
const barra = (valor, max, cls = '', media) => `<div class="trilho"><i class="${cls}" data-w="${max && valor ? Math.max(1.5, (valor / max) * 100).toFixed(1) : 0}"></i>${media ? `<b class="med" data-l="${Math.min(100, (media / max) * 100).toFixed(1)}" title="média dos meses anteriores: ${R(media)}"></b>` : ''}</div>`;
// seta de comparação com o mês anterior (a seta e o texto dizem o que houve; a cor só reforça)
const pilula = (atual, antes, subirEhBom, curta = false) => {
  const v = D.variacao(atual, antes);
  if (v === null) return '';
  const cls = v === 0 ? 'igual' : (v > 0) === subirEhBom ? 'bom' : 'ruim';
  return `<span class="pil ${cls}">${v === 0 ? '=' : v > 0 ? '▲' : '▼'} ${Math.abs(v)}%${curta ? '' : ' <small>vs mês anterior</small>'}</span>`;
};
const rotuloCat = (t) => (D.ehFatura(t) ? 'Fatura do cartão' : t.valor > 0 ? 'Entrada' : catDe(t));

// Abre os gráficos com o mês escolhido no meio. Só dá para medir com a aba visível, então roda de novo ao trocar de aba.
function centrar(antes) {
  document.querySelectorAll('#graficos .rolagem').forEach((r, i) => {
    if (r.dataset.ok || !r.clientWidth) return;
    r.dataset.ok = '1';
    r.scrollLeft = antes?.[i] ?? Math.max(0, Number(r.dataset.centro) - r.clientWidth / 2);
  });
}

function centrarFaixa() {
  const fx = $('faixa-meses'), on = fx.querySelector('[aria-current=true]');
  if (on && fx.clientWidth) fx.scrollLeft = on.offsetLeft - (fx.clientWidth - on.offsetWidth) / 2;
}
$('faixa-meses').addEventListener('click', (e) => {
  const m = e.target.closest('button')?.dataset.mes;
  if (m && m !== st.mes) { st.mes = m; render(); }
});

function mostrar() {
  const vazio = !st.txs.length;
  $('vazio').hidden = !(vazio && ['painel', 'graficos'].includes(st.aba));
  $('painel').hidden = vazio || st.aba !== 'painel';
  $('mes').hidden = vazio || st.aba === 'cats';
  $('faixa-meses').hidden = vazio || !['painel', 'graficos'].includes(st.aba);
  $('graficos').hidden = vazio || st.aba !== 'graficos';
  $('cats').hidden = st.aba !== 'cats';
  $('dados').hidden = st.aba !== 'dados';
  document.querySelectorAll('.abas button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.aba === st.aba)));
  centrar();
  centrarFaixa();
}

const rotMes = (m) => `${nomeMes(m)}${st.parc.has(m) ? ' (parcial)' : ''}`;

function render() {
  st.vis = D.atribuirMes(st.txs, st.mesCfg); // cópias com o mês financeiro (começa no salário)
  st.parc = D.parciais(st.txs, st.mesCfg);
  const meses = D.listaMeses(st.vis);
  const ultimoExtrato = st.txs.map((t) => t.data.slice(0, 7)).sort().at(-1);
  if (!meses.includes(st.mes)) st.mes = meses.includes(ultimoExtrato) ? ultimoExtrato : meses.at(-1) ?? null;
  mostrar();
  renderCats();
  renderDados();
  renderGraficos();
  if (!st.txs.length) return;
  $('mes').innerHTML = [...meses].reverse().map((m) => `<option value="${m}">${abrev(m)}${st.parc.has(m) ? ' (parcial)' : ''}</option>`).join('');
  $('mes').value = st.mes;
  $('faixa-meses').innerHTML = meses.map((m) => `<button type="button" data-mes="${m}" aria-current="${m === st.mes}">${abrev(m)}${st.parc.has(m) ? ' <small>parcial</small>' : ''}</button>`).join('');
  centrarFaixa();

  const pr = st.mesCfg.ativo ? D.periodo(st.txs, st.mesCfg, st.mes) : null;
  $('periodo').textContent = pr ? `Período: ${dm(pr.de)} a ${dm(pr.ate)}${st.parc.has(st.mes) ? ' · parcial: falta o extrato do mês vizinho' : ''}` : '';
  const r = D.resumo(st.vis, st.mes);
  $('saldo').textContent = R(r.saldo);
  $('saldo').className = `grande ${r.saldo < 0 ? 'neg' : 'pos'}`;
  const ant = D.mesDeComparacao(st.vis, st.mes, st.parc);
  const rAnt = ant ? D.resumo(st.vis, ant) : null;
  $('grade').innerHTML = [
    ['Entradas', r.entradas, rAnt?.entradas, true, ''],
    ['Gastos', r.saidas, rAnt?.saidas, false, r.fatura ? `inclui ${R(r.fatura)} de fatura do cartão` : 'total que saiu da conta'],
    ['Juros + IOF', r.jurosIof, rAnt?.jurosIof, false, r.jurosIof ? 'uso do limite da conta' : 'nada pago neste mês'],
  ].map(([nome, v, antes, bom, nota]) => `<div class="mini${nome === 'Juros + IOF' ? ` largo${v ? ' alerta' : ''}` : ''}"><p class="rotulo">${nome}</p><p class="num">${R(v)}</p>${pilula(v, antes, bom)}<p class="nota">${nota}</p></div>`).join('');

  const cats = D.gastosPorCategoria(st.vis, st.mes, catDe, true);
  const catsAnt = ant ? new Map(D.gastosPorCategoria(st.vis, ant, catDe, true).map((c) => [c.categoria, c.total])) : null;
  const medias = D.mediaPorCategoria(st.vis, st.mes, catDe, st.parc, true);
  const totalC = cats.reduce((a, c) => a + c.total, 0);
  const semTotal = cats.find((c) => c.categoria === SEM)?.total || 0;
  const topo = cats.find((c) => c.categoria !== SEM && c.categoria !== D.CARTAO);
  $('frase').textContent = D.fraseResumo(r.saidas, rAnt?.saidas ?? null, topo, R, totalC ? Math.round((semTotal / totalC) * 100) : 0);
  const gastos = D.doMes(st.vis, st.mes).filter((t) => t.valor < 0).sort((a, b) => a.valor - b.valor);
  const nomes = nomesCats();
  const opcoesCat = (atual) => `${[...new Set([...nomes, atual])].filter((n) => n !== SEM).map((n) => `<option${n === atual ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="${SEM}"${atual === SEM ? ' selected' : ''}>${SEM}</option><option value="__nova">Nova categoria…</option>`;
  $('categorias').innerHTML = cats.map((c) => `<li><details data-cat="${esc(c.categoria)}"${st.abertas.has(c.categoria) ? ' open' : ''}><summary><div class="lin"><span>${esc(c.categoria)} <small>${totalC ? Math.round((c.total / totalC) * 100) : 0}%</small> ${catsAnt ? (catsAnt.has(c.categoria) ? pilula(c.total, catsAnt.get(c.categoria), false, true) : '<span class="pil igual">novo</span>') : ''}</span><b>${R(c.total)}</b></div>${barra(c.total, totalC, c.categoria === SEM ? 'neutro' : 'c1', medias.get(c.categoria))}</summary>
    <ul class="itens">${gastos.filter((t) => (D.ehFatura(t) ? D.CARTAO : catDe(t)) === c.categoria).map((t) => D.ehFatura(t)
      ? `<li class="tx2"><span class="desc"><b>Pagamento da fatura</b><small>${dm(t.data)} · ${R(-t.valor)}</small></span></li>`
      : `<li class="tx2"><span class="desc"><b>${esc(t.favorecido || t.descricao)}</b><small>${dm(t.data)} · ${R(-t.valor)} · <u>${esc(c.categoria)} ▾</u>${st.catTx[t.id] ? ' · só este' : ''}</small></span>
      <select data-id="${esc(t.id)}" aria-label="Categoria deste lançamento de ${esc(t.favorecido || t.descricao)}">${opcoesCat(c.categoria)}</select>
      <button class="mover" type="button" data-mover="${esc(t.id)}">${t.mes === t.base ? `Contar em ${nomeMes(D.proximoMes(t.mes))}` : `Voltar para ${nomeMes(t.base)}`}</button></li>`).join('')}</ul>
    <p class="nota">${c.categoria === D.CARTAO ? 'É o valor pago da fatura. As compras do cartão não aparecem no extrato da conta.' : 'Toque num lançamento para mudar a categoria só dele. Depois você pode aplicar a todos do mesmo nome.'}</p></details></li>`).join('');
  $('leg-cat').textContent = [catsAnt && '▲▼ vs mês anterior', medias.size && 'tracejado = média dos últimos meses', 'barra cheia = todos os gastos do mês', 'toque para abrir'].filter(Boolean).join(' · ');

  const comp = D.comparacaoMensal(st.vis);
  const maxM = Math.max(...comp.flatMap((x) => [x.entradas, x.saidas]), 1);
  $('meses').innerHTML = comp.map((x) => `<li><div class="lin"><span>${nomeMes(x.mes)}</span>${x.saldo >= 0 ? `<span class="pil azul">▲ Sobrou ${R(x.saldo)}</span>` : `<span class="pil verm">▼ Faltou ${R(-x.saldo)}</span>`}</div>
    <div class="lin pequeno"><span>${R(x.entradas)}</span></div>${barra(x.entradas, maxM, 'c1')}
    <div class="lin pequeno"><span>${R(x.saidas)}</span></div>${barra(x.saidas, maxM, 'c2')}</li>`).join('');

  $('maiores').innerHTML = D.maioresGastos(st.vis, st.mes).map(linha).join('');

  const opcoes = ['Entradas', 'Saídas', ...new Set(D.doMes(st.vis, st.mes).map(rotuloCat))];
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
  const itens = D.doMes(st.vis, st.mes).filter((t) =>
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
  const s = D.serieMensal(st.vis, catDe);
  const sel = s.meses.indexOf(st.mes);
  const rotulos = s.meses.map((m) => curto(m) + (st.parc.has(m) ? '*' : ''));
  const parcial = s.meses.map((m) => st.parc.has(m));
  const antes = box.offsetParent ? [...box.querySelectorAll('.rolagem')].map((r) => r.scrollLeft) : undefined; // aba escondida: posição não vale
  const cartao = (titulo, series, { descricao, extra = '', topo = '', legenda = series }) => {
    const i = Math.max(sel, 0);
    const dica = series.filter((x) => x.valores[i]).map((x) => `${x.nome} ${R(x.valores[i])}`).join(' · ') || 'Sem valores neste mês';
    return `<section class="card"><h2>${titulo}</h2>${topo}
      <p class="legenda">${legenda.map((x) => `<span class="chave ${x.classe}"></span>${esc(x.nome)}`).join(' ')}</p>
      ${graficoColunas({ rotulos, meses: s.meses, series, sel, descricao, parcial })}
      <p class="dica" aria-live="polite"><b>${esc(rotMes(s.meses[i]))}:</b> ${esc(dica)}</p>${extra}</section>`;
  };
  const cartaoLinha = () => {
    const L = D.saldoDiario(st.txs, st.saldos);
    if (!L.t0) return '<section class="card"><h2>Saldo da conta</h2><p class="nota">Para ver o saldo real da conta dia a dia, importe os extratos de novo. Os lançamentos não duplicam.</p></section>';
    const fimDe = (m) => `${m}-${String(new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
    const faixas = D.listaMeses(st.vis).map((m) => {
      const pr = st.mesCfg.ativo ? D.periodo(st.txs, st.mesCfg, m) : { de: `${m}-01`, ate: fimDe(m) };
      return { mes: m, de: D.indiceDia(L.t0, pr.de), ate: D.indiceDia(L.t0, pr.ate), rotulo: curto(m) + (st.parc.has(m) ? '*' : ''), sel: m === st.mes };
    });
    const linhas = faixas.map((b) => {
      const v = L.valores.slice(Math.max(0, b.de), b.ate + 1).filter((x) => x !== null);
      return v.length ? [rotMes(b.mes), R(Math.min(...v)), R(v.at(-1))] : null;
    }).filter(Boolean);
    const faltam = [...new Set(st.txs.map((t) => t.data.slice(0, 7)))].filter((m) => !st.saldos[m]).sort();
    return `<section class="card"><h2>Saldo da conta</h2>
      <p class="legenda"><span class="chave s1"></span>Positivo <span class="chave negativo"></span>Negativo (limite da conta)</p>
      ${graficoLinha({ ...L, faixas, descricao: 'Saldo da conta no fim de cada dia' })}
      <p class="dica" id="dica-linha" aria-live="polite">Saldo no fim de cada dia, com os meses financeiros ao fundo. Toque no gráfico para ver um dia.</p>
      ${D.saldosQueNaoFecham(st.saldos).map((x) => `<p class="aviso"><span aria-hidden="true">⚠</span> O saldo final de ${abrev(x.de)} (${esc(R(x.fim))}) não é igual ao inicial de ${abrev(x.para)} (${esc(R(x.ini))}). Confira se falta algum extrato ou lançamento.</p>`).join('')}
      ${faltam.length ? `<p class="nota">Sem saldo guardado de ${faltam.map((m) => abrev(m)).join(', ')}: importe esses extratos de novo para completar a linha.</p>` : ''}
      ${tabela(['Mês', 'Menor saldo', 'Saldo final'], linhas)}</section>`;
  };
  if (!s.porCategoria.some((c) => c.nome === st.catGraf)) st.catGraf = s.porCategoria[0]?.nome;
  const escolhida = s.porCategoria.find((c) => c.nome === st.catGraf);
  const cartaoCategoria = () => !escolhida ? '' : cartao('Gasto por categoria', [{ nome: escolhida.nome, classe: 's1', valores: escolhida.valores }], {
    topo: `<select id="graf-cat" aria-label="Categoria do gráfico">${s.porCategoria.map((c) => `<option${c.nome === st.catGraf ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`,
    descricao: `Gasto de ${escolhida.nome} por mês`, extra: tabela(['Mês', escolhida.nome], lin(escolhida.valores)) });
  const lin = (...cols) => s.meses.map((m, i) => [rotMes(m), ...cols.map((c) => R(c[i]))]);
  box.innerHTML =
    cartao('Entradas e gastos', [{ nome: 'Entradas', classe: 's1', valores: s.entradas }, { nome: 'Gastos (com fatura)', classe: 's2', valores: s.gastos }],
      { descricao: 'Entradas e gastos por mês', extra: tabela(['Mês', 'Entradas', 'Gastos'], lin(s.entradas, s.gastos)) }) +
    cartaoLinha() +
    cartao('Saldo do mês', [{ nome: 'Saldo', classe: 's1', classeNeg: 'negativo', valores: s.saldo }],
      { legenda: [{ nome: 'Sobrou', classe: 's1' }, { nome: 'Faltou', classe: 'negativo' }], descricao: 'Saldo (entradas menos saídas) por mês', extra: tabela(['Mês', 'Saldo'], lin(s.saldo)) }) +
    cartaoCategoria() +
    cartao('▲ Juros + IOF', [{ nome: 'Juros + IOF', classe: 'alerta', valores: s.jurosIof }],
      { descricao: 'Juros e IOF por mês', extra: tabela(['Mês', 'Juros + IOF'], lin(s.jurosIof)) }) +
    (s.meses.some((m) => st.parc.has(m)) ? '<p class="nota">* mês incompleto (mais claro): falta o extrato do mês vizinho. Arraste para o lado para ver os outros meses.</p>' : '');
  centrar(antes);
}
$('graficos').addEventListener('change', (e) => { if (e.target.id === 'graf-cat') { st.catGraf = e.target.value; renderGraficos(); } });
$('graficos').addEventListener('click', (e) => {
  const svg = e.target.closest('svg.linha');
  if (!svg) return;
  const i = Math.floor((e.clientX - svg.getBoundingClientRect().left) / Number(svg.dataset.dia));
  const v = svg.dataset.v.split(',')[i];
  if (!v) return;
  const dia = new Date(Date.parse(`${svg.dataset.t0}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10);
  $('dica-linha').innerHTML = `<b>${dm(dia)}:</b> saldo da conta ${esc(R(Number(v)))}`;
});
$('graficos').addEventListener('scroll', (e) => {
  if (!e.target.classList?.contains('rolagem') || e.target.classList.contains('lin')) return;
  document.querySelectorAll('#graficos .rolagem:not(.lin)').forEach((r) => { if (r !== e.target) r.scrollLeft = e.target.scrollLeft; });
}, true);
$('graficos').addEventListener('click', (e) => {
  const mes = e.target.dataset?.mes;
  if (mes) { st.mes = mes; render(); }
});

// ---- Categorias ----
const nomesCats = () => [...new Set([...st.regras.map((r) => r[1]), ...Object.values(st.memo), ...Object.values(st.catTx), ...st.extras])].filter((n) => n !== SEM).sort((a, b) => a.localeCompare(b, 'pt-BR'));

function renderCats() {
  const nomes = nomesCats();
  $('lista-cats').innerHTML = nomes.map((n) => `<option value="${esc(n)}">`).join('');
  const opcoes = `<option value="">Escolher…</option>${nomes.map((n) => `<option>${esc(n)}</option>`).join('')}<option value="__nova">Nova categoria…</option>`;
  const todasSem = D.semCategoria(st.txs, catDe);
  const q = norm($('busca-sem').value);
  const sem = todasSem.filter((x) => !q || norm(x.nome).includes(q));
  $('sem-resumo').textContent = todasSem.length ? `Faltam ${todasSem.length} favorecidos · ${R(todasSem.reduce((a, x) => a + x.total, 0))} sem categoria` : '';
  $('sem').innerHTML = sem.map((s) => `<li class="tx2"><span class="desc"><b>${esc(s.nome)}</b><small>${s.qtd}× · ${R(s.total)}</small></span>
    <select data-chave="${esc(s.chave)}" aria-label="Categoria de ${esc(s.nome)}">${opcoes}</select></li>`).join('')
    || (st.txs.length ? `<li class="nota">${q ? 'Nenhum favorecido com esse nome.' : 'Tudo categorizado.'}</li>` : '<li class="nota">Importe seu primeiro extrato para classificar os gastos. <label class="botao" for="arquivo">Importar extrato</label></li>');
  $('regras').innerHTML = st.regras.map(([kw, cat], i) => `<li class="tx2"><span class="desc"><b>${esc(kw)}</b><small>→ ${esc(cat)}</small></span>
    <button class="x" type="button" data-rm-regra="${i}" aria-label="Remover regra ${esc(kw)}">×</button></li>`).join('');
  $('extras').innerHTML = st.extras.map((n, i) => `<li class="tx2"><span class="desc"><b>${esc(n)}</b></span><button class="x" type="button" data-rm-extra="${i}" aria-label="Remover categoria ${esc(n)}">×</button></li>`).join('') || '<li class="nota">Nenhuma criada à mão.</li>';
  const nTx = Object.keys(st.catTx).length;
  $('cat-tx-resumo').innerHTML = nTx ? `${nTx} lançamento${nTx === 1 ? '' : 's'} com categoria própria. <button class="botao sec" type="button" id="cat-tx-limpar">Voltar ao automático</button>` : '';
  $('memo').innerHTML = Object.entries(st.memo).map(([k, cat]) => `<li class="tx2"><span class="desc"><b>${esc(k)}</b><small>→ ${esc(cat)}</small></span>
    <button class="x" type="button" data-rm-memo="${esc(k)}" aria-label="Esquecer ${esc(k)}">×</button></li>`).join('')
    || '<li class="nota">Nenhum ainda.</li>';
}

async function salvarCats() {
  catDe = criarCategorizador(st.regras, st.memo, st.catTx);
  render();
  try { await gravarConfig('regras', st.regras); await gravarConfig('memo', st.memo); await gravarConfig('catTx', st.catTx); await gravarConfig('extras', st.extras); }
  catch { $('avisos').innerHTML = aviso('Não consegui salvar as categorias neste aparelho.'); }
}

async function mudarCat(e) {
  const { chave, id } = e.target.dataset;
  if ((!chave && !id) || !e.target.value) return;
  let cat = e.target.value;
  if (cat === '__nova') {
    cat = (prompt('Nome da nova categoria') || '').trim();
    if (!cat) { e.target.value = ''; return; }
  }
  if (cat !== SEM && !nomesCats().includes(cat)) st.extras.push(cat); // fica na lista mesmo sem regra
  if (id) { await mudarUm(id, cat); return; }
  const antes = st.memo[chave];
  st.memo[chave] = cat;
  await salvarCats();
  avisar(`${chave} agora é ${cat}.`, () => { if (antes === undefined) delete st.memo[chave]; else st.memo[chave] = antes; return salvarCats(); });
}

// Muda a categoria de um lançamento só (ex.: nem todo Pix para a mesma pessoa é da mesma categoria).
async function mudarUm(id, cat) {
  const t = st.txs.find((x) => x.id === id);
  if (!t) return;
  const k = chaveFav(t), nome = (t.favorecido || t.descricao).slice(0, 26);
  const antesTx = st.catTx[id];
  const iguais = st.txs.filter((x) => x.valor === t.valor && chaveFav(x) === k && x.valor < 0); // mesmo favorecido e mesmo valor
  st.catTx[id] = cat;
  await salvarCats();
  avisar(`Só este lançamento agora é ${cat}.`, () => { if (antesTx === undefined) delete st.catTx[id]; else st.catTx[id] = antesTx; return salvarCats(); }, {
    rotulo: `Aplicar a todos de ${nome}`,
    fn: async () => {
      const antesMemo = st.memo[k];
      st.memo[k] = cat;
      delete st.catTx[id];
      await salvarCats();
      avisar(`Todos de ${nome} agora são ${cat}.`, () => { if (antesMemo === undefined) delete st.memo[k]; else st.memo[k] = antesMemo; st.catTx[id] = cat; return salvarCats(); });
    },
  }, iguais.length > 1 ? {
    rotulo: `Só os de ${R(-t.valor)}`,
    fn: async () => {
      const antes = iguais.map((x) => [x.id, st.catTx[x.id]]);
      iguais.forEach((x) => { st.catTx[x.id] = cat; });
      await salvarCats();
      avisar(`${iguais.length} lançamentos de ${R(-t.valor)} em ${nome} agora são ${cat}.`, () => { antes.forEach(([i, v]) => { if (v === undefined) delete st.catTx[i]; else st.catTx[i] = v; }); return salvarCats(); });
    },
  } : null);
}

// Aviso com "Desfazer" (e, se houver, uma segunda ação) depois de trocar a categoria; some sozinho em 8 s.
let acaoDesfazer = null, acaoExtra = null, acaoExtra2 = null, tToast;
function avisar(texto, desfazer, extra, extra2) {
  acaoDesfazer = desfazer; acaoExtra = extra?.fn ?? null; acaoExtra2 = extra2?.fn ?? null;
  $('toast-extra2').hidden = !extra2;
  $('toast-extra2').textContent = extra2?.rotulo ?? '';
  $('toast-txt').textContent = texto;
  $('toast-extra').hidden = !extra;
  $('toast-extra').textContent = extra?.rotulo ?? '';
  $('toast').hidden = false;
  clearTimeout(tToast);
  tToast = setTimeout(() => { $('toast').hidden = true; acaoDesfazer = acaoExtra = acaoExtra2 = null; }, 8000);
}
$('toast-desfazer').addEventListener('click', async () => {
  const f = acaoDesfazer;
  acaoDesfazer = acaoExtra = acaoExtra2 = null;
  $('toast').hidden = true;
  if (f) await f();
});
$('toast-extra2').addEventListener('click', async () => {
  const f = acaoExtra2;
  acaoDesfazer = acaoExtra = acaoExtra2 = null;
  $('toast').hidden = true;
  if (f) await f();
});
$('toast-extra').addEventListener('click', async () => {
  const f = acaoExtra;
  acaoDesfazer = acaoExtra = acaoExtra2 = null;
  $('toast').hidden = true;
  if (f) await f();
});
document.addEventListener('click', (e) => { const li = e.target.closest('#lista .tx, #maiores .tx'); if (li) li.classList.toggle('aberta'); });
$('cats').addEventListener('change', mudarCat);
$('categorias').addEventListener('click', (e) => {
  const id = e.target.closest('[data-mover]')?.dataset.mover;
  const t = id && st.vis.find((x) => x.id === id);
  if (!t) return;
  const antes = st.mesCfg.movidos[id];
  if (t.mes === t.base) st.mesCfg.movidos[id] = D.proximoMes(t.base); else delete st.mesCfg.movidos[id];
  const desfazer = () => { if (antes === undefined) delete st.mesCfg.movidos[id]; else st.mesCfg.movidos[id] = antes; return salvarMes(); };
  salvarMes().then(() => avisar(st.mesCfg.movidos[id] ? `Agora conta em ${nomeMes(st.mesCfg.movidos[id])}.` : `Voltou para ${nomeMes(t.base)}.`, desfazer));
});
$('categorias').addEventListener('change', mudarCat);
$('categorias').addEventListener('click', (e) => {
  const sm = e.target.closest('summary');
  if (!sm) return;
  e.preventDefault(); // abre e fecha por aqui, igual em todo navegador
  const d = sm.parentElement;
  d.open = !d.open;
  d.open ? st.abertas.add(d.dataset.cat) : st.abertas.delete(d.dataset.cat);
});
$('cats').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.rmRegra !== undefined) st.regras.splice(+b.dataset.rmRegra, 1);
  else if (b?.dataset.rmMemo !== undefined) delete st.memo[b.dataset.rmMemo];
  else return;
  await salvarCats();
});
$('cat-tx-resumo').addEventListener('click', async (e) => {
  if (e.target.id !== 'cat-tx-limpar' || !confirm('Voltar todos os lançamentos com categoria própria para o automático?')) return;
  st.catTx = {};
  await salvarCats();
});
$('busca-sem').addEventListener('input', renderCats);
$('nova-cat').addEventListener('submit', async (e) => {
  e.preventDefault();
  const n = $('nova-cat-nome').value.trim();
  if (n && n !== SEM && !nomesCats().includes(n)) st.extras.push(n);
  e.target.reset();
  await salvarCats();
});
$('extras').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rm-extra]');
  if (!b) return;
  st.extras.splice(Number(b.dataset.rmExtra), 1);
  await salvarCats();
});
$('nova-regra').addEventListener('submit', async (e) => {
  e.preventDefault();
  const kw = $('kw').value.trim();
  const cat = $('catnome').value.trim();
  if (!kw || !cat) return;
  st.regras.unshift([kw, cat]); // a regra nova vem primeiro: vale mais que as do padrão
  e.target.reset();
  await salvarCats();
});

// ---- Dados: backup e apagar ----
const msg = (t) => { $('dados-msg').textContent = t; };

const ORIGEM = { salario: 'salário encontrado', reserva: 'dia de reserva (salário não encontrado)', ajuste: 'ajustado por você' };

function renderDados() {
  const yms = [...new Set(st.txs.map((t) => t.data.slice(0, 7)))].sort().reverse(); // um por extrato importado
  $('dados-resumo').textContent = `${st.txs.length} transações guardadas neste aparelho.`;
  $('apagar-sel').innerHTML = yms.map((m) => `<option value="${m}">Extrato de ${nomeMes(m)}</option>`).join('');
  $('apagar-sel').hidden = $('apagar-mes').hidden = !yms.length;
  $('mes-ativo').checked = st.mesCfg.ativo;
  $('mes-reserva').value = st.mesCfg.reserva;
  $('fatura-dia').value = st.mesCfg.faturaDia;
  $('mes-inicios').innerHTML = !st.mesCfg.ativo ? '' : yms.map((ym) => {
    const i = D.inicioDoMes(st.txs, ym, st.mesCfg);
    return `<li class="tx2"><span class="desc"><b>Mês de ${esc(nomeMes(D.proximoMes(ym)))} começa em</b><small>${ORIGEM[i.origem]}</small></span>
      <span class="ajuste"><input type="date" data-ym="${ym}" value="${i.data}" min="${ym}-01" max="${ym}-${String(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()).padStart(2, '0')}" aria-label="Início de ${esc(nomeMes(D.proximoMes(ym)))}">
      ${i.origem === 'ajuste' ? `<button class="botao sec" type="button" data-auto="${ym}">Auto</button>` : ''}</span></li>`;
  }).join('');
}

async function salvarMes() {
  render();
  try { await gravarConfig('mes', st.mesCfg); } catch { $('avisos').innerHTML = aviso('Não consegui salvar o início do mês neste aparelho.'); }
}
$('mes-ativo').addEventListener('change', (e) => { st.mesCfg.ativo = e.target.checked; salvarMes(); });
$('fatura-dia').addEventListener('change', (e) => { st.mesCfg.faturaDia = Math.min(28, Math.max(0, parseInt(e.target.value, 10) || 0)); salvarMes(); });
$('mes-reserva').addEventListener('change', (e) => { st.mesCfg.reserva = Math.min(31, Math.max(25, parseInt(e.target.value, 10) || 30)); salvarMes(); });
$('mes-inicios').addEventListener('change', (e) => {
  const ym = e.target.dataset.ym;
  if (!ym) return;
  if (e.target.value.startsWith(ym)) st.mesCfg.ajustes[ym] = e.target.value; else delete st.mesCfg.ajustes[ym];
  salvarMes();
});
$('mes-inicios').addEventListener('click', (e) => {
  const ym = e.target.dataset.auto;
  if (ym) { delete st.mesCfg.ajustes[ym]; salvarMes(); }
});

$('exportar').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportar(st.txs, st.regras, st.memo, st.mesCfg, st.saldos, st.catTx, st.extras)], { type: 'application/json' }));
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
    st.memo = { ...st.memo, ...renormalizarMemo(d.memo) }; // backup antigo: nomes passam pela regra nova
    if (d.extras) { st.extras = [...new Set([...st.extras, ...d.extras])]; await gravarConfig('extras', st.extras); }
    if (d.catTx) { st.catTx = { ...st.catTx, ...d.catTx }; await gravarConfig('catTx', st.catTx); }
    if (d.saldos) { st.saldos = { ...st.saldos, ...d.saldos }; await gravarConfig('saldos', st.saldos); }
    if (d.inicio) { st.mesCfg = { ...D.MES_PADRAO, ...d.inicio, ajustes: { ...d.inicio.ajustes }, movidos: { ...d.inicio.movidos } }; await gravarConfig('mes', st.mesCfg); }
    catDe = criarCategorizador(st.regras, st.memo, st.catTx);
    await gravar(d.transacoes);
    await gravarConfig('regras', st.regras);
    await gravarConfig('memo', st.memo);
    msg(`Backup restaurado: ${d.transacoes.length} transações.`);
  } catch (err) { msg(err.message); }
  render();
});

$('apagar-mes').addEventListener('click', async () => {
  const ym = $('apagar-sel').value;
  const ids = st.txs.filter((t) => t.data.startsWith(ym)).map((t) => t.id);
  if (!ids.length || !confirm(`Apagar as ${ids.length} transações do extrato de ${nomeMes(ym)} deste aparelho?`)) return;
  await apagar(ids);
  ids.forEach((i) => delete st.catTx[i]);
  await gravarConfig('catTx', st.catTx);
  st.txs = st.txs.filter((t) => !t.data.startsWith(ym));
  delete st.saldos[ym];
  await gravarConfig('saldos', st.saldos);
  msg(`Extrato de ${nomeMes(ym)} apagado.`);
  render();
});

// ---- Importar extrato, navegação ----
async function importar(arquivos) {
  const avisos = [];
  let todas = st.txs, lidas = 0, novas = 0, ok = 0;
  for (const f of arquivos) {
    let texto;
    try {
      texto = /\.pdf$/i.test(f.name) ? await (await import('./pdf.js')).textoDoPdf(await f.arrayBuffer()) : await f.text();
    } catch { avisos.push(`${f.name}: não consegui ler o arquivo (PDF protegido por senha ou danificado?).`); continue; }
    const r = parseExtrato(texto);
    if (r.transacoes.length) r.avisos.forEach((a) => avisos.push(`${f.name}: ${a}`));
    if (!r.transacoes.length) { avisos.push(`${f.name}: não encontrei a movimentação da conta corrente. Esse arquivo é um extrato consolidado do Santander (PDF, .md ou .txt)?`); continue; }
    ok++;
    if (r.saldoInicial !== null && r.saldoFinal !== null) st.saldos[r.mes] = { ini: r.saldoInicial, fim: r.saldoFinal };
    const antes = todas.length;
    todas = mesclar(todas, r.transacoes);
    lidas += r.transacoes.length; novas += todas.length - antes;
    try { await gravar(r.transacoes); } catch { avisos.push(`${f.name}: não consegui salvar neste aparelho; os dados valem só até fechar a página.`); }
    st.mes = r.mes;
  }
  st.txs = todas;
  try { await gravarConfig('saldos', st.saldos); } catch { /* o aviso de salvar já aparece junto dos lançamentos */ }
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const resumo = ok ? `<p class="info" role="status"><span aria-hidden="true">✓</span> ${plural(ok, 'arquivo lido', 'arquivos lidos')} · ${plural(novas, 'lançamento novo', 'lançamentos novos')} · ${plural(lidas - novas, 'duplicado', 'duplicados')} (já estavam salvos).</p>` : '';
  $('avisos').innerHTML = resumo + avisos.map(aviso).join('');
  st.aba = 'painel';
  render();
  window.scrollTo(0, 0);
}

$('arquivo').addEventListener('change', async (e) => { await importar([...e.target.files]); e.target.value = ''; });
$('mes').addEventListener('change', (e) => { st.mes = e.target.value; render(); });
$('busca').addEventListener('input', (e) => { st.busca = e.target.value; renderLista(); });
$('filtro').addEventListener('change', (e) => { st.filtro = e.target.value; renderLista(); });
document.querySelector('.abas').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.aba) { st.aba = b.dataset.aba; mostrar(); window.scrollTo(0, 0); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // só guarda os arquivos do app

(async () => {
  try {
    st.txs = await lerTodas();
    st.regras = (await lerConfig('regras')) ?? st.regras;
    st.saldos = (await lerConfig('saldos')) ?? {};
    st.catTx = (await lerConfig('catTx')) ?? {};
    st.extras = (await lerConfig('extras')) ?? [];
    const memoSalvo = (await lerConfig('memo')) ?? {};
    st.memo = renormalizarMemo(memoSalvo); // nomes antigos passam pela regra nova de agrupamento
    const vistos = (await lerConfig('padraoVistos')) ?? [];
    const p = mesclarPadrao(st.regras, vistos); // regras padrão novas entram sem apagar as suas
    // só grava o que mudou
    if (p.regras.length !== st.regras.length) { st.regras = p.regras; await gravarConfig('regras', st.regras); }
    if (JSON.stringify(p.vistos) !== JSON.stringify(vistos)) await gravarConfig('padraoVistos', p.vistos);
    if (JSON.stringify(st.memo) !== JSON.stringify(memoSalvo)) await gravarConfig('memo', st.memo);
    const m = await lerConfig('mes');
    if (m) st.mesCfg = { ...D.MES_PADRAO, ...m, ajustes: { ...m.ajustes }, movidos: { ...m.movidos } };
    catDe = criarCategorizador(st.regras, st.memo, st.catTx);
  } catch { $('avisos').innerHTML = aviso('Não consegui abrir o armazenamento do aparelho.'); }
  render();
})();
