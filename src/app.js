import { parseExtrato, mesclar } from './parser.js';
import { categoria, SEM } from './categorias.js';
import * as D from './dash.js';
import { lerTodas, gravar } from './store.js';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R = (c) => brl.format(c / 100);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${NOMES[+m.slice(5) - 1]}/${m.slice(0, 4)}`;
const dm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const $ = (id) => document.getElementById(id);
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const st = { txs: [], mes: null, busca: '', filtro: '' };

// Larguras via CSSOM (a CSP proíbe style="" no HTML).
const larguras = () => document.querySelectorAll('[data-w]').forEach((el) => { el.style.width = `${el.dataset.w}%`; });
const barra = (valor, max, cls = '') => `<div class="trilho"><i class="${cls}" data-w="${max && valor ? Math.max(1.5, (valor / max) * 100).toFixed(1) : 0}"></i></div>`;

const catDe = (t) => categoria(t);
const rotuloCat = (t) => (D.ehFatura(t) ? 'Fatura do cartão' : t.valor > 0 ? 'Entrada' : catDe(t));

function render() {
  const vazio = !st.txs.length;
  $('vazio').hidden = !vazio;
  $('painel').hidden = vazio;
  $('mes').hidden = vazio;
  if (vazio) return;

  const meses = D.listaMeses(st.txs);
  if (!meses.includes(st.mes)) st.mes = meses.at(-1);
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

  $('maiores').innerHTML = D.maioresGastos(st.txs, st.mes).map((t) => linha(t)).join('');

  const opcoes = ['Entradas', 'Saídas', ...new Set(D.transacoesDoMes(st.txs, st.mes).map(rotuloCat))];
  $('filtro').innerHTML = `<option value="">Todas</option>${opcoes.map((o) => `<option>${esc(o)}</option>`).join('')}`;
  $('filtro').value = opcoes.includes(st.filtro) ? st.filtro : '';
  st.filtro = $('filtro').value;
  renderLista();
  larguras();
}

function linha(t) {
  const compra = t.dataCompra && t.dataCompra !== t.data ? ` · compra ${dm(t.dataCompra)}` : '';
  return `<li class="tx"><span class="dia">${dm(t.data)}</span>
    <span class="desc"><b>${esc(t.favorecido || t.descricao)}</b><small>${esc(rotuloCat(t))}${compra}</small></span>
    <span class="valor ${t.valor > 0 ? 'pos' : ''}">${R(t.valor)}</span></li>`;
}

function renderLista() {
  const q = norm(st.busca);
  const f = st.filtro;
  const itens = D.transacoesDoMes(st.txs, st.mes).filter((t) =>
    (!q || norm(`${t.favorecido} ${t.descricao}`).includes(q)) &&
    (!f || (f === 'Entradas' ? t.valor > 0 : f === 'Saídas' ? t.valor < 0 : rotuloCat(t) === f)))
    .sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id)); // mesma ordem antes e depois de recarregar
  $('lista').innerHTML = itens.map(linha).join('') || '<li class="nota">Nada encontrado.</li>';
}

async function importar(arquivos) {
  const avisos = [];
  let todas = st.txs;
  for (const f of arquivos) {
    if (/\.pdf$/i.test(f.name)) { avisos.push(`${f.name}: PDF ainda não é suportado, use .md ou .txt.`); continue; }
    const r = parseExtrato(await f.text());
    r.avisos.forEach((a) => avisos.push(`${f.name}: ${a}`));
    if (r.transacoes.length) {
      todas = mesclar(todas, r.transacoes);
      try { await gravar(r.transacoes); } catch { avisos.push(`${f.name}: não consegui salvar neste aparelho; os dados valem só até fechar a página.`); }
      st.mes = r.mes;
    }
  }
  st.txs = todas;
  $('avisos').innerHTML = avisos.map((a) => `<p class="aviso"><span aria-hidden="true">⚠</span> ${esc(a)}</p>`).join('');
  render();
}

$('arquivo').addEventListener('change', async (e) => { await importar([...e.target.files]); e.target.value = ''; });
$('mes').addEventListener('change', (e) => { st.mes = e.target.value; render(); });
$('busca').addEventListener('input', (e) => { st.busca = e.target.value; renderLista(); });
$('filtro').addEventListener('change', (e) => { st.filtro = e.target.value; renderLista(); });

lerTodas().catch(() => { $('avisos').innerHTML = '<p class="aviso"><span aria-hidden="true">⚠</span> Não consegui abrir o armazenamento do aparelho.</p>'; return []; })
  .then((t) => { st.txs = t; render(); });
