/* Página inicial do Black Hole Clube (minimalista).
   Sem nada configurado, só mostra os dois botões (e o resumo da ficha salva neste navegador).
   Com o link da Artemis (/mesa), mostra também o nome da campanha, a próxima sessão e quem está na mesa. */
import { abrirSessao, firebaseConfigurado, servidorSalvo, esquecerMesa } from './bhc-firebase.js';

const $ = (id) => document.getElementById(id);
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ligarMenu() {
  const g = $('gaveta'), f = $('gavetaFundo');
  const abrir = (v) => { g.hidden = !v; f.hidden = !v; };
  $('btnMenu').addEventListener('click', () => abrir(g.hidden));
  f.addEventListener('click', () => abrir(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrir(false); });
}

function mostrarFicha() {
  const r = ler('bhcResumo_v1');
  if (!r || !r.nome) return;
  $('ola').textContent = 'Olá, ' + r.nome.split(' ')[0];
  const v = r.vida;
  $('fichaInfo').hidden = false;
  $('fichaInfo').innerHTML = `<b>${esc(r.nome)}</b>${v ? ` · Vida ${v.cur || 0}/${v.max || 0}` : ''}`;
}

function mostrarLivro() {
  const url = (window.SITE_CONFIG || {}).livroDeRegras;
  if (!url) return;
  const a = $('atLivro');
  a.hidden = false; a.href = url; a.target = '_blank'; a.rel = 'noopener';
}

function status(tipo, txt) {
  $('status').className = 'bhc-status' + (tipo ? ' ' + tipo : '');
  $('statusTxt').textContent = txt;
}

async function ligarOnline() {
  const sessao = await abrirSessao();
  if (!sessao) {
    if (servidorSalvo() && firebaseConfigurado()) status('', 'Modo local');
    return;
  }
  if (sessao.erro) { status('erro', sessao.erro); return; }

  const { fb, db, s } = sessao;
  const nome = sessao.nome || (ler('bhcResumo_v1') || {}).nome || '';
  $('btnSair').hidden = false;
  $('btnSair').addEventListener('click', async () => {
    try { await fb.signOut(sessao.auth); } catch (e) { /* tanto faz */ }
    esquecerMesa(); try { localStorage.removeItem('artemis_vinculo'); } catch (e) { /* tanto faz */ }
    location.reload();
  });
  status('ok', sessao.mestre ? 'Conectado como mestre' : sessao.convidado ? 'Conectado como convidado' : 'Conectado à Artemis');
  if (nome) $('ola').textContent = 'Olá, ' + nome.split(' ')[0];

  if (sessao.convite) { status('', 'Convite pendente'); $('mesaInfo').textContent = 'Você tem um convite: toque em Entrar na mesa e digite o seu nome.'; return; }
  if (!sessao.mesa) { $('mesaInfo').textContent = 'Para entrar na mesa, use o comando /mesa no Discord e abra o link.'; return; }
  if (sessao.mestre) $('atFichas').hidden = false;

  const base = ['servidores', s];
  const erro = (e) => console.warn('Início: sem acesso a parte dos dados', e);
  let cena = '', gente = 0;
  const textoMesa = () => {
    const el = $('mesaInfo');
    el.classList.toggle('vivo', gente > 0);
    const partes = [];
    if (cena) partes.push(`Cena: <b>${esc(cena)}</b>`);
    if (gente > 0) partes.push(`${gente} na mesa agora`);
    el.innerHTML = partes.join(' · ');
  };

  fb.onSnapshot(fb.doc(db, ...base, 'mesa', 'estado'), (d) => {
    const e = d.exists() ? d.data() : {};
    if (e.campanha) $('campanha').textContent = e.campanha;
    if (e.proxima) { $('sessaoLinha').hidden = false; $('proxima').textContent = e.proxima; }
    cena = e.cenaNome || ''; textoMesa();
  }, erro);

  fb.onSnapshot(fb.collection(db, ...base, 'mesa_presenca'), (snap) => {
    const agora = Date.now();
    gente = 0;
    snap.forEach((d) => { const p = d.data(); if (agora - (p.visto || 0) < 90000) gente++; });
    textoMesa();
  }, erro);
}

ligarMenu();
mostrarFicha();
mostrarLivro();
if (servidorSalvo()) status('', 'Conectando...');
ligarOnline().catch((e) => { console.error(e); status('erro', 'Não consegui conectar. Recarregue a página.'); });
