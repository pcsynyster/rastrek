const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

let qAtual;

const $ = s => document.querySelector(s);
const brl = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function pad(n) { return String(n).padStart(2, '0'); }
function hoje() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function fmtData(iso) { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
function fmtCurta(iso) { const [, m, d] = iso.split('-'); return `${d}/${m}`; }
function ultimoDia(y, m) { return new Date(y, m, 0).getDate(); }

function qDe(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, h: d <= 15 ? 1 : 2 };
}
function qKey(q) { return `${q.y}-${pad(q.m)}-${q.h}`; }
function qIni(q) { return `${q.y}-${pad(q.m)}-${q.h === 1 ? '01' : '16'}`; }
function qFim(q) { return `${q.y}-${pad(q.m)}-${q.h === 1 ? '15' : pad(ultimoDia(q.y, q.m))}`; }
function qMover(q, n) {
  let idx = (q.y * 12 + (q.m - 1)) * 2 + (q.h - 1) + n;
  const h = (idx % 2) + 1; idx = Math.floor(idx / 2);
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1, h };
}
function qNome(q) { return `${q.h}ª quinzena de ${MESES[q.m - 1]}/${q.y}`; }
function qPeriodo(q) { return `${fmtCurta(qIni(q))} a ${fmtData(qFim(q))}`; }

function totalLanc(l) { return l.itens.reduce((s, i) => s + (Number(i.valor) || 0), 0); }
function garNome(id) { return db.garagistas.find(g => g.id === id)?.nome || 'Garagista removido'; }

function lancDaQuinzena(q, garId) {
  const ini = qIni(q), fim = qFim(q);
  return db.lancamentos
    .filter(l => l.data >= ini && l.data <= fim && (!garId || l.garagistaId === garId))
    .sort((a, b) => a.data.localeCompare(b.data));
}

function situacao(garId, q) {
  const lista = lancDaQuinzena(q, garId);
  const total = lista.reduce((s, l) => s + totalLanc(l), 0);
  const pag = db.pagamentos[`${garId}|${qKey(q)}`];
  const pago = pag ? Number(pag.valor) || 0 : 0;
  const aberto = Math.max(total - pago, 0);
  const fim = qFim(q), h = hoje();
  let status = 'aberta';
  if (total > 0 && aberto <= 0) status = 'pago';
  else if (h > fim) {
    const limite = new Date(fim + 'T12:00'); limite.setDate(limite.getDate() + 7);
    status = new Date(h + 'T12:00') > limite ? 'atrasado' : 'receber';
  }
  return { lista, total, pago, aberto, status, pag, enviado: db.envios[`${garId}|${qKey(q)}`] };
}

const STATUS_TXT = { pago: 'Pago', aberta: 'Em andamento', receber: 'A receber', atrasado: 'Atrasado' };

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function pode(el) { return !el.dataset.roles || el.dataset.roles.split(',').includes(usuario?.papel); }

function ir(v) {
  const btn = document.querySelector(`.nav [data-go="${v}"]`);
  if (btn && !pode(btn)) v = usuario.papel === 'dono' ? 'painel' : 'inicio';
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'v-' + v));
  document.querySelectorAll('.nav [data-go]').forEach(b => b.classList.toggle('active', b.dataset.go === v));
  window.scrollTo(0, 0);
  render();
}

const ICON_EDIT = '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const ICON_DEL = '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>';

/* ---------- INÍCIO ---------- */
function renderInicio() {
  const q = qDe(hoje());
  const lista = lancDaQuinzena(q);
  const total = lista.reduce((s, l) => s + totalLanc(l), 0);
  $('#hero-periodo').textContent = `${qNome(q)} · ${qPeriodo(q)}`;
  $('#hero-total').textContent = brl(total);
  const dias = Math.round((new Date(qFim(q) + 'T12:00') - new Date(hoje() + 'T12:00')) / 864e5);
  $('#hero-sub').textContent = dias === 0 ? 'Fecha hoje' : `Fecha em ${dias} dia${dias > 1 ? 's' : ''}`;
  $('#st-qtd').textContent = lista.length;

  const avHoje = avDoDia(hoje()), avMes = avDoMes(hoje().slice(0, 7));
  $('#dh-hoje').textContent = brl(somaAv(avHoje));
  const abertosAv = avAbertos();
  const somaAbertoAv = somaAv(abertosAv);
  $('#dh-qtd').textContent = carros(avHoje.length) + (somaAv(avHoje.filter(emAberto)) ? ` · ${brl(somaAv(avHoje.filter(emAberto)))} em aberto` : '');
  $('#dh-mes').textContent = brl(somaAv(avMes));
  $('#dh-qtd-mes').textContent = carros(avMes.length);
  $('#st-gar').textContent = db.garagistas.length;

  const pend = [];
  for (let i = 1; i <= 12; i++) {
    const qq = qMover(q, -i);
    db.garagistas.forEach(g => {
      const s = situacao(g.id, qq);
      if (s.total > 0 && s.aberto > 0) pend.push({ g, q: qq, s });
    });
  }
  $('#st-receber').textContent = brl(pend.reduce((s, p) => s + p.s.aberto, 0) + somaAbertoAv);

  const mes = `${q.y}-${pad(q.m)}`;
  const recebido = Object.values(db.pagamentos).filter(p => p.data?.startsWith(mes)).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  $('#st-recebido').textContent = brl(recebido);

  const anterior = qMover(q, -1);
  const naoEnviados = db.garagistas.filter(g => {
    const s = situacao(g.id, anterior);
    return s.total > 0 && s.aberto > 0 && !s.enviado;
  }).length;
  let alerta = '';
  if (naoEnviados > 0) {
    alerta = `<div class="alerta"><span>${naoEnviados} relatório${naoEnviados > 1 ? 's' : ''} da quinzena passada ainda não enviado${naoEnviados > 1 ? 's' : ''}</span><button data-q="${qKey(anterior)}">Enviar</button></div>`;
  } else if (dias === 0) {
    alerta = `<div class="alerta"><span>Hoje fecha a quinzena. Amanhã já dá para enviar os relatórios.</span><button data-q="${qKey(q)}">Ver</button></div>`;
  }
  $('#alerta-fechamento').innerHTML = alerta;

  $('#lista-pendencias').innerHTML = (pend.length || abertosAv.length) ? pend
    .sort((a, b) => qKey(a.q).localeCompare(qKey(b.q)))
    .map(p => `<div class="item">
      <div class="info"><div class="t">${esc(p.g.nome)}</div><div class="s">${qPeriodo(p.q)} · <span class="badge ${p.s.status}">${STATUS_TXT[p.s.status]}</span>${p.s.enviado ? ' · enviado' : ''}</div></div>
      <div class="v">${brl(p.s.aberto)}</div>
      <button class="btn sm dark" data-det="${p.g.id}|${qKey(p.q)}">Abrir</button>
    </div>`).join('') + abertosAv.map(itemAvAberto).join('') : '<div class="empty">Nenhuma pendência. Tudo recebido.</div>';

  const ult = [...db.lancamentos].sort((a, b) => b.data.localeCompare(a.data) || b.criado - a.criado).slice(0, 5);
  $('#ultimos').innerHTML = ult.length ? ult.map(itemLanc).join('') : '<div class="empty">Nenhum lançamento ainda.</div>';
}

function itemAvAberto(a) {
  return `<div class="item">
    <div class="info"><div class="t">${esc(a.cliente || [a.veiculo, a.placa].filter(Boolean).join(' · ') || 'Cliente')}</div>
    <div class="s">Dia a dia · ${fmtCurta(a.data)}${a.cliente && a.veiculo ? ' · ' + esc(a.veiculo) : ''} · <span class="badge atrasado">Pagamento em aberto</span></div></div>
    <div class="v">${brl(totalLanc(a))}</div>
    <button class="btn sm dark" data-ir-dia="${a.data}">Abrir</button>
  </div>`;
}

function itemLanc(l, comAcoes) {
  const serv = l.itens.map(i => i.nome).join(', ');
  const veic = [l.veiculo, l.placa].filter(Boolean).join(' · ');
  return `<div class="item">
    <div class="info"><div class="t">${esc(garNome(l.garagistaId))}</div>
    <div class="s">${fmtCurta(l.data)}${veic ? ' · ' + esc(veic) : ''}<br>${esc(serv)}</div></div>
    <div class="v">${brl(totalLanc(l))}</div>
    ${comAcoes ? `<div class="acts"><button class="icon-btn" data-edit-l="${l.id}">${ICON_EDIT}</button><button class="icon-btn del" data-del-l="${l.id}">${ICON_DEL}</button></div>` : ''}
  </div>`;
}

/* ---------- LANÇAR ---------- */
function preencherSelects() {
  const opts = db.garagistas.map(g => `<option value="${g.id}">${esc(g.nome)}</option>`).join('');
  const sel = $('#l-gar'), atual = sel.value;
  sel.innerHTML = db.garagistas.length ? '<option value="">Selecione</option>' + opts : '<option value="">Cadastre um garagista primeiro</option>';
  sel.value = atual;
  const f = $('#filtro-gar'), fa = f.value;
  f.innerHTML = '<option value="">Todos</option>' + opts;
  f.value = fa;
}

function renderServ(pre, marcados = []) {
  $(`#${pre}-servicos`).innerHTML = db.servicos.map(s => {
    const m = marcados.find(i => i.servicoId === s.id);
    return `<div class="serv-item ${m ? 'on' : ''}" data-sid="${s.id}">
      <input type="checkbox" ${m ? 'checked' : ''} id="${pre}cb-${s.id}">
      <label class="nm" for="${pre}cb-${s.id}" style="margin:0;color:var(--txt)">${esc(s.nome)}</label>
      <input type="number" class="pr" step="0.01" min="0" value="${m ? m.valor : s.preco}">
    </div>`;
  }).join('');
  calcTotal(pre);
}

function itensDe(pre) {
  const itens = [];
  document.querySelectorAll(`#${pre}-servicos .serv-item`).forEach(el => {
    if (el.querySelector('input[type=checkbox]').checked) {
      const s = db.servicos.find(x => x.id === el.dataset.sid);
      itens.push({ servicoId: s.id, nome: s.nome, valor: Number(el.querySelector('.pr').value) || 0 });
    }
  });
  const ad = $(`#${pre}-ad-desc`).value.trim(), adv = Number($(`#${pre}-ad-valor`).value) || 0;
  if (ad || adv) itens.push({ servicoId: null, nome: ad || 'Adicional', valor: adv });
  return itens;
}
function calcTotal(pre) { $(`#${pre}-total`).textContent = brl(itensDe(pre).reduce((s, i) => s + i.valor, 0)); }

function renderServicosForm(marcados) { renderServ('l', marcados); }
function itensForm() { return itensDe('l'); }
function calcTotalForm() { calcTotal('l'); }

function limparForm() {
  $('#form-lanc').reset();
  $('#l-id').value = '';
  $('#l-data').value = hoje();
  $('#form-titulo').textContent = 'Novo lançamento';
  $('#l-cancelar').hidden = true;
  renderServicosForm();
}

function editarLanc(id) {
  const l = db.lancamentos.find(x => x.id === id); if (!l) return;
  ir('lancar');
  $('#l-id').value = l.id;
  $('#l-data').value = l.data;
  $('#l-gar').value = l.garagistaId;
  $('#l-veiculo').value = l.veiculo || '';
  $('#l-placa').value = l.placa || '';
  $('#l-obs').value = l.obs || '';
  const ad = l.itens.find(i => !i.servicoId);
  $('#l-ad-desc').value = ad ? ad.nome : '';
  $('#l-ad-valor').value = ad ? ad.valor : '';
  renderServicosForm(l.itens.filter(i => i.servicoId));
  $('#form-titulo').textContent = 'Editar lançamento';
  $('#l-cancelar').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderLancar() {
  preencherSelects();
  const f = $('#filtro-gar').value;
  const lista = db.lancamentos.filter(l => !f || l.garagistaId === f)
    .sort((a, b) => b.data.localeCompare(a.data) || b.criado - a.criado).slice(0, 80);
  $('#lista-lanc').innerHTML = lista.length ? lista.map(l => itemLanc(l, true)).join('') : '<div class="empty">Nenhum lançamento.</div>';
}

/* ---------- DIA A DIA ---------- */
const FORMAS = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito'];

function avDoDia(dia) { return db.avulsos.filter(a => a.data === dia); }
function avDoMes(ym) { return db.avulsos.filter(a => a.data.startsWith(ym)); }
function somaAv(lista) { return lista.reduce((s, a) => s + totalLanc(a), 0); }
function emAberto(a) { return a.aberto === true; }
function avAbertos() { return db.avulsos.filter(emAberto).sort((a, b) => a.data.localeCompare(b.data)); }
function finalizado(a) { return a.concluido === true; }
let abaDia = 'servico';
function pagTxt(a) { return emAberto(a) ? 'Pagamento em aberto' : a.pagamento; }
const carros = n => `${n} carro${n !== 1 ? 's' : ''}`;

function limparAv() {
  const dia = $('#a-filtro').value || hoje();
  $('#form-av').reset();
  $('#a-id').value = '';
  $('#a-data').value = dia;
  $('#a-form-titulo').textContent = 'Novo carro';
  $('#a-cancelar').hidden = true;
  renderServ('a');
}

function editarAv(id) {
  const a = db.avulsos.find(x => x.id === id); if (!a) return;
  $('#a-id').value = a.id;
  $('#a-data').value = a.data;
  $('#a-pag').value = emAberto(a) ? 'aberto' : a.pagamento;
  $('#a-final').checked = finalizado(a);
  $('#a-cliente').value = a.cliente || '';
  $('#a-tel').value = a.telefone || '';
  $('#a-veiculo').value = a.veiculo || '';
  $('#a-placa').value = a.placa || '';
  $('#a-obs').value = a.obs || '';
  const ad = a.itens.find(i => !i.servicoId);
  $('#a-ad-desc').value = ad ? ad.nome : '';
  $('#a-ad-valor').value = ad ? ad.valor : '';
  renderServ('a', a.itens.filter(i => i.servicoId));
  $('#a-form-titulo').textContent = 'Editar carro';
  $('#a-cancelar').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderDia() {
  const dia = $('#a-filtro').value || hoje();
  $('#a-filtro').value = dia;
  const lista = avDoDia(dia).sort((a, b) => b.criado - a.criado);
  const mes = avDoMes(dia.slice(0, 7));
  $('#d-titulo-dia').textContent = dia === hoje() ? `Hoje, ${fmtData(dia)}` : fmtData(dia);
  $('#d-total-dia').textContent = brl(somaAv(lista));
  const abertoDia = somaAv(lista.filter(emAberto));
  $('#d-sub-dia').textContent = `${carros(lista.length)} no dia · ${brl(somaAv(mes))} no mês (${carros(mes.length)})`;
  $('#d-formas').innerHTML = FORMAS.map(f =>
    `<div><span>${f}</span><strong>${brl(somaAv(lista.filter(a => !emAberto(a) && a.pagamento === f)))}</strong></div>`).join('')
    + `<div class="pag-aberto"><span>Em aberto</span><strong>${brl(abertoDia)}</strong></div>`;
  const emServico = lista.filter(a => !finalizado(a));
  const finalizados = lista.filter(finalizado).sort((a, b) => (b.concluidoEm || '').localeCompare(a.concluidoEm || ''));
  $('#ab-servico').textContent = emServico.length;
  $('#ab-finalizados').textContent = finalizados.length;
  document.querySelectorAll('#a-abas [data-aba]').forEach(b => b.classList.toggle('on', b.dataset.aba === abaDia));
  const mostrar = abaDia === 'servico' ? emServico : finalizados;
  $('#lista-av').innerHTML = mostrar.length ? mostrar.map(a => {
    const veic = [a.veiculo, a.placa].filter(Boolean).join(' · ');
    let badges, botoes;
    if (finalizado(a)) {
      badges = `<span class="badge pago">Finalizado${a.concluidoEm ? ' ' + horaTxt(a.concluidoEm) : ''}</span>`;
      botoes = `<button class="btn sm ghost" data-reabrir-a="${a.id}">Voltar para em serviço</button>`;
    } else {
      badges = (a.avisado ? `<span class="badge pago">Cliente avisado ${horaTxt(a.avisado)}</span>` : '<span class="badge aberta">Em serviço</span>')
        + (emAberto(a) ? '<span class="badge atrasado">A receber</span>' : '');
      botoes = (a.telefone
        ? `<button class="btn sm green" data-avisar-a="${a.id}">${a.avisado ? 'Avisar de novo' : 'Avisar que está pronto'}</button>`
        : `<button class="btn sm ghost" data-edit-a="${a.id}">Adicionar WhatsApp</button>`)
        + `<button class="btn sm primary" data-finalizar-a="${a.id}">Finalizar</button>`;
    }
    return `<div class="item av-item">
      <div class="av-top">
        <div class="info"><div class="t">${esc(a.cliente || veic || 'Cliente')}</div>
        <div class="s">${a.cliente && veic ? esc(veic) + '<br>' : ''}${esc(a.itens.map(i => i.nome).join(', '))}<br>${esc(pagTxt(a))}${!emAberto(a) && a.pagoEm && a.pagoEm !== a.data ? ' · pago em ' + fmtCurta(a.pagoEm) : ''}</div></div>
        <div class="v">${brl(totalLanc(a))}</div>
        <div class="acts"><button class="icon-btn" data-edit-a="${a.id}">${ICON_EDIT}</button><button class="icon-btn del" data-del-a="${a.id}">${ICON_DEL}</button></div>
      </div>
      <div class="av-bottom">
        <div class="av-badges">${badges}</div>
        <div class="av-btns">${botoes}</div>
      </div>
    </div>`;
  }).join('') : `<div class="empty">${!lista.length ? 'Nenhum carro lançado neste dia.' : abaDia === 'servico' ? 'Nenhum carro em serviço. Tudo finalizado.' : 'Nenhum carro finalizado ainda.'}</div>`;
  preencherClientes();
}

function horaTxt(iso) { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }

function clientesConhecidos() {
  const m = new Map();
  [...db.avulsos].sort((a, b) => (a.criado || 0) - (b.criado || 0)).forEach(a => {
    if (a.cliente && a.telefone) m.set(a.cliente.trim().toLowerCase(), { nome: a.cliente.trim(), telefone: a.telefone });
  });
  return m;
}

function preencherClientes() {
  $('#a-clientes').innerHTML = [...clientesConhecidos().values()]
    .map(c => `<option value="${esc(c.nome)}">${esc(c.telefone)}</option>`).join('');
}

function finalizarAv(id) {
  const a = db.avulsos.find(x => x.id === id); if (!a) return;
  const descr = [a.cliente, a.veiculo, a.placa].filter(Boolean).join(' · ') || 'Cliente';
  $('#m-titulo').textContent = 'Finalizar carro';
  $('#m-corpo').innerHTML = `
    <p class="muted small">${esc(descr)} · lançado em ${fmtData(a.data)}</p>
    <div class="det-total"><span>${emAberto(a) ? 'Valor a receber' : 'Valor'}</span><strong>${brl(totalLanc(a))}</strong></div>
    <div class="grid2">
      <label>Forma de pagamento<select id="rc-forma">${FORMAS.map(f => `<option ${!emAberto(a) && a.pagamento === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
      <label>Data do pagamento<input type="date" id="rc-data" value="${!emAberto(a) && a.pagoEm ? a.pagoEm : hoje()}"></label>
    </div>
    <button class="btn primary" style="width:100%" id="rc-ok">Confirmar e finalizar</button>`;
  $('#modal').hidden = false;
  $('#rc-ok').onclick = () => {
    const estavaAberto = emAberto(a);
    a.aberto = false;
    a.pagamento = $('#rc-forma').value;
    a.pagoEm = $('#rc-data').value || hoje();
    a.concluido = true;
    a.concluidoEm = new Date().toISOString();
    registrar(estavaAberto ? 'Recebeu e finalizou carro do dia a dia' : 'Finalizou carro do dia a dia', `${descr} · ${a.pagamento} · ${brl(totalLanc(a))}`);
    salvar();
    $('#modal').hidden = true;
    render();
    toast('Carro finalizado');
  };
}

function reabrirAv(id) {
  const a = db.avulsos.find(x => x.id === id); if (!a) return;
  a.concluido = false;
  a.concluidoEm = null;
  registrar('Voltou carro para em serviço', [a.cliente, a.veiculo, a.placa].filter(Boolean).join(' · ') || 'Cliente');
  salvar(); render();
  toast('Carro voltou para em serviço');
}

function avisarPronto(id) {
  const a = db.avulsos.find(x => x.id === id); if (!a) return;
  const tel = telZap(a.telefone);
  if (!tel) return toast('WhatsApp do cliente inválido');
  const veic = [a.veiculo, a.placa ? `placa ${a.placa}` : ''].filter(Boolean).join(', ');
  const msg = [
    `Olá${a.cliente ? ', ' + a.cliente.split(' ')[0] : ''}! Aqui é da *RastreK Ribeirão*.`,
    '',
    `Seu carro${veic ? ` (${veic})` : ''} já está *pronto* e pode ser retirado.`,
    '',
    `Serviço: ${a.itens.map(i => i.nome).join(', ')}`,
    emAberto(a) ? `Valor a pagar na retirada: ${brl(totalLanc(a))}` : `Valor: ${brl(totalLanc(a))} (já pago)`,
    '',
    'Obrigado pela preferência!'
  ].join('\n');
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(msg)}`, '_blank');
  a.avisado = new Date().toISOString();
  registrar('Avisou cliente que o carro está pronto', [a.cliente, a.veiculo, a.placa].filter(Boolean).join(' · '));
  salvar(); renderDia();
}

/* ---------- QUINZENAS ---------- */
function renderQuinzenas() {
  const q = qAtual;
  $('#q-label').textContent = qNome(q);
  $('#q-periodo').textContent = qPeriodo(q);
  let tot = 0, pago = 0, aberto = 0;
  const cards = db.garagistas.map(g => ({ g, s: situacao(g.id, q) }))
    .filter(x => x.s.total > 0)
    .sort((a, b) => b.s.aberto - a.s.aberto);
  cards.forEach(({ s }) => { tot += s.total; pago += Math.min(s.pago, s.total); aberto += s.aberto; });
  $('#q-total').textContent = brl(tot);
  $('#q-pago').textContent = brl(pago);
  $('#q-aberto').textContent = brl(aberto);
  $('#q-lista').innerHTML = cards.length ? cards.map(({ g, s }) => `
    <div class="gcard">
      <div class="gcard-top">
        <div><h4>${esc(g.nome)}</h4><div class="s">${s.lista.length} serviço${s.lista.length > 1 ? 's' : ''} · <span class="badge ${s.status}">${STATUS_TXT[s.status]}</span>${s.enviado ? ' · enviado ' + fmtCurta(s.enviado) : ''}</div></div>
        <div class="val">${brl(s.total)}</div>
      </div>
      <div class="row-btns"><button class="btn sm primary" data-det="${g.id}|${qKey(q)}">Relatório e cobrança</button></div>
    </div>`).join('') : '<div class="card"><div class="empty">Nenhum serviço lançado nesta quinzena.</div></div>';
}

function qDaKey(k) { const [y, m, h] = k.split('-').map(Number); return { y, m, h }; }

function abrirDetalhe(garId, qk) {
  const q = qDaKey(qk);
  const g = db.garagistas.find(x => x.id === garId); if (!g) return;
  const s = situacao(garId, q);
  $('#m-titulo').textContent = g.nome;
  $('#m-corpo').innerHTML = `
    <p class="muted small">${qNome(q)} · ${qPeriodo(q)} · <span class="badge ${s.status}">${STATUS_TXT[s.status]}</span></p>
    <div style="margin-top:8px">${s.lista.map(l => `<div class="item">
      <div class="info"><div class="t">${fmtCurta(l.data)}${l.veiculo || l.placa ? ' · ' + esc([l.veiculo, l.placa].filter(Boolean).join(' ')) : ''}</div>
      <div class="s">${l.itens.map(i => esc(i.nome) + ' ' + brl(i.valor)).join(' + ')}${l.obs ? '<br>Obs: ' + esc(l.obs) : ''}</div></div>
      <div class="v">${brl(totalLanc(l))}</div></div>`).join('')}</div>
    <div class="det-total"><span>Total da quinzena</span><strong>${brl(s.total)}</strong></div>
    ${s.pago > 0 ? `<p class="small" style="margin-bottom:12px">Pago: <b class="ok">${brl(s.pago)}</b> em ${fmtData(s.pag.data)}${s.aberto > 0 ? ` · falta <b class="warn">${brl(s.aberto)}</b>` : ''}</p>` : ''}
    <div class="det-actions">
      <button class="btn green" id="d-zap">Enviar cobrança no WhatsApp</button>
      <button class="btn dark" id="d-pdf">Gerar PDF do relatório</button>
      ${s.aberto > 0 ? '<button class="btn primary" id="d-pagar">Registrar pagamento</button>' : '<button class="btn ghost" id="d-desfazer">Desfazer pagamento</button>'}
    </div>`;
  $('#modal').hidden = false;

  $('#d-zap').onclick = () => enviarZap(g, q);
  $('#d-pdf').onclick = () => gerarPDF(g, q);
  const bp = $('#d-pagar');
  if (bp) bp.onclick = () => formPagamento(g, q, s);
  const bd = $('#d-desfazer');
  if (bd) bd.onclick = () => {
    if (!confirm('Desfazer o pagamento desta quinzena?')) return;
    delete db.pagamentos[`${g.id}|${qKey(q)}`];
    registrar('Desfez pagamento', `${g.nome} · ${qPeriodo(q)}`); salvar(); abrirDetalhe(g.id, qKey(q)); render(); toast('Pagamento desfeito');
  };
}

function formPagamento(g, q, s) {
  $('#m-corpo').insertAdjacentHTML('beforeend', `
    <div class="card" style="margin-top:14px" id="pg-box">
      <div class="grid2">
        <label>Valor recebido<input type="number" id="pg-valor" step="0.01" min="0" value="${s.aberto.toFixed(2)}"></label>
        <label>Data<input type="date" id="pg-data" value="${hoje()}"></label>
      </div>
      <button class="btn primary" style="width:100%" id="pg-ok">Confirmar pagamento</button>
    </div>`);
  $('#d-pagar').remove();
  $('#pg-ok').onclick = () => {
    const v = Number($('#pg-valor').value) || 0;
    if (v <= 0) return toast('Informe o valor');
    const k = `${g.id}|${qKey(q)}`;
    const ant = db.pagamentos[k];
    db.pagamentos[k] = { valor: (ant ? Number(ant.valor) : 0) + v, data: $('#pg-data').value || hoje() };
    registrar('Registrou pagamento', `${g.nome} · ${brl(v)} · ${qPeriodo(q)}`);
    salvar(); abrirDetalhe(g.id, qKey(q)); render(); toast('Pagamento registrado');
  };
}

function telZap(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d;
}

function textoRelatorio(g, q) {
  const s = situacao(g.id, q);
  const c = db.config;
  const linhas = [
    '*RastreK Ribeirão - Estética e Rastreamento*',
    '',
    `Olá${g.responsavel ? ', ' + g.responsavel : ''}! Segue o relatório de serviços da *${g.nome}*.`,
    `Período: ${qPeriodo(q)}`,
    ''
  ];
  s.lista.forEach(l => {
    const v = [l.veiculo, l.placa].filter(Boolean).join(' - ');
    linhas.push(`*${fmtCurta(l.data)}*${v ? ' | ' + v : ''}`);
    l.itens.forEach(i => linhas.push(`  • ${i.nome}: ${brl(i.valor)}`));
  });
  linhas.push('', `*Total: ${brl(s.total)}*`);
  if (s.pago > 0 && s.aberto > 0) linhas.push(`Já pago: ${brl(s.pago)}`, `*Em aberto: ${brl(s.aberto)}*`);
  if (c.pix) linhas.push('', `PIX: ${c.pix}${c.fav ? ' (' + c.fav + ')' : ''}`);
  linhas.push('', 'Agradecemos a parceria!');
  if (c.gerente) linhas.push(c.gerente + ' - RastreK Ribeirão');
  return linhas.join('\n');
}

function enviarZap(g, q) {
  const tel = telZap(g.telefone);
  const txt = encodeURIComponent(textoRelatorio(g, q));
  window.open(tel ? `https://wa.me/${tel}?text=${txt}` : `https://wa.me/?text=${txt}`, '_blank');
  db.envios[`${g.id}|${qKey(q)}`] = hoje();
  registrar('Enviou cobrança no WhatsApp', `${g.nome} · ${qPeriodo(q)}`);
  salvar(); render();
}

function gerarPDF(g, q) {
  if (!window.jspdf) return toast('PDF indisponível sem internet');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const s = situacao(g.id, q);
  const W = doc.internal.pageSize.getWidth();

  doc.setFillColor(12, 12, 12); doc.rect(0, 0, W, 38, 'F');
  doc.setFillColor(255, 196, 0); doc.rect(0, 38, W, 2.5, 'F');
  doc.setFont('helvetica', 'bolditalic'); doc.setFontSize(22);
  doc.setTextColor(255, 255, 255); doc.text('RastreK', 14, 18);
  doc.setTextColor(255, 196, 0); doc.text('Ribeirão', 14 + doc.getTextWidth('RastreK '), 18);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(200, 200, 200);
  doc.text('ESTÉTICA E RASTREAMENTO', 14, 27);
  doc.setFontSize(10); doc.setTextColor(255, 196, 0);
  doc.text('RELATÓRIO QUINZENAL', W - 14, 18, { align: 'right' });
  doc.setTextColor(220, 220, 220); doc.setFont('helvetica', 'normal');
  doc.text(qPeriodo(q), W - 14, 26, { align: 'right' });

  doc.setTextColor(20, 20, 20); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(g.nome, 14, 54);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 90, 90);
  const sub = [g.responsavel, g.telefone].filter(Boolean).join(' · ');
  if (sub) doc.text(sub, 14, 60);

  const body = [];
  s.lista.forEach(l => l.itens.forEach((i, idx) => body.push([
    idx === 0 ? fmtData(l.data) : '',
    idx === 0 ? [l.veiculo, l.placa].filter(Boolean).join(' - ') : '',
    i.nome, brl(i.valor)
  ])));

  doc.autoTable({
    startY: 66,
    head: [['Data', 'Veículo / Placa', 'Serviço', 'Valor']],
    body,
    theme: 'grid',
    headStyles: { fillColor: [12, 12, 12], textColor: [255, 196, 0], fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3, lineColor: [225, 225, 225] },
    columnStyles: { 0: { cellWidth: 24 }, 3: { halign: 'right', cellWidth: 30 } },
    alternateRowStyles: { fillColor: [248, 248, 248] }
  });

  let y = doc.lastAutoTable.finalY + 8;
  doc.setFillColor(255, 196, 0); doc.rect(W - 84, y - 6, 70, 12, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(12, 12, 12);
  doc.text('TOTAL', W - 80, y + 1.8);
  doc.text(brl(s.total), W - 18, y + 1.8, { align: 'right' });
  y += 14;
  doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.setTextColor(40, 40, 40);
  if (s.pago > 0) { doc.text(`Pago: ${brl(s.pago)}   Em aberto: ${brl(s.aberto)}`, W - 14, y, { align: 'right' }); y += 8; }
  const c = db.config;
  if (c.pix) { doc.setFont('helvetica', 'bold'); doc.text(`PIX: ${c.pix}${c.fav ? '  (' + c.fav + ')' : ''}`, 14, y); y += 7; }
  doc.setFont('helvetica', 'normal'); doc.setTextColor(110, 110, 110); doc.setFontSize(9);
  doc.text('Agradecemos a compreensão e a parceria de sempre!', 14, y + 4);
  doc.text(`Emitido em ${fmtData(hoje())}${c.gerente ? ' por ' + c.gerente : ''}`, 14, y + 10);

  const nome = `RastreK_${g.nome.replace(/[^\w]+/g, '_')}_${qKey(q)}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], nome, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Relatório RastreK' }).catch(() => {});
  } else {
    doc.save(nome);
  }
}

/* ---------- GARAGISTAS ---------- */
function renderGaragistas() {
  const q = qDe(hoje());
  $('#lista-gar').innerHTML = db.garagistas.length ? [...db.garagistas]
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map(g => {
      const s = situacao(g.id, q);
      const qtd = db.lancamentos.filter(l => l.garagistaId === g.id).length;
      return `<div class="gcard"><div class="gcard-top">
        <div><h4>${esc(g.nome)}</h4><div class="s">${esc([g.responsavel, g.telefone].filter(Boolean).join(' · ') || 'Sem contato')}<br>${qtd} serviço${qtd !== 1 ? 's' : ''} no total · quinzena atual ${brl(s.total)}</div></div>
        <div class="acts" style="display:flex;gap:4px"><button class="icon-btn" data-edit-g="${g.id}">${ICON_EDIT}</button><button class="icon-btn del" data-del-g="${g.id}">${ICON_DEL}</button></div>
      </div></div>`;
    }).join('') : '<div class="card"><div class="empty">Nenhum garagista cadastrado.</div></div>';
}

function limparGar() {
  $('#form-gar').reset(); $('#g-id').value = '';
  $('#g-titulo').textContent = 'Novo garagista'; $('#g-cancelar').hidden = true;
}

/* ---------- AJUSTES ---------- */
function renderAjustes() {
  $('#lista-serv').innerHTML = db.servicos.map(s => `
    <div class="item" data-sid="${s.id}">
      <div class="info"><input type="text" class="s-nome" value="${esc(s.nome)}"></div>
      <input type="number" class="s-preco" step="0.01" min="0" value="${s.preco}" style="width:110px">
      <button class="icon-btn del" data-del-s="${s.id}">${ICON_DEL}</button>
    </div>`).join('') || '<div class="empty">Nenhum serviço.</div>';
  $('#cfg-gerente').value = db.config.gerente || '';
  $('#cfg-pix').value = db.config.pix || '';
  $('#cfg-fav').value = db.config.fav || '';
}

function render() {
  const v = document.querySelector('.view.active')?.id;
  if (v === 'v-painel') renderPainel();
  if (v === 'v-inicio') renderInicio();
  if (v === 'v-lancar') renderLancar();
  if (v === 'v-dia') renderDia();
  if (v === 'v-quinzenas') renderQuinzenas();
  if (v === 'v-garagistas') renderGaragistas();
  if (v === 'v-ajustes') renderAjustes();
}

/* ---------- EVENTOS ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.go) ir(t.dataset.go);
  if (t.dataset.q) { qAtual = qDaKey(t.dataset.q); ir('quinzenas'); }
  if (t.dataset.det) { const [g, q] = t.dataset.det.split('|'); abrirDetalhe(g, q); }
  if (t.dataset.editL) editarLanc(t.dataset.editL);
  if (t.dataset.delL && confirm('Excluir este lançamento?')) {
    const l = db.lancamentos.find(x => x.id === t.dataset.delL);
    if (l) registrar('Excluiu lançamento', `${garNome(l.garagistaId)} · ${[l.veiculo, l.placa].filter(Boolean).join(' ')} · ${brl(totalLanc(l))}`);
    db.lancamentos = db.lancamentos.filter(l => l.id !== t.dataset.delL); salvar(); render(); toast('Lançamento excluído');
  }
  if (t.dataset.editA) editarAv(t.dataset.editA);
  if (t.dataset.avisarA) avisarPronto(t.dataset.avisarA);
  if (t.dataset.finalizarA) finalizarAv(t.dataset.finalizarA);
  if (t.dataset.reabrirA) reabrirAv(t.dataset.reabrirA);
  if (t.dataset.aba) { abaDia = t.dataset.aba; renderDia(); }
  if (t.dataset.irDia) { $('#a-filtro').value = t.dataset.irDia; abaDia = 'servico'; ir('dia'); }
  if (t.dataset.delA && confirm('Excluir este carro?')) {
    const a = db.avulsos.find(x => x.id === t.dataset.delA);
    if (a) registrar('Excluiu carro do dia a dia', `${[a.cliente, a.veiculo, a.placa].filter(Boolean).join(' · ')} · ${brl(totalLanc(a))}`);
    db.avulsos = db.avulsos.filter(a => a.id !== t.dataset.delA); salvar(); render(); toast('Carro excluído');
  }
  if (t.dataset.editG) {
    const g = db.garagistas.find(x => x.id === t.dataset.editG);
    $('#g-id').value = g.id; $('#g-nome').value = g.nome; $('#g-resp').value = g.responsavel || ''; $('#g-tel').value = g.telefone || '';
    $('#g-titulo').textContent = 'Editar garagista'; $('#g-cancelar').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (t.dataset.delG) {
    const qtd = db.lancamentos.filter(l => l.garagistaId === t.dataset.delG).length;
    if (qtd && !confirm(`Esse garagista tem ${qtd} lançamento(s). Excluir mesmo assim? Os lançamentos ficam registrados.`)) return;
    if (!qtd && !confirm('Excluir este garagista?')) return;
    registrar('Excluiu garagista', garNome(t.dataset.delG));
    db.garagistas = db.garagistas.filter(g => g.id !== t.dataset.delG); salvar(); render(); toast('Garagista excluído');
  }
  if (t.dataset.delS && confirm('Remover este serviço da tabela?')) {
    const sv = db.servicos.find(x => x.id === t.dataset.delS);
    if (sv) registrar('Removeu serviço da tabela', sv.nome);
    db.servicos = db.servicos.filter(s => s.id !== t.dataset.delS); salvar(); renderAjustes(); renderServicosForm(); renderServ('a');
  }
});

$('#l-servicos').addEventListener('change', e => {
  const item = e.target.closest('.serv-item');
  if (item && e.target.type === 'checkbox') item.classList.toggle('on', e.target.checked);
  calcTotalForm();
});
$('#l-servicos').addEventListener('input', calcTotalForm);
$('#l-ad-valor').addEventListener('input', calcTotalForm);
$('#l-ad-desc').addEventListener('input', calcTotalForm);
$('#l-placa').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); });
$('#filtro-gar').addEventListener('change', renderLancar);
$('#l-cancelar').onclick = limparForm;

$('#form-lanc').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#l-gar').value) return toast('Selecione o garagista');
  const itens = itensForm();
  if (!itens.length) return toast('Marque ao menos um serviço');
  const id = $('#l-id').value;
  const dados = {
    data: $('#l-data').value, garagistaId: $('#l-gar').value,
    veiculo: $('#l-veiculo').value.trim(), placa: $('#l-placa').value.trim(),
    itens, obs: $('#l-obs').value.trim()
  };
  if (id) Object.assign(db.lancamentos.find(l => l.id === id), dados);
  else db.lancamentos.push({ id: uid(), criado: Date.now(), ...dados });
  registrar(id ? 'Editou lançamento' : 'Lançou serviço de garagista',
    `${garNome(dados.garagistaId)} · ${[dados.veiculo, dados.placa].filter(Boolean).join(' ')} · ${brl(itens.reduce((s, i) => s + i.valor, 0))}`);
  salvar();
  const gar = dados.garagistaId;
  limparForm();
  $('#l-gar').value = gar;
  renderLancar();
  toast(id ? 'Lançamento atualizado' : 'Lançamento salvo');
});

$('#form-gar').addEventListener('submit', e => {
  e.preventDefault();
  const id = $('#g-id').value;
  const dados = { nome: $('#g-nome').value.trim(), responsavel: $('#g-resp').value.trim(), telefone: $('#g-tel').value.trim() };
  if (!dados.nome) return;
  if (id) Object.assign(db.garagistas.find(g => g.id === id), dados);
  else db.garagistas.push({ id: uid(), ...dados });
  registrar(id ? 'Editou garagista' : 'Cadastrou garagista', dados.nome);
  salvar(); limparGar(); renderGaragistas(); preencherSelects();
  toast(id ? 'Garagista atualizado' : 'Garagista cadastrado');
});
$('#g-cancelar').onclick = limparGar;

$('#a-servicos').addEventListener('change', e => {
  const item = e.target.closest('.serv-item');
  if (item && e.target.type === 'checkbox') item.classList.toggle('on', e.target.checked);
  calcTotal('a');
});
['#a-servicos', '#a-ad-valor', '#a-ad-desc'].forEach(s => $(s).addEventListener('input', () => calcTotal('a')));
$('#a-placa').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); });
$('#a-cliente').addEventListener('change', e => {
  const c = clientesConhecidos().get(e.target.value.trim().toLowerCase());
  if (c && !$('#a-tel').value.trim()) $('#a-tel').value = c.telefone;
});
$('#a-filtro').addEventListener('change', () => { if (!$('#a-id').value) $('#a-data').value = $('#a-filtro').value; renderDia(); });
$('#a-cancelar').onclick = limparAv;

$('#form-av').addEventListener('submit', e => {
  e.preventDefault();
  const itens = itensDe('a');
  if (!itens.length) return toast('Marque ao menos um serviço');
  const id = $('#a-id').value;
  const pagSel = $('#a-pag').value;
  const aberto = pagSel === 'aberto';
  const antigo = id ? db.avulsos.find(a => a.id === id) : null;
  const concluido = $('#a-final').checked;
  const jaFinalizado = !!(antigo && finalizado(antigo));
  if (concluido && aberto) return toast('Escolha a forma de pagamento para finalizar');
  const dados = {
    data: $('#a-data').value, pagamento: aberto ? '' : pagSel, aberto,
    pagoEm: aberto ? null : (antigo && !emAberto(antigo) && antigo.pagoEm) || $('#a-data').value,
    cliente: $('#a-cliente').value.trim(), telefone: $('#a-tel').value.trim(),
    veiculo: $('#a-veiculo').value.trim(), placa: $('#a-placa').value.trim(),
    itens, obs: $('#a-obs').value.trim(),
    concluido,
    concluidoEm: concluido ? (jaFinalizado && antigo.concluidoEm) || new Date().toISOString() : null
  };
  if (id) Object.assign(db.avulsos.find(a => a.id === id), dados);
  else db.avulsos.push({ id: uid(), criado: Date.now(), ...dados });

  registrar(concluido && !jaFinalizado ? (id ? 'Finalizou carro do dia a dia' : 'Lançou carro do dia a dia já finalizado') : id ? 'Editou carro do dia a dia' : 'Lançou carro do dia a dia',
    `${[dados.cliente, dados.veiculo, dados.placa].filter(Boolean).join(' · ') || 'Cliente'} · ${aberto ? 'pagamento em aberto' : dados.pagamento} · ${brl(itens.reduce((s, i) => s + i.valor, 0))}`);
  salvar();
  $('#a-filtro').value = dados.data;
  limparAv();
  renderDia();
  toast(concluido && !jaFinalizado ? 'Carro finalizado' : id ? 'Carro atualizado' : 'Carro salvo');
});

$('#q-prev').onclick = () => { qAtual = qMover(qAtual, -1); renderQuinzenas(); };
$('#q-next').onclick = () => { qAtual = qMover(qAtual, 1); renderQuinzenas(); };

$('#lista-serv').addEventListener('change', e => {
  const item = e.target.closest('.item'); if (!item) return;
  const s = db.servicos.find(x => x.id === item.dataset.sid);
  if (e.target.classList.contains('s-nome')) s.nome = e.target.value.trim() || s.nome;
  if (e.target.classList.contains('s-preco')) s.preco = Number(e.target.value) || 0;
  registrar('Alterou tabela de serviços', `${s.nome} · ${brl(s.preco)}`);
  salvar(); renderServicosForm(); renderServ('a'); toast('Tabela atualizada');
});
$('#s-add').onclick = () => {
  const nome = prompt('Nome do serviço:'); if (!nome) return;
  const preco = Number(String(prompt('Valor (R$):') || '0').replace(',', '.')) || 0;
  db.servicos.push({ id: uid(), nome: nome.trim(), preco });
  registrar('Adicionou serviço na tabela', `${nome.trim()} · ${brl(preco)}`);
  salvar(); renderAjustes(); renderServicosForm(); renderServ('a');
};
$('#cfg-salvar').onclick = () => {
  db.config = { gerente: $('#cfg-gerente').value.trim(), pix: $('#cfg-pix').value.trim(), fav: $('#cfg-fav').value.trim() };
  registrar('Alterou dados da cobrança');
  salvar(); toast('Dados salvos');
};

$('#bk-export').onclick = () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `rastrek-backup-${hoje()}.json`; a.click();
  URL.revokeObjectURL(a.href);
};
$('#bk-import').onclick = () => $('#bk-file').click();
$('#bk-file').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d.lancamentos || !d.garagistas) throw 0;
      if (!confirm('Substituir os dados atuais pelo backup?')) return;
      db = normalizar(d);
      registrar('Importou backup');
      salvar(); limparForm(); limparAv(); render(); toast('Backup importado');
    } catch (err) { toast('Arquivo inválido'); }
  };
  r.readAsText(f); e.target.value = '';
});

$('#m-fechar').onclick = () => { $('#modal').hidden = true; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });

document.addEventListener('click', e => { if (e.target.closest('[data-sair]') && confirm('Sair do app?')) sair(); });

$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#lg-btn');
  btn.disabled = true; btn.textContent = 'Entrando...'; $('#lg-erro').textContent = '';
  try {
    await entrar($('#lg-usuario').value, $('#lg-senha').value);
    await iniciarApp();
  } catch (err) {
    $('#lg-erro').textContent = err.message || 'Não foi possível entrar';
  }
  btn.disabled = false; btn.textContent = 'Entrar';
});

async function iniciarApp() {
  await carregarDados();
  aoMudarRemoto = () => { preencherSelects(); render(); };
  document.body.dataset.papel = usuario.papel;
  document.querySelectorAll('[data-roles]').forEach(el => { el.hidden = !pode(el); });
  document.querySelectorAll('.u-nome').forEach(el => el.textContent = usuario.nome);
  document.querySelectorAll('.u-papel').forEach(el => el.textContent = usuario.papel === 'dono' ? 'Dono' : 'Gerente');
  $('#bk-texto').textContent = ONLINE
    ? 'Os dados ficam salvos online e aparecem para o dono e para o gerente. O backup é uma cópia extra.'
    : 'Modo de teste: os dados ficam salvos só neste aparelho. Faça backup de vez em quando.';
  $('#login').hidden = true;
  $('#app').hidden = false;
  qAtual = qDe(hoje());
  limparForm();
  limparAv();
  preencherSelects();
  ir(usuario.papel === 'dono' ? 'painel' : 'inicio');
}

document.addEventListener('DOMContentLoaded', async () => {
  $('#lg-modo').textContent = ONLINE ? '' : 'Modo de teste (dados salvos neste aparelho)';
  try {
    if (await carregarPerfil()) await iniciarApp();
    else $('#login').hidden = false;
  } catch (err) {
    console.error(err);
    $('#login').hidden = false;
    $('#lg-erro').textContent = 'Não foi possível carregar os dados. Verifique a internet.';
  }
  $('#splash').classList.add('hide');
  setTimeout(() => $('#splash').remove(), 600);
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
