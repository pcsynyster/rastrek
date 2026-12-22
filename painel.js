let periodoPainel = 'quinzena';
const graficos = {};

const COR = { y: '#FFC400', y2: 'rgba(255,196,0,.35)', w: '#E9E9E9', g: '#5c5c5c', o: '#FF8A00', linha: '#262626', txt: '#9a9a9a' };

function intervalo(per) {
  const h = hoje();
  if (per === 'hoje') return [h, h, 'hoje'];
  if (per === 'mes') {
    const [y, m] = h.split('-').map(Number);
    return [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(ultimoDia(y, m))}`, `em ${MESES[m - 1]}`];
  }
  const q = qDe(h);
  return [qIni(q), qFim(q), 'nesta quinzena'];
}

const noIntervalo = (d, ini, fim) => d >= ini && d <= fim;

function diasAtras(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function quandoTxt(iso) {
  const d = new Date(iso);
  const dia = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hora = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (dia === hoje()) return `Hoje, ${hora}`;
  if (dia === diasAtras(1)) return `Ontem, ${hora}`;
  return `${fmtCurta(dia)}, ${hora}`;
}

function curto(t, n = 20) { return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }

function grafico(id, cfg) {
  if (!window.Chart) return;
  graficos[id]?.destroy();
  graficos[id] = new Chart(document.getElementById(id), cfg);
}

function pendenciasGaragistas() {
  const q = qDe(hoje()), lista = [];
  for (let i = 1; i <= 12; i++) {
    const qq = qMover(q, -i);
    db.garagistas.forEach(g => {
      const s = situacao(g.id, qq);
      if (s.total > 0 && s.aberto > 0) lista.push({ g, q: qq, s });
    });
  }
  return lista;
}

let tentativasChart = 0;
function renderPainel() {
  if (!window.Chart) { if (tentativasChart++ < 20) setTimeout(renderPainel, 300); }
  else {
    Chart.defaults.color = COR.txt;
    Chart.defaults.font.family = "'Montserrat', system-ui, sans-serif";
    Chart.defaults.font.weight = 600;
    Chart.defaults.borderColor = COR.linha;
  }

  const hora = new Date().getHours();
  $('#p-saud').textContent = `${hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'}, ${usuario.nome}`;
  document.querySelectorAll('#p-periodo button').forEach(b => b.classList.toggle('on', b.dataset.per === periodoPainel));

  const [ini, fim, rotulo] = intervalo(periodoPainel);
  const lanc = db.lancamentos.filter(l => noIntervalo(l.data, ini, fim));
  const avs = db.avulsos.filter(a => noIntervalo(a.data, ini, fim));
  const totGar = lanc.reduce((s, l) => s + totalLanc(l), 0);
  const totAv = avs.reduce((s, a) => s + totalLanc(a), 0);
  const carrosN = lanc.length + avs.length;
  const recebidoGar = Object.values(db.pagamentos).filter(p => p.data && noIntervalo(p.data, ini, fim)).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const pend = pendenciasGaragistas();
  const aReceber = pend.reduce((s, p) => s + p.s.aberto, 0);
  const atrasado = pend.filter(p => p.s.status === 'atrasado').reduce((s, p) => s + p.s.aberto, 0);
  const abertosAv = avAbertos();
  const abertoAv = somaAv(abertosAv);

  const kpi = (t, v, sub, cls = '') => `<div class="kpi ${cls}"><span>${t}</span><strong>${v}</strong><small>${sub}</small></div>`;
  $('#p-kpis').innerHTML = [
    kpi('Faturamento', brl(totGar + totAv), `garagistas + dia a dia ${rotulo}`, 'destaque'),
    kpi('Garagistas', brl(totGar), `${lanc.length} serviço${lanc.length !== 1 ? 's' : ''} lançado${lanc.length !== 1 ? 's' : ''}`),
    kpi('Dia a dia', brl(totAv), `${carros(avs.length)}${somaAv(avs.filter(emAberto)) ? ` · ${brl(somaAv(avs.filter(emAberto)))} em aberto` : ''}`),
    kpi('Ticket médio', brl(carrosN ? (totGar + totAv) / carrosN : 0), `${carros(carrosN)} ${rotulo}`),
    kpi('Recebido de garagistas', brl(recebidoGar), `pagamentos ${rotulo}`),
    kpi('A receber', brl(aReceber + abertoAv), `garagistas ${brl(aReceber)} · dia a dia ${brl(abertoAv)}`),
    kpi('Atrasado', brl(atrasado), 'mais de 7 dias após fechar', atrasado > 0 ? 'alerta-kpi' : ''),
    kpi('Garagistas ativos', String(new Set(lanc.map(l => l.garagistaId)).size), `de ${db.garagistas.length} cadastrados`)
  ].join('');

  const dias = [], serieGar = [], serieAv = [];
  for (let i = 29; i >= 0; i--) {
    const d = diasAtras(i);
    dias.push(fmtCurta(d));
    serieGar.push(db.lancamentos.filter(l => l.data === d).reduce((s, l) => s + totalLanc(l), 0));
    serieAv.push(db.avulsos.filter(a => a.data === d).reduce((s, a) => s + totalLanc(a), 0));
  }
  const tick = v => 'R$ ' + Number(v).toLocaleString('pt-BR');
  const tooltipBrl = { callbacks: { label: c => `${c.dataset.label}: ${brl(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } };
  const legenda = { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12, padding: 14 } };

  grafico('ch-dias', {
    type: 'bar',
    data: { labels: dias, datasets: [
      { label: 'Garagistas', data: serieGar, backgroundColor: COR.y, borderRadius: 4, stack: 's' },
      { label: 'Dia a dia', data: serieAv, backgroundColor: COR.w, borderRadius: 4, stack: 's' }
    ] },
    options: { maintainAspectRatio: false, plugins: { legend: legenda, tooltip: tooltipBrl },
      scales: { x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
        y: { stacked: true, ticks: { callback: tick } } } }
  });

  const qs = [], lancadoQ = [], recebidoQ = [];
  for (let i = 5; i >= 0; i--) {
    const q = qMover(qDe(hoje()), -i);
    qs.push(`${q.h}ª ${MESES[q.m - 1].slice(0, 3)}`);
    let t = 0, p = 0;
    db.garagistas.forEach(g => { const s = situacao(g.id, q); t += s.total; p += Math.min(s.pago, s.total); });
    lancadoQ.push(t); recebidoQ.push(p);
  }
  grafico('ch-quinzenas', {
    type: 'bar',
    data: { labels: qs, datasets: [
      { label: 'Lançado', data: lancadoQ, backgroundColor: COR.y, borderRadius: 6 },
      { label: 'Recebido', data: recebidoQ, backgroundColor: COR.w, borderRadius: 6 }
    ] },
    options: { maintainAspectRatio: false, plugins: { legend: legenda, tooltip: tooltipBrl },
      scales: { x: { grid: { display: false } }, y: { ticks: { callback: tick } } } }
  });

  const formas = FORMAS.map(f => avs.filter(a => a.pagamento === f).reduce((s, a) => s + totalLanc(a), 0));
  grafico('ch-formas', {
    type: 'doughnut',
    data: { labels: FORMAS, datasets: [{ data: formas, backgroundColor: [COR.y, COR.w, COR.o, COR.g], borderColor: '#1a1a1a', borderWidth: 3 }] },
    options: { maintainAspectRatio: false, cutout: '62%',
      plugins: { legend: legenda, tooltip: { callbacks: { label: c => `${c.label}: ${brl(c.parsed)}` } } } }
  });

  const porGar = {};
  lanc.forEach(l => { porGar[l.garagistaId] = (porGar[l.garagistaId] || 0) + totalLanc(l); });
  const topGar = Object.entries(porGar).sort((a, b) => b[1] - a[1]).slice(0, 6);
  grafico('ch-garagistas', {
    type: 'bar',
    data: { labels: topGar.map(([id]) => curto(garNome(id))), datasets: [{ label: 'Lançado', data: topGar.map(x => x[1]), backgroundColor: COR.y, borderRadius: 6 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: tooltipBrl },
      scales: { x: { ticks: { callback: tick } }, y: { grid: { display: false } } } }
  });

  const porServ = {};
  [...lanc, ...avs].forEach(x => x.itens.forEach(i => { porServ[i.nome] = (porServ[i.nome] || 0) + 1; }));
  const topServ = Object.entries(porServ).sort((a, b) => b[1] - a[1]).slice(0, 6);
  grafico('ch-servicos', {
    type: 'bar',
    data: { labels: topServ.map(x => curto(x[0])), datasets: [{ label: 'Vezes', data: topServ.map(x => x[1]), backgroundColor: COR.w, borderRadius: 6 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { ticks: { precision: 0 } }, y: { grid: { display: false } } } }
  });

  $('#p-pendencias').innerHTML = (pend.length || abertosAv.length) ? pend
    .sort((a, b) => b.s.aberto - a.s.aberto).slice(0, 8)
    .map(p => `<div class="item">
      <div class="info"><div class="t">${esc(p.g.nome)}</div><div class="s">${qPeriodo(p.q)} · <span class="badge ${p.s.status}">${STATUS_TXT[p.s.status]}</span>${p.s.enviado ? ' · cobrança enviada' : ' · <span class="warn">cobrança não enviada</span>'}</div></div>
      <div class="v">${brl(p.s.aberto)}</div>
      <button class="btn sm dark" data-det="${p.g.id}|${qKey(p.q)}">Abrir</button>
    </div>`).join('') + abertosAv.slice(0, 8).map(itemAvAberto).join('') : '<div class="empty">Nenhuma cobrança em aberto.</div>';

  const log = [...db.log].sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 30);
  $('#p-ao-vivo').textContent = ONLINE ? 'Atualiza ao vivo' : '';
  $('#p-atividade').innerHTML = log.length ? log.map(l => `
    <div class="atv">
      <span class="atv-dot ${l.papel}"></span>
      <div class="info"><div class="t">${esc(l.acao)}</div><div class="s">${esc(l.detalhe || '')}</div></div>
      <div class="atv-quando"><span>${quandoTxt(l.quando)}</span><small>${esc(l.usuario)}</small></div>
    </div>`).join('') : '<div class="empty">Nenhuma atividade registrada ainda.</div>';
}

$('#p-periodo').addEventListener('click', e => {
  const b = e.target.closest('[data-per]'); if (!b) return;
  periodoPainel = b.dataset.per;
  renderPainel();
});
