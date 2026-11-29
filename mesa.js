/* ==========================================================================
   MESA — a tela (mini-Miro para mestrar)
   --------------------------------------------------------------------------
   - Mapa por link, bonecos ligados às fichas, notas, desenho e cenas.
   - O mestre vê tudo; jogadores só veem a cena ativa e o que não está oculto.
   - Jogador só mexe no próprio boneco (e nas próprias notas e traços).
   - Sem o link da Artemis (/mesa) abre em modo de teste, só neste navegador.
   Os dados ficam em mesa-dados.js (Firestore ou localStorage).
   ========================================================================== */
import { abrirSessao, firebaseConfigurado, servidorSalvo, esquecerMesa, nomeConvidadoSalvo } from './bhc-firebase.js';
import { criarLocal, criarFirebase, LIMITE_MIDIA } from './mesa-dados.js';

const $ = (id) => document.getElementById(id);
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };

const CORES_BONECO = ['#CC0000', '#F3E6D4', '#D9DEEB', '#A24BD6', '#CC7A00', '#6AA8FF', '#7FD6A8', '#ff9fb0'];
const CORES_DESENHO = ['#FF3131', '#F3E6D4', '#ffffff', '#4da3ff', '#7FD6A8', '#CC7A00', '#b36bff'];
const CORES_NOTA = ['#F3E6D4', '#F2D66B', '#D9DEEB', '#ff9fb0', '#7FD6A8'];
const TAMANHOS = { P: 0.75, M: 1, G: 1.8 }; // multiplicadores; o tamanho real depende do mapa (ver tamanhoPx)
const MUNDO_PADRAO = { w: 1600, h: 1000 };
const EXT_VIDEO = /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i;
const tipoPorUrl = (u) => (EXT_VIDEO.test(String(u || '')) ? 'video' : 'img');
const FERR_NOMES = { sel: 'Selecionar e mover', mov: 'Mover a tela', tok: 'Boneco', note: 'Nota', draw: 'Desenhar', img: 'Imagem, GIF ou vídeo', nev: 'Névoa', meu: 'Meu token' };

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sigla = (nome) => {
  const p = String(nome || '?').trim().split(/\s+/).filter(Boolean);
  if (p.length > 1) return (p[0][0] + p[1][0]).toUpperCase();
  return (p[0] || '?').slice(0, 2).toUpperCase();
};
const CORES_PESSOA = ['#F3E6D4', '#D9DEEB', '#A24BD6', '#6AA8FF', '#E8A25A', '#7FD6A8', '#ff9fb0'];
const corDe = (txt) => { let h = 0; for (const c of String(txt)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return CORES_PESSOA[h % CORES_PESSOA.length]; };
const urlSegura = (u) => {
  const t = String(u || '').trim();
  return /^(https?:\/\/|data:image\/)/i.test(t) ? t : '';
};
const cssUrl = (u) => `url('${String(u).replace(/['"\\\n\r()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))}')`;
const textoSobre = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#000';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255));
  return lum > 140 ? '#000' : '#fff';
};

/* ==========================================================================
   ESTADO
   ========================================================================== */
const S = {
  db: null, uid: 'local', mestre: true, mesaOk: true, sessao: null,
  nome: 'Você',
  estado: {}, cenas: [], cenaVistaId: null,
  itens: new Map(),
  itensDe: null, desligaItens: null,
  convite: null, membros: [],
  presenca: [], fichas: [], desligaFichas: null, desligaFichasProprias: new Map(),
  fichasProprias: new Map(),
  sel: null, tool: 'sel', aba: 'cenas', ver: 'mestre',
  vp: { x: 0, y: 0, z: 1 },
  mapa: { chave: '', w: MUNDO_PADRAO.w, h: MUNDO_PADRAO.h, ok: false, nat: null },
  nevoa: { modo: 'rev-ret', larg: 90 },
  desenho: { cor: CORES_DESENHO[0], larg: 4 },
  painelAberto: false,
  editandoNota: null,
  ultimaCena: null,
};
const els = new Map();       // id do item -> elemento
let ptrs = new Map();        // ponteiros ativos (toque/mouse)
let gesto = null;            // o que está acontecendo agora (arrastar, desenhar, mover a tela, pinça)
const escritas = new Map();  // limitador de gravações durante o arrastar
let tokenMapa = 0;           // evita que um mapa antigo termine de carregar por cima do novo

const ativa = () => S.cenas.find((c) => c.ativa) || (S.estado.cenaAtiva ? S.cenas.find((c) => c.id === S.estado.cenaAtiva) : null) || null;
const mestreVendo = () => S.mestre && S.ver === 'mestre';
function cenaMostrada() {
  if (mestreVendo()) return S.cenas.find((c) => c.id === S.cenaVistaId) || ativa() || S.cenas[0] || null;
  return ativa();
}
const itensVisiveis = () => [...S.itens.values()].filter((i) => mestreVendo() || !i.oculto);
// travado: o mestre prende o item no lugar (vale para ele também, até destravar)
const podeMover = (i) => i && !i.travado && (S.mestre || (i.dono === S.uid && (i.tipo === 'boneco' || i.tipo === 'nota')));
const podeApagar = (i) => i && (S.mestre || (i.dono === S.uid && (i.tipo === 'nota' || i.tipo === 'traco')));
const podeVida = (i) => i && i.tipo === 'boneco' && (S.mestre || i.dono === S.uid);
const itemSel = () => (S.sel ? S.itens.get(S.sel) : null);
function tamanhoPx(k) {
  const mult = TAMANHOS[k] || 1;
  const g = grade();
  if (g) return Math.round(g * 0.9 * mult);
  return Math.round(clamp(S.mapa.w / 28, 36, 220) * mult);
}
const grade = () => { const c = cenaMostrada(); return c && c.grade ? Math.max(10, Number(c.gradeTam) || 50) : 0; };

/* ==========================================================================
   AGENDAMENTO DE DESENHO NA TELA
   ========================================================================== */
const pendente = new Set();
function agendar(nome) {
  if (pendente.has(nome)) return;
  pendente.add(nome);
  requestAnimationFrame(() => {
    pendente.delete(nome);
    if (nome === 'itens') renderItens();
    else if (nome === 'painel') renderPainel();
    else if (nome === 'cabeca') renderCabecalho();
    else if (nome === 'cena') renderCena();
  });
}

/* ==========================================================================
   VISÃO (mover e dar zoom)
   ========================================================================== */
function aplicarVp() {
  $('mundo').style.transform = `translate(${S.vp.x}px, ${S.vp.y}px) scale(${S.vp.z})`;
  $('zTxt').textContent = Math.round(S.vp.z * 100) + '%';
}
function paraMundo(cx, cy) {
  const r = $('tela').getBoundingClientRect();
  return { x: (cx - r.left - S.vp.x) / S.vp.z, y: (cy - r.top - S.vp.y) / S.vp.z };
}
function centroDaTela() {
  const r = $('tela').getBoundingClientRect();
  return paraMundo(r.left + r.width / 2, r.top + r.height / 2);
}
function zoomEm(cx, cy, novoZ) {
  const r = $('tela').getBoundingClientRect();
  const z = clamp(novoZ, 0.05, 6);
  const px = cx - r.left, py = cy - r.top;
  S.vp.x = px - ((px - S.vp.x) / S.vp.z) * z;
  S.vp.y = py - ((py - S.vp.y) / S.vp.z) * z;
  S.vp.z = z;
  aplicarVp();
}
function ajustar() {
  const r = $('tela').getBoundingClientRect();
  const w = S.mapa.w, h = S.mapa.h;
  const z = clamp(Math.min((r.width - 40) / w, (r.height - 40) / h), 0.05, 1.5);
  S.vp.z = z;
  S.vp.x = (r.width - w * z) / 2;
  S.vp.y = (r.height - h * z) / 2;
  aplicarVp();
}
function centralizarEm(x, y) {
  const r = $('tela').getBoundingClientRect();
  S.vp.x = r.width / 2 - x * S.vp.z;
  S.vp.y = r.height / 2 - y * S.vp.z;
  aplicarVp();
}

/* ==========================================================================
   CENA (mapa e grade)
   ========================================================================== */
/* ---- mídia: link ou arquivo enviado ---- */
async function resolverMidia(ref) {
  if (ref.midia) {
    const url = await S.db.midia.obter(ref.midia);
    return url ? { url, tipo: ref.tipo || 'img' } : null;
  }
  const url = urlSegura(ref.src);
  return url ? { url, tipo: ref.tipo || tipoPorUrl(url) } : null;
}

function mapaPronto(el, c) {
  const nat = el.tagName === 'VIDEO' ? { w: el.videoWidth, h: el.videoHeight } : { w: el.naturalWidth, h: el.naturalHeight };
  if (!nat.w || !nat.h) return;
  S.mapa.nat = nat; S.mapa.ok = true;
  aplicarEscalaMapa(c);
  if (S.ajustarAoCarregar) { S.ajustarAoCarregar = false; ajustar(); }
  avisos(''); renderNevoa();
}

function aplicarEscalaMapa(c) {
  const el = $('mapaImg').hidden ? $('mapaVideo') : $('mapaImg');
  const nat = S.mapa.nat;
  if (!nat) return;
  const escala = c ? clamp(Number(c.escala) || 100, 10, 800) : 100;
  S.mapa.w = nat.w * escala / 100; S.mapa.h = nat.h * escala / 100;
  el.style.width = S.mapa.w + 'px'; el.style.height = S.mapa.h + 'px';
  renderGrade();
}

function renderCena() {
  const c = cenaMostrada();
  const key = c ? c.id : null;
  const chave = c ? [c.mapa || '', c.mapaMidia || '', c.mapaTipo || ''].join('|') : '';
  const img = $('mapaImg'), vid = $('mapaVideo');
  const trocouCena = key !== S.ultimaCena;

  if (chave !== S.mapa.chave || trocouCena) {
    S.mapa = { chave, w: MUNDO_PADRAO.w, h: MUNDO_PADRAO.h, ok: false, nat: null };
    img.hidden = true; vid.hidden = true;
    try { vid.pause(); } catch (e) { /* tanto faz */ }
    erroMapa = '';
    if (trocouCena) S.ultimaCena = key;
    const meu = ++tokenMapa;
    if (c && (c.mapa || c.mapaMidia)) {
      S.ajustarAoCarregar = trocouCena || S.ajustarAoCarregar;
      resolverMidia({ src: c.mapa, midia: c.mapaMidia, tipo: c.mapaTipo }).then((m) => {
        if (meu !== tokenMapa) return;
        if (!m) { avisos(c.mapaMidia ? 'Este mapa foi enviado de outro aparelho e já não está disponível. Envie de novo ou use um link.' : 'Não consegui abrir o mapa. Confira o link (precisa ser o endereço direto da imagem, GIF ou vídeo).'); return; }
        if (m.tipo === 'video') {
          vid.hidden = false; img.hidden = true;
          vid.onloadedmetadata = () => mapaPronto(vid, cenaMostrada());
          vid.onerror = () => avisos('Não consegui abrir o vídeo do mapa. Confira o link ou o formato (use mp4 ou webm).');
          vid.muted = true; vid.loop = true; vid.src = m.url;
          const jogar = vid.play(); if (jogar && jogar.catch) jogar.catch(() => { /* o navegador pode pedir um toque para começar */ });
        } else {
          img.hidden = false; vid.hidden = true;
          img.onload = () => mapaPronto(img, cenaMostrada());
          img.onerror = () => { img.hidden = true; avisos('Não consegui abrir a imagem do mapa. Confira o link (precisa ser o endereço direto da imagem).'); };
          img.src = m.url;
        }
      });
    } else if (trocouCena) { ajustar(); }
  } else if (S.mapa.nat) {
    aplicarEscalaMapa(c);
  }
  renderGrade();
  renderNevoa();
  avisos();
}

function renderGrade() {
  const g = grade();
  const el = $('grade');
  if (!g) { el.hidden = true; return; }
  // a grade se estende pela mesa toda (a mesa é "infinita"), alinhada ao canto do mapa
  const N = 30000;
  el.hidden = false;
  el.style.left = -N + 'px'; el.style.top = -N + 'px'; el.style.width = (N * 2) + 'px'; el.style.height = (N * 2) + 'px';
  el.style.backgroundImage = 'linear-gradient(rgba(255,255,255,.16) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.16) 1px, transparent 1px)';
  el.style.backgroundSize = `${g}px ${g}px`;
  el.style.backgroundPosition = `${N % g}px ${N % g}px`;
}

/* ---- névoa: cobre o mapa; o mestre revela e cobre áreas ---- */
const mascaraNevoa = document.createElement('canvas');
let nevoaAss = '';
function renderNevoa() {
  const cv = $('nevoa');
  const c = cenaMostrada();
  const ligada = !!(c && c.nevoa && S.mesaOk);
  cv.hidden = !ligada;
  if (!ligada) { nevoaAss = ''; aplicarNevoaNosItens(false); return; }

  const w = S.mapa.w, h = S.mapa.h;
  const formas = [...S.itens.values()].filter((i) => i.tipo === 'nevoa').sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const ass = [c.id, w, h, mestreVendo() ? 'm' : 'j', formas.map((f) => f.id + ':' + (f.atualizado || f.ordem || 0)).join(',')].join('|');
  if (ass !== nevoaAss) {
    nevoaAss = ass;
    const k = Math.min(1, 2048 / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    cv.width = cw; cv.height = ch;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    mascaraNevoa.width = cw; mascaraNevoa.height = ch;
    S.nevoaK = k;
    const m = mascaraNevoa.getContext('2d', { willReadFrequently: true });
    m.fillStyle = m.strokeStyle = '#000';
    m.fillRect(0, 0, cw, ch);
    m.lineCap = m.lineJoin = 'round';
    formas.forEach((f) => {
      m.globalCompositeOperation = f.modo === 'rev' ? 'destination-out' : 'source-over';
      if (f.forma === 'ret') {
        m.fillRect(f.x * k, f.y * k, f.w * k, f.h * k);
      } else if (f.forma === 'tra' && f.pontos && f.pontos.length >= 2) {
        const p = f.pontos;
        m.lineWidth = Math.max(1, (f.larg || 60) * k);
        m.beginPath(); m.moveTo(p[0] * k, p[1] * k);
        if (p.length === 2) m.lineTo(p[0] * k + 0.01, p[1] * k);
        for (let i = 2; i < p.length; i += 2) m.lineTo(p[i] * k, p[i + 1] * k);
        m.stroke();
      }
    });
    m.globalCompositeOperation = 'source-over';
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    ctx.globalAlpha = mestreVendo() ? 0.6 : 1; // o mestre enxerga através da névoa
    ctx.drawImage(mascaraNevoa, 0, 0);
    ctx.globalAlpha = 1;
  }
  aplicarNevoaNosItens(true);
}

/* coberto pela névoa? (ponto em coordenadas da mesa) */
function nevoaCobre(x, y) {
  if (x < 0 || y < 0 || x > S.mapa.w || y > S.mapa.h) return false; // fora do mapa não tem névoa
  const k = S.nevoaK || 1;
  try { return mascaraNevoa.getContext('2d', { willReadFrequently: true }).getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data[3] > 128; } catch (e) { return false; }
}

/* jogadores não veem NPCs, notas e mídia que estão sob a névoa (o mestre vê tudo, mais fraco) */
function aplicarNevoaNosItens(ligada) {
  els.forEach((el, id) => {
    const it = S.itens.get(id);
    let esconder = false;
    if (ligada && it && !(it.tipo === 'midia' && it.fundo) && !mestreVendo() && !(it.tipo === 'boneco' && (it.kind === 'pc' || it.dono === S.uid)) && !(it.dono === S.uid && it.tipo !== 'midia')) {
      const cx = it.tipo === 'boneco' ? it.x : (Number(it.x) || 0) + (Number(it.w) || 180) / 2;
      const cy = it.tipo === 'boneco' ? it.y : (Number(it.y) || 0) + (it.tipo === 'midia' ? (Number(it.h) || 0) / 2 : 20);
      esconder = nevoaCobre(cx, cy);
    }
    el.classList.toggle('nevoado', esconder);
  });
}

let erroMapa = '';
function avisos(erro) {
  if (erro !== undefined) erroMapa = erro;
  const topo = $('avisoTopo'), centro = $('avisoCentro');
  const c = cenaMostrada();
  topo.hidden = true; centro.hidden = true;

  if (!S.mesaOk) {
    centro.hidden = false;
    centro.innerHTML = '<div><strong>Você ainda não entrou na mesa</strong>No Discord, use o comando <b>/mesa</b> e abra o link que a Artemis mandar.<br><a class="bhc-btn" href="./">Voltar ao início</a></div>';
    return;
  }
  if (!c) {
    centro.hidden = false;
    centro.innerHTML = S.mestre
      ? '<div><strong>Nenhuma cena ainda</strong>Crie a primeira cena colando o link de um mapa.<br><button class="bhc-btn verm" type="button" id="avisoNova">Nova cena</button></div>'
      : '<div><strong>Aguardando o mestre</strong>O mestre ainda não mostrou nenhuma cena.</div>';
    const b = $('avisoNova'); if (b) b.onclick = () => dialogoCena(null);
    return;
  }
  if (S.mestre && S.ver === 'jogador') {
    topo.hidden = false; topo.textContent = 'Visão dos jogadores: é assim que eles veem a mesa';
  } else if (S.mestre && !c.ativa) {
    topo.hidden = false;
    topo.innerHTML = '<span>Preparando esta cena: os jogadores ainda não a veem</span><button type="button" id="avisoMostrar">Mostrar para todos</button>';
    $('avisoMostrar').onclick = () => ativarCena(c.id);
  } else if (erroMapa) {
    topo.hidden = false; topo.textContent = erroMapa;
  }
}

/* ==========================================================================
   ITENS NO MAPA (bonecos, notas, traços)
   ========================================================================== */
function criarElBoneco(id) {
  const d = document.createElement('div');
  d.className = 'bn'; d.dataset.id = id;
  d.innerHTML = '<div class="cc"></div><div class="hp"><i></i></div><div class="nm"></div>';
  return d;
}
function criarElNota(id) {
  const d = document.createElement('div');
  d.className = 'nt'; d.dataset.id = id;
  return d;
}

function marcaCadeado(el, travado) {
  let c = el.querySelector(':scope > .cad');
  if (el.classList.contains('md') && !S.mestre) travado = false; // jogador não precisa ver o cadeado da mídia
  if (travado && !c) {
    c = document.createElement('i'); c.className = 'cad';
    c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
    el.appendChild(c);
  } else if (!travado && c) c.remove();
}

function atualizarBoneco(el, it) {
  const t = Number(it.tamanho) || tamanhoPx('M');
  const cc = el.firstChild, hp = el.children[1], nm = el.children[2];
  el.style.left = (Number(it.x) || 0) + 'px'; el.style.top = (Number(it.y) || 0) + 'px';
  cc.style.width = cc.style.height = t + 'px';
  cc.style.fontSize = Math.max(11, Math.round(t / 3.4)) + 'px';
  const img = urlSegura(it.imagem);
  cc.style.backgroundColor = it.cor || '#CC0000';
  cc.style.backgroundImage = img ? cssUrl(img) : 'none';
  cc.style.color = it.corTexto || textoSobre(it.cor);
  cc.textContent = img ? '' : (it.sigla || sigla(it.nome));
  const v = it.vida;
  hp.style.display = v && v.max ? '' : 'none';
  hp.style.width = t + 'px';
  if (v && v.max) hp.firstChild.style.width = clamp(Math.round((v.atual / v.max) * 100), 0, 100) + '%';
  nm.textContent = it.nome || '';
  el.classList.toggle('sel', S.sel === it.id);
  el.classList.toggle('oculto', !!it.oculto);
  el.classList.toggle('bloq', !podeMover(it));
  marcaCadeado(el, it.travado);
}

function atualizarNota(el, it) {
  el.style.left = (Number(it.x) || 0) + 'px'; el.style.top = (Number(it.y) || 0) + 'px';
  el.style.width = (Number(it.w) || 180) + 'px';
  el.style.background = it.cor || CORES_NOTA[0];
  el.classList.toggle('sel', S.sel === it.id);
  el.classList.toggle('oculto', !!it.oculto);
  el.classList.toggle('bloq', !podeMover(it));
  if (S.editandoNota === it.id) return; // não atropela o texto que está sendo digitado
  el.innerHTML = (it.oculto ? '<span class="quem">Só o mestre vê</span>' : '') + esc(it.texto || '');
  if (!it.texto) el.innerHTML += '<span style="opacity:.45">(nota vazia: clique duas vezes para escrever)</span>';
  marcaCadeado(el, it.travado);
}

/* ---- itens de mídia (imagem, GIF, vídeo em loop) ---- */
function criarElMidia(id) {
  const d = document.createElement('div');
  d.className = 'md'; d.dataset.id = id;
  d.innerHTML = '<div class="cont"></div>';
  return d;
}

function atualizarMidia(el, it) {
  const alvo = it.fundo ? $('camadaMidia') : $('camada');
  if (el.parentNode !== alvo) alvo.appendChild(el);
  el.style.left = (Number(it.x) || 0) + 'px'; el.style.top = (Number(it.y) || 0) + 'px';
  el.style.width = (Number(it.w) || 300) + 'px'; el.style.height = (Number(it.h) || 200) + 'px';
  el.classList.toggle('sel', S.sel === it.id);
  el.classList.toggle('oculto', !!it.oculto);
  el.classList.toggle('bloq', !podeMover(it));
  el.classList.toggle('trav', !!it.travado);
  const chave = [it.midia || '', it.src || '', it.mkind || ''].join('|');
  const cont = el.firstChild;
  if (el.dataset.chave !== chave) {
    el.dataset.chave = chave;
    cont.innerHTML = '<div class="carregando">Carregando...</div>';
    resolverMidia({ src: it.src, midia: it.midia, tipo: it.mkind }).then((m) => {
      if (el.dataset.chave !== chave) return;
      if (!m) { cont.innerHTML = '<div class="carregando">Mídia indisponível (foi enviada de outro aparelho e já expirou, ou o link não abriu)</div>'; return; }
      cont.innerHTML = '';
      let e;
      if (m.tipo === 'video') {
        e = document.createElement('video');
        e.muted = true; e.loop = true; e.autoplay = true; e.playsInline = true; e.setAttribute('playsinline', '');
        e.src = m.url;
        const j = e.play(); if (j && j.catch) j.catch(() => { /* toque na tela libera */ });
      } else { e = document.createElement('img'); e.alt = ''; e.draggable = false; e.src = m.url; }
      cont.appendChild(e);
    });
  }
  const alca = el.querySelector(':scope > .rs');
  const querAlca = S.sel === it.id && podeMover(it);
  if (querAlca && !alca) { const a = document.createElement('i'); a.className = 'rs'; a.setAttribute('aria-label', 'Redimensionar'); el.appendChild(a); }
  else if (!querAlca && alca) alca.remove();
  marcaCadeado(el, it.travado);
}

function renderItens() {
  const vis = itensVisiveis();
  const vistos = new Set();
  const tracos = [];

  vis.forEach((it) => {
    if (it.tipo === 'nevoa') return; // a névoa é desenhada no canvas, não vira elemento
    if (it.tipo === 'traco') { tracos.push(it); return; }
    vistos.add(it.id);
    let el = els.get(it.id);
    if (!el || el.dataset.tipo !== it.tipo) {
      if (el) el.remove();
      el = it.tipo === 'boneco' ? criarElBoneco(it.id) : it.tipo === 'midia' ? criarElMidia(it.id) : criarElNota(it.id);
      el.dataset.tipo = it.tipo;
      $('camada').appendChild(el);
      els.set(it.id, el);
    }
    // enquanto arrasta ou redimensiona, vale o que está sob o dedo/mouse, não o que veio do banco
    let o = it;
    if (gesto && gesto.tipo === 'item' && gesto.id === it.id) o = { ...it, x: gesto.x, y: gesto.y };
    else if (gesto && gesto.tipo === 'resize' && gesto.id === it.id) o = { ...it, w: gesto.w, h: gesto.h };
    if (it.tipo === 'boneco') atualizarBoneco(el, o);
    else if (it.tipo === 'midia') atualizarMidia(el, o);
    else atualizarNota(el, o);
  });
  [...els.keys()].forEach((id) => { if (!vistos.has(id)) { els.get(id).remove(); els.delete(id); } });

  // traços
  const svg = $('tracos');
  let html = '';
  tracos.forEach((t) => {
    const p = t.pontos || [];
    if (p.length < 2) return;
    let d = `M${p[0]} ${p[1]}`;
    if (p.length === 2) d += ` L${p[0] + 0.01} ${p[1]}`;
    for (let i = 2; i < p.length; i += 2) d += ` L${p[i]} ${p[i + 1]}`;
    const sel = S.sel === t.id ? ' sel' : '';
    html += `<path class="vis${sel}" d="${d}" stroke="${esc(t.cor || '#FF3131')}" stroke-width="${Number(t.larg) || 4}" opacity="${t.oculto ? .55 : 1}"${t.oculto ? ' stroke-dasharray="8 6"' : ''}/>`;
    html += `<path class="hit" data-id="${esc(t.id)}" d="${d}" stroke-width="${Math.max(16, (Number(t.larg) || 4) + 10)}"/>`;
  });
  svg.innerHTML = html + '<g id="tracoVivo"></g>';
  renderNevoa();
}

/* ==========================================================================
   GESTOS (mouse, toque, caneta)
   ========================================================================== */
const tela = () => $('tela');
const noControle = (alvo) => alvo.closest('.zoom, .opcoes-desenho, .opcoes-nevoa, .aviso-topo, .aviso-centro, .cartao-sel, .chip-ferr, textarea');

function iniciarPinca() {
  const pts = [...ptrs.values()];
  const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
  gesto = { tipo: 'pinca', dist: Math.hypot(dx, dy), z: S.vp.z };
}

function aoApertar(e) {
  if (noControle(e.target)) return;
  if (S.mesaOk === false) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  tela().setPointerCapture(e.pointerId);
  if (ptrs.size === 2) { finalizarGesto(true); iniciarPinca(); return; }
  if (ptrs.size > 2) return;

  const alvoId = e.target.closest('[data-id]') ? e.target.closest('[data-id]').dataset.id : null;
  const it = alvoId ? S.itens.get(alvoId) : null;
  const ferr = e.button === 1 ? 'mov' : S.tool;
  const m = paraMundo(e.clientX, e.clientY);

  if (ferr === 'draw') {
    gesto = { tipo: 'traco', pontos: [round1(m.x), round1(m.y)], ultimo: m };
    desenharVivo();
    return;
  }
  if (ferr === 'nev' && S.mestre) {
    const forma = S.nevoa.modo.endsWith('ret') ? 'ret' : 'tra';
    gesto = { tipo: 'nev', forma, modo: S.nevoa.modo.startsWith('rev') ? 'rev' : 'cob', x0: m.x, y0: m.y, x1: m.x, y1: m.y, pontos: [round1(m.x), round1(m.y)], ultimo: m, larg: S.nevoa.larg };
    desenharPreviaNevoa();
    return;
  }
  if (it && it.tipo === 'midia' && e.target.classList && e.target.classList.contains('rs') && podeMover(it)) {
    gesto = { tipo: 'resize', id: it.id, mx0: m.x, w0: Number(it.w) || 300, ar: (Number(it.w) || 300) / (Number(it.h) || 200), w: Number(it.w) || 300, h: Number(it.h) || 200 };
    return;
  }
  if (ferr === 'note' && !it) {
    criarNotaEm(m.x, m.y);
    return;
  }
  if (ferr === 'mov') {
    gesto = { tipo: 'pan', x0: e.clientX, y0: e.clientY, vx: S.vp.x, vy: S.vp.y };
    tela().classList.add('arrastando');
    return;
  }
  // selecionar / mover
  if (it) {
    selecionar(it.id);
    if (podeMover(it) && it.tipo !== 'traco') {
      gesto = { tipo: 'item', id: it.id, dx: m.x - (Number(it.x) || 0), dy: m.y - (Number(it.y) || 0), x: Number(it.x) || 0, y: Number(it.y) || 0, moveu: false, cx: e.clientX, cy: e.clientY };
    }
    return;
  }
  selecionar(null);
  gesto = { tipo: 'pan', x0: e.clientX, y0: e.clientY, vx: S.vp.x, vy: S.vp.y };
  tela().classList.add('arrastando');
}

function aoMover(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesto) return;

  if (gesto.tipo === 'pinca' && ptrs.size >= 2) {
    const pts = [...ptrs.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    zoomEm((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2, gesto.z * (dist / Math.max(1, gesto.dist)));
    return;
  }
  if (gesto.tipo === 'pan') {
    S.vp.x = gesto.vx + (e.clientX - gesto.x0);
    S.vp.y = gesto.vy + (e.clientY - gesto.y0);
    aplicarVp();
  } else if (gesto.tipo === 'item') {
    if (!gesto.moveu && Math.hypot(e.clientX - gesto.cx, e.clientY - gesto.cy) < 4) return;
    gesto.moveu = true;
    const m = paraMundo(e.clientX, e.clientY);
    gesto.x = round1(m.x - gesto.dx); gesto.y = round1(m.y - gesto.dy);
    const el = els.get(gesto.id);
    if (el) { el.style.left = gesto.x + 'px'; el.style.top = gesto.y + 'px'; }
    { const cid = cenaMostrada().id, iid = gesto.id, gx = gesto.x, gy = gesto.y; gravarLimitado('mov' + iid, () => S.db.itens.salvar(cid, iid, { x: gx, y: gy })); }
  } else if (gesto.tipo === 'traco') {
    const m = paraMundo(e.clientX, e.clientY);
    if (Math.hypot(m.x - gesto.ultimo.x, m.y - gesto.ultimo.y) * S.vp.z < 3) return;
    gesto.pontos.push(round1(m.x), round1(m.y));
    gesto.ultimo = m;
    desenharVivo();
  } else if (gesto.tipo === 'resize') {
    const m = paraMundo(e.clientX, e.clientY);
    gesto.w = Math.max(40, round1(gesto.w0 + (m.x - gesto.mx0)));
    gesto.h = round1(gesto.w / gesto.ar);
    const el = els.get(gesto.id);
    if (el) { el.style.width = gesto.w + 'px'; el.style.height = gesto.h + 'px'; }
    { const cid = cenaMostrada().id, iid = gesto.id, gw = gesto.w, gh = gesto.h; gravarLimitado('rs' + iid, () => S.db.itens.salvar(cid, iid, { w: gw, h: gh })); }
  } else if (gesto.tipo === 'nev') {
    const m = paraMundo(e.clientX, e.clientY);
    gesto.x1 = m.x; gesto.y1 = m.y;
    if (gesto.forma === 'tra') {
      if (Math.hypot(m.x - gesto.ultimo.x, m.y - gesto.ultimo.y) * S.vp.z < 4) return;
      gesto.pontos.push(round1(m.x), round1(m.y));
      gesto.ultimo = m;
    }
    desenharPreviaNevoa();
  }
}

function aoSoltar(e) {
  const tinha = ptrs.has(e.pointerId);
  ptrs.delete(e.pointerId);
  if (!tinha) return;
  if (gesto && gesto.tipo === 'pinca') { if (ptrs.size < 2) gesto = null; return; }
  finalizarGesto(false);
}

function finalizarGesto(cancelar) {
  const g = gesto; gesto = null;
  if (g && g.tipo === 'item') { const e = escritas.get('mov' + g.id); if (e) clearTimeout(e.timer); }
  if (g && g.tipo === 'resize') { const e = escritas.get('rs' + g.id); if (e) clearTimeout(e.timer); }
  tela().classList.remove('arrastando');
  if (!g) return;
  if (g.tipo === 'item') {
    if (g.moveu && !cancelar) {
      let { x, y } = g;
      const it = S.itens.get(g.id);
      const gr = grade();
      if (gr && it && it.tipo === 'boneco') { x = (Math.floor(x / gr) + 0.5) * gr; y = (Math.floor(y / gr) + 0.5) * gr; }
      const cena = cenaMostrada();
      if (it) { it.x = x; it.y = y; }
      if (cena) S.db.itens.salvar(cena.id, g.id, { x, y });
      agendar('itens');
    } else if (!g.moveu && !cancelar) {
      agendar('itens');
    }
  } else if (g.tipo === 'traco') {
    if (!cancelar) salvarTraco(g.pontos);
    const v = $('tracoVivo'); if (v) v.innerHTML = '';
  } else if (g.tipo === 'resize') {
    const cena = cenaMostrada(), it = S.itens.get(g.id);
    if (!cancelar && cena && it) { it.w = g.w; it.h = g.h; S.db.itens.salvar(cena.id, g.id, { w: g.w, h: g.h }); }
    agendar('itens');
  } else if (g.tipo === 'nev') {
    limparPreviaNevoa();
    if (!cancelar) criarFormaNevoa(g);
  }
}

/* prévia (tracejada) enquanto o mestre arrasta a névoa */
function desenharPreviaNevoa() {
  if (!gesto || gesto.tipo !== 'nev') return;
  let sv = $('previaNevoa');
  if (!sv) {
    sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sv.id = 'previaNevoa'; sv.setAttribute('width', '1'); sv.setAttribute('height', '1');
    sv.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none';
    $('camada').appendChild(sv);
  }
  const rev = gesto.modo === 'rev';
  const cor = rev ? '#ffffff' : '#ff3131';
  if (gesto.forma === 'ret') {
    const x = Math.min(gesto.x0, gesto.x1), y = Math.min(gesto.y0, gesto.y1), w = Math.abs(gesto.x1 - gesto.x0), h = Math.abs(gesto.y1 - gesto.y0);
    sv.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${cor}" fill-opacity=".18" stroke="${cor}" stroke-width="${2 / S.vp.z}" stroke-dasharray="${8 / S.vp.z} ${6 / S.vp.z}"/>`;
  } else {
    const p = gesto.pontos;
    let d = `M${p[0]} ${p[1]}`;
    if (p.length === 2) d += ` L${p[0] + 0.01} ${p[1]}`;
    for (let i = 2; i < p.length; i += 2) d += ` L${p[i]} ${p[i + 1]}`;
    sv.innerHTML = `<path d="${d}" fill="none" stroke="${cor}" stroke-opacity=".35" stroke-width="${gesto.larg}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
}
function limparPreviaNevoa() { const sv = $('previaNevoa'); if (sv) sv.remove(); }

async function criarFormaNevoa(g) {
  const cena = cenaMostrada();
  if (!cena || !cena.nevoa) return;
  const base = { tipo: 'nevoa', modo: g.modo, forma: g.forma, ordem: Date.now(), dono: S.uid, oculto: false, x: 0, y: 0 };
  if (g.forma === 'ret') {
    const x = Math.min(g.x0, g.x1), y = Math.min(g.y0, g.y1), w = Math.abs(g.x1 - g.x0), h = Math.abs(g.y1 - g.y0);
    if (w < 6 && h < 6) return;
    await S.db.itens.criar(cena.id, { ...base, x: round1(x), y: round1(y), w: round1(w), h: round1(h) });
  } else {
    let p = g.pontos;
    if (p.length > 300) { const passo = Math.ceil(p.length / 300); const q = []; for (let i = 0; i < p.length; i += 2 * passo) q.push(p[i], p[i + 1]); q.push(p[p.length - 2], p[p.length - 1]); p = q; }
    await S.db.itens.criar(cena.id, { ...base, pontos: p, larg: g.larg });
  }
}

/* "Revelar tudo" e "Cobrir tudo" */
async function nevoaTudo(revelar) {
  const cena = cenaMostrada();
  if (!cena) return;
  const ids = [...S.itens.values()].filter((i) => i.tipo === 'nevoa').map((i) => i.id);
  if (ids.length) await S.db.itens.apagarLote(cena.id, ids);
  if (revelar) await S.db.itens.criar(cena.id, { tipo: 'nevoa', modo: 'rev', forma: 'ret', x: 0, y: 0, w: S.mapa.w, h: S.mapa.h, ordem: Date.now(), dono: S.uid, oculto: false });
}

function aoRodar(e) {
  e.preventDefault();
  const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
  zoomEm(e.clientX, e.clientY, S.vp.z * f);
}

function round1(n) { return Math.round(n * 10) / 10; }

function gravarLimitado(chave, fn) {
  const e = escritas.get(chave) || { t: 0, timer: null };
  const agora = Date.now();
  clearTimeout(e.timer);
  if (agora - e.t > 120) { e.t = agora; fn(); }
  else e.timer = setTimeout(() => { e.t = Date.now(); fn(); }, 120);
  escritas.set(chave, e);
}

function desenharVivo() {
  const v = $('tracoVivo');
  if (!v || !gesto || gesto.tipo !== 'traco') return;
  const p = gesto.pontos;
  let d = `M${p[0]} ${p[1]}`;
  if (p.length === 2) d += ` L${p[0] + 0.01} ${p[1]}`;
  for (let i = 2; i < p.length; i += 2) d += ` L${p[i]} ${p[i + 1]}`;
  v.innerHTML = `<path class="vis" d="${d}" stroke="${S.desenho.cor}" stroke-width="${S.desenho.larg}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
}

async function salvarTraco(pontos) {
  const cena = cenaMostrada();
  if (!cena || !S.mesaOk) return;
  let p = pontos;
  if (p.length > 1200) { // 600 pontos no máximo: tira alguns do meio
    const passo = Math.ceil(p.length / 1200);
    const q = [];
    for (let i = 0; i < p.length; i += 2 * passo) q.push(p[i], p[i + 1]);
    q.push(p[p.length - 2], p[p.length - 1]);
    p = q;
  }
  const id = await S.db.itens.criar(cena.id, { tipo: 'traco', pontos: p, cor: S.desenho.cor, larg: S.desenho.larg, dono: S.uid, x: 0, y: 0, oculto: false });
  if (S.db.tipo === 'local') return;
  void id;
}

/* ==========================================================================
   SELEÇÃO
   ========================================================================== */
function selecionar(id) {
  S.sel = id;
  if (S.editandoNota && S.editandoNota !== id) fecharEdicaoNota(true);
  agendar('itens'); agendar('painel');
  atualizarCartaoCelular();
}

/* ==========================================================================
   NOTAS
   ========================================================================== */
async function criarNotaEm(x, y) {
  const cena = cenaMostrada();
  if (!cena) return;
  const id = await S.db.itens.criar(cena.id, { tipo: 'nota', x: round1(x), y: round1(y), w: 180, texto: '', cor: CORES_NOTA[0], dono: S.uid });
  definirFerramenta('sel');
  selecionar(id);
  setTimeout(() => abrirEdicaoNota(id), 80);
}

function abrirEdicaoNota(id) {
  const it = S.itens.get(id);
  const el = els.get(id);
  if (!it || !el || !podeMover(it)) return;
  S.editandoNota = id;
  el.innerHTML = '<textarea aria-label="Texto da nota"></textarea>';
  const ta = el.firstChild;
  ta.value = it.texto || '';
  ta.focus();
  ta.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); fecharEdicaoNota(true); }
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); fecharEdicaoNota(true); }
    ev.stopPropagation();
  });
  ta.addEventListener('blur', () => fecharEdicaoNota(true));
}

function fecharEdicaoNota(salvar) {
  const id = S.editandoNota;
  if (!id) return;
  const el = els.get(id);
  const ta = el && el.querySelector('textarea');
  S.editandoNota = null;
  if (ta && salvar) {
    const it = S.itens.get(id);
    const texto = ta.value.slice(0, 1500);
    if (it && texto !== (it.texto || '')) { it.texto = texto; const c = cenaMostrada(); if (c) S.db.itens.salvar(c.id, id, { texto }); }
  }
  agendar('itens'); agendar('painel');
}

/* ==========================================================================
   FERRAMENTAS
   ========================================================================== */
function definirFerramenta(t) {
  if ((t === 'tok' || t === 'img' || t === 'nev') && !S.mestre) t = 'sel';
  if (t === 'meu') { abrirMeuToken(); t = 'sel'; }
  if (t === 'nev' && !(cenaMostrada() && cenaMostrada().nevoa)) { pedirNevoa(); t = 'sel'; }
  S.tool = t;
  document.querySelectorAll('#ferr [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  const el = tela();
  ['sel', 'mov', 'tok', 'note', 'draw', 'img', 'nev'].forEach((n) => el.classList.toggle('t-' + n, n === t));
  $('ferrNome').textContent = FERR_NOMES[t] || '';
  $('opcoesDesenho').hidden = t !== 'draw';
  $('opcoesNevoa').hidden = t !== 'nev';
  if (t === 'tok') { dialogoBoneco(); definirFerramenta('sel'); }
  if (t === 'img') { dialogoMidia(); definirFerramenta('sel'); }
}

let toastT = null;
function toast(msg, ms = 4000) {
  const t = $('avisoTopo');
  t.hidden = false; t.textContent = msg;
  clearTimeout(toastT);
  toastT = setTimeout(() => avisos(), ms);
}

/* a névoa só existe se a cena a tiver ligada */
function pedirNevoa() {
  const c = cenaMostrada();
  if (!c) { toast('Crie uma cena primeiro.'); return; }
  dialogoConfirmar('Ligar a névoa nesta cena?', 'Todo o mapa fica escondido dos jogadores. Com a ferramenta Névoa você revela só as áreas que quiser (você continua vendo tudo, mais escuro). Dá para desligar depois.', 'Ligar névoa', async () => {
    await S.db.cenas.atualizar(c.id, { nevoa: true });
    S.cenas.forEach((x) => { if (x.id === c.id) x.nevoa = true; });
    definirFerramenta('nev');
  }, 'verm');
}

function abrirMeuToken() {
  const meu = [...S.itens.values()].find((i) => i.tipo === 'boneco' && i.dono === S.uid);
  if (!meu) { toast('O mestre ainda não pôs o seu personagem na mesa.'); return; }
  selecionar(meu.id); centralizarEm(Number(meu.x) || 0, Number(meu.y) || 0);
  dialogoToken(meu);
}

/* ==========================================================================
   CENAS
   ========================================================================== */
async function ativarCena(id) {
  const c = S.cenas.find((x) => x.id === id);
  if (!c) return;
  await S.db.cenas.ativar(id, { cenaAtiva: id, cenaNome: c.nome || 'Cena', cenaMapa: !c.mapaMidia && tipoPorUrl(c.mapa) === 'img' ? (urlSegura(c.mapa) || null) : null });
  S.cenaVistaId = id;
  S.db.atividade.registrar(`O mestre trocou a cena para ${c.nome || 'uma nova cena'}`);
}

/* ==========================================================================
   BONECOS
   ========================================================================== */
async function colocarBoneco(dados) {
  const cena = cenaMostrada();
  if (!cena) { avisos(); return null; }
  const c = centroDaTela();
  const offset = (S.itens.size % 6) * 14; // não empilha exatamente no mesmo lugar
  const id = await S.db.itens.criar(cena.id, { tipo: 'boneco', x: round1(c.x + offset), y: round1(c.y + offset), ...dados });
  return id;
}

async function ajustarVida(it, d) {
  if (!podeVida(it) || !it.vida) return;
  const novo = clamp((Number(it.vida.atual) || 0) + d, 0, Number(it.vida.max) || 0);
  const cena = cenaMostrada();
  const ficha = it.ficha ? (S.fichas.find((f) => f.id === it.ficha) || S.fichasProprias.get(it.ficha)) : null;
  if (ficha && ficha.barras) {
    const barras = JSON.parse(JSON.stringify(ficha.barras));
    barras.vida = { atual: novo, max: Number(ficha.barras.vida?.max) || it.vida.max };
    await S.db.fichas.salvarBarras(ficha.id, barras); // a ficha primeiro; o boneco acompanha
    ficha.barras = barras;
  }
  it.vida = { atual: novo, max: it.vida.max };
  if (cena) S.db.itens.salvar(cena.id, it.id, { vida: it.vida });
  agendar('itens'); agendar('painel');
}

/* o boneco acompanha a Vida da ficha (mestre vê todas; jogador, só a dele) */
function espelharVida() {
  const cena = cenaMostrada();
  if (!cena || S.db.tipo === 'local') return;
  const todas = new Map([...S.fichasProprias, ...S.fichas.map((f) => [f.id, f])]);
  S.itens.forEach((it) => {
    if (it.tipo !== 'boneco' || !it.ficha) return;
    if (!S.mestre && it.dono !== S.uid) return;
    const f = todas.get(it.ficha);
    const v = f && f.barras && f.barras.vida;
    if (!v) return;
    const atual = Number(v.atual) || 0, max = Number(v.max) || 0;
    if (!it.vida || it.vida.atual !== atual || it.vida.max !== max) {
      S.db.itens.salvar(cena.id, it.id, { vida: { atual, max } });
    }
  });
}

function observarFichasProprias() {
  if (S.db.tipo === 'local' || S.mestre) return;
  const meus = new Set([...S.itens.values()].filter((i) => i.tipo === 'boneco' && i.ficha && i.dono === S.uid).map((i) => i.ficha));
  meus.forEach((id) => {
    if (S.desligaFichasProprias.has(id)) return;
    S.desligaFichasProprias.set(id, S.db.fichas.ouvir(id, (f) => {
      if (f) S.fichasProprias.set(id, f); else S.fichasProprias.delete(id);
      espelharVida(); agendar('painel');
    }));
  });
}

/* ==========================================================================
   LINKS PARA A FICHA
   ========================================================================== */
function linkFicha(it) {
  const s = S.sessao && S.sessao.s;
  if (!it.ficha || !s) return 'ficha.html';
  return it.dono === S.uid
    ? `ficha.html?s=${encodeURIComponent(s)}&f=${encodeURIComponent(it.ficha)}`
    : `ficha.html?s=${encodeURIComponent(s)}&f=${encodeURIComponent(it.ficha)}&temp=1`;
}

/* ==========================================================================
   PAINEL
   ========================================================================== */
function abrirPainel(v) {
  S.painelAberto = v;
  $('painel').classList.toggle('aberto', v);
  atualizarCartaoCelular();
}

function renderPainel() {
  // visão como
  $('blocoVer').hidden = !S.mestre;
  document.querySelectorAll('#segVer [data-ver]').forEach((b) => b.classList.toggle('on', b.dataset.ver === S.ver));
  document.querySelectorAll('[data-so-mestre]').forEach((b) => { b.hidden = !S.mestre; });
  document.querySelectorAll('[data-so-jogador]').forEach((b) => { b.hidden = S.mestre; });
  const abaConvite = document.querySelector('#abas [data-aba=convite]');
  if (abaConvite) abaConvite.hidden = !S.mestre || S.db.tipo === 'local';
  renderSelecionado();
  document.querySelectorAll('#abas [data-aba]').forEach((b) => b.classList.toggle('on', b.dataset.aba === S.aba));
  const c = $('conteudo');
  if (S.aba === 'cenas') c.innerHTML = htmlCenas();
  else if (S.aba === 'bonecos') c.innerHTML = htmlBonecos();
  else if (S.aba === 'notas') c.innerHTML = htmlNotas();
  else if (S.aba === 'midia') c.innerHTML = htmlMidia();
  else if (S.aba === 'fichas') c.innerHTML = htmlFichas();
  else if (S.aba === 'convite') c.innerHTML = htmlConvite();
}

function htmlBarra(v) {
  if (!v || !v.max) return '';
  const pct = clamp(Math.round((v.atual / v.max) * 100), 0, 100);
  return `<div class="pn-barra"><span>Vida</span><div class="tr"><i style="width:${pct}%"></i></div><span>${v.atual}/${v.max}</span></div>`;
}

function botaoTravar(it) {
  return S.mestre ? `<button class="bhc-btn mini" type="button" data-acao="travar">${it.travado ? 'Destravar' : 'Travar no lugar'}</button>` : '';
}

function renderSelecionado() {
  const b = $('blocoSel');
  const it = itemSel();
  if (!it || (!mestreVendo() && it.oculto)) { b.innerHTML = ''; return; }
  const travadoTxt = it.travado && !S.mestre ? '<div class="pn-ajuda">O mestre travou este item no lugar.</div>' : '';
  if (it.tipo === 'boneco') {
    const img = urlSegura(it.imagem);
    const tipo = it.ficha ? 'Personagem de jogador' : (it.kind === 'pc' ? 'Personagem de convidado' : 'NPC');
    let h = `<span class="pn-rot">Boneco selecionado</span>
      <div class="pn-linha"><span class="pn-av" style="background-color:${esc(it.cor || '#CC0000')};color:${textoSobre(it.cor)};${img ? 'background-image:' + cssUrl(img) : ''}">${img ? '' : esc(it.sigla || sigla(it.nome))}</span>
      <div class="t"><strong>${esc(it.nome)}</strong><span>${tipo}${it.oculto ? ' · oculto dos jogadores' : ''}${it.travado ? ' · travado' : ''}</span></div></div>
      ${htmlBarra(it.vida)}${travadoTxt}`;
    if (podeVida(it) && it.vida) h += '<div class="pn-botoes"><button class="bhc-btn" type="button" data-acao="vida-" >Vida −1</button><button class="bhc-btn" type="button" data-acao="vida+">Vida +1</button></div>';
    if (S.mestre || it.dono === S.uid) h += '<button class="bhc-btn mini" type="button" data-acao="token">Imagem do token</button>';
    if (it.ficha && (S.mestre || it.dono === S.uid) && S.db.tipo !== 'local') h += `<a class="bhc-btn verm" href="${esc(linkFicha(it))}">Abrir ficha</a>`;
    if (S.mestre) h += `<div class="pn-botoes"><button class="bhc-btn mini" type="button" data-acao="ocultar">${it.oculto ? 'Revelar' : 'Ocultar'}</button>${botaoTravar(it)}<button class="bhc-btn mini" type="button" data-acao="editar">Editar</button><button class="bhc-btn mini perigo" type="button" data-acao="apagar">Tirar da mesa</button></div>`;
    b.innerHTML = h;
  } else if (it.tipo === 'nota') {
    let h = `<span class="pn-rot">Nota selecionada</span><div class="pn-ajuda">Clique duas vezes na nota para escrever.</div>${travadoTxt}`;
    if (podeMover(it)) h += `<div class="cores-sel">${CORES_NOTA.map((c) => `<button type="button" data-cor-nota="${c}" class="${it.cor === c ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}</div>`;
    h += '<div class="pn-botoes">';
    if (podeMover(it)) h += '<button class="bhc-btn mini" type="button" data-acao="escrever">Escrever</button>';
    if (S.mestre) h += `<button class="bhc-btn mini" type="button" data-acao="ocultar">${it.oculto ? 'Revelar' : 'Ocultar'}</button>${botaoTravar(it)}`;
    if (podeApagar(it)) h += '<button class="bhc-btn mini perigo" type="button" data-acao="apagar">Apagar</button>';
    h += '</div>';
    b.innerHTML = h;
  } else if (it.tipo === 'midia') {
    const nomeTipo = it.mkind === 'video' ? 'Vídeo em loop' : 'Imagem';
    b.innerHTML = `<span class="pn-rot">${nomeTipo} selecionado</span>
      <div class="pn-ajuda">${it.oculto ? 'Escondido dos jogadores. ' : ''}${it.travado ? 'Travado no lugar. ' : ''}${it.fundo ? 'Fica atrás dos bonecos, e a névoa cobre só a parte não revelada.' : 'Fica na frente da névoa: some só se o centro dele estiver coberto.'}</div>
      ${S.mestre ? `<div class="pn-botoes"><button class="bhc-btn mini" type="button" data-acao="ocultar">${it.oculto ? 'Revelar' : 'Ocultar'}</button>${botaoTravar(it)}<button class="bhc-btn mini" type="button" data-acao="fundo">${it.fundo ? 'Sobre a névoa' : 'Sob a névoa'}</button></div>
      <div class="pn-botoes"><button class="bhc-btn mini" type="button" data-acao="menor">Menor</button><button class="bhc-btn mini" type="button" data-acao="maior">Maior</button><button class="bhc-btn mini" type="button" data-acao="original">Original</button></div>
      <div class="pn-ajuda">Arraste o quadradinho vermelho do canto para mudar o tamanho.</div>
      <button class="bhc-btn mini perigo" type="button" data-acao="apagar">Tirar da mesa</button>` : ''}`;
  } else if (it.tipo === 'traco') {
    b.innerHTML = `<span class="pn-rot">Desenho selecionado</span><div class="pn-botoes">${S.mestre ? `<button class="bhc-btn mini" type="button" data-acao="ocultar">${it.oculto ? 'Revelar' : 'Ocultar'}</button>` : ''}${podeApagar(it) ? '<button class="bhc-btn mini perigo" type="button" data-acao="apagar">Apagar desenho</button>' : '<span class="pn-ajuda">Só quem desenhou (ou o mestre) apaga.</span>'}</div>`;
  } else b.innerHTML = '';
}

function htmlCenas() {
  const mostrada = cenaMostrada();
  const lista = S.mestre ? S.cenas : S.cenas.filter((c) => c.ativa);
  const ordenadas = [...lista].sort((a, b) => (b.ativa ? 1 : 0) - (a.ativa ? 1 : 0) || (a.criado || 0) - (b.criado || 0));
  let h = ordenadas.map((c) => {
    const bg = urlSegura(c.mapa) ? `background-image:${cssUrl(c.mapa)}` : '';
    const on = mostrada && mostrada.id === c.id;
    let item = `<button type="button" class="pn-item${on ? ' on' : ''}" data-cena="${esc(c.id)}" ${S.mestre ? '' : 'disabled'} style="${c.ativa ? 'border-color:#fff' : ''}"><div class="mini" style="${bg}"></div><div class="t"><strong>${esc(c.nome || 'Cena')}</strong><span>${c.ativa ? 'Ativa para todos' : 'Só o mestre vê'}</span></div></button>`;
    if (S.mestre && on) {
      item += `<div class="pn-botoes" style="margin-top:-2px">${c.ativa ? '' : `<button class="bhc-btn verm mini" type="button" data-acao="cena-ativar" data-id="${esc(c.id)}">Mostrar para todos</button>`}<button class="bhc-btn mini" type="button" data-acao="cena-editar" data-id="${esc(c.id)}">Editar</button><button class="bhc-btn mini perigo" type="button" data-acao="cena-apagar" data-id="${esc(c.id)}">Apagar</button></div>
        <div class="pn-botoes"><button class="bhc-btn mini${c.nevoa ? ' verm' : ''}" type="button" data-acao="cena-nevoa" data-id="${esc(c.id)}">${c.nevoa ? 'Névoa ligada (desligar)' : 'Ligar névoa'}</button></div>${c.nevoa ? '<div class="pn-ajuda">Use a ferramenta Névoa (barra de ferramentas) para revelar ou cobrir áreas do mapa.</div>' : ''}`;
    }
    return item;
  }).join('');
  if (!ordenadas.length) h = `<div class="pn-vazio">${S.mestre ? 'Nenhuma cena ainda.' : 'O mestre ainda não mostrou nenhuma cena.'}</div>`;
  if (S.mestre) h += '<button class="pn-novo" type="button" data-acao="cena-nova">Nova cena (link ou arquivo do mapa)</button>';
  return h;
}

function htmlBonecos() {
  const bons = itensVisiveis().filter((i) => i.tipo === 'boneco');
  let h = bons.map((b) => {
    const img = urlSegura(b.imagem);
    return `<button type="button" class="pn-item${S.sel === b.id ? ' on' : ''}" data-boneco="${esc(b.id)}"><span class="dot" style="background-color:${esc(b.cor || '#CC0000')};color:${textoSobre(b.cor)};${img ? 'background-image:' + cssUrl(img) : ''}">${img ? '' : esc(b.sigla || sigla(b.nome))}</span><span class="t"><strong>${esc(b.nome)}</strong><span>${b.ficha ? 'Jogador' : 'NPC'}${b.oculto ? ' · oculto' : ''}</span></span><span class="hpt">${b.vida ? b.vida.atual + '/' + b.vida.max : ''}</span></button>`;
  }).join('');
  if (!bons.length) h = '<div class="pn-vazio">Nenhum boneco nesta cena.</div>';
  if (S.mestre) {
    h += '<button class="pn-novo" type="button" data-acao="boneco-novo">Adicionar NPC ou monstro</button>';
    if (bons.some((b) => b.kind === 'pc' || b.ficha)) h += '<div class="pn-botoes" style="margin-top:10px"><button class="bhc-btn mini" type="button" data-acao="travar-jogadores">Travar todos os jogadores</button><button class="bhc-btn mini" type="button" data-acao="destravar-jogadores">Destravar</button></div>';
  }
  return h;
}

function htmlNotas() {
  const notas = itensVisiveis().filter((i) => i.tipo === 'nota');
  let h = notas.map((n) => `<button type="button" class="pn-item${S.sel === n.id ? ' on' : ''}" data-nota="${esc(n.id)}" style="align-items:flex-start"><span class="t"><span style="font-size:11px;font-weight:700;color:var(--roxo-claro)">${n.oculto ? 'Só o mestre' : 'Pública'}</span><strong style="white-space:normal;font-weight:400;font-size:13px;line-height:1.45">${esc((n.texto || '(vazia)').slice(0, 140))}</strong></span></button>`).join('');
  if (!notas.length) h = '<div class="pn-vazio">Nenhuma nota nesta cena.</div>';
  h += '<button class="pn-novo" type="button" data-acao="nota-nova">Nova nota</button>';
  return h;
}

function htmlMidia() {
  const lista = itensVisiveis().filter((i) => i.tipo === 'midia');
  let h = lista.map((m) => `<button type="button" class="pn-item${S.sel === m.id ? ' on' : ''}" data-midia="${esc(m.id)}"><span class="t"><strong>${m.mkind === 'video' ? 'Vídeo em loop' : 'Imagem'}${m.nome ? ': ' + esc(m.nome) : ''}</strong><span>${m.oculto ? 'Escondido' : 'Visível'}${m.travado ? ' · travado' : ''}${m.midia ? ' · enviado (temporário)' : ''}</span></span></button>`).join('');
  if (!lista.length) h = '<div class="pn-vazio">Nenhuma imagem, GIF ou vídeo nesta cena.</div>';
  h += '<button class="pn-novo" type="button" data-acao="midia-nova">Adicionar imagem, GIF ou vídeo</button>';
  h += '<div class="pn-ajuda">Você também pode arrastar um arquivo para a mesa ou colar uma imagem (Ctrl+V).</div>';
  return h;
}

function htmlFichas() {
  if (!S.mestre) return '';
  const naMesa = new Set([...S.itens.values()].filter((i) => i.tipo === 'boneco' && i.ficha).map((i) => i.ficha));
  const lista = [...S.fichas].sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  let h = '<div class="pn-ajuda">Os personagens do servidor. Ao pôr na mesa, o boneco acompanha a Vida da ficha e o jogador move só o dele.</div>';
  h += lista.map((f) => {
    const v = f.barras && f.barras.vida ? { atual: f.barras.vida.atual, max: f.barras.vida.max } : null;
    const nm = esc(f.nome || 'Sem nome');
    return `<div class="pn-item" style="cursor:default;flex-direction:column;align-items:stretch;gap:8px"><div class="pn-linha"><span class="pn-av" style="background:${corDe(f.id)};width:36px;height:36px;font-size:12px">${esc(sigla(f.nome))}</span><div class="t"><strong>${nm}</strong></div></div>${htmlBarra(v)}<div class="pn-botoes"><button class="bhc-btn mini${naMesa.has(f.id) ? '' : ' verm'}" type="button" data-acao="ficha-por" data-id="${esc(f.id)}" ${naMesa.has(f.id) ? 'disabled' : ''}>${naMesa.has(f.id) ? 'Na mesa' : 'Pôr na mesa'}</button>${S.db.tipo === 'local' ? '' : `<a class="bhc-btn mini" href="ficha.html?s=${encodeURIComponent(S.sessao.s)}&f=${encodeURIComponent(f.id)}&temp=1">Abrir ficha</a>`}</div></div>`;
  }).join('');
  if (!lista.length) h += '<div class="pn-vazio">Nenhuma ficha encontrada neste servidor.</div>';
  return h;
}

/* cartão no celular quando há um boneco selecionado e o painel está fechado */
function atualizarCartaoCelular() {
  const c = $('cartaoSel');
  const it = itemSel();
  const mostrar = !S.painelAberto && it && it.tipo === 'boneco' && (mestreVendo() || !it.oculto);
  c.classList.toggle('mostrar', !!mostrar);
  if (!mostrar) { c.innerHTML = ''; return; }
  const img = urlSegura(it.imagem);
  c.innerHTML = `<div class="pn-linha"><span class="pn-av" style="border-radius:12px;background-color:${esc(it.cor || '#CC0000')};color:${textoSobre(it.cor)};${img ? 'background-image:' + cssUrl(img) : ''}">${img ? '' : esc(it.sigla || sigla(it.nome))}</span><div class="t" style="flex:1"><strong>${esc(it.nome)}</strong></div></div>${htmlBarra(it.vida)}
    <div class="pn-botoes">${podeVida(it) && it.vida ? '<button class="bhc-btn" type="button" data-acao="vida-">Vida −1</button><button class="bhc-btn" type="button" data-acao="vida+">Vida +1</button>' : ''}${it.ficha && (S.mestre || it.dono === S.uid) && S.db.tipo !== 'local' ? `<a class="bhc-btn verm" href="${esc(linkFicha(it))}">Abrir ficha</a>` : ''}</div>`;
}

/* ==========================================================================
   DIÁLOGOS
   ========================================================================== */
function dialogo(html, aoMontar) {
  const f = $('dialogoFundo'), d = $('dialogo');
  d.innerHTML = html;
  f.hidden = false;
  const fechar = () => { f.hidden = true; d.innerHTML = ''; };
  f.onmousedown = (e) => { if (e.target === f) fechar(); };
  d.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', fechar));
  if (aoMontar) aoMontar(d, fechar);
  const primeiro = d.querySelector('input[type=text], input[type=url], textarea');
  if (primeiro) primeiro.focus();
  return fechar;
}

function ligarSeletorCor(d, nome, cores, atual) {
  const caixa = d.querySelector(`[data-cores="${nome}"]`);
  let valor = atual;
  caixa.innerHTML = cores.map((c) => `<button type="button" data-v="${c}" class="${c === valor ? 'on' : ''}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('');
  caixa.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    valor = b.dataset.v;
    caixa.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  return () => valor;
}

function dialogoCena(cena) {
  if (!S.mestre) return;
  const novo = !cena;
  const limiteTxt = S.db.tipo === 'local' ? '' : ` Limite de ${(LIMITE_MIDIA / 1048576).toFixed(1).replace('.', ',')} MB.`;
  dialogo(`
    <h2>${novo ? 'Nova cena' : 'Editar cena'}</h2>
    <label class="campo">Nome da cena<input type="text" id="fNome" maxlength="60" value="${esc(cena ? cena.nome : '')}" placeholder="Ex.: Posto de gasolina"></label>
    <label class="campo">Mapa por link (imagem, GIF ou vídeo)<input type="url" id="fMapa" value="${esc(cena ? cena.mapa || '' : '')}" placeholder="https://..." spellcheck="false">
      <small>Cole o endereço direto do arquivo (termina em .png, .jpg, .gif, .mp4...). Links do próprio Discord expiram depois de um tempo: prefira Imgur, Postimages ou similar. Deixe vazio para uma cena sem mapa.</small></label>
    <div class="ou">ou</div>
    <div class="dropzona" id="fArq">
      <span id="fArqTxt">${cena && cena.mapaMidia ? 'Este mapa foi enviado do aparelho. Escolha outro arquivo para trocar.' : 'Enviar um arquivo do aparelho (imagem, GIF ou vídeo curto em loop)'}</span>
      <button class="bhc-btn mini" type="button" id="fArqBtn">Escolher arquivo</button>
      <small>Arquivos enviados ficam só durante a sessão e somem sozinhos depois de 24 horas.${limiteTxt}</small>
    </div>
    <div class="linha-campos">
      <label class="campo">Tamanho do mapa (%)<input type="number" id="fEscala" min="10" max="800" value="${cena ? Number(cena.escala) || 100 : 100}"></label>
      <label class="campo">Quadrado da grade (px)<input type="number" id="fGradeTam" min="10" max="400" value="${cena ? Number(cena.gradeTam) || 50 : 50}"></label>
    </div>
    <label class="marca"><input type="checkbox" id="fGrade" ${cena && cena.grade ? 'checked' : ''}> Mostrar grade (os bonecos encaixam nos quadrados)</label>
    <label class="marca"><input type="checkbox" id="fNevoa" ${cena && cena.nevoa ? 'checked' : ''}> Névoa: esconder o mapa dos jogadores até você revelar</label>
    <p class="erro-txt" id="fErro" hidden></p>
    <div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn verm" type="button" id="fOk">${novo ? 'Criar cena' : 'Salvar'}</button></div>
  `, (d, fechar) => {
    let arquivo = null;
    const erro = (t) => { const e = d.querySelector('#fErro'); e.hidden = !t; e.textContent = t || ''; };
    d.querySelector('#fArqBtn').addEventListener('click', async () => {
      const f = await escolherArquivo('image/*,video/*');
      if (f) { arquivo = f; d.querySelector('#fArq').classList.add('tem'); d.querySelector('#fArqTxt').textContent = `Arquivo escolhido: ${f.name}`; d.querySelector('#fMapa').value = ''; }
    });
    d.querySelector('#fOk').addEventListener('click', async () => {
      const botao = d.querySelector('#fOk');
      const mapa = d.querySelector('#fMapa').value.trim();
      if (mapa && !urlSegura(mapa)) { d.querySelector('#fMapa').focus(); d.querySelector('#fMapa').style.borderColor = '#ff3131'; erro('O link do mapa precisa começar com https://'); return; }
      const dados = {
        nome: d.querySelector('#fNome').value.trim().slice(0, 60) || 'Cena',
        escala: clamp(Number(d.querySelector('#fEscala').value) || 100, 10, 800),
        grade: d.querySelector('#fGrade').checked,
        gradeTam: clamp(Number(d.querySelector('#fGradeTam').value) || 50, 10, 400),
        nevoa: d.querySelector('#fNevoa').checked,
      };
      const antigaMidia = cena && cena.mapaMidia ? cena.mapaMidia : '';
      botao.disabled = true; erro('');
      try {
        if (arquivo) {
          botao.textContent = 'Enviando...';
          const pronto = await prepararArquivo(arquivo);
          dados.mapaMidia = await S.db.midia.enviar(pronto.blob);
          dados.mapaTipo = pronto.tipo; dados.mapa = '';
        } else if (mapa || !cena || !cena.mapaMidia) {
          dados.mapa = mapa; dados.mapaMidia = ''; dados.mapaTipo = mapa ? tipoPorUrl(mapa) : '';
        }
      } catch (e) { botao.disabled = false; botao.textContent = novo ? 'Criar cena' : 'Salvar'; erro(e.message || 'Não consegui enviar esse arquivo.'); return; }
      fechar();
      if (novo) {
        const id = await S.db.cenas.criar({ ...dados, ordem: S.cenas.length });
        S.cenaVistaId = id;
        if (!S.cenas.some((c) => c.ativa)) await ativarCenaDepois(id, dados);
      } else {
        await S.db.cenas.atualizar(cena.id, dados);
        if (cena.ativa) await S.db.estado.salvar({ cenaNome: dados.nome, cenaMapa: dados.mapaTipo === 'img' ? (urlSegura(dados.mapa) || null) : null });
      }
      if (antigaMidia && antigaMidia !== dados.mapaMidia) S.db.midia.apagar(antigaMidia).catch(() => { /* tanto faz */ });
      erroMapa = '';
    });
  });
}
// a primeira cena criada já vira a ativa (assim os jogadores não ficam sem nada)
async function ativarCenaDepois(id, dados) {
  await S.db.cenas.ativar(id, { cenaAtiva: id, cenaNome: dados.nome, cenaMapa: dados.mapaTipo === 'img' ? (urlSegura(dados.mapa) || null) : null });
}

function dialogoBoneco(boneco) {
  if (!S.mestre) return;
  const edit = !!boneco;
  dialogo(`
    <h2>${edit ? 'Editar boneco' : 'Novo NPC ou monstro'}</h2>
    <label class="campo">Nome<input type="text" id="fNome" maxlength="40" value="${esc(boneco ? boneco.nome : '')}" placeholder="Ex.: Sentinela"></label>
    <div class="linha-campos">
      <label class="campo">Vida máxima<input type="number" id="fVida" min="0" max="999" value="${boneco && boneco.vida ? boneco.vida.max : 10}"></label>
      <div class="campo">Tamanho<div class="seg-mini" id="fTam">${Object.keys(TAMANHOS).map((k) => `<button type="button" data-k="${k}" class="${(boneco && boneco.tam ? boneco.tam : 'M') === k ? 'on' : ''}">${k}</button>`).join('')}</div></div>
    </div>
    <div class="campo">Cor<div class="cores-sel" data-cores="cor"></div></div>
    <label class="campo">Imagem do token (opcional)<input type="url" id="fImg" value="${esc(boneco && boneco.imagem && !boneco.imagem.startsWith('data:') ? boneco.imagem : '')}" placeholder="https://... (link direto da imagem)" spellcheck="false"></label>
    <div class="pn-botoes"><button class="bhc-btn mini" type="button" id="fImgEnviar">Enviar do aparelho</button><span class="pn-ajuda" id="fImgTxt">${boneco && boneco.imagem && boneco.imagem.startsWith('data:') ? 'Imagem enviada neste token.' : ''}</span></div>
    <p class="erro-txt" id="fErro" hidden></p>
    <div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn verm" type="button" id="fOk">${edit ? 'Salvar' : 'Colocar na mesa'}</button></div>
  `, (d, fechar) => {
    let enviada = boneco && boneco.imagem && boneco.imagem.startsWith('data:') ? boneco.imagem : '';
    d.querySelector('#fImgEnviar').addEventListener('click', async () => {
      const f = await escolherArquivo('image/*');
      if (!f) return;
      try { enviada = await imagemParaToken(f); d.querySelector('#fImgTxt').textContent = 'Imagem pronta (cortada em círculo).'; d.querySelector('#fImg').value = ''; d.querySelector('#fErro').hidden = true; }
      catch (e) { d.querySelector('#fErro').hidden = false; d.querySelector('#fErro').textContent = e.message || 'Não consegui ler essa imagem.'; }
    });
    const cor = ligarSeletorCor(d, 'cor', CORES_BONECO, boneco ? boneco.cor : CORES_BONECO[0]);
    let tam = boneco && boneco.tam ? boneco.tam : 'M';
    d.querySelector('#fTam').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      tam = b.dataset.k;
      d.querySelectorAll('#fTam button').forEach((x) => x.classList.toggle('on', x === b));
    });
    d.querySelector('#fOk').addEventListener('click', async () => {
      const nome = d.querySelector('#fNome').value.trim().slice(0, 40) || 'NPC';
      const max = clamp(Math.round(Number(d.querySelector('#fVida').value) || 0), 0, 999);
      const link = urlSegura(d.querySelector('#fImg').value);
      const imagem = link || enviada;
      const cena = cenaMostrada();
      fechar();
      if (edit) {
        const atual = boneco.vida ? Math.min(boneco.vida.atual, max) : max;
        if (cena) S.db.itens.salvar(cena.id, boneco.id, { nome, sigla: sigla(nome), cor: cor(), corTexto: textoSobre(cor()), tamanho: tamanhoPx(tam), tam, imagem, vida: max ? { atual, max } : null });
      } else {
        const novoId = await colocarBoneco({ nome, sigla: sigla(nome), cor: cor(), corTexto: textoSobre(cor()), tamanho: tamanhoPx(tam), tam, imagem, vida: max ? { atual: max, max } : null, ficha: '', dono: '', kind: 'npc' });
        if (novoId) selecionar(novoId);
      }
    });
  });
}

/* ---------- arquivos do aparelho ---------- */
function escolherArquivo(accept) {
  return new Promise((ok) => {
    const inp = $('arquivo');
    inp.accept = accept || 'image/*,video/*';
    inp.value = '';
    inp.onchange = () => { const f = inp.files && inp.files[0] ? inp.files[0] : null; inp.onchange = null; ok(f); };
    inp.click();
  });
}

/* ImageBitmap (ou <img>) a partir de um arquivo ou de um endereço */
async function abrirBitmap(fonte) {
  if (typeof fonte !== 'string' && window.createImageBitmap) { try { return await createImageBitmap(fonte); } catch (e) { /* tenta pelo <img> */ } }
  const url = typeof fonte === 'string' ? fonte : URL.createObjectURL(fonte);
  try {
    return await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não consegui ler essa imagem.')); i.src = url; });
  } finally { if (typeof fonte !== 'string') URL.revokeObjectURL(url); }
}

/* token: corta no centro em quadrado e reduz (fica bem leve, cabe direto no token) */
async function imagemParaToken(fonte, lado = 160) {
  const bmp = await abrirBitmap(fonte);
  const cv = document.createElement('canvas'); cv.width = cv.height = lado;
  const q = Math.min(bmp.width, bmp.height);
  cv.getContext('2d').drawImage(bmp, (bmp.width - q) / 2, (bmp.height - q) / 2, q, q, 0, 0, lado, lado);
  let out = cv.toDataURL('image/webp', 0.85);
  if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', 0.85);
  return out;
}

function medirVideo(url) {
  return new Promise((ok, erro) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => ok({ w: v.videoWidth || 640, h: v.videoHeight || 360 });
    v.onerror = () => erro(new Error('Não consegui ler esse vídeo. Use mp4 ou webm.'));
    v.src = url;
  });
}

const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',');

/* imagem: reduz para no máximo 2048 px; GIF e vídeo seguem como são (têm limite de tamanho) */
async function prepararArquivo(file) {
  const limite = S.db.tipo === 'local' ? 80 * 1048576 : LIMITE_MIDIA;
  const mime = file.type || '';
  if (mime.startsWith('video/')) {
    if (file.size > limite) throw new Error(`Esse vídeo tem ${mb(file.size)} MB e o limite é ${mb(limite)} MB. Use um loop curtinho, ou cole o link dele.`);
    const url = URL.createObjectURL(file);
    try { const d = await medirVideo(url); return { blob: file, tipo: 'video', w: d.w, h: d.h }; } finally { URL.revokeObjectURL(url); }
  }
  if (mime === 'image/gif') {
    if (file.size > limite) throw new Error(`Esse GIF tem ${mb(file.size)} MB e o limite é ${mb(limite)} MB. Cole o link dele, ou converta para vídeo mp4.`);
    const bmp = await abrirBitmap(file);
    return { blob: file, tipo: 'img', w: bmp.width, h: bmp.height };
  }
  if (mime.startsWith('image/')) {
    const bmp = await abrirBitmap(file);
    const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size <= 1.5 * 1048576 && /image\/(png|jpeg|webp)/.test(mime)) return { blob: file, tipo: 'img', w: bmp.width, h: bmp.height };
    let w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), q = 0.85;
    for (let tent = 0; tent < 6; tent++) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      let blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', q));
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', q));
      if (blob && blob.size <= limite) return { blob, tipo: 'img', w, h };
      q = Math.max(0.5, q - 0.1); w = Math.round(w * 0.85); h = Math.round(h * 0.85);
    }
    throw new Error('Não consegui reduzir essa imagem o bastante. Tente uma menor.');
  }
  throw new Error('Esse tipo de arquivo não funciona. Use imagem, GIF ou vídeo.');
}

async function medirLink(url, tipo) {
  try {
    if (tipo === 'video') return await medirVideo(url);
    const i = await abrirBitmap(url);
    return { w: i.width || 600, h: i.height || 400 };
  } catch (e) { return { w: 600, h: 400 }; }
}

/* põe uma mídia na mesa, no ponto indicado (centro da tela por padrão) */
async function colocarMidia({ ref, w, h, pos, oculto, fundo, nome }) {
  const cena = cenaMostrada();
  if (!cena) { toast('Crie uma cena primeiro.'); return null; }
  const r = tela().getBoundingClientRect();
  const maxLado = clamp((Math.max(r.width, r.height) / S.vp.z) * 0.38, 160, 1400);
  const k = Math.min(1, maxLado / Math.max(w, h));
  const W = Math.max(40, Math.round(w * k)), H = Math.max(40, Math.round(h * k));
  const c = pos || centroDaTela();
  const id = await S.db.itens.criar(cena.id, { tipo: 'midia', ...ref, x: round1(c.x - W / 2), y: round1(c.y - H / 2), w: W, h: H, oculto: !!oculto, fundo: fundo !== false, travado: false, nome: nome || '', dono: S.uid });
  if (id) selecionar(id);
  return id;
}

/* arquivo solto/colado na mesa: vai direto para a mesa */
async function arquivoParaMesa(file, pos) {
  if (!S.mestre) return;
  toast('Enviando...', 20000);
  try {
    const pronto = await prepararArquivo(file);
    const mid = await S.db.midia.enviar(pronto.blob);
    await colocarMidia({ ref: { midia: mid, mkind: pronto.tipo }, w: pronto.w, h: pronto.h, pos, nome: file.name.replace(/\.[^.]+$/, '').slice(0, 30) });
    avisos();
  } catch (e) { toast(e.message || 'Não consegui enviar esse arquivo.'); }
}

function dialogoMidia() {
  if (!S.mestre) return;
  const limiteTxt = S.db.tipo === 'local' ? '' : ` Limite de ${mb(LIMITE_MIDIA)} MB por arquivo.`;
  dialogo(`
    <h2>Imagem, GIF ou vídeo</h2>
    <div class="dropzona" id="mArq">
      <span id="mArqTxt">Enviar do aparelho (imagem, GIF ou vídeo curto)</span>
      <button class="bhc-btn mini" type="button" id="mArqBtn">Escolher arquivo</button>
      <small>Fica só durante a sessão e some sozinho em 24 horas.${limiteTxt} Vídeos tocam em loop e sem som.</small>
    </div>
    <div class="ou">ou</div>
    <label class="campo">Colar um link<input type="url" id="mLink" placeholder="https://... (imagem, .gif, .mp4 ou .webm)" spellcheck="false"></label>
    <div class="campo">Onde usar<div class="seg-mini" id="mOnde"><button type="button" data-v="mesa" class="on">Na mesa</button><button type="button" data-v="mapa">Como mapa da cena</button></div></div>
    <label class="marca" id="mOcultoLinha"><input type="checkbox" id="mOculto"> Começar escondido dos jogadores</label>
    <p class="erro-txt" id="mErro" hidden></p>
    <div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn verm" type="button" id="mOk">Adicionar</button></div>
  `, (d, fechar) => {
    let arquivo = null, onde = 'mesa';
    const erro = (t) => { const e = d.querySelector('#mErro'); e.hidden = !t; e.textContent = t || ''; };
    d.querySelector('#mArqBtn').addEventListener('click', async () => {
      const f = await escolherArquivo('image/*,video/*');
      if (f) { arquivo = f; d.querySelector('#mArq').classList.add('tem'); d.querySelector('#mArqTxt').textContent = `Arquivo escolhido: ${f.name}`; d.querySelector('#mLink').value = ''; }
    });
    d.querySelector('#mOnde').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      onde = b.dataset.v;
      d.querySelectorAll('#mOnde button').forEach((x) => x.classList.toggle('on', x === b));
      d.querySelector('#mOcultoLinha').hidden = onde === 'mapa';
    });
    d.querySelector('#mOk').addEventListener('click', async () => {
      const link = d.querySelector('#mLink').value.trim();
      if (!arquivo && !link) { erro('Escolha um arquivo ou cole um link.'); return; }
      if (!arquivo && !urlSegura(link)) { erro('O link precisa começar com https://'); return; }
      const botao = d.querySelector('#mOk');
      botao.disabled = true; botao.textContent = 'Enviando...'; erro('');
      try {
        let ref, dim, tipo, nome = '';
        if (arquivo) {
          const pronto = await prepararArquivo(arquivo);
          const mid = await S.db.midia.enviar(pronto.blob);
          ref = { midia: mid, mkind: pronto.tipo }; dim = { w: pronto.w, h: pronto.h }; tipo = pronto.tipo;
          nome = arquivo.name.replace(/\.[^.]+$/, '').slice(0, 30);
        } else {
          tipo = tipoPorUrl(link); ref = { src: link, mkind: tipo }; dim = await medirLink(link, tipo);
        }
        const cena = cenaMostrada();
        if (onde === 'mapa') {
          if (!cena) throw new Error('Crie uma cena primeiro.');
          const antiga = cena.mapaMidia || '';
          await S.db.cenas.atualizar(cena.id, { mapa: ref.src || '', mapaMidia: ref.midia || '', mapaTipo: tipo, escala: 100 });
          if (antiga) S.db.midia.apagar(antiga).catch(() => { /* tanto faz */ });
          S.ajustarAoCarregar = true;
        } else {
          await colocarMidia({ ref, w: dim.w, h: dim.h, oculto: d.querySelector('#mOculto').checked, nome });
        }
        fechar();
      } catch (e) { botao.disabled = false; botao.textContent = 'Adicionar'; erro(e.message || 'Não consegui adicionar.'); }
    });
  });
}

/* imagem do token (do próprio jogador ou, para o mestre, de qualquer boneco) */
function dialogoToken(it) {
  if (!(S.mestre || it.dono === S.uid)) return;
  const resumo = ler('bhcResumo_v1') || {};
  const temRetrato = !!resumo.retrato && (it.dono === S.uid || S.db.tipo === 'local');
  let nova;
  const previa = (img) => `<span class="pn-av" style="width:84px;height:84px;font-size:22px;background-color:${esc(it.cor || '#CC0000')};color:${textoSobre(it.cor)};${img ? 'background-image:' + cssUrl(img) : ''}">${img ? '' : esc(it.sigla || sigla(it.nome))}</span>`;
  dialogo(`
    <h2>Token de ${esc(it.nome)}</h2>
    <div style="display:flex;justify-content:center" id="tkPrev">${previa(urlSegura(it.imagem))}</div>
    <div class="pn-botoes" style="justify-content:center"><button class="bhc-btn mini verm" type="button" id="tkEnviar">Enviar imagem</button>${temRetrato ? '<button class="bhc-btn mini" type="button" id="tkRetrato">Usar o retrato da ficha</button>' : ''}<button class="bhc-btn mini" type="button" id="tkTirar">Tirar imagem</button></div>
    <p class="pn-ajuda">A imagem é cortada em círculo e reduzida, então fica leve e salva no próprio token.</p>
    <p class="erro-txt" id="tkErro" hidden></p>
    <div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn verm" type="button" id="fOk">Salvar</button></div>
  `, (d, fechar) => {
    const mostrar = (img) => { d.querySelector('#tkPrev').innerHTML = previa(img); };
    const erro = (t) => { const e = d.querySelector('#tkErro'); e.hidden = !t; e.textContent = t || ''; };
    d.querySelector('#tkEnviar').addEventListener('click', async () => {
      const f = await escolherArquivo('image/*'); if (!f) return;
      try { nova = await imagemParaToken(f); mostrar(nova); erro(''); } catch (e) { erro(e.message); }
    });
    const bR = d.querySelector('#tkRetrato');
    if (bR) bR.addEventListener('click', async () => { try { nova = await imagemParaToken(resumo.retrato); mostrar(nova); erro(''); } catch (e) { erro('Não consegui usar o retrato da ficha.'); } });
    d.querySelector('#tkTirar').addEventListener('click', () => { nova = ''; mostrar(''); });
    d.querySelector('#fOk').addEventListener('click', () => {
      fechar();
      if (nova === undefined) return;
      const cena = cenaMostrada();
      it.imagem = nova;
      if (cena) S.db.itens.salvar(cena.id, it.id, { imagem: nova });
      agendar('itens'); agendar('painel'); atualizarCartaoCelular();
    });
  });
}

function dialogoCampanha() {
  if (!S.mestre) return;
  dialogo(`
    <h2>Campanha</h2>
    <label class="campo">Nome da campanha<input type="text" id="fNome" maxlength="60" value="${esc(S.estado.campanha || '')}" placeholder="Aparece na página inicial"></label>
    <label class="campo">Próxima sessão<input type="text" id="fProx" maxlength="60" value="${esc(S.estado.proxima || '')}" placeholder="Ex.: sábado, 20h"></label>
    <div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn verm" type="button" id="fOk">Salvar</button></div>
  `, (d, fechar) => {
    d.querySelector('#fOk').addEventListener('click', async () => {
      const patch = { campanha: d.querySelector('#fNome').value.trim().slice(0, 60), proxima: d.querySelector('#fProx').value.trim().slice(0, 60) };
      fechar();
      await S.db.estado.salvar(patch);
    });
  });
}

function dialogoConfirmar(titulo, texto, rotulo, aoConfirmar, estilo) {
  dialogo(`<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="acoes"><button class="bhc-btn" type="button" data-fechar>Cancelar</button><button class="bhc-btn ${estilo || 'perigo'}" type="button" id="fOk">${esc(rotulo)}</button></div>`, (d, fechar) => {
    d.querySelector('#fOk').addEventListener('click', () => { fechar(); aoConfirmar(); });
  });
}

function dialogoAjuda() {
  dialogo(`
    <h2>Como usar a mesa</h2>
    <ul>
      <li><b>Arrastar a tela</b>: segure em um lugar vazio e arraste. <b>Zoom</b>: roda do mouse ou pinça no celular.</li>
      <li><b>Bonecos</b>: arraste para mover. O jogador só move o dele; o mestre move todos.</li>
      <li><b>Nota</b>: ferramenta Nota, clique no mapa e escreva. Clique duas vezes numa nota para editar.</li>
      <li><b>Desenhar</b>: escolha cor e espessura, e desenhe com o dedo ou mouse. Para apagar, mude para Mover, clique no traço e use Apagar.</li>
      <li><b>Seu token</b>: o botão <b>Meu token</b> centraliza o seu boneco e deixa você trocar a imagem dele.</li>
      ${S.mestre ? `<li><b>Imagem, GIF e vídeo</b>: ferramenta <b>Mídia</b> (ou arraste um arquivo para a mesa, ou cole com Ctrl+V). Pode ser arquivo do aparelho (temporário, some em 24 h) ou link. Vídeos tocam em loop e sem som. Selecione para mover, redimensionar pelo quadradinho vermelho, esconder ou travar.</li>
      <li><b>Névoa</b>: ligue na cena e use a ferramenta <b>Névoa</b> para revelar ou cobrir partes do mapa. É um efeito visual da mesa, não um cofre: não use para segredos importantes.</li>
      <li><b>Travar</b>: trava qualquer item no lugar; em Bonecos há <b>Travar todos os jogadores</b>.</li>
      <li><b>Cenas</b>: cada cena tem um mapa (link ou arquivo) e fica preparada só para o mestre até você tocar em <b>Mostrar para todos</b>.</li>
      <li><b>Ver a mesa como Jogadores</b> mostra exatamente o que eles veem (sem os itens ocultos).</li>
      <li><b>Fichas</b>: ponha os personagens dos jogadores na mesa; a Vida do boneco acompanha a ficha.</li>` : ''}
    </ul>
    <div class="acoes"><button class="bhc-btn verm" type="button" data-fechar>Entendi</button></div>
  `);
}

/* ---------- convite sem bot ---------- */
function gerarCodigo() {
  const b = new Uint8Array(12);
  (window.crypto || window.msCrypto).getRandomValues(b);
  return [...b].map((x) => (x % 36).toString(36)).join('');
}

function linkConvite() {
  if (!S.sessao || !S.convite || !S.convite.codigo) return '';
  return `${location.origin}${location.pathname}?s=${encodeURIComponent(S.sessao.s)}&c=${encodeURIComponent(S.convite.codigo)}`;
}

function copiarLinkConvite() {
  const link = linkConvite();
  if (!link) return;
  const campo = $('campoConvite');
  const manual = () => { if (campo) { campo.focus(); campo.select(); } toast('Selecionei o link: use Copiar do seu aparelho.'); };
  try {
    navigator.clipboard.writeText(link).then(() => toast('Link copiado. Mande para quem vai jogar.'), manual);
  } catch (e) { manual(); }
}

function htmlConvite() {
  const c = S.convite;
  const ativo = !!(c && c.ativo && c.codigo);
  let h = '<div class="pn-ajuda">Convide quem não usa a Artemis: a pessoa abre o link, digita o nome e entra como jogador.</div>';
  if (!c || !c.codigo) {
    h += '<button class="pn-novo" type="button" data-acao="convite-ligar">Ligar convites e gerar link</button>';
  } else {
    h += `<span class="pn-rot">Link de convite${ativo ? '' : ' (desligado)'}</span>
      <input type="text" readonly id="campoConvite" class="campo-link" value="${esc(ativo ? linkConvite() : 'Convites desligados')}" onfocus="this.select()">
      <div class="pn-botoes">${ativo ? '<button class="bhc-btn mini verm" type="button" data-acao="convite-copiar">Copiar link</button>' : '<button class="bhc-btn mini verm" type="button" data-acao="convite-ligar">Ligar de novo</button>'}
      <button class="bhc-btn mini" type="button" data-acao="convite-novo">Gerar link novo</button>
      ${ativo ? '<button class="bhc-btn mini" type="button" data-acao="convite-desligar">Desligar</button>' : ''}</div>
      <div class="pn-ajuda">"Gerar link novo" invalida o antigo para quem ainda não entrou. Quem já está na mesa continua.</div>`;
  }
  const lista = [...S.membros].sort((a, b) => (a.criado || 0) - (b.criado || 0));
  h += `<span class="pn-rot" style="margin-top:14px">Convidados (${lista.length})</span>`;
  if (!lista.length) h += '<div class="pn-vazio">Ninguém entrou por convite ainda.</div>';
  const naMesa = new Set([...S.itens.values()].filter((i) => i.tipo === 'boneco').map((i) => i.dono));
  const online = new Set(S.presenca.filter((p) => Date.now() - (p.visto || 0) < 90000).map((p) => p.id));
  h += lista.map((m) => `<div class="pn-item" style="cursor:default;flex-direction:column;align-items:stretch;gap:8px"><div class="pn-linha"><span class="pn-av" style="background:${corDe(m.id)};color:${textoSobre(corDe(m.id))};width:36px;height:36px;font-size:12px">${esc(sigla(m.nome))}</span><div class="t"><strong>${esc(m.nome || 'Convidado')}</strong><span>${online.has(m.id) ? 'Na mesa agora' : 'Fora da mesa'}</span></div></div>
    <div class="pn-botoes">${naMesa.has(m.id) ? `<button class="bhc-btn mini" type="button" data-acao="convidado-ver" data-id="${esc(m.id)}">Ver boneco</button>` : `<button class="bhc-btn mini verm" type="button" data-acao="convidado-por" data-id="${esc(m.id)}">Pôr boneco na mesa</button>`}<button class="bhc-btn mini perigo" type="button" data-acao="convidado-remover" data-id="${esc(m.id)}">Remover</button></div></div>`).join('');
  return h;
}

function pedirNomeConvite(sessao) {
  return new Promise((ok) => {
    const nomeIni = nomeConvidadoSalvo() || (ler('bhcResumo_v1') || {}).nome || '';
    dialogo(`
      <h2>Você foi convidado para a mesa</h2>
      <p>Escolha o nome que os outros vão ver.</p>
      <label class="campo">Seu nome<input type="text" id="cvNome" maxlength="40" value="${esc(nomeIni)}" autocomplete="nickname"></label>
      <p class="erro-txt" id="cvErro" hidden></p>
      <div class="acoes"><button class="bhc-btn verm" type="button" id="cvOk">Entrar na mesa</button></div>
    `, (d, fechar) => {
      $('dialogoFundo').onmousedown = null; // não fecha clicando fora: sem nome não há mesa
      const erro = (t) => { const e = d.querySelector('#cvErro'); e.hidden = !t; e.textContent = t || ''; };
      const botao = d.querySelector('#cvOk');
      const entrar = async () => {
        botao.disabled = true; botao.textContent = 'Entrando...'; erro('');
        try { const nova = await sessao.entrar(d.querySelector('#cvNome').value); fechar(); ok(nova); }
        catch (e) { botao.disabled = false; botao.textContent = 'Entrar na mesa'; erro(e.message || 'Não consegui entrar.'); }
      };
      botao.addEventListener('click', entrar);
      d.querySelector('#cvNome').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });
    });
  });
}

function apagarItem(it, cena) {
  const id = it.id;
  S.itens.delete(id); if (S.sel === id) S.sel = null;
  S.db.itens.apagar(cena.id, id);
  if (it.midia) S.db.midia.apagar(it.midia).catch(() => { /* tanto faz */ });
  agendar('itens'); agendar('painel'); atualizarCartaoCelular();
}

/* ==========================================================================
   AÇÕES DO PAINEL (clique)
   ========================================================================== */
async function aoClicarPainel(e) {
  const alvo = e.target.closest('button, [data-cor-nota]');
  if (!alvo) return;
  const it = itemSel();
  const cena = cenaMostrada();

  if (alvo.dataset.corNota && it && cena) { S.db.itens.salvar(cena.id, it.id, { cor: alvo.dataset.corNota }); it.cor = alvo.dataset.corNota; agendar('itens'); agendar('painel'); return; }
  if (alvo.dataset.cena) { if (S.mestre) { S.cenaVistaId = alvo.dataset.cena; S.sel = null; carregarItens(); renderTudo(); } return; }
  if (alvo.dataset.boneco) { const b = S.itens.get(alvo.dataset.boneco); if (b) { selecionar(b.id); centralizarEm(Number(b.x) || 0, Number(b.y) || 0); } return; }
  if (alvo.dataset.midia) { const m = S.itens.get(alvo.dataset.midia); if (m) { selecionar(m.id); centralizarEm((Number(m.x) || 0) + (Number(m.w) || 0) / 2, (Number(m.y) || 0) + (Number(m.h) || 0) / 2); } return; }
  if (alvo.dataset.nota) { const n = S.itens.get(alvo.dataset.nota); if (n) { selecionar(n.id); centralizarEm((Number(n.x) || 0) + 90, Number(n.y) || 0); } return; }

  const acao = alvo.dataset.acao;
  if (!acao) return;
  switch (acao) {
    case 'vida-': if (it) ajustarVida(it, -1); break;
    case 'vida+': if (it) ajustarVida(it, 1); break;
    case 'ocultar': if (it && cena) { it.oculto = !it.oculto; S.db.itens.salvar(cena.id, it.id, { oculto: it.oculto }); agendar('itens'); agendar('painel'); } break;
    case 'editar': if (it && it.tipo === 'boneco') dialogoBoneco(it); break;
    case 'escrever': if (it) abrirEdicaoNota(it.id); break;
    case 'apagar':
      if (it && cena && podeApagar(it)) apagarItem(it, cena);
      break;
    case 'travar': if (it && cena && S.mestre) { it.travado = !it.travado; S.db.itens.salvar(cena.id, it.id, { travado: it.travado }); agendar('itens'); agendar('painel'); } break;
    case 'fundo': if (it && cena && S.mestre) { it.fundo = !it.fundo; S.db.itens.salvar(cena.id, it.id, { fundo: it.fundo }); agendar('itens'); agendar('painel'); } break;
    case 'maior': case 'menor': if (it && cena && S.mestre && it.tipo === 'midia') {
      const f = acao === 'maior' ? 1.2 : 1 / 1.2;
      const w = Math.max(40, round1((Number(it.w) || 300) * f)), h = Math.max(40, round1((Number(it.h) || 200) * f));
      it.w = w; it.h = h; S.db.itens.salvar(cena.id, it.id, { w, h }); agendar('itens');
    } break;
    case 'original': if (it && cena && S.mestre && it.tipo === 'midia') {
      const m = await resolverMidia({ src: it.src, midia: it.midia, tipo: it.mkind });
      if (m) { const d = await medirLink(m.url, m.tipo); it.w = d.w; it.h = d.h; S.db.itens.salvar(cena.id, it.id, { w: d.w, h: d.h }); agendar('itens'); }
    } break;
    case 'token': if (it && it.tipo === 'boneco') dialogoToken(it); break;
    case 'midia-nova': dialogoMidia(); break;
    case 'convite-ligar': case 'convite-novo': if (S.mestre && S.db.tipo !== 'local') {
      await S.db.convite.salvar({ codigo: gerarCodigo(), ativo: true, criado: Date.now() });
      toast(acao === 'convite-novo' ? 'Novo link criado. O link antigo não entra mais.' : 'Convites ligados.');
    } break;
    case 'convite-desligar': if (S.mestre) { await S.db.convite.salvar({ ativo: false }); toast('Convites desligados. Quem já entrou continua na mesa.'); } break;
    case 'convite-copiar': copiarLinkConvite(); break;
    case 'convidado-por': {
      const m = S.membros.find((x) => x.id === alvo.dataset.id);
      if (m && S.mestre) {
        const cor = corDe(m.id);
        const id = await colocarBoneco({ nome: m.nome || 'Convidado', sigla: sigla(m.nome), cor, corTexto: textoSobre(cor), tamanho: tamanhoPx('M'), tam: 'M', imagem: '', vida: { atual: 10, max: 10 }, ficha: '', dono: m.id, kind: 'pc' });
        if (id) { selecionar(id); toast(`Boneco de ${m.nome || 'convidado'} na mesa. A pessoa troca a imagem em Meu token.`); }
      }
      break;
    }
    case 'convidado-ver': {
      const b = [...S.itens.values()].find((i) => i.tipo === 'boneco' && i.dono === alvo.dataset.id);
      if (b) { selecionar(b.id); centralizarEm(Number(b.x) || 0, Number(b.y) || 0); }
      break;
    }
    case 'convidado-remover': {
      const m = S.membros.find((x) => x.id === alvo.dataset.id);
      if (m && S.mestre) dialogoConfirmar(`Remover ${m.nome || 'convidado'}?`, 'A pessoa perde o acesso à mesa. O boneco dela continua na mesa até você tirar. Para ela voltar, ela precisa abrir um link de convite vigente.', 'Remover', () => S.db.membros.remover(m.id));
      break;
    }
    case 'travar-jogadores': case 'destravar-jogadores': if (cena && S.mestre) {
      const alvoTravar = acao === 'travar-jogadores';
      const lista = [...S.itens.values()].filter((i) => i.tipo === 'boneco' && (i.kind === 'pc' || i.ficha));
      lista.forEach((i) => { i.travado = alvoTravar; });
      await S.db.itens.salvarLote(cena.id, lista.map((i) => [i.id, { travado: alvoTravar }]));
      agendar('itens'); agendar('painel');
      toast(alvoTravar ? 'Os bonecos dos jogadores estão travados.' : 'Os bonecos dos jogadores foram destravados.');
    } break;
    case 'cena-nevoa': {
      const c = S.cenas.find((x) => x.id === alvo.dataset.id);
      if (c) { c.nevoa = !c.nevoa; await S.db.cenas.atualizar(c.id, { nevoa: c.nevoa }); renderTudo(); if (c.nevoa) toast('Névoa ligada. Use a ferramenta Névoa para revelar áreas.'); }
      break;
    }
    case 'cena-nova': dialogoCena(null); break;
    case 'cena-editar': dialogoCena(S.cenas.find((c) => c.id === alvo.dataset.id)); break;
    case 'cena-ativar': ativarCena(alvo.dataset.id); break;
    case 'cena-apagar': {
      const c = S.cenas.find((x) => x.id === alvo.dataset.id);
      if (c) dialogoConfirmar('Apagar cena', `Apagar "${c.nome}" e tudo o que está nela (bonecos, notas e desenhos)? Não dá para desfazer.`, 'Apagar cena', async () => {
        await S.db.cenas.apagar(c.id);
        if (S.cenaVistaId === c.id) S.cenaVistaId = null;
      });
      break;
    }
    case 'boneco-novo': dialogoBoneco(); break;
    case 'nota-nova': { const c = centroDaTela(); criarNotaEm(c.x, c.y); break; }
    case 'ficha-por': {
      const f = S.fichas.find((x) => x.id === alvo.dataset.id);
      if (f) {
        const v = f.barras && f.barras.vida ? { atual: Number(f.barras.vida.atual) || 0, max: Number(f.barras.vida.max) || 0 } : null;
        const id = await colocarBoneco({ nome: f.nome || 'Personagem', sigla: sigla(f.nome), cor: corDe(f.id), corTexto: textoSobre(corDe(f.id)), tamanho: tamanhoPx('M'), tam: 'M', imagem: '', vida: v, ficha: f.id === 'local' ? '' : f.id, dono: f.dono || '', kind: 'pc' });
        if (id) selecionar(id);
      }
      break;
    }
    default: break;
  }
}

/* ==========================================================================
   CABEÇALHO E PRESENÇA
   ========================================================================== */
function renderCabecalho() {
  const c = cenaMostrada();
  $('cenaNome').textContent = c ? (c.nome || 'Cena') : 'Mesa';
  const agora = Date.now();
  const gente = S.presenca.filter((p) => agora - (p.visto || 0) < 75000);
  gente.sort((a, b) => (b.mestre ? 1 : 0) - (a.mestre ? 1 : 0) || String(a.nome).localeCompare(String(b.nome)));
  $('gente').innerHTML = gente.slice(0, 6).map((p) => `<b style="background:${esc(p.cor || corDe(p.nome))}" title="${esc(p.nome)}">${esc(p.sigla || sigla(p.nome))}</b>`).join('');
  const linha = $('statusLinha');
  if (S.db.tipo === 'local') { linha.className = ''; $('statusTxt').textContent = 'Modo de teste · só neste navegador'; }
  else if (!S.mesaOk) { linha.className = 'erro'; $('statusTxt').textContent = 'Sem acesso à mesa'; }
  else { linha.className = 'ok'; $('statusTxt').textContent = `Salvo · ${gente.length || 1} conectado${gente.length > 1 ? 's' : ''}`; }
}

function renderTudo() {
  renderCena(); renderItens(); renderPainel(); renderCabecalho(); atualizarCartaoCelular();
}

/* ==========================================================================
   LIGAÇÕES COM O BANCO
   ========================================================================== */
function carregarItens() {
  const cena = cenaMostrada();
  const id = cena ? cena.id : null;
  const chave = id + '|' + S.mestre;
  if (S.itensDe === chave) return;
  if (S.desligaItens) { S.desligaItens(); S.desligaItens = null; }
  S.itensDe = chave;
  S.itens = new Map();
  els.forEach((el) => el.remove()); els.clear();
  if (!id) { agendar('itens'); agendar('painel'); return; }
  S.desligaItens = S.db.itens.ouvir(id, { ocultos: S.mestre }, (lista) => {
    const novo = new Map();
    lista.forEach((i) => novo.set(i.id, i));
    S.itens = novo;
    if (S.sel && !novo.has(S.sel)) S.sel = null;
    agendar('itens');
    if (!(gesto && gesto.tipo === 'item')) { agendar('painel'); atualizarCartaoCelular(); }
    espelharVida(); observarFichasProprias();
  });
}

function ligarBanco() {
  S.db.estado.ouvir((e) => { S.estado = e || {}; agendar('painel'); agendar('cabeca'); });
  S.db.cenas.ouvir((lista) => {
    S.cenas = lista;
    if (S.cenaVistaId && !lista.some((c) => c.id === S.cenaVistaId)) S.cenaVistaId = null;
    if (!S.cenaVistaId && S.mestre) { const a = lista.find((c) => c.ativa); S.cenaVistaId = a ? a.id : (lista[0] ? lista[0].id : null); }
    carregarItens();
    renderTudo();
  });
  S.db.presenca.ouvir((l) => { S.presenca = l; agendar('cabeca'); });
  if (S.mestre) {
    S.db.convite.ouvir((c) => { S.convite = c; agendar('painel'); });
    S.db.membros.ouvir((l) => { S.membros = l; agendar('painel'); });
    S.desligaFichas = S.db.fichas.ouvirTodas((l) => { S.fichas = l; espelharVida(); agendar('painel'); });
  }
}

function baterPresenca() {
  if (!S.mesaOk) return;
  S.db.presenca.bater({ nome: S.nome || 'Jogador', sigla: sigla(S.nome || 'Jogador'), cor: S.mestre ? '#CC7A00' : corDe(S.uid), mestre: S.mestre });
}

/* ==========================================================================
   INÍCIO
   ========================================================================== */
async function iniciar() {
  // 1) escolhe o banco: Firebase (link da Artemis) ou modo de teste
  let sessao = null;
  try { sessao = await abrirSessao(); } catch (e) { console.error(e); sessao = { erro: 'Não consegui conectar à Artemis. Recarregue a página.' }; }
  if (sessao && sessao.convite) sessao = await pedirNomeConvite(sessao);

  if (sessao && sessao.erro) {
    S.db = criarLocal(); S.mesaOk = false; S.mestre = false;
    $('statusLinha').className = 'erro'; $('statusTxt').textContent = sessao.erro;
  } else if (sessao) {
    S.sessao = sessao; S.db = criarFirebase(sessao);
    S.uid = sessao.uid; S.mestre = sessao.mestre; S.mesaOk = sessao.mesa;
    const resumo = ler('bhcResumo_v1') || {};
    S.nome = sessao.nome || resumo.nome || (sessao.mestre ? 'Mestre' : 'Jogador');
  } else {
    S.db = criarLocal(); S.uid = 'local'; S.mestre = true; S.mesaOk = true;
    const resumo = ler('bhcResumo_v1') || {};
    S.nome = resumo.nome || 'Você';
    $('btnLimparLocal').hidden = false;
  }
  if (!S.mesaOk) { S.mestre = false; }

  // 2) liga a tela
  montarTela();
  if (!S.mesaOk) { renderTudo(); avisos(); return; }
  ligarBanco();
  baterPresenca();
  setInterval(baterPresenca, 30000);
  setInterval(() => agendar('cabeca'), 20000);
  registrarEntrada();
  if (S.mestre) S.db.midia.limparAntigas();
  if (location.hash === '#fichas' && S.mestre) { S.aba = 'fichas'; abrirPainel(true); renderPainel(); }
  $('gavetaFim').textContent = S.db.tipo === 'local'
    ? 'Modo de teste: tudo fica só neste navegador. Para jogar com o grupo, abra o link do comando /mesa no Discord.'
    : S.sessao && S.sessao.convidado
      ? 'Você entrou pelo convite do mestre. Se o mestre pôr um boneco para você, use Meu token na barra para escolher a imagem dele.'
      : 'Conectado à Artemis. As mudanças aparecem para todo mundo na hora.';
}

function registrarEntrada() {
  if (S.db.tipo === 'local') return;
  try {
    const k = 'bhcMesaEntrou';
    const ult = Number(sessionStorage.getItem(k) || 0);
    if (Date.now() - ult < 10 * 60 * 1000) return;
    sessionStorage.setItem(k, String(Date.now()));
  } catch (e) { /* sem sessionStorage: registra mesmo assim */ }
  S.db.atividade.registrar(`${S.nome || 'Alguém'} entrou na mesa`);
}

function montarTela() {
  // ferramentas
  document.querySelectorAll('#ferr [data-tool]').forEach((b) => b.addEventListener('click', () => definirFerramenta(b.dataset.tool)));
  $('btnPainel').addEventListener('click', () => abrirPainel(!S.painelAberto));
  $('btnFecharPainel').addEventListener('click', () => abrirPainel(false));
  document.querySelectorAll('[data-so-mestre]').forEach((b) => { b.hidden = !S.mestre; });
  document.querySelectorAll('[data-so-jogador]').forEach((b) => { b.hidden = S.mestre; });
  $('blocoVer').hidden = !S.mestre;

  // névoa: modos, pincel, revelar/cobrir tudo
  $('segNevoa').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nm]'); if (!b) return;
    S.nevoa.modo = b.dataset.nm;
    $('segNevoa').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('pincelNevoa').addEventListener('input', (e) => { S.nevoa.larg = Number(e.target.value) || 90; });
  $('nevoaRevTudo').addEventListener('click', () => dialogoConfirmar('Revelar tudo?', 'Os jogadores passam a ver o mapa inteiro.', 'Revelar tudo', () => nevoaTudo(true), 'verm'));
  $('nevoaCobTudo').addEventListener('click', () => dialogoConfirmar('Cobrir tudo?', 'O mapa inteiro volta a ficar escondido dos jogadores.', 'Cobrir tudo', () => nevoaTudo(false)));

  // soltar arquivo na mesa / colar imagem (só o mestre)
  tela().addEventListener('dragover', (e) => { if (S.mestre && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  tela().addEventListener('drop', (e) => {
    if (!S.mestre || !e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    arquivoParaMesa(e.dataTransfer.files[0], paraMundo(e.clientX, e.clientY));
  });
  document.addEventListener('paste', (e) => {
    if (!S.mestre || !S.mesaOk || (e.target.closest && e.target.closest('input, textarea'))) return;
    const f = e.clipboardData && e.clipboardData.files && e.clipboardData.files[0];
    if (f) { e.preventDefault(); arquivoParaMesa(f, centroDaTela()); }
  });

  // abas e visão
  $('abas').addEventListener('click', (e) => { const b = e.target.closest('[data-aba]'); if (b) { S.aba = b.dataset.aba; renderPainel(); } });
  $('segVer').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ver]'); if (!b) return;
    S.ver = b.dataset.ver; S.sel = null; carregarItens(); renderTudo();
  });
  $('painel').addEventListener('click', aoClicarPainel);
  $('cartaoSel').addEventListener('click', aoClicarPainel);

  // zoom
  $('zMais').addEventListener('click', () => { const r = tela().getBoundingClientRect(); zoomEm(r.left + r.width / 2, r.top + r.height / 2, S.vp.z * 1.25); });
  $('zMenos').addEventListener('click', () => { const r = tela().getBoundingClientRect(); zoomEm(r.left + r.width / 2, r.top + r.height / 2, S.vp.z / 1.25); });
  $('zAjustar').addEventListener('click', ajustar);

  // desenho
  const cores = $('coresDesenho');
  cores.innerHTML = CORES_DESENHO.map((c) => `<button type="button" data-v="${c}" style="background:${c}" class="${c === S.desenho.cor ? 'on' : ''}" aria-label="Cor ${c}"></button>`).join('');
  cores.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; S.desenho.cor = b.dataset.v; cores.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
  $('espessura').addEventListener('input', (e) => { S.desenho.larg = Number(e.target.value) || 4; });

  // tela
  const t = tela();
  t.addEventListener('pointerdown', aoApertar);
  t.addEventListener('pointermove', aoMover);
  t.addEventListener('pointerup', aoSoltar);
  t.addEventListener('pointercancel', aoSoltar);
  t.addEventListener('wheel', aoRodar, { passive: false });
  t.addEventListener('dblclick', (e) => {
    const el = e.target.closest('.nt'); if (el) abrirEdicaoNota(el.dataset.id);
  });
  window.addEventListener('resize', () => { if (!S.mapa.ok) ajustar(); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'Escape') { selecionar(null); definirFerramenta('sel'); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && itemSel() && podeApagar(itemSel())) {
      const it = itemSel(); const c = cenaMostrada();
      if (c) apagarItem(it, c);
    } else if (e.key === 'v') definirFerramenta('sel');
    else if (e.key === 'h') definirFerramenta('mov');
    else if (e.key === 'n') definirFerramenta('note');
    else if (e.key === 'd') definirFerramenta('draw');
  });

  // menu
  const g = $('gaveta'), f = $('gavetaFundo');
  const abrirG = (v) => { g.hidden = !v; f.hidden = !v; };
  $('btnMenu').addEventListener('click', () => abrirG(g.hidden));
  f.addEventListener('click', () => abrirG(false));
  $('btnAjuda').addEventListener('click', () => { abrirG(false); dialogoAjuda(); });
  $('btnCampanha').hidden = !S.mestre || S.db.tipo === 'local';
  $('btnCampanha').addEventListener('click', () => { abrirG(false); dialogoCampanha(); });
  $('btnLimparLocal').addEventListener('click', () => {
    abrirG(false);
    dialogoConfirmar('Apagar a mesa de teste', 'Isso apaga cenas, bonecos, notas e desenhos do modo de teste deste navegador.', 'Apagar tudo', () => { try { localStorage.removeItem('bhcMesaLocal_v1'); } catch (e2) { /* tanto faz */ } location.reload(); });
  });

  definirFerramenta('sel');
  aplicarVp();
}

iniciar().catch((e) => { console.error(e); $('statusLinha').className = 'erro'; $('statusTxt').textContent = 'Algo deu errado. Recarregue a página.'; });

// ajuda para quem abre o console: nada aqui é segredo, só facilita testar
window.MesaBHC = { S, ativarCena, ajustar };
