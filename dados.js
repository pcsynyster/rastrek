const CFG = window.RASTREK_CONFIG || {};
const ONLINE = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);
const sb = ONLINE ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey) : null;

const KEY = 'rastrek_v1';
const KEY_SESSAO = 'rastrek_sessao_demo';

const DEMO_USUARIOS = {
  gerente: { senha: '2NWFRWFD', nome: 'Gerente', papel: 'gerente' },
  dono: { senha: 'R4vL6bVc', nome: 'Dono', papel: 'dono' }
};

const SERVICOS_PADRAO = [
  ['Preparação completa', 500],
  ['Lavagem simples', 90],
  ['Lavagem de chassi', 80],
  ['Lavagem de motor', 60],
  ['Higienização de banco de tecido', 200],
  ['Higienização de banco de couro', 150],
  ['Polimento + lavagem simples', 300]
];

const COL_LISTAS = ['servicos', 'garagistas', 'lancamentos', 'avulsos', 'log'];
const COL_MAPAS = ['pagamentos', 'envios'];

let db, usuario = null, snapshot = new Map(), aoMudarRemoto = () => {};

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function dbVazio() {
  return {
    servicos: SERVICOS_PADRAO.map(([nome, preco], i) => ({ id: 's' + (i + 1), nome, preco })),
    garagistas: [], lancamentos: [], avulsos: [], log: [],
    pagamentos: {}, envios: {},
    config: { gerente: '', pix: '', fav: '' }
  };
}

function normalizar(d) {
  d ||= dbVazio();
  COL_LISTAS.forEach(c => d[c] ||= []);
  COL_MAPAS.forEach(c => d[c] ||= {});
  d.config ||= {};
  return d;
}

function linhas(d) {
  const m = new Map();
  COL_LISTAS.forEach(c => d[c].forEach(it => m.set(`${c}|${it.id}`, JSON.stringify(it))));
  COL_MAPAS.forEach(c => Object.entries(d[c]).forEach(([k, v]) => m.set(`${c}|${k}`, JSON.stringify(v))));
  m.set('config|config', JSON.stringify(d.config));
  return m;
}

function montar(rows) {
  const d = { config: {} };
  COL_LISTAS.forEach(c => d[c] = []);
  COL_MAPAS.forEach(c => d[c] = {});
  rows.forEach(r => aplicarLinha(d, r.colecao, r.id, r.dados));
  return normalizar(d);
}

function aplicarLinha(d, col, id, dados) {
  if (col === 'config') { d.config = dados || {}; return; }
  if (COL_MAPAS.includes(col)) {
    if (dados == null) delete d[col][id]; else d[col][id] = dados;
    return;
  }
  if (!COL_LISTAS.includes(col)) return;
  const i = d[col].findIndex(x => x.id === id);
  if (dados == null) { if (i >= 0) d[col].splice(i, 1); }
  else if (i >= 0) d[col][i] = dados;
  else d[col].push(dados);
}

function cacheLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {}
}

async function carregarDados() {
  if (!ONLINE) {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    db = normalizar(d);
    snapshot = linhas(db);
    return;
  }
  const rows = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from('registros').select('colecao,id,dados').range(de, de + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  db = montar(rows);
  snapshot = linhas(db);
  cacheLocal();
  ouvirMudancas();
}

let filaEnvio = Promise.resolve();
function salvar() {
  cacheLocal();
  const atual = linhas(db);
  const upserts = [], deletes = [];
  atual.forEach((v, k) => { if (snapshot.get(k) !== v) upserts.push(k); });
  snapshot.forEach((_, k) => { if (!atual.has(k)) deletes.push(k); });
  snapshot = atual;
  if (!ONLINE || (!upserts.length && !deletes.length)) return;

  filaEnvio = filaEnvio.then(async () => {
    try {
      if (upserts.length) {
        const rows = upserts.map(k => {
          const [colecao, ...resto] = k.split('|');
          return { colecao, id: resto.join('|'), dados: JSON.parse(atual.get(k)) };
        });
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await sb.from('registros').upsert(rows.slice(i, i + 500));
          if (error) throw error;
        }
      }
      for (const k of deletes) {
        const [colecao, ...resto] = k.split('|');
        const { error } = await sb.from('registros').delete().eq('colecao', colecao).eq('id', resto.join('|'));
        if (error) throw error;
      }
    } catch (e) {
      console.error(e);
      toast('Sem conexão: alteração não foi salva no servidor');
    }
  });
}

function ouvirMudancas() {
  let timer;
  sb.channel('registros-rt')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'registros' }, p => {
      const r = p.eventType === 'DELETE' ? p.old : p.new;
      if (!r || !r.colecao) return;
      const dados = p.eventType === 'DELETE' ? null : r.dados;
      const k = `${r.colecao}|${r.id}`;
      const novo = dados == null ? undefined : JSON.stringify(dados);
      if (snapshot.get(k) === novo) return;
      aplicarLinha(db, r.colecao, r.id, dados);
      if (novo === undefined) snapshot.delete(k); else snapshot.set(k, novo);
      cacheLocal();
      clearTimeout(timer);
      timer = setTimeout(() => aoMudarRemoto(), 250);
    })
    .subscribe();
}

function registrar(acao, detalhe = '') {
  if (!usuario) return;
  db.log.push({ id: uid(), quando: new Date().toISOString(), usuario: usuario.nome, papel: usuario.papel, acao, detalhe });
  if (db.log.length > 600) {
    db.log.sort((a, b) => a.quando.localeCompare(b.quando));
    db.log = db.log.slice(-500);
  }
}

async function entrar(nomeUsuario, senha) {
  const u = nomeUsuario.trim().toLowerCase();
  if (!ONLINE) {
    const d = DEMO_USUARIOS[u];
    if (!d || d.senha !== senha) throw new Error('Usuário ou senha incorretos');
    usuario = { nome: d.nome, papel: d.papel, login: u };
    localStorage.setItem(KEY_SESSAO, JSON.stringify(usuario));
    return usuario;
  }
  const email = u.includes('@') ? u : `${u}@${CFG.dominioLogin}`;
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error('Usuário ou senha incorretos');
  return carregarPerfil();
}

async function carregarPerfil() {
  if (!ONLINE) {
    try { usuario = JSON.parse(localStorage.getItem(KEY_SESSAO)); } catch (e) { usuario = null; }
    return usuario;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return (usuario = null);
  const { data, error } = await sb.from('perfis').select('nome,papel').eq('user_id', session.user.id).single();
  if (error || !data) { await sb.auth.signOut(); return (usuario = null); }
  usuario = { nome: data.nome, papel: data.papel, login: session.user.email.split('@')[0] };
  return usuario;
}

async function sair() {
  if (ONLINE) await sb.auth.signOut();
  localStorage.removeItem(KEY_SESSAO);
  location.reload();
}
