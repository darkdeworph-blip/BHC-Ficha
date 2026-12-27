/* ==========================================================================
   FICHA UNIVERSAL — BLACK HOLE CLUB
   Lógica de montagem da ficha, interatividade e persistência (localStorage).
   Organizado em: 1) Dados  2) Utilitários  3) Construção do DOM
   4) Interatividade  5) Persistência  6) Inicialização
   ========================================================================== */

/* ==========================================================================
   1) DADOS — listas usadas para montar as linhas repetidas da ficha.
   Textos mantidos EXATAMENTE como na ficha original (inclusive grafias).
   ========================================================================== */

const SAUDE_STATES = [
  ['ileso', 'Ileso', '-'],
  ['machucado', 'Machucado', '0'],
  ['ferido', 'Ferido', '-1'],
  ['gravemente-ferido', 'Gravemente ferido', '-1'],
  ['multilado', 'Multilado', '-2'],
  ['incapaz', 'Incapaz', '-3'],
  ['imcapacitado', 'Imcapacitado', '-5'],
];

const SANIDADE_STATES = [
  ['lucido', 'Lúcido', '-'],
  ['inquieto', 'Inquieto', '0'],
  ['abalado', 'Abalado', '-1'],
  ['pertubado', 'Pertubado', '-1'],
  ['instavel', 'Instavel', '-2'],
  ['insano', 'Insano', '-3'],
  ['colapso-mental', 'Colapso mental', '-5'],
];

const ATTRIBUTES = {
  'Fisicos': ['Força', 'Destreza', 'Vigor'],
  'Sociais': ['Carisma', 'Manipulação', 'Aparencia'],
  'Mentais': ['Percepção', 'Inteligencia', 'Raciocionio'],
};

const SKILLS = {
  'Talentos': ['Alerta', 'Arte', 'Atletismo', 'Consciencia', 'Luta', 'Empatia', 'Expressão', 'Intimidação', 'Instrução', 'Manha', 'Lábia'],
  'Pericias': ['Artesanato', 'Condução', 'Etiqueta', 'Armas de fogo', 'Arter marciais', 'Meditação', 'Armas Branca', 'Pesquisa', 'Furtividade', 'Sobrevivencia', 'Tecnologia'],
  'Conhecimentos': ['Academicos', 'Computação', 'Cosmologia', 'Enigmas', 'Esoterismo', 'Investigação', 'Direito', 'Medicina', 'Ocultismo', 'Politica', 'Ciência'],
};

const DESCRIPTION_FIELDS = ['Idade', 'Altura', 'Data de Nascimento', 'Peso', 'Sexo', 'Cabelo', 'Nacionalidade', 'Olhos', 'Etnia'];
/* Tipos de dano: a arma tem um e a armadura pode proteger de vários. Para mudar a lista, é só editar aqui. */
const TIPOS_DANO = ['Cortante', 'Contundente', 'Perfurante', 'Balístico', 'Energia'];
const LIMITE_EVASAO = 10;      // teto da Evasão final (base + ajuste + escudo - armadura)
const MAX_DURABILIDADE = 12;   // quantidade de escudinhos na página 1

const STATE_KEY = 'bhcFichaUniversal_v1';
// Ficha aberta pela lista "Minhas fichas" (ficha.html?id=...): fica no IndexedDB, não no localStorage.
const FICHA_ID = window.FICHA_LOCAL_ID || null;
let fichaCarregada = !FICHA_ID; // no modo "Minhas fichas" só salva depois de carregar (senão apagaria a ficha com os padrões)

/* ==========================================================================
   2) UTILITÁRIOS
   ========================================================================== */

/** Converte um rótulo em uma chave estável, sem acentos/espaços. */
function slug(str) {
  return str
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Escapa uma chave para uso seguro em seletor [data-key="..."]. */
function keySelector(key) {
  if (window.CSS && CSS.escape) return `[data-key="${CSS.escape(key)}"]`;
  return `[data-key="${key.replace(/"/g, '\\"')}"]`;
}

/* ==========================================================================
   3) CONSTRUÇÃO DO DOM — gera as seções repetitivas a partir dos dados acima.
   ========================================================================== */

/** Cria o widget de pontos (5 círculos clicáveis) usado em toda a ficha. */
function createDots(key, max = 5) {
  const wrap = document.createElement('div');
  wrap.className = 'dots';
  wrap.dataset.key = key;
  wrap.dataset.value = '0';

  for (let i = 0; i < max; i++) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'dot';
    dot.dataset.index = String(i);
    dot.setAttribute('aria-label', `Nível ${i + 1}`);
    wrap.appendChild(dot);
  }

  wrap.addEventListener('click', (e) => {
    const dot = e.target.closest('.dot');
    if (!dot) return;
    const clicked = parseInt(dot.dataset.index, 10) + 1;
    const current = parseInt(wrap.dataset.value, 10) || 0;
    // Clicar no último ponto preenchido esvazia aquele ponto; caso
    // contrário, preenche até o ponto clicado.
    setDotsValue(wrap, current === clicked ? clicked - 1 : clicked);
    atualizarCombate();
    saveState();
  });

  return wrap;
}

function setDotsValue(wrap, value) {
  wrap.dataset.value = String(value);
  [...wrap.children].forEach((dot, i) => dot.classList.toggle('filled', i < value));
}

/** Monta as linhas de Saúde ou Sanidade (rótulo + modificador + caixa). */
function buildStatusRows(container, states, group) {
  states.forEach(([key, label, mod], i) => {
    const row = document.createElement('div');
    row.className = 'status-row' + (i % 2 === 1 ? ' stripe' : '');
    row.dataset.key = `status-${group}-${key}`;
    row.dataset.group = group;

    const labelEl = document.createElement('span');
    labelEl.className = 'status-label';
    labelEl.textContent = label;

    const modEl = document.createElement('span');
    modEl.className = 'status-mod';
    modEl.textContent = mod;

    const checkEl = document.createElement('span');
    checkEl.className = 'status-check';

    row.append(labelEl, modEl, checkEl);

    row.addEventListener('click', () => {
      const wasChecked = row.classList.contains('checked');
      container.querySelectorAll('.status-row').forEach((r) => r.classList.remove('checked'));
      if (!wasChecked) row.classList.add('checked');
      saveState();
    });

    container.appendChild(row);
  });
}

/** Monta uma linha de atributo/habilidade: rótulo editável + linha + pontos. */
function buildTraitRow(label, key, role) {
  const row = document.createElement('div');
  row.className = 'trait-row';
  row.dataset.role = role; // 'attribute' ou 'skill' — usado pela rolagem de dados
  row.dataset.rollKey = key;

  const labelEl = document.createElement('span');
  labelEl.className = 'trait-label';
  labelEl.contentEditable = 'true';
  labelEl.dataset.key = `${key}-label`;
  labelEl.textContent = label;
  // Um clique simples só seleciona a linha; edição do nome exige duplo clique.
  labelEl.addEventListener('mousedown', (e) => e.preventDefault());
  labelEl.addEventListener('dblclick', () => labelEl.focus());

  const fill = document.createElement('span');
  fill.className = 'trait-fill';

  const dots = createDots(`${key}-dots`);

  row.append(labelEl, fill, dots);

  // Clique na linha (exceto nos pontos, que têm seu próprio clique) seleciona para rolagem.
  row.addEventListener('click', (e) => {
    if (e.target.closest('.dots')) return; // clique nos pontos só ajusta o valor
    selectTraitRow(row);
  });

  return row;
}

function buildAttributesGrid() {
  const grid = document.getElementById('attributesGrid');
  Object.entries(ATTRIBUTES).forEach(([colName, items]) => {
    const col = document.createElement('div');
    col.className = 'attr-column';

    const heading = document.createElement('h3');
    heading.className = 'attr-column-heading';
    heading.textContent = colName;
    col.appendChild(heading);

    items.forEach((item) => {
      col.appendChild(buildTraitRow(item, `attr-${slug(colName)}-${slug(item)}`, 'attribute'));
    });

    grid.appendChild(col);
  });
}

function buildSkillsGrid() {
  const grid = document.getElementById('skillsGrid');
  Object.entries(SKILLS).forEach(([colName, items]) => {
    const col = document.createElement('div');
    col.className = 'skill-column';

    const heading = document.createElement('h3');
    heading.className = 'skill-column-heading';
    heading.textContent = colName;
    col.appendChild(heading);

    items.forEach((item) => {
      col.appendChild(buildTraitRow(item, `skill-${slug(colName)}-${slug(item)}`, 'skill'));
    });

    grid.appendChild(col);
  });
}

/** Monta linhas em branco (Outras características / Antecedentes). */
function buildBlankRows(containerId, count, keyPrefix, base) {
  const container = document.getElementById(containerId);
  for (let i = 0; i < count; i++) {
    const row = document.createElement('div');
    row.className = 'blank-row' + (base != null && i >= base ? ' so-completa' : '');

    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.key = `${keyPrefix}-${i}-texto`;

    row.append(input, createDots(`${keyPrefix}-${i}-dots`));
    container.appendChild(row);
  }
}

/** Monta as linhas de Qualidades ou Defeitos (nome + tipo + custo + ícone de descrição). */
function buildQDRows(containerId, keyPrefix, count, base) {
  const container = document.getElementById(containerId);
  const rotulo = keyPrefix === 'qualidade' ? 'Qualidade' : 'Defeito';
  for (let i = 0; i < count; i++) {
    const row = document.createElement('div');
    row.className = 'qd-row' + (base != null && i >= base ? ' so-completa' : '');

    const nomeWrap = document.createElement('div');
    nomeWrap.className = 'qd-nome-wrap';
    const nome = document.createElement('input');
    nome.type = 'text';
    nome.className = 'qd-nome';
    nome.dataset.key = `${keyPrefix}-${i}-nome`;
    const info = document.createElement('button');
    info.type = 'button';
    info.className = 'qd-info no-print';
    info.textContent = 'i';
    info.title = `Descrição (${rotulo} ${i + 1})`;
    info.setAttribute('aria-label', `Descrição da ${rotulo.toLowerCase()} ${i + 1}`);
    const desc = document.createElement('input');
    desc.type = 'text';
    desc.hidden = true;
    desc.dataset.key = `${keyPrefix}-${i}-desc`;
    nomeWrap.append(nome, info);
    nome.addEventListener('input', () => row.classList.toggle('com-nome', nome.value.trim() !== '' || desc.value.trim() !== ''));

    const tipo = document.createElement('input');
    tipo.type = 'text';
    tipo.dataset.key = `${keyPrefix}-${i}-tipo`;

    const custo = document.createElement('input');
    custo.type = 'text';
    custo.dataset.key = `${keyPrefix}-${i}-custo`;

    info.addEventListener('click', () => abrirQDPop(info, desc, nome, `${rotulo} ${i + 1}`));
    [nome, tipo, custo].forEach((el) => el.addEventListener('input', atualizarQDInfo));
    row.append(nomeWrap, tipo, custo, desc);
    container.appendChild(row);
  }
}

/* ---------- Descrição de cada Qualidade/Defeito: caixinha que abre pelo ícone "i" ---------- */
let qdPopAbertoEm = 0;
let qdPopAtual = null; // { info, desc, nome, rotulo }

function abrirQDPop(info, desc, nome, rotulo) {
  const pop = document.getElementById('qdPop');
  const txt = document.getElementById('qdPopTxt');
  qdPopAtual = { info, desc, nome, rotulo };
  qdPopAbertoEm = Date.now();
  document.getElementById('qdPopT').textContent = nome.value.trim() || rotulo;
  txt.value = desc.value;
  pop.hidden = false;
  const r = info.getBoundingClientRect();
  const w = Math.min(320, window.innerWidth - 16);
  pop.style.width = w + 'px';
  let left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + pop.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - pop.offsetHeight - 6);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  txt.focus();
}

function fecharQDPop() {
  const pop = document.getElementById('qdPop');
  if (pop) pop.hidden = true;
  qdPopAtual = null;
}

function wireQDPop() {
  const pop = document.getElementById('qdPop');
  const txt = document.getElementById('qdPopTxt');
  if (!pop) return;
  txt.addEventListener('input', () => {
    if (!qdPopAtual) return;
    qdPopAtual.desc.value = txt.value;
    qdPopAtual.desc.dispatchEvent(new Event('input', { bubbles: true }));
    atualizarQDInfo();
  });
  document.getElementById('qdPopFechar').addEventListener('click', fecharQDPop);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) fecharQDPop(); });
  document.addEventListener('mousedown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.qd-info'))) fecharQDPop();
  });
  window.addEventListener('scroll', () => { if (!pop.hidden && Date.now() - qdPopAbertoEm > 400) fecharQDPop(); }, { passive: true });
}

/** Marca os ícones "i" que já têm descrição e monta a lista que sai no fim das Anotações do PDF. */
function atualizarQDInfo() {
  const linhas = [];
  [['qualidade', 'Qualidades'], ['defeito', 'Defeitos']].forEach(([prefixo, titulo]) => {
    const itens = [];
    document.querySelectorAll(`.qd-row input[data-key^="${prefixo}-"][data-key$="-desc"]`).forEach((desc) => {
      const row = desc.closest('.qd-row');
      const tem = desc.value.trim() !== '';
      const info = row.querySelector('.qd-info');
      if (info) info.classList.toggle('tem', tem);
      row.classList.toggle('com-nome', tem || row.querySelector('.qd-nome').value.trim() !== '');
      if (!tem) return;
      const nome = row.querySelector('.qd-nome').value.trim() || '(sem nome)';
      const tipo = row.querySelector(`input[data-key="${desc.dataset.key.replace('-desc', '-tipo')}"]`).value.trim();
      const custo = row.querySelector(`input[data-key="${desc.dataset.key.replace('-desc', '-custo')}"]`).value.trim();
      const extra = [tipo, custo && `custo ${custo}`].filter(Boolean).join(', ');
      itens.push({ cab: nome + (extra ? ` (${extra})` : ''), txt: desc.value.trim() });
    });
    if (itens.length) linhas.push({ titulo, itens });
  });
  const recipientes = invLer();
  recipientes.forEach((r) => {
    const comDesc = r.it.filter((i) => i.d).map((i) => {
      const extra = [i.q > 1 ? '×' + i.q : '', i.e > 1 ? i.e + ' espaços' : ''].filter(Boolean).join(', ');
      return { cab: i.n + (extra ? ` (${extra})` : ''), txt: i.d };
    });
    if (comDesc.length) linhas.push({ titulo: 'Inventário' + (recipientes.length > 1 ? ' · ' + invNome(r) : ''), itens: comDesc });
  });
  const alvo = document.getElementById('notesQD');
  const page = document.getElementById('notesPage');
  if (alvo) {
    alvo.textContent = '';
    linhas.forEach(({ titulo, itens }) => {
      const h = document.createElement('div');
      h.className = 'nqd-t';
      h.textContent = titulo;
      alvo.appendChild(h);
      itens.forEach(({ cab, txt }) => {
        const p = document.createElement('div');
        p.className = 'nqd-i';
        const b = document.createElement('b');
        b.textContent = cab + ': ';
        p.append(b, document.createTextNode(txt));
        alvo.appendChild(p);
      });
    });
  }
  if (page) page.classList.toggle('tem-desc', linhas.length > 0);
}

/** Monta um bloco de campos rotulados (usado em Armamento/Armadura/Description). */
function buildLabeledField(label, key, extraClass) {
  const field = document.createElement('div');
  field.className = extraClass || 'weapon-field';

  const lbl = document.createElement('span');
  lbl.className = 'wf-label';
  lbl.textContent = label + ':';

  const input = document.createElement('input');
  input.type = 'text';
  input.dataset.key = key;

  field.append(lbl, input);
  return field;
}

/** Tabela de Combate (uma linha por arma) + faixa de Armadura, como no Mage.
 *  Colunas: Arma, Tipo, Atributo e Habilidade do acerto, Dano (ex.: 1d8), Alcance, Cadência, Pente + botões. */
const QTD_ARMAS = 5;
const COLUNAS_COMBATE = [
  { k: 'arma', t: 'Arma', w: 14.5 },
  { k: 'tipo', t: 'Tipo', w: 14.5, sel: 'dano' },
  { k: 'atributo', t: 'Atributo', w: 13, sel: 'attribute' },
  { k: 'habilidade', t: 'Habilidade', w: 14, sel: 'skill' },
  { k: 'dano', t: 'Dano', w: 9 },
  { k: 'alcance', t: 'Alcance', w: 8 },
  { k: 'cadencia', t: 'Cad.', w: 7 },
  { k: 'pente', t: 'Pente', w: 7 },
];

function buildWeaponsAndArmor() {
  const wrap = document.getElementById('weaponsGrid');

  const table = document.createElement('table');
  table.className = 'combat-table';

  const cg = document.createElement('colgroup');
  COLUNAS_COMBATE.forEach((c) => {
    const col = document.createElement('col');
    col.style.width = c.w + '%';
    cg.appendChild(col);
  });
  const colAc = document.createElement('col');
  colAc.style.width = '12%';
  colAc.className = 'no-print';
  cg.appendChild(colAc);
  table.appendChild(cg);

  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  COLUNAS_COMBATE.forEach((c) => {
    const th = document.createElement('th');
    th.textContent = c.t;
    trh.appendChild(th);
  });
  const thAc = document.createElement('th');
  thAc.className = 'no-print';
  thAc.textContent = 'Rolar';
  trh.appendChild(thAc);
  thead.appendChild(trh);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (let w = 0; w < QTD_ARMAS; w++) {
    const tr = document.createElement('tr');
    COLUNAS_COMBATE.forEach((c) => {
      const td = document.createElement('td');
      if (c.sel) {
        const sel = document.createElement('select');
        sel.className = 'weapon-select';
        sel.required = true;
        sel.dataset.key = `arma-${w}-${c.k}`;
        if (c.sel === 'dano') {
          sel.innerHTML = '<option value="">Tipo...</option>' + TIPOS_DANO.map((t) => `<option value="${t}">${t}</option>`).join('');
          sel.setAttribute('aria-label', `Tipo de dano (arma ${w + 1})`);
        } else {
          sel.dataset.role = c.sel;
          sel.setAttribute('aria-label', `${c.t} do acerto (arma ${w + 1})`);
        }
        td.appendChild(sel);
      } else {
        const input = document.createElement('input');
        input.type = 'text';
        input.dataset.key = `arma-${w}-${c.k}`;
        input.setAttribute('aria-label', `${c.t} (arma ${w + 1})`);
        td.appendChild(input);
      }
      tr.appendChild(td);
    });
    const tdAc = document.createElement('td');
    tdAc.className = 'no-print c-acoes';
    const acoes = document.createElement('div');
    acoes.className = 'weapon-acoes';
    [['atacar', 'Atacar', 'Rola o acerto com o Atributo e a Habilidade escolhidos'], ['dano', 'Dano', 'Rola só o dado de dano da arma']].forEach(([acao, texto, dica]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'weapon-roll-btn';
      b.dataset.arma = String(w);
      b.dataset.acao = acao;
      b.textContent = texto;
      b.title = dica;
      acoes.appendChild(b);
    });
    tdAc.appendChild(acoes);
    tr.appendChild(tdAc);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);

  document.getElementById('armaduraGrid').appendChild(buildArmorTable());

  preencherSelectsDeTracos();
}

/** Armadura da página 2: tabela no mesmo estilo do Combate, tudo texto livre.
 *  Os números daqui (Redução, Durab., Pen., Aj. Evasão, Escudo) alimentam Evasão, Armadura e Durabilidade da página 1. */
const COLUNAS_ARMADURA = [
  { k: 'armadura-nome', t: 'Armadura', w: 14 },
  { k: 'armadura-tipo', t: 'Protege de', w: 22 },
  { k: 'armadura-descricao', t: 'Descrição', w: 17 },
  { k: 'armadura-protecao', t: 'Red.', w: 7, num: true, dica: 'Redução: quanto cada golpe sofrido tira do dano' },
  { k: 'armadura-durabilidade', t: 'Durab.', w: 8, num: true, dica: 'Pontos de Durabilidade (0 a ' + MAX_DURABILIDADE + '): cada golpe marca 1' },
  { k: 'armadura-penalidade', t: 'Pen.', w: 7, num: true, dica: 'Penalidade na Evasão causada pela armadura' },
  { k: 'evasao-ajuste', t: 'Aj. Ev.', w: 8, num: true, sinal: true, dica: 'Bônus ou penalidade na Evasão vindos de Qualidades, Defeitos e poderes (pode ser negativo)' },
];

function buildArmorTable() {
  const table = document.createElement('table');
  table.className = 'combat-table armor-table';
  const cg = document.createElement('colgroup');
  COLUNAS_ARMADURA.forEach((c) => { const col = document.createElement('col'); col.style.width = c.w + '%'; cg.appendChild(col); });
  const colEsc = document.createElement('col'); colEsc.style.width = '8%'; cg.appendChild(colEsc);
  const colAc = document.createElement('col'); colAc.style.width = '10%'; colAc.className = 'no-print'; cg.appendChild(colAc);
  table.appendChild(cg);

  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  COLUNAS_ARMADURA.forEach((c) => { const th = document.createElement('th'); th.textContent = c.t; if (c.dica) th.title = c.dica; trh.appendChild(th); });
  const thEsc = document.createElement('th'); thEsc.textContent = 'Escudo'; thEsc.title = 'Usando escudo: +1 de Evasão'; trh.appendChild(thEsc);
  const thAc = document.createElement('th'); thAc.className = 'no-print'; thAc.textContent = 'Reparo'; trh.appendChild(thAc);
  thead.appendChild(trh);
  table.appendChild(thead);

  /** Campos de texto de uma linha da tabela; a 2ª linha usa chaves "armadura2-..." */
  const campos = (tr, segunda) => {
    COLUNAS_ARMADURA.forEach((c) => {
      const td = document.createElement('td');
      if (segunda && c.k === 'evasao-ajuste') { td.className = 'c-vazio'; tr.appendChild(td); return; }
      const input = document.createElement('input');
      input.type = 'text';
      input.dataset.key = segunda ? c.k.replace('armadura-', 'armadura2-') : c.k;
      input.setAttribute('aria-label', c.t + (segunda ? ' (2ª peça)' : ''));
      if (c.num) {
        input.inputMode = c.sinal ? 'text' : 'numeric';
        input.maxLength = 3;
        input.classList.add('num-centro');
        input.addEventListener('input', () => {
          const limpo = c.sinal ? input.value.replace(/(?!^-)[^\d]/g, '').replace(/^(-?)0+(?=\d)/, '$1') : input.value.replace(/[^\d]/g, '');
          if (limpo !== input.value) input.value = limpo;
        });
      }
      td.appendChild(input);
      tr.appendChild(td);
    });
  };
  const tr = document.createElement('tr');
  campos(tr, false);

  const tdEsc = document.createElement('td');
  tdEsc.className = 'c-escudo';
  const escudo = document.createElement('button');
  escudo.type = 'button';
  escudo.className = 'chip chip-escudo';
  escudo.id = 'chipEscudo';
  escudo.textContent = '+1';
  escudo.title = 'Usando escudo: +1 de Evasão';
  escudo.setAttribute('aria-pressed', 'false');
  const escHid = document.createElement('input');
  escHid.type = 'text'; escHid.hidden = true; escHid.dataset.key = 'armadura-escudo';
  escudo.addEventListener('click', () => {
    escHid.value = escHid.value === '1' ? '' : '1';
    escHid.dispatchEvent(new Event('input', { bubbles: true }));
    atualizarCombate();
  });
  tdEsc.append(escudo, escHid);
  tr.appendChild(tdEsc);

  const tdAc = document.createElement('td');
  tdAc.className = 'no-print c-acoes';
  const rep = document.createElement('button');
  rep.type = 'button';
  rep.className = 'weapon-roll-btn';
  rep.id = 'btnReparar';
  rep.textContent = 'Reparar';
  rep.title = 'Limpa todos os pontos de Durabilidade marcados';
  rep.addEventListener('click', () => {
    if (numeroDoCampo('armadura-marcas') === 0) return;
    if (!window.confirm('Reparar a armadura? Todos os pontos de Durabilidade marcados serão limpos.')) return;
    definirCampo('armadura-marcas', '');
    atualizarCombate();
  });
  const wrapAc = document.createElement('div');
  wrapAc.className = 'weapon-acoes';
  wrapAc.appendChild(rep);
  tdAc.appendChild(wrapAc);
  const marcasHid = document.createElement('input');
  marcasHid.type = 'text'; marcasHid.hidden = true; marcasHid.dataset.key = 'armadura-marcas';
  tdAc.appendChild(marcasHid);
  tr.appendChild(tdAc);

  const tr2 = document.createElement('tr');
  campos(tr2, true);
  const tdV1 = document.createElement('td'); tdV1.className = 'c-vazio';
  const tdV2 = document.createElement('td'); tdV2.className = 'c-vazio no-print';
  tr2.append(tdV1, tdV2);

  const tbody = document.createElement('tbody');
  tbody.append(tr, tr2);
  table.appendChild(tbody);
  return table;
}

/* ==========================================================================
   INVENTÁRIO POR RECIPIENTES
   Cada recipiente (bolsos, mochila, maleta...) tem os próprios espaços, nome,
   tamanho e imagem. Os bolsos já vêm na ficha e não se apagam. Cada item ocupa
   N espaços e aparece como uma placa que atravessa as casas da grade. Tudo fica
   num único campo escondido (JSON) e salva junto com a ficha. Na tela só a aba
   aberta aparece; no papel saem todos os recipientes, um abaixo do outro.
   ========================================================================== */
const BOLSA_COLS = 6;
const BOLSA_TAMANHOS = [['4', 'Compacta · 4'], ['6', 'Pequena · 6'], ['10', 'Média · 10'], ['14', 'Grande · 14'], ['20', 'Ampla · 20'], ['p', 'Personalizada']];
const INV_MAX = 5;
/** Materiais para pintar o fundo dos espaços (nome, cor). O primeiro é "sem cor". */
const INV_MATERIAIS = [['Sem cor', ''], ['Couro', '#7a4a24'], ['Lona', '#55663a'], ['Tecido azul', '#2f4f7a'], ['Nylon', '#4b4f55'], ['Metal', '#8a929c'], ['Vinho', '#7a2a2f'], ['Madeira', '#a07a45'], ['Areia', '#b8aa86']];
const BOLSOS_ID = 'bolsos';
let invAtivo = null;
let invConfirmaTimer = null;
let bolsaEditando = -1;
let bolsaOrigem = null;
let bolsaEsp = 1;

function bolsaEl(id) { return document.getElementById(id); }

function invPadrao() {
  return [
    { id: BOLSOS_ID, n: 'Bolsos', c: 3, p: false, k: '', img: '', it: [] },
    { id: 'm1', n: 'Mochila', c: 10, p: false, k: '', img: '', it: [] },
  ];
}

function invItem(i) {
  return {
    n: String(i.n).slice(0, 60),
    q: Math.max(1, parseInt(i.q, 10) || 1),
    e: Math.min(60, Math.max(1, parseInt(i.e, 10) || 1)),
    d: typeof i.d === 'string' ? i.d : '',
  };
}

/** Lê e limpa a lista de recipientes guardada no campo escondido. */
function invLer() {
  const campo = bolsaEl('invBolsas');
  if (!campo || !campo.value) return invPadrao();
  let v;
  try { v = JSON.parse(campo.value); } catch (_) { return invPadrao(); }
  if (!Array.isArray(v)) return invPadrao();
  const vistos = new Set();
  const lista = [];
  v.forEach((r) => {
    if (!r || typeof r !== 'object') return;
    const id = typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(r.id) ? r.id : '';
    if (!id || vistos.has(id)) return;
    vistos.add(id);
    const fixo = id === BOLSOS_ID;
    lista.push({
      id,
      n: fixo ? 'Bolsos' : String(r.n || '').slice(0, 40),
      c: Math.min(fixo ? 10 : 60, Math.max(1, parseInt(r.c, 10) || (fixo ? 3 : 10))),
      p: !fixo && !!r.p,
      k: typeof r.k === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.k) ? r.k : '',
      img: !fixo && typeof r.img === 'string' && r.img.indexOf('data:image/') === 0 ? r.img : '',
      it: Array.isArray(r.it) ? r.it.filter((i) => i && typeof i.n === 'string').map(invItem) : [],
    });
  });
  const iB = lista.findIndex((r) => r.id === BOLSOS_ID);
  if (iB > 0) lista.unshift(lista.splice(iB, 1)[0]);
  if (iB < 0) lista.unshift(invPadrao()[0]);
  return lista.slice(0, INV_MAX);
}

/** Aplica uma mudança num recipiente, grava no campo escondido e (por padrão) redesenha. */
function invEditar(id, fn, redesenhar = true) {
  const campo = bolsaEl('invBolsas');
  if (!campo) return;
  const lista = invLer();
  const r = lista.find((x) => x.id === id);
  if (!r) return;
  fn(r, lista);
  campo.value = JSON.stringify(lista);
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  if (redesenhar) renderBolsa();
}

const invNome = (r) => r.n || (r.id === BOLSOS_ID ? 'Bolsos' : 'Recipiente');
const invUsados = (r) => r.it.reduce((s, i) => s + i.e, 0);
const invTamanhoPadrao = (r) => !r.p && BOLSA_TAMANHOS.some(([v]) => v !== 'p' && parseInt(v, 10) === r.c);

function buildBolsa() {
  const wrap = bolsaEl('inventarioGrid');
  if (!wrap) return;
  wrap.classList.remove('combat-wrap');
  wrap.innerHTML = `
    <div class="inv-abas no-print" id="invAbas" role="tablist" aria-label="Recipientes do inventário"></div>
    <div class="inv-paineis" id="invPaineis"></div>
    <input type="text" id="invBolsas" data-key="inv-bolsas" hidden>`;
  wireBolsaDialogo();
  renderBolsa();
}

function invCriarAba(r, lista) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.id = r.id;
  b.setAttribute('role', 'tab');
  const usados = invUsados(r);
  const ativa = r.id === invAtivo;
  b.setAttribute('aria-selected', ativa ? 'true' : 'false');
  b.className = 'inv-aba' + (ativa ? ' ativa' : '') + (usados > r.c ? ' cheia' : '');
  const t = document.createElement('span');
  t.className = 't';
  t.textContent = invNome(r);
  const n = document.createElement('span');
  n.className = 'n';
  n.textContent = `${usados}/${r.c}`;
  b.append(t, n);
  b.addEventListener('click', () => { invAtivo = r.id; renderBolsa(); });
  return b;
}

function invCriarPainel(r) {
  const fixo = r.id === BOLSOS_ID;
  const usados = invUsados(r);
  const painel = document.createElement('div');
  painel.className = 'inv-painel' + (r.id === invAtivo ? ' ativa' : '');
  painel.dataset.id = r.id;
  const opcoes = BOLSA_TAMANHOS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  painel.innerHTML = `
    <div class="bolsa${fixo ? ' bolsa-fixo' : ''}">
      ${fixo ? '' : `
      <div class="bolsa-lado">
        <button class="bolsa-img" type="button" aria-label="Enviar imagem do recipiente">
          <img class="bolsa-foto" alt="">
          <span class="bolsa-img-txt">Imagem<br>do recipiente</span>
        </button>
        <input class="bolsa-arquivo" type="file" accept="image/*" hidden>
        <div class="bolsa-ctl no-print">
          <button type="button" class="bolsa-link bolsa-tirar-img">Tirar imagem</button>
        </div>
      </div>`}
      <div class="bolsa-dir">
        <div class="bolsa-cab">
          ${fixo
            ? '<span class="bolsa-nome bolsa-nome-fixo">Bolsos</span>'
            : `<input type="text" class="bolsa-nome" data-inv-foco="nome" placeholder="Nome (maleta, caixa, mochila...)" aria-label="Nome do recipiente" maxlength="40">`}
          ${fixo ? '' : `<select class="bolsa-cap" aria-label="Tamanho do recipiente">${opcoes}</select>`}
          ${fixo ? '<span class="bolsa-rot">espaços</span>' : ''}
          <input type="text" class="bolsa-perso" data-inv-foco="cap" inputmode="numeric" aria-label="${fixo ? 'Espaços dos bolsos' : 'Espaços do recipiente personalizado'}">
          <span class="bolsa-cont"></span>
          ${fixo ? '' : '<button type="button" class="bolsa-x no-print" title="Remover recipiente" aria-label="Remover recipiente">×</button>'}
        </div>
        <div class="bolsa-grade"></div>
        <div class="bolsa-aviso"></div>
        <div class="bolsa-mat no-print"><span class="bolsa-rot">Material</span></div>
      </div>
    </div>`;

  const q = (s) => painel.querySelector(s);
  // cabeçalho
  const perso = q('.bolsa-perso');
  perso.value = r.c;
  if (!fixo) {
    q('.bolsa-nome').value = r.n;
    const sel = q('.bolsa-cap');
    sel.value = invTamanhoPadrao(r) ? String(r.c) : 'p';
    perso.style.display = sel.value === 'p' ? '' : 'none';
    q('.bolsa-nome').addEventListener('input', (e) => {
      const valor = e.target.value;
      invEditar(r.id, (x) => { x.n = valor.slice(0, 40); }, false);
      const aba = bolsaEl('invAbas') && bolsaEl('invAbas').querySelector(`.inv-aba[data-id="${r.id}"] .t`);
      if (aba) aba.textContent = valor.trim() || 'Recipiente';
    });
    sel.addEventListener('change', () => {
      invEditar(r.id, (x) => {
        if (sel.value === 'p') x.p = true;
        else { x.p = false; x.c = parseInt(sel.value, 10) || x.c; }
      });
    });
  }
  perso.addEventListener('input', () => {
    const n = Math.min(fixo ? 10 : 60, Math.max(1, parseInt(perso.value, 10) || 1));
    invEditar(r.id, (x) => { x.c = n; if (!fixo) x.p = true; });
  });

  // lado esquerdo (imagem e controles)
  if (!fixo) {
    const btn = q('.bolsa-img');
    const foto = q('.bolsa-foto');
    const arq = q('.bolsa-arquivo');
    if (r.img) { foto.src = r.img; btn.classList.add('has-photo'); }
    btn.addEventListener('click', () => arq.click());
    arq.addEventListener('change', () => {
      const file = arq.files && arq.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const tmp = new Image();
        tmp.onload = () => invEditar(r.id, (x) => { x.img = resizeImageToDataUrl(tmp, 360); });
        tmp.onerror = () => { q('.bolsa-img-txt').textContent = 'Não foi possível ler a imagem'; };
        tmp.src = e.target.result;
      };
      reader.readAsDataURL(file);
      arq.value = '';
    });
    const tirar = q('.bolsa-tirar-img');
    tirar.style.display = r.img ? '' : 'none';
    tirar.addEventListener('click', () => invEditar(r.id, (x) => { x.img = ''; }));
    const rem = q('.bolsa-x');
    rem.addEventListener('click', () => {
      const n = r.it.length;
      if (n && !rem.classList.contains('confirmar')) {
        rem.classList.add('confirmar');
        rem.textContent = `apagar ${n} ${n === 1 ? 'item' : 'itens'}?`;
        clearTimeout(invConfirmaTimer);
        invConfirmaTimer = setTimeout(() => {
          rem.classList.remove('confirmar');
          rem.textContent = '×';
        }, 4000);
        return;
      }
      clearTimeout(invConfirmaTimer);
      invEditar(r.id, (x, lista) => { lista.splice(lista.indexOf(x), 1); });
    });
  }

  // material: cor de fundo dos espaços vazios, para lembrar do que é feito o recipiente
  const grade = q('.bolsa-grade');
  if (r.k) grade.style.setProperty('--slot', r.k);
  const mat = q('.bolsa-mat');
  INV_MATERIAIS.forEach(([nome, cor]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bolsa-amostra' + (cor === r.k ? ' on' : '') + (cor ? '' : ' nenhum');
    if (cor) b.style.background = cor;
    b.title = nome;
    b.setAttribute('aria-label', 'Material: ' + nome);
    b.addEventListener('click', () => invEditar(r.id, (x) => { x.k = cor; }));
    mat.appendChild(b);
  });
  const livre = document.createElement('input');
  livre.type = 'color';
  livre.className = 'bolsa-cor';
  livre.value = r.k || '#555555';
  livre.title = 'Outra cor';
  livre.setAttribute('aria-label', 'Outra cor');
  livre.addEventListener('input', () => grade.style.setProperty('--slot', livre.value));
  livre.addEventListener('change', () => invEditar(r.id, (x) => { x.k = livre.value; }));
  mat.appendChild(livre);

  // grade: casas seguidas do mesmo item viram uma placa só
  const max = r.c;
  const casas = [];
  r.it.forEach((it, i) => { for (let k = 0; k < it.e; k++) casas.push(i); });
  while (casas.length < max) casas.push(-1);
  let n = 0;
  while (n < casas.length) {
    const idx = casas[n];
    if (idx < 0) {
      const v = document.createElement('button');
      v.type = 'button';
      v.className = 'bolsa-vazio';
      v.setAttribute('aria-label', 'Adicionar item');
      v.innerHTML = '<span>+</span>';
      v.addEventListener('click', () => abrirBolsaDialogo(r.id, -1));
      grade.appendChild(v);
      n++;
      continue;
    }
    let len = 1;
    while (n + len < casas.length && casas[n + len] === idx && (n + len) % BOLSA_COLS !== 0 && n + len !== max) len++;
    const it = r.it[idx];
    const comeco = n === 0 || casas[n - 1] !== idx;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bolsa-item' + (comeco ? '' : ' cont') + (n >= max ? ' excesso' : '');
    b.style.gridColumn = `span ${len}`;
    b.title = it.n + (it.d ? ' — ' + it.d : '');
    const nome = document.createElement('span');
    nome.className = 'b-nome';
    nome.textContent = (comeco ? '' : '↳ ') + it.n;
    b.appendChild(nome);
    const info = [it.q > 1 ? '×' + it.q : '', comeco && it.e > 1 ? it.e + ' espaços' : ''].filter(Boolean).join(' · ');
    if (info) {
      const inf = document.createElement('span');
      inf.className = 'b-info';
      inf.textContent = info;
      b.appendChild(inf);
    }
    b.addEventListener('click', () => abrirBolsaDialogo(r.id, idx));
    grade.appendChild(b);
    n += len;
  }

  const cont = q('.bolsa-cont');
  cont.textContent = `${usados} / ${max}`;
  cont.classList.toggle('cheia', usados > max);
  const aviso = q('.bolsa-aviso');
  aviso.textContent = fixo ? 'Bolsos cheios demais: algo pode cair' : 'Sobrecarregado: −1 de Evasão';
  aviso.classList.toggle('on', usados > max);
  return painel;
}

function renderBolsa() {
  const abas = bolsaEl('invAbas');
  const paineis = bolsaEl('invPaineis');
  if (!abas || !paineis) return;
  const lista = invLer();
  if (!lista.some((r) => r.id === invAtivo)) invAtivo = (lista.find((r) => r.id !== BOLSOS_ID) || lista[0]).id;

  // guarda o foco (para não perder o cursor ao digitar o número de espaços)
  const foco = document.activeElement;
  let marca = null;
  if (foco && foco.dataset && foco.dataset.invFoco && paineis.contains(foco)) {
    marca = { id: foco.closest('.inv-painel').dataset.id, k: foco.dataset.invFoco, s: foco.selectionStart, e: foco.selectionEnd };
  }

  // no papel todos os recipientes saem empilhados: se não couberem, a grade fica mais apertada
  let alturaMm = 9;
  lista.forEach((r) => {
    const linhas = Math.max(1, Math.ceil(Math.max(r.c, invUsados(r)) / BOLSA_COLS));
    alturaMm += Math.max(5 + linhas * 11.7, r.id === BOLSOS_ID ? 0 : 19) + 2.4;
  });
  bolsaEl('inventarioGrid').classList.toggle('inv-apertado', alturaMm > 104);

  abas.textContent = '';
  paineis.textContent = '';
  lista.forEach((r) => {
    abas.appendChild(invCriarAba(r, lista));
    paineis.appendChild(invCriarPainel(r));
  });
  if (lista.length < INV_MAX) {
    const nova = document.createElement('button');
    nova.type = 'button';
    nova.className = 'inv-aba nova';
    nova.textContent = '+ Recipiente';
    nova.addEventListener('click', () => {
      const id = 'm' + (1 + Math.max(0, ...lista.map((r) => parseInt(String(r.id).slice(1), 10) || 0)));
      invEditar(BOLSOS_ID, (x, l) => { l.push({ id, n: '', c: 6, p: false, k: '', img: '', it: [] }); }, false);
      invAtivo = id;
      renderBolsa();
      const nm = document.querySelector(`.inv-painel[data-id="${id}"] .bolsa-nome`);
      if (nm) nm.focus();
    });
    abas.appendChild(nova);
  }

  if (marca) {
    const alvo = paineis.querySelector(`.inv-painel[data-id="${marca.id}"] [data-inv-foco="${marca.k}"]`);
    if (alvo) {
      alvo.focus();
      try { alvo.setSelectionRange(marca.s, marca.e); } catch (_) { /* campo sem seleção */ }
    }
  }
  atualizarQDInfo();
}

function atualizarEspacosDialogo() {
  bolsaEl('bfEsp').textContent = bolsaEsp;
  const lista = invLer();
  const dest = lista.find((x) => x.id === bolsaEl('bfOnde').value) || lista[0];
  let usados = invUsados(dest);
  if (bolsaEditando >= 0 && dest.id === bolsaOrigem && dest.it[bolsaEditando]) usados -= dest.it[bolsaEditando].e;
  const livre = dest.c - usados - bolsaEsp;
  bolsaEl('bfLivres').textContent = livre >= 0 ? `${livre} livre${livre === 1 ? '' : 's'} depois` : `passa ${-livre} do limite`;
  bolsaEl('bfLivres').classList.toggle('passa', livre < 0);
}

function abrirBolsaDialogo(id, i) {
  const dlg = bolsaEl('bolsaDlg');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  const lista = invLer();
  const r = lista.find((x) => x.id === id);
  if (!r) return;
  bolsaOrigem = id;
  bolsaEditando = i;
  const it = r.it[i] || { n: '', q: 1, e: 1, d: '' };
  bolsaEl('bolsaDlgT').textContent = i >= 0 ? 'Editar item' : 'Novo item';
  bolsaEl('bfNome').value = it.n;
  bolsaEl('bfQtd').value = it.q;
  bolsaEl('bfDesc').value = it.d;
  bolsaEsp = it.e;
  const sel = bolsaEl('bfOnde');
  sel.textContent = '';
  lista.forEach((x) => {
    const o = document.createElement('option');
    o.value = x.id;
    o.textContent = invNome(x);
    sel.appendChild(o);
  });
  sel.value = id;
  sel.closest('label').style.display = lista.length > 1 ? '' : 'none';
  bolsaEl('bfApagar').style.visibility = i >= 0 ? 'visible' : 'hidden';
  bolsaEl('bfEsq').style.visibility = bolsaEl('bfDir').style.visibility = i >= 0 ? 'visible' : 'hidden';
  atualizarEspacosDialogo();
  dlg.showModal();
  bolsaEl('bfNome').focus();
}

function wireBolsaDialogo() {
  const dlg = bolsaEl('bolsaDlg');
  if (!dlg || dlg.dataset.pronto) return;
  dlg.dataset.pronto = '1';
  bolsaEl('bfMenos').addEventListener('click', () => { if (bolsaEsp > 1) { bolsaEsp--; atualizarEspacosDialogo(); } });
  bolsaEl('bfMais').addEventListener('click', () => { if (bolsaEsp < 60) { bolsaEsp++; atualizarEspacosDialogo(); } });
  bolsaEl('bfOnde').addEventListener('change', atualizarEspacosDialogo);
  bolsaEl('bfCancelar').addEventListener('click', () => dlg.close());
  bolsaEl('bfApagar').addEventListener('click', () => {
    const i = bolsaEditando;
    dlg.close();
    if (i >= 0) invEditar(bolsaOrigem, (r) => { r.it.splice(i, 1); });
  });
  const mover = (d) => {
    const i = bolsaEditando;
    const j = i + d;
    if (i < 0) return;
    invEditar(bolsaOrigem, (r) => {
      if (j < 0 || j >= r.it.length) return;
      [r.it[i], r.it[j]] = [r.it[j], r.it[i]];
      bolsaEditando = j;
    });
  };
  bolsaEl('bfEsq').addEventListener('click', () => mover(-1));
  bolsaEl('bfDir').addEventListener('click', () => mover(1));
  bolsaEl('bolsaForm').addEventListener('submit', (e) => {
    e.preventDefault();
    let nome = bolsaEl('bfNome').value.trim();
    if (!nome && bolsaEditando < 0) { dlg.close(); return; }
    if (!nome) nome = 'Item';
    const it = {
      n: nome,
      q: Math.max(1, parseInt(bolsaEl('bfQtd').value, 10) || 1),
      e: bolsaEsp,
      d: bolsaEl('bfDesc').value.trim(),
    };
    const i = bolsaEditando;
    const destId = bolsaEl('bfOnde').value;
    dlg.close();
    invEditar(bolsaOrigem, (orig, lista) => {
      const dest = lista.find((x) => x.id === destId) || orig;
      if (i >= 0) {
        if (dest === orig) orig.it[i] = it;
        else { orig.it.splice(i, 1); dest.it.push(it); }
      } else dest.it.push(it);
    });
  });
  // clicar no fundo escuro fecha
  dlg.addEventListener('mousedown', (e) => { if (e.target === dlg) dlg.close(); });
}

/**
 * Fichas antigas: (1) o inventário era uma tabela (inv-N-item/qtd/obs);
 * (2) depois uma bolsa só (bolsa-itens, bolsa-nome, bolsa-cap, imagem).
 * Tudo vira a lista de recipientes: Bolsos vazios + a bolsa antiga como Mochila.
 */
function migrarInventarioAntigo(state) {
  const f = state && state.fields;
  if (!f || f['inv-bolsas']) return;
  if (!f['bolsa-itens']) {
    const itens = [];
    for (let n = 0; n < 14; n++) {
      const nome = String(f[`inv-${n}-item`] || '').trim();
      if (!nome) continue;
      itens.push({ n: nome.slice(0, 60), q: Math.max(1, parseInt(f[`inv-${n}-qtd`], 10) || 1), e: 1, d: String(f[`inv-${n}-obs`] || '').trim() });
    }
    if (itens.length) f['bolsa-itens'] = JSON.stringify(itens);
  }
  const fotos = (state.portraits = state.portraits || {});
  const antiga = f['bolsa-itens'] || f['bolsa-nome'] || f['bolsa-cap'] || f['bolsa-cap-perso'] || fotos['portraitImg-bolsa'];
  if (!antiga) return;
  let itens = [];
  try { const v = JSON.parse(f['bolsa-itens'] || '[]'); if (Array.isArray(v)) itens = v.filter((i) => i && typeof i.n === 'string').map(invItem); } catch (_) { /* campo ilegível */ }
  const perso = f['bolsa-cap'] === 'p';
  const cap = perso ? Math.min(60, Math.max(1, parseInt(f['bolsa-cap-perso'], 10) || 1)) : (parseInt(f['bolsa-cap'], 10) || 10);
  const mochila = {
    id: 'm1',
    n: String(f['bolsa-nome'] || '').trim().slice(0, 40) || 'Mochila',
    c: cap,
    p: perso,
    k: '',
    img: typeof fotos['portraitImg-bolsa'] === 'string' ? fotos['portraitImg-bolsa'] : '',
    it: itens,
  };
  f['inv-bolsas'] = JSON.stringify([invPadrao()[0], mochila]);
  delete fotos['portraitImg-bolsa'];
}

/* ---------- Evasão, Armadura e Durabilidade (página 1 lê os números da página 2) ---------- */
function campoDe(key) { return document.querySelector(`input[data-key="${key}"]`); }
function numeroDoCampo(key) {
  const el = campoDe(key);
  const n = parseInt(el && el.value, 10);
  return Number.isFinite(n) ? n : 0;
}
function definirCampo(key, valor) {
  const el = campoDe(key);
  if (!el) return;
  el.value = valor;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Evasão base = metade da soma de Destreza e Percepção, arredondada para cima. */
function evasaoBase() {
  const des = valorDoAtributo('destreza');
  const per = valorDoAtributo('percep');
  return { des, per, base: Math.ceil((des.value + per.value) / 2) };
}

function montarDurabilidade() {
  const grade = document.getElementById('durabilidadeGrid');
  if (!grade || grade.children.length) return;
  for (let i = 1; i <= MAX_DURABILIDADE; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mini-escudo';
    b.dataset.i = String(i);
    b.innerHTML = '<svg viewBox="0 0 100 112" aria-hidden="true"><path d="M50 4 L92 19 V56 C92 83 73 98 50 108 C27 98 8 83 8 56 V19 Z"/><path class="mini-x" d="M30 38 L70 82 M70 38 L30 82"/></svg>';
    b.addEventListener('click', () => {
      const dur = Math.min(MAX_DURABILIDADE, Math.max(0, numeroDoCampo('armadura-durabilidade')));
      if (i > dur) return;
      const marcas = Math.min(dur, Math.max(0, numeroDoCampo('armadura-marcas')));
      definirCampo('armadura-marcas', String(i <= marcas ? i - 1 : i));
      atualizarCombate();
    });
    grade.appendChild(b);
  }
}

/** Recalcula Evasão, Redução e os escudinhos de Durabilidade. Chamada a cada edição e ao carregar a ficha. */
function atualizarCombate() {
  const evEl = document.getElementById('evasaoValor');
  if (!evEl) return;
  const { des, per, base } = evasaoBase();
  const escudo = (campoDe('armadura-escudo') || {}).value === '1' ? 1 : 0;
  const ajuste = numeroDoCampo('evasao-ajuste');
  const pen = Math.max(0, numeroDoCampo('armadura-penalidade'));
  const bruto = base + escudo + ajuste - pen;
  const evasao = Math.max(0, Math.min(LIMITE_EVASAO, bruto));
  evEl.textContent = String(evasao);
  const bloco = document.getElementById('evasaoBloco');
  if (bloco) {
    bloco.title = `Evasão ${evasao}: base ${base} (metade de ${des.nome} ${des.value} + ${per.nome} ${per.value}, arredondado para cima)` +
      (escudo ? ' + escudo 1' : '') + (ajuste ? ` ${ajuste > 0 ? '+' : '−'} ajuste ${Math.abs(ajuste)}` : '') + (pen ? ` − armadura ${pen}` : '') +
      (bruto > LIMITE_EVASAO ? ` (limitada a ${LIMITE_EVASAO})` : '');
  }

  const dur = Math.min(MAX_DURABILIDADE, Math.max(0, numeroDoCampo('armadura-durabilidade')));
  const marcas = Math.min(dur, Math.max(0, numeroDoCampo('armadura-marcas')));
  const quebrada = dur > 0 && marcas >= dur;
  const reducao = Math.max(0, numeroDoCampo('armadura-protecao'));
  document.getElementById('armaduraValor').textContent = String(quebrada ? 0 : reducao);
  const arm = document.getElementById('armaduraBloco');
  if (arm) {
    arm.classList.toggle('quebrada', quebrada);
    arm.title = quebrada ? 'Armadura quebrada: precisa de reparo' : `Armadura: Redução ${reducao}` + (dur ? `, Durabilidade ${dur - marcas}/${dur}` : '');
  }
  document.querySelectorAll('#durabilidadeGrid .mini-escudo').forEach((b) => {
    const i = parseInt(b.dataset.i, 10);
    b.classList.toggle('fora', i > dur);
    b.classList.toggle('marcado', i <= marcas);
    b.disabled = i > dur;
    b.setAttribute('aria-label', `Durabilidade ${i}: ${i > dur ? 'indisponível' : i <= marcas ? 'marcada' : 'livre'}`);
  });

  const ch = document.getElementById('chipEscudo');
  if (ch) { ch.classList.toggle('on', !!escudo); ch.setAttribute('aria-pressed', String(!!escudo)); }
}

function buildDescription() {
  const container = document.getElementById('descriptionFields');
  DESCRIPTION_FIELDS.forEach((label) => {
    container.appendChild(buildLabeledField(label, `desc-${slug(label)}`, 'desc-field'));
  });
}

/** Ajusta a largura do preenchimento visual da barra conforme atual/máximo.
 *  Também sincroniza as barras espelho de Vida/Sanidade ao lado do retrato. */
function updateBarFill(group) {
  const cur = parseInt(group.querySelector('.bar-current').textContent, 10) || 0;
  const max = parseInt(group.querySelector('.bar-max').textContent, 10) || 0;
  const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
  group.querySelector('.bar-fill').style.width = pct + '%';

  const bar = group.dataset.bar;
  const mirror = document.querySelector(`.flag-stat-${bar} .flag-stat-fill`);
  if (mirror) mirror.style.width = pct + '%';
}

/** Aplica os valores padrão do modelo original (antes de carregar dados salvos). */
function setDefaults() {
  const barDefaults = { vida: ['0', '15'], sanidade: ['0', '30'], forca: ['0', '10'] };
  Object.entries(barDefaults).forEach(([bar, [cur, max]]) => {
    const group = document.querySelector(`.bar-group[data-bar="${bar}"]`);
    group.querySelector('.bar-current').textContent = cur;
    group.querySelector('.bar-max').textContent = max;
    updateBarFill(group);
  });
}

/* ==========================================================================
   4) INTERATIVIDADE
   ========================================================================== */

function wireBarArrows() {
  document.querySelectorAll('.bar-arrow').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.closest('.bar-group');
      const curEl = group.querySelector('.bar-current');
      const max = parseInt(group.querySelector('.bar-max').textContent, 10) || 0;
      let cur = parseInt(curEl.textContent, 10) || 0;
      const dir = btn.classList.contains('bar-arrow-right') ? 1 : -1;
      cur = Math.max(0, Math.min(max, cur + dir));
      curEl.textContent = String(cur);
      updateBarFill(group);
      saveState();
    });
  });
}

/** Mantém os campos numéricos editáveis (vida/sanidade/força/defesa) só com dígitos. */
function wireEditableNumberFields() {
  document.querySelectorAll('.bar-current, .bar-max').forEach((el) => {
    el.addEventListener('input', () => {
      const clean = el.textContent.replace(/[^\d]/g, '');
      if (clean !== el.textContent) el.textContent = clean;
      if (el.classList.contains('bar-current') || el.classList.contains('bar-max')) {
        updateBarFill(el.closest('.bar-group'));
      }
    });
    el.addEventListener('blur', () => {
      if (el.textContent.trim() === '') el.textContent = '0';
      if (el.classList.contains('bar-current') || el.classList.contains('bar-max')) {
        const group = el.closest('.bar-group');
        const curEl = group.querySelector('.bar-current');
        const maxEl = group.querySelector('.bar-max');
        const max = parseInt(maxEl.textContent, 10) || 0;
        const cur = parseInt(curEl.textContent, 10) || 0;
        if (cur > max) curEl.textContent = String(max);
        updateBarFill(group);
      }
    });
  });
}

/** Impede quebra de linha ao pressionar Enter em campos de uma linha só. */
function wireEnterBlurs() {
  document.addEventListener('keydown', (e) => {
    const isSingleLineField = e.target.matches('input[type="text"], [contenteditable="true"]');
    if (e.key === 'Enter' && isSingleLineField) {
      e.preventDefault();
      e.target.blur();
    }
  });
}

/** Redimensiona uma imagem para um tamanho máximo e converte para JPEG,
 *  evitando estourar o limite do LocalStorage com fotos grandes de celular. */
function resizeImageToDataUrl(imgEl, maxSize) {
  let { naturalWidth: width, naturalHeight: height } = imgEl;
  if (width > height && width > maxSize) {
    height = Math.round(height * (maxSize / width));
    width = maxSize;
  } else if (height >= width && height > maxSize) {
    width = Math.round(width * (maxSize / height));
    height = maxSize;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(imgEl, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Envio de retrato (upload de imagem) com ajuste automático via object-fit/cover. */
function setupPortraitUpload(btnId, inputId, imgId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  const img = document.getElementById(imgId);

  btn.addEventListener('click', () => input.click());

  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const tempImg = new Image();
      tempImg.onload = () => {
        img.src = resizeImageToDataUrl(tempImg, 700);
        btn.classList.add('has-photo');
        saveState();
      };
      tempImg.onerror = () => alert('Não foi possível ler essa imagem. Tente outro arquivo.');
      tempImg.src = e.target.result;
    };
    reader.readAsDataURL(file);
    // Limpa o input para permitir selecionar o mesmo arquivo de novo, se preciso.
    input.value = '';
  });
}

function wirePortraits() {
  setupPortraitUpload('portraitBtn-main', 'portraitInput-main', 'portraitImg-main');
  setupPortraitUpload('portraitBtn-full', 'portraitInput-full', 'portraitImg-full');
  const rem = document.getElementById('corpoRemover');
  if (rem) rem.addEventListener('click', () => {
    const img = document.getElementById('portraitImg-full');
    const btn = document.getElementById('portraitBtn-full');
    img.removeAttribute('src');
    btn.classList.remove('has-photo');
    saveState();
  });
}

function wireToolbar() {
  document.getElementById('btnPrint').addEventListener('click', () => window.print());
  document.getElementById('btnReset').addEventListener('click', () => {
    // Ficha conectada à Artemis: o botão vira "Desconectar" (não apaga a ficha do Discord)
    if (window.ArtemisOnline && window.ArtemisOnline.ativo) {
      if (confirm('Desconectar esta ficha da Artemis neste navegador? A ficha continua salva no Discord.')) {
        window.ArtemisOnline.desconectar();
      }
      return;
    }
    const ok = confirm('Isso vai apagar todos os dados preenchidos nesta ficha. Deseja continuar?');
    if (!ok) return;
    if (FICHA_ID) { limparFicha(); salvarFichaLocal(); return; }
    localStorage.removeItem(STATE_KEY);
    location.reload();
  });
}

let saveTimeout = null;
function scheduleSave() {
  atualizarCombate();
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(saveState, 350);
}

/** Delegação: qualquer digitação em input/contenteditable agenda um salvamento. */
function wireDelegatedInput() {
  document.addEventListener('input', (e) => {
    if (e.target.matches('input[type="text"], textarea[data-key], [contenteditable="true"], select[data-key]')) {
      scheduleSave();
    }
  });
}

/* ==========================================================================
   5) PERSISTÊNCIA — localStorage
   ========================================================================== */

function collectState() {
  const state = { fields: {}, dots: {}, checks: {}, bars: {}, portraits: {} };

  document.querySelectorAll('input[type="text"][data-key]').forEach((el) => {
    state.fields[el.dataset.key] = el.value;
  });
  document.querySelectorAll('[contenteditable="true"][data-key]').forEach((el) => {
    state.fields[el.dataset.key] = el.textContent;
  });
  document.querySelectorAll('textarea[data-key]').forEach((el) => {
    state.fields[el.dataset.key] = el.value;
  });
  document.querySelectorAll('select[data-key]').forEach((el) => {
    state.fields[el.dataset.key] = el.value;
  });
  document.querySelectorAll('.dots[data-key]').forEach((el) => {
    state.dots[el.dataset.key] = el.dataset.value || '0';
  });
  document.querySelectorAll('.status-row.checked[data-key]').forEach((el) => {
    state.checks[el.dataset.group] = el.dataset.key;
  });
  document.querySelectorAll('.bar-group').forEach((el) => {
    state.bars[el.dataset.bar] = {
      cur: el.querySelector('.bar-current').textContent,
      max: el.querySelector('.bar-max').textContent,
    };
  });
  document.querySelectorAll('.portrait-img').forEach((el) => {
    if (el.getAttribute('src')) state.portraits[el.id] = el.getAttribute('src');
  });

  return state;
}

/** Resumo da ficha para a página inicial (nome, barras e estados). Só neste navegador. */
function gravarResumo() {
  if (window.FICHA_TEMP || FICHA_ID) return; // ficha de outra pessoa, ou da lista "Minhas fichas": não mexe no resumo da página inicial
  try {
    const barra = (nome) => {
      const g = document.querySelector(`.bar-group[data-bar="${nome}"]`);
      if (!g) return null;
      return { cur: parseInt(g.querySelector('.bar-current').textContent, 10) || 0, max: parseInt(g.querySelector('.bar-max').textContent, 10) || 0 };
    };
    const estado = (grupo) => {
      const r = document.querySelector(`.status-row.checked[data-group="${grupo}"] .status-label`);
      return r ? r.textContent.trim() : '';
    };
    const nome = document.querySelector('input[data-key="nome-personagem"]');
    const foto = document.getElementById('portraitImg-main');
    const corpoImg = document.getElementById('portraitImg-full');
    const resumo = {
      nome: nome ? nome.value.trim() : '',
      vida: barra('vida'), sanidade: barra('sanidade'), forca: barra('forca'),
      saude: estado('saude'), sanidadeEstado: estado('sanidade'),
      retrato: foto && foto.getAttribute('src') && foto.getAttribute('src').length < 200000 ? foto.getAttribute('src') : null,
      retrato_corpo: corpoImg && corpoImg.getAttribute('src') && corpoImg.getAttribute('src').length < 400000 ? corpoImg.getAttribute('src') : null,
      em: Date.now(),
    };
    localStorage.setItem('bhcResumo_v1', JSON.stringify(resumo));
  } catch (err) { /* o resumo é opcional */ }
}

/** Salva a ficha aberta pela lista "Minhas fichas" (IndexedDB). */
function salvarFichaLocal() {
  if (!fichaCarregada || !window.BHCFichas) return;
  window.BHCFichas.salvar(FICHA_ID, collectState()).then(flashSaveIndicator).catch((err) => {
    console.warn('Não foi possível salvar a ficha.', err);
    const ind = document.getElementById('saveIndicator');
    if (ind) { ind.textContent = 'Não consegui salvar'; ind.classList.add('show'); }
  });
}

function saveState() {
  if (FICHA_ID) { salvarFichaLocal(); return; }
  gravarResumo();
  // Ficha conectada à Artemis: salva no Firebase em vez do navegador
  if (window.ARTEMIS_ONLINE) {
    if (window.ArtemisOnline && window.ArtemisOnline.ativo) {
      window.ArtemisOnline.salvar(collectState());
      flashSaveIndicator();
    }
    return;
  }
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(collectState()));
    flashSaveIndicator();
  } catch (err) {
    console.warn('Não foi possível salvar a ficha (localStorage indisponível ou cheio).', err);
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Não foi possível carregar a ficha salva anteriormente.', err);
    return null;
  }
}

/** Nomes que mudaram na ficha: Estamina virou Vigor e Liderança virou Instrução.
 *  Fichas salvas antes da mudança continuam com os pontos no lugar certo. */
const RENOMEADOS = [
  ['attr-fisicos-estamina-', 'attr-fisicos-vigor-', 'Estamina', 'Vigor'],
  ['skill-talentos-lideranca-', 'skill-talentos-instrucao-', 'Liderança', 'Instrução'],
];

function migrarNomesAntigos(state) {
  ['fields', 'dots'].forEach((secao) => {
    const dados = state[secao];
    if (!dados) return;
    Object.keys(dados).forEach((key) => {
      RENOMEADOS.forEach(([antigo, novo, rotuloAntigo, rotuloNovo]) => {
        if (!key.startsWith(antigo)) return;
        const novaKey = novo + key.slice(antigo.length);
        let valor = dados[key];
        if (key.endsWith('-label') && valor.trim() === rotuloAntigo) valor = rotuloNovo;
        if (!(novaKey in dados)) dados[novaKey] = valor;
        delete dados[key];
      });
    });
  });
}

function applyState(state) {
  if (!state) return;
  migrarNomesAntigos(state);
  migrarInventarioAntigo(state);
  // A caixa "Anotações" da página 2 saiu; o texto antigo vai para a página de anotações (+)
  if (state.fields && state.fields['anotacoes']) {
    const antigo = String(state.fields['anotacoes']).trim();
    const atual = String(state.fields['notas-livres'] || '');
    if (antigo && !atual.includes(antigo)) state.fields['notas-livres'] = atual ? atual + '\n\n' + antigo : antigo;
    delete state.fields['anotacoes'];
  }

  Object.entries(state.fields || {}).forEach(([key, value]) => {
    const input = document.querySelector(`input${keySelector(key)}`);
    if (input) { input.value = value; return; }
    const area = document.querySelector(`textarea${keySelector(key)}`);
    if (area) { area.value = value; return; }
    const sel = document.querySelector(`select${keySelector(key)}`);
    if (sel) {
      if (value && ![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
      sel.value = value;
      return;
    }
    const editable = document.querySelector(`[contenteditable="true"]${keySelector(key)}`);
    if (editable) editable.textContent = value;
  });

  Object.entries(state.dots || {}).forEach(([key, value]) => {
    const wrap = document.querySelector(`.dots${keySelector(key)}`);
    if (wrap) setDotsValue(wrap, parseInt(value, 10) || 0);
  });

  Object.entries(state.checks || {}).forEach(([, key]) => {
    const row = document.querySelector(`.status-row${keySelector(key)}`);
    if (row) row.classList.add('checked');
  });

  Object.entries(state.bars || {}).forEach(([bar, val]) => {
    const group = document.querySelector(`.bar-group[data-bar="${bar}"]`);
    if (group) {
      group.querySelector('.bar-current').textContent = val.cur;
      group.querySelector('.bar-max').textContent = val.max;
      updateBarFill(group);
    }
  });

  Object.entries(state.portraits || {}).forEach(([id, src]) => {
    const img = document.getElementById(id);
    if (img) {
      img.src = src;
      const btn = img.closest('button');
      if (btn) btn.classList.add('has-photo');
    }
  });

  renderBolsa();
  refreshNotes(true); // abre a página de anotações se houver texto salvo
  atualizarCombate();
  gravarResumo();
}

let flashTimeout = null;
function flashSaveIndicator() {
  const el = document.getElementById('saveIndicator');
  if (!el) return;
  el.textContent = 'Salvo ✓';
  el.classList.add('show');
  clearTimeout(flashTimeout);
  flashTimeout = setTimeout(() => el.classList.remove('show'), 1200);
}

/* ==========================================================================
   5b) SISTEMA DE ROLAGEM — Modo Narrativo e Modo Clássico
   ========================================================================== */

/** Regra de sucesso no d12:
 *  1–5 nenhum sucesso · 6–11 = 1 sucesso · 12 = 2 sucessos (crítico). */
function successesForDie(value) {
  if (value === 12) return 2;
  if (value >= 6) return 1;
  return 0;
}

/** Faixa de cor do total de sucessos (as cores ficam no style.css, por tema):
 *  0 · 1–2 · 3–4 · 5–6 · 7–8 · 9+ */
function scoreClass(total) {
  if (total <= 0) return 'res-0';
  if (total <= 2) return 'res-1';
  if (total <= 4) return 'res-2';
  if (total <= 6) return 'res-3';
  if (total <= 8) return 'res-4';
  return 'res-5';
}

function scoreHtml(total) {
  return `
    <div class="roll-score ${scoreClass(total)}">
      <span class="roll-score-num">${total}</span>
      <span class="roll-score-label">${total === 1 ? 'sucesso' : 'sucessos'}</span>
    </div>`;
}

let rollMode = 'narrativo';

/** Seleciona uma linha de Atributo ou Perícia (uma por tipo, clique de novo desmarca). */
function selectTraitRow(row) {
  const role = row.dataset.role;
  const alreadySelected = row.classList.contains('selected');
  document.querySelectorAll(`.trait-row[data-role="${role}"].selected`).forEach((r) => r.classList.remove('selected'));
  if (!alreadySelected) row.classList.add('selected');
  saveState();
}

/** Lê o Atributo ou Perícia atualmente selecionado (rótulo + valor dos pontos). */
function getSelectedTrait(role) {
  const row = document.querySelector(`.trait-row[data-role="${role}"].selected`);
  if (!row) return null;
  const label = row.querySelector('.trait-label').textContent.trim();
  const dotsWrap = row.querySelector('.dots');
  const value = parseInt(dotsWrap.dataset.value, 10) || 0;
  return { label, value };
}

/** Penalidade cumulativa dos estados marcados em Saúde e Sanidade (número ≤ 0). */
function getHealthPenalty() {
  let total = 0;
  const saude = document.querySelector('.status-row.checked[data-group="saude"]');
  const sanidade = document.querySelector('.status-row.checked[data-group="sanidade"]');
  [saude, sanidade].forEach((row) => {
    if (!row) return;
    const mod = row.querySelector('.status-mod').textContent.trim();
    if (mod === '-') return;
    total += parseInt(mod, 10) || 0;
  });
  return total; // 0 ou negativo
}

function rollD12() {
  return 1 + Math.floor(Math.random() * 12);
}

/** Dados que o Modo Clássico pode usar (escolhido na aba de configurações). */
const DADOS_CLASSICO = [4, 6, 8, 10, 12, 20, 100];
let dadoClassico = 12;

function rollDie(lados) {
  return 1 + Math.floor(Math.random() * lados);
}

function wireRollSystem() {
  // Clicar no dado rola; clicar de novo durante a animação pula ela.
  document.getElementById('diceRollBtn').addEventListener('click', () => {
    if (diceRolling) skipDice();
    else performRoll();
  });
}

/** Troca o modo de rolagem (vem da aba de configurações) e limpa o resultado anterior. */
function setRollMode(mode) {
  rollMode = mode === 'classico' ? 'classico' : 'narrativo';
  renderRollEmpty();
  mostrarAjuste();
}

function renderRollEmpty() {
  cancelDiceAnimation();
  const nome = rollMode === 'classico' ? `Clássico (d${dadoClassico})` : 'Narrativo';
  document.getElementById('rollResult').innerHTML =
    '<p class="roll-empty">Selecione um Atributo e uma Perícia e clique no dado.' +
    `<span class="roll-empty-sub">Modo ${nome} · mude em Configurações</span></p>`;
}

/* --------------------------------------------------------------------------
   ANIMAÇÃO DO DADO DO BURACO NEGRO
   O buraco negro se mexe, o dado treme e gira, para mostrando na face do
   meio o valor de um dado; repete para cada dado da reserva e no fim volta
   a ser o buraco negro. Os dados vão aparecendo no painel conforme param.
   Clicar no dado durante a animação pula direto para o resultado.
   -------------------------------------------------------------------------- */

/** Liga/desliga a animação (controlado pela aba de configurações). */
let animarDado = true;

let diceRolling = false;
let diceToken = 0;        // muda a cada rolagem/cancelamento para interromper animações antigas
let skipRequested = false; // pedido de "pular animação"
let sleepEnd = null;       // encerra a espera atual quando a animação é pulada

function wait(ms) {
  return new Promise((r) => {
    sleepEnd = r;
    setTimeout(r, ms);
  });
}

/** Roda uma animação e espera terminar (sem quebrar se for cancelada). */
function play(el, keyframes, options) {
  const anim = el.animate(keyframes, { fill: 'forwards', ...options });
  return anim.finished.catch(() => {});
}

function diceParts() {
  const svg = document.getElementById('diceSvg');
  return {
    btn: document.getElementById('diceRollBtn'),
    body: svg.querySelector('.dice-body'),
    hole: svg.querySelector('.dice-hole'),
    num: svg.querySelector('.dice-face-num'),
  };
}

/** Volta o dado ao estado parado (buraco negro visível, sem número). */
function resetDice() {
  const { btn, body, hole, num } = diceParts();
  [body, hole, num].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  num.textContent = '';
  num.classList.remove('is-success', 'is-crit', 'is-wide');
  btn.classList.remove('is-rolling');
  diceRolling = false;
}

function cancelDiceAnimation() {
  diceToken++;
  if (sleepEnd) sleepEnd();
  resetDice();
}

/** Pula a animação em andamento: o resultado completo aparece de uma vez. */
function skipDice() {
  if (!diceRolling) return;
  skipRequested = true;
  const { body, hole, num } = diceParts();
  [body, hole, num].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  if (sleepEnd) sleepEnd();
}

/** Tempo por dado: ~meio segundo, acelerando a partir de 8 dados. */
function msPerDie(count) {
  if (count < 8) return 500;
  return Math.max(220, Math.round(3600 / count));
}

/**
 * Anima a sequência de valores no dado.
 * colorFor(valor) devolve '', 'is-success' ou 'is-crit' para a cor do número.
 * onStop(valor, índice) é chamado quando cada dado para.
 * Devolve true (terminou), 'pulado' (a pessoa pulou) ou false (foi cancelada).
 */
async function animateDice(values, colorFor, onStop) {
  const token = ++diceToken;
  skipRequested = false;
  const { btn, body, hole, num } = diceParts();
  const per = msPerDie(values.length);
  const spinMs = Math.round(per * 0.55);
  const holdMs = per - spinMs;

  // Devolve o resultado final se a animação deve parar agora; senão, undefined.
  const parou = () => {
    if (token !== diceToken) return false;
    if (skipRequested) {
      skipRequested = false;
      resetDice();
      return 'pulado';
    }
    return undefined;
  };

  diceRolling = true;
  btn.classList.add('is-rolling');

  // 1) O buraco negro faz um movimento pequeno e some para dentro.
  await play(hole, [
    { transform: 'scale(1) rotate(0deg)', opacity: 1 },
    { transform: 'scale(1.12) rotate(-12deg)', opacity: 1, offset: 0.4 },
    { transform: 'scale(0.2) rotate(40deg)', opacity: 0 },
  ], { duration: 260, easing: 'ease-in' });
  let fim = parou();
  if (fim !== undefined) return fim;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];

    // 2) Esconde o número anterior; o dado treme e gira.
    num.getAnimations().forEach((a) => a.cancel());
    num.style.opacity = '0';
    await play(body, [
      { transform: 'translate(0,0) rotate(0deg)' },
      { transform: 'translate(-2px,1px) rotate(-8deg)', offset: 0.12 },
      { transform: 'translate(2px,-1px) rotate(8deg)', offset: 0.24 },
      { transform: 'translate(0,0) rotate(360deg)' },
    ], { duration: spinMs, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'none' });
    fim = parou();
    if (fim !== undefined) return fim;

    // 3) Para mostrando o valor na face do meio.
    num.textContent = v;
    num.classList.toggle('is-wide', String(v).length > 2); // d100: número de 3 dígitos
    num.classList.remove('is-success', 'is-crit');
    const cls = colorFor(v);
    if (cls) num.classList.add(cls);
    num.style.opacity = '';
    const pop = cls === 'is-crit' ? 1.25 : 1.1;
    play(num, [
      { transform: `scale(${pop})`, opacity: 0 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: Math.min(160, holdMs) });
    onStop(v, i);

    await wait(holdMs);
    fim = parou();
    if (fim !== undefined) return fim;
  }

  // 4) O número some e o buraco negro volta.
  await play(num, [{ opacity: 1 }, { opacity: 0 }], { duration: 180 });
  fim = parou();
  if (fim !== undefined) return fim;
  await play(hole, [
    { transform: 'scale(0.2) rotate(40deg)', opacity: 0 },
    { transform: 'scale(1.08) rotate(-6deg)', opacity: 1, offset: 0.7 },
    { transform: 'scale(1) rotate(0deg)', opacity: 1 },
  ], { duration: 280, easing: 'ease-out' });
  fim = parou();
  if (fim !== undefined) return fim;

  resetDice();
  return true;
}

/**
 * Avisa a Artemis (Discord) da rolagem feita no site. Só acontece com a ficha
 * conectada; sem conexão, ou se o aviso não chegar, nada acontece.
 */
function registrarLog(info) {
  try {
    const on = window.ArtemisOnline;
    if (on && on.ativo && typeof on.registrarRolagem === 'function') on.registrarRolagem(info);
  } catch (err) { /* o log é opcional */ }
}

/* --------------------------------------------------------------------------
   AJUSTE DA ROLAGEM
   Botões + e − tiram ou somam dados na reserva (Narrativo) ou bônus no total (Clássico).
   Sem "Fixar", o ajuste volta a zero depois de cada rolagem; com "Fixar" ele fica.
   -------------------------------------------------------------------------- */
let rollAdjust = 0;
let ajusteFixo = false;

function nomesDeTracos(role) {
  return [...document.querySelectorAll(`.trait-row[data-role="${role}"] .trait-label`)]
    .map((l) => l.textContent.trim()).filter(Boolean);
}

/** Procura um Atributo/Habilidade pelo nome e lê os pontos. */
function tracoPorNome(role, nome) {
  const row = [...document.querySelectorAll(`.trait-row[data-role="${role}"]`)]
    .find((r) => r.querySelector('.trait-label').textContent.trim() === nome);
  if (!row) return null;
  return { label: nome, value: parseInt(row.querySelector('.dots').dataset.value, 10) || 0 };
}

/** Enche os seletores das armas com os nomes que estão na ficha agora. */
function preencherSelectsDeTracos() {
  document.querySelectorAll('select[data-role]').forEach((sel) => {
    const role = sel.dataset.role;
    const atual = sel.value;
    const rotulo = role === 'attribute' ? 'Atributo' : 'Habilidade';
    sel.innerHTML = `<option value="">${rotulo}...</option>` +
      nomesDeTracos(role).map((n) => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
    if (atual && ![...sel.options].some((o) => o.value === atual)) sel.add(new Option(atual, atual));
    sel.value = atual;
  });
}

function mostrarAjuste() {
  const v = document.getElementById('raValor');
  if (v) v.textContent = rollAdjust > 0 ? `+${rollAdjust}` : String(rollAdjust);
  const lab = document.getElementById('raLabel');
  if (lab) lab.textContent = rollMode === 'classico' ? 'Bônus no total' : 'Dados extras';
  const fix = document.getElementById('raFixar');
  if (fix) { fix.classList.toggle('on', ajusteFixo); fix.setAttribute('aria-pressed', String(ajusteFixo)); }
}

function ajustarRolagem(delta) {
  rollAdjust = Math.max(-10, Math.min(10, rollAdjust + delta));
  mostrarAjuste();
}

function wireAjusteManual() {
  const menos = document.getElementById('raMenos');
  if (!menos) return;
  menos.addEventListener('click', () => ajustarRolagem(-1));
  document.getElementById('raMais').addEventListener('click', () => ajustarRolagem(1));
  document.getElementById('raFixar').addEventListener('click', () => { ajusteFixo = !ajusteFixo; mostrarAjuste(); });
  // os nomes podem mudar na ficha (duplo clique no nome): atualiza ao abrir um seletor de arma
  document.addEventListener('focusin', (e) => { if (e.target.matches('select[data-role]')) preencherSelectsDeTracos(); });
  document.getElementById('weaponsGrid').addEventListener('click', (e) => {
    const b = e.target.closest('.weapon-roll-btn');
    if (!b) return;
    const i = parseInt(b.dataset.arma, 10);
    if (b.dataset.acao === 'dano') rolarDano(armaDoIndice(i));
    else rolarArma(i);
  });
  mostrarAjuste();
}

/** Texto do ajuste que vai junto do nome na linha do Discord/histórico (o formato do log não muda). */
function sufixoAjuste(ajuste) {
  if (!ajuste) return '';
  return rollMode === 'classico'
    ? ` (ajuste ${ajuste > 0 ? '+' : ''}${ajuste})`
    : ` (${ajuste > 0 ? '+' : ''}${ajuste} ${Math.abs(ajuste) === 1 ? 'dado' : 'dados'})`;
}

function performRoll() {
  if (diceRolling) return; // ignora cliques enquanto o dado está girando

  let attr = getSelectedTrait('attribute');
  let skill = getSelectedTrait('skill');
  const box = document.getElementById('rollResult');

  // só dados soltos (ex.: "rola 3 dados"): sem Atributo nem Habilidade, mas com ajuste positivo
  if (!attr && !skill && rollAdjust > 0) {
    attr = { label: '', value: 0 };
    skill = { label: '', value: 0 };
  }
  if (!attr || !skill) {
    box.innerHTML = '<p class="roll-empty">Selecione um Atributo e uma Perícia e clique no dado.</p>';
    return;
  }

  executarRolagem({ attr, skill, ajuste: rollAdjust });
}

/** Faz a rolagem (acerto de arma ou teste comum) no modo atual e zera o ajuste. */
function executarRolagem(ctx) {
  const penalty = getHealthPenalty();
  const ajuste = ctx.ajuste || 0;
  if (!ajusteFixo) rollAdjust = 0;
  mostrarAjuste();
  if (rollMode === 'narrativo') {
    renderNarrativo(ctx.attr, ctx.skill, penalty, ajuste, ctx.arma);
  } else {
    renderClassico(ctx.attr, ctx.skill, penalty, ajuste, ctx.arma);
  }
}

/* --------------------------------------------------------------------------
   ARMAS: o acerto é uma rolagem normal (Atributo + Habilidade escolhidos na arma);
   o dano é o dado escrito no campo "Dano" (1d8, 2d6+1...), rolado em seguida.
   -------------------------------------------------------------------------- */
function valorDoCampo(chave) {
  const el = document.querySelector(`input${keySelector(chave)}, select${keySelector(chave)}`);
  return el ? el.value.trim() : '';
}

function lerDano(texto) {
  const t = String(texto || '').replace(/,/g, '.').trim();
  const m = t.match(/^(\d*)\s*d\s*(\d+)\s*(?:([+-])\s*(\d+))?/i);
  if (m) {
    const qtd = Math.max(1, Math.min(20, parseInt(m[1] || '1', 10)));
    const lados = Math.max(2, Math.min(100, parseInt(m[2], 10)));
    const bonus = m[3] ? (m[3] === '-' ? -1 : 1) * parseInt(m[4], 10) : 0;
    return { qtd, lados, bonus, texto: `${qtd}d${lados}${bonus ? (bonus > 0 ? '+' : '') + bonus : ''}` };
  }
  const fixo = t.match(/^(\d+)$/);
  if (fixo) return { qtd: 0, lados: 0, bonus: parseInt(fixo[1], 10), texto: fixo[1] };
  return null;
}

function armaDoIndice(i) {
  return { indice: i, nome: valorDoCampo(`arma-${i}-arma`) || `Arma ${i + 1}`, dano: lerDano(valorDoCampo(`arma-${i}-dano`)) };
}

function rolarArma(i) {
  if (diceRolling) return;
  const nome = valorDoCampo(`arma-${i}-arma`) || `Arma ${i + 1}`;
  const nomeA = valorDoCampo(`arma-${i}-atributo`);
  const nomeH = valorDoCampo(`arma-${i}-habilidade`);
  const attr = nomeA ? tracoPorNome('attribute', nomeA) : null;
  const skill = nomeH ? tracoPorNome('skill', nomeH) : null;
  const box = document.getElementById('rollResult');
  if (!attr || !skill) {
    box.innerHTML = '<p class="roll-empty">Escolha o Atributo e a Habilidade do acerto nesta arma.' +
      '<span class="roll-empty-sub">Ex.: Destreza + Armas de fogo.</span></p>';
    return;
  }
  executarRolagem({ attr, skill, ajuste: rollAdjust, arma: { indice: i, nome, dano: lerDano(valorDoCampo(`arma-${i}-dano`)) } });
}

/** Botão "Rolar dano" que aparece embaixo do resultado do acerto. */
function anexarBotaoDano(box, arma) {
  if (!arma) return;
  const dano = arma.dano;
  const rotulo = dano ? `Rolar dano (${dano.texto})` : 'Rolar dano';
  box.insertAdjacentHTML('beforeend', `<button type="button" class="roll-dano-btn no-print">${rotulo}</button>`);
  box.querySelector('.roll-dano-btn').addEventListener('click', () => rolarDano(arma));
  box.scrollTop = box.scrollHeight;
}

async function rolarDano(arma) {
  if (diceRolling) return;
  const box = document.getElementById('rollResult');
  const dano = arma.dano;
  if (!dano) {
    box.innerHTML = '<p class="roll-empty">Escreva o dano da arma no campo "Dano".<span class="roll-empty-sub">Ex.: 1d8, 2d6+1 ou 5.</span></p>';
    return;
  }
  const rolls = Array.from({ length: dano.qtd }, () => rollDie(dano.lados));
  const total = Math.max(0, rolls.reduce((a, v) => a + v, 0) + dano.bonus);
  const chip = (v, pop) => `<span class="roll-die${pop ? ' pop' : ''}">${v}</span>`;
  const topo = `
    <div class="roll-line"><span>Dano</span><strong>${arma.nome.replace(/</g, '&lt;')}</strong></div>
    <div class="roll-line"><span>Dado</span><strong>${dano.texto}</strong></div>`;
  const fim = (dados) => `${topo}<div class="roll-dice-values">${dados}</div><div class="roll-final">Dano: ${total}</div>`;

  // vai para o Discord/histórico só quando é um dado (o formato do log guarda um dado por rolagem)
  const registrar = () => {
    if (dano.qtd === 1 && DADOS_CLASSICO.includes(dano.lados)) {
      registrarLog({
        modo: 'classico', lados: dano.lados,
        atributo: { label: 'Dano', value: Math.max(0, dano.bonus) },
        habilidade: { label: arma.nome, value: 0 },
        penalidade: Math.min(0, dano.bonus), dados: rolls,
      });
    }
  };

  if (!dano.qtd) { box.innerHTML = `${topo}<div class="roll-final">Dano: ${total}</div>`; return; }
  if (!animarDado) { box.innerHTML = fim(rolls.map((v) => chip(v, false)).join('')); registrar(); return; }

  box.innerHTML = `${topo}<div class="roll-dice-values"></div>`;
  const linha = box.querySelector('.roll-dice-values');
  const parou = await animateDice(rolls, () => '', (v) => { linha.insertAdjacentHTML('beforeend', chip(v, true)); });
  box.innerHTML = fim(rolls.map((v) => chip(v, false)).join(''));
  registrar();
  return parou;
}

function dieChipHtml(v, pop) {
  const cls = v === 12 ? 'roll-die crit' : successesForDie(v) > 0 ? 'roll-die success' : 'roll-die';
  return `<span class="${cls}${pop ? ' pop' : ''}">${v}</span>`;
}

function dieColorClass(v) {
  if (v === 12) return 'is-crit';
  return successesForDie(v) > 0 ? 'is-success' : '';
}

async function renderNarrativo(attr, skill, penalty, ajuste = 0, arma = null) {
  const initialPool = attr.value + skill.value;
  const finalPool = Math.max(1, initialPool + ajuste + penalty);
  const rolls = Array.from({ length: finalPool }, rollD12);
  const successes = rolls.reduce((sum, v) => sum + successesForDie(v), 0);

  const linhaTraco = (rot, t) => (t.label ? `<div class="roll-line"><span>${rot}</span><strong>${t.label} ${t.value}</strong></div>` : '');
  const box = document.getElementById('rollResult');
  box.innerHTML = `
    <div class="roll-line"><span>Modo</span><strong>Narrativo</strong></div>
    ${arma ? `<div class="roll-line"><span>Ataque</span><strong>${arma.nome.replace(/</g, '&lt;')}</strong></div>` : ''}
    ${linhaTraco('Atributo', attr)}
    ${linhaTraco('Perícia', skill)}
    <div class="roll-line"><span>Reserva inicial</span><strong>${initialPool}d12</strong></div>
    ${ajuste ? `<div class="roll-line"><span>Ajuste manual</span><strong>${ajuste > 0 ? '+' : ''}${ajuste}</strong></div>` : ''}
    <div class="roll-line"><span>Penalidades</span><strong>${penalty}</strong></div>
    <div class="roll-line"><span>Reserva final</span><strong>${finalPool}d12</strong></div>
    <div class="roll-dice-values"></div>
  `;
  const diceRow = box.querySelector('.roll-dice-values');
  const showTotal = () => { box.insertAdjacentHTML('beforeend', scoreHtml(successes)); anexarBotaoDano(box, arma); };
  const registrar = () => registrarLog({
    modo: 'narrativo',
    atributo: attr,
    habilidade: { label: (arma ? arma.nome + ' · ' : '') + (skill.label || 'Dados') + sufixoAjuste(ajuste), value: skill.value },
    penalidade: penalty,
    dados: rolls,
  });

  if (!animarDado) {
    diceRow.innerHTML = rolls.map((v) => dieChipHtml(v, false)).join('');
    showTotal();
    registrar();
    return;
  }

  const fim = await animateDice(rolls, dieColorClass, (v) => {
    diceRow.insertAdjacentHTML('beforeend', dieChipHtml(v, true));
  });
  if (fim === 'pulado') {
    diceRow.innerHTML = rolls.map((v) => dieChipHtml(v, false)).join('');
  }
  if (fim) showTotal();
  else anexarBotaoDano(box, arma);
  registrar(); // a rolagem aconteceu mesmo se a animação foi interrompida
}

async function renderClassico(attr, skill, penalty, ajuste = 0, arma = null) {
  const lados = dadoClassico;
  const natural = rollDie(lados);
  const subtotal = natural + attr.value + skill.value;
  const final = subtotal + ajuste + penalty;

  const linhaTraco = (rot, t) => (t.label ? `<div class="roll-line"><span>${rot}</span><strong>${t.label} ${t.value}</strong></div>` : '');
  const html = `
    <div class="roll-line"><span>Modo</span><strong>Clássico</strong></div>
    ${arma ? `<div class="roll-line"><span>Ataque</span><strong>${arma.nome.replace(/</g, '&lt;')}</strong></div>` : ''}
    <div class="roll-line"><span>d${lados} natural</span><strong>${natural}</strong></div>
    ${linhaTraco('Atributo', attr)}
    ${linhaTraco('Perícia', skill)}
    ${ajuste ? `<div class="roll-line"><span>Ajuste manual</span><strong>${ajuste > 0 ? '+' : ''}${ajuste}</strong></div>` : ''}
    <div class="roll-line"><span>Penalidades</span><strong>${penalty}</strong></div>
    <div class="roll-final">Resultado final: ${final}</div>
  `;
  const box = document.getElementById('rollResult');
  // o log do bot soma Atributo + Habilidade + penalidade; o ajuste entra nessa conta para o total sair certo
  const registrar = () => registrarLog({
    modo: 'classico', lados,
    atributo: attr,
    habilidade: { label: (arma ? arma.nome + ' · ' : '') + (skill.label || 'Total') + sufixoAjuste(ajuste), value: skill.value + Math.max(0, ajuste) },
    penalidade: penalty + Math.min(0, ajuste),
    dados: [natural],
  });
  const mostrar = () => { box.innerHTML = html; anexarBotaoDano(box, arma); };

  if (!animarDado) {
    mostrar();
    registrar();
    return;
  }

  // Uma parada só, com o dado natural (número neutro no Clássico).
  box.innerHTML = '<p class="roll-empty">Rolando...</p>';
  const fim = await animateDice([natural], () => '', () => {
    mostrar();
  });
  if (fim === 'pulado') mostrar();
  registrar();
}

/* --------------------------------------------------------------------------
   INICIATIVA: 1d12 + Destreza + Raciocínio, com as penalidades de Saúde e
   Sanidade descontadas do total. Não vai para o log do Discord.
   -------------------------------------------------------------------------- */
function valorDoAtributo(prefixo) {
  const norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const row = [...document.querySelectorAll('.trait-row[data-role="attribute"]')]
    .find((r) => norm(r.querySelector('.trait-label').textContent.trim()).startsWith(prefixo));
  if (!row) return { nome: prefixo, value: 0 };
  return {
    nome: row.querySelector('.trait-label').textContent.trim(),
    value: parseInt(row.querySelector('.dots').dataset.value, 10) || 0,
  };
}

async function rolarIniciativa() {
  if (diceRolling) return;
  const des = valorDoAtributo('destreza');
  const rac = valorDoAtributo('racioc');
  const penalty = getHealthPenalty();
  const natural = rollD12();
  const total = natural + des.value + rac.value + penalty;

  const html = `
    <div class="roll-line"><span>Modo</span><strong>Iniciativa</strong></div>
    <div class="roll-line"><span>d12 natural</span><strong>${natural}</strong></div>
    <div class="roll-line"><span>${des.nome}</span><strong>${des.value}</strong></div>
    <div class="roll-line"><span>${rac.nome}</span><strong>${rac.value}</strong></div>
    <div class="roll-line"><span>Penalidades</span><strong>${penalty}</strong></div>
    <div class="roll-final">Iniciativa: ${total}</div>
  `;
  const box = document.getElementById('rollResult');
  if (!animarDado) { box.innerHTML = html; return; }
  box.innerHTML = '<p class="roll-empty">Rolando...</p>';
  const fim = await animateDice([natural], () => '', () => { box.innerHTML = html; });
  if (fim === 'pulado') box.innerHTML = html;
}

function wireIniciativa() {
  const b = document.getElementById('btnIniciativa');
  if (b) b.addEventListener('click', rolarIniciativa);
}

/* ==========================================================================
   5c) CONFIGURAÇÕES — aba lateral (abre pela esquerda)
   Ficam só neste navegador (não vão para a ficha nem para a Artemis).
   Para criar uma opção nova: coloque um controle com data-cfg="nome" no
   index.html, um valor padrão em CFG_PADRAO e trate o nome em aplicarCfg().
   ========================================================================== */

const CFG_KEY = 'bhcConfig_v1';
const CFG_PADRAO = { tema: 'escuro', modo: 'narrativo', dado: 12, animacao: true, notasNoPdf: true };
const cfg = { ...CFG_PADRAO };

function carregarCfg() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    if (salvo.tema === 'escuro' || salvo.tema === 'claro') cfg.tema = salvo.tema;
    if (salvo.modo === 'narrativo' || salvo.modo === 'classico') cfg.modo = salvo.modo;
    if (DADOS_CLASSICO.includes(salvo.dado)) cfg.dado = salvo.dado;
    if (typeof salvo.animacao === 'boolean') cfg.animacao = salvo.animacao;
    if (typeof salvo.notasNoPdf === 'boolean') cfg.notasNoPdf = salvo.notasNoPdf;
  } catch (err) { /* sem armazenamento: usa os padrões */ }
}

function salvarCfg() {
  try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (err) { /* segue sem lembrar */ }
}

/** Aplica uma opção na ficha e atualiza os controles da aba. */
function aplicarCfg(nome) {
  if (nome === 'tema') document.documentElement.classList.toggle('tema-claro', cfg.tema === 'claro');
  if (nome === 'modo') {
    document.getElementById('cfgDadoRow').hidden = cfg.modo !== 'classico'; // o tipo de dado só aparece no Clássico
    setRollMode(cfg.modo);
  }
  if (nome === 'dado') {
    dadoClassico = cfg.dado;
    if (rollMode === 'classico') renderRollEmpty();
  }
  if (nome === 'animacao') animarDado = cfg.animacao;
  if (nome === 'notasNoPdf') document.documentElement.classList.toggle('sem-notas-pdf', !cfg.notasNoPdf);

  document.querySelectorAll(`.cfg-seg[data-cfg="${nome}"] button`).forEach((b) => {
    b.classList.toggle('active', b.dataset.value === String(cfg[nome]));
  });
  document.querySelectorAll(`input[type="checkbox"][data-cfg="${nome}"]`).forEach((c) => {
    c.checked = !!cfg[nome];
  });
  document.querySelectorAll(`select[data-cfg="${nome}"]`).forEach((s) => {
    s.value = String(cfg[nome]);
  });
}

function setCfgPanel(aberto) {
  const painel = document.getElementById('cfgPanel');
  const fundo = document.getElementById('cfgBackdrop');
  painel.classList.toggle('open', aberto);
  fundo.classList.toggle('open', aberto);
  painel.setAttribute('aria-hidden', String(!aberto));
  if (aberto) document.getElementById('cfgClose').focus();
  else document.getElementById('btnCfg').focus();
}

function wireSettings() {
  carregarCfg();

  document.querySelectorAll('.cfg-seg').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const nome = seg.dataset.cfg;
      if (cfg[nome] === b.dataset.value) return;
      cfg[nome] = b.dataset.value;
      aplicarCfg(nome);
      salvarCfg();
    });
  });
  document.querySelectorAll('input[type="checkbox"][data-cfg]').forEach((c) => {
    c.addEventListener('change', () => {
      cfg[c.dataset.cfg] = c.checked;
      aplicarCfg(c.dataset.cfg);
      salvarCfg();
    });
  });

  document.querySelectorAll('select[data-cfg]').forEach((s) => {
    s.addEventListener('change', () => {
      const nome = s.dataset.cfg;
      cfg[nome] = nome === 'dado' ? parseInt(s.value, 10) : s.value;
      aplicarCfg(nome);
      salvarCfg();
    });
  });
  wireFundo();

  document.getElementById('btnCfg').addEventListener('click', () => setCfgPanel(true));
  document.getElementById('cfgClose').addEventListener('click', () => setCfgPanel(false));
  document.getElementById('cfgBackdrop').addEventListener('click', () => setCfgPanel(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('cfgPanel').classList.contains('open')) setCfgPanel(false);
  });

  ['dado', ...Object.keys(CFG_PADRAO).filter((n) => n !== 'dado')].forEach(aplicarCfg);
}

/* --------------------------------------------------------------------------
   FUNDO PERSONALIZADO — troca só o fundo vazio do site (fora das páginas).
   Guardado neste navegador (chave bhcFundo_v1): o endereço da imagem ou, se a
   pessoa enviar um arquivo, a imagem reduzida. O index.html aplica o fundo
   salvo antes da página aparecer.
   -------------------------------------------------------------------------- */

const FUNDO_KEY = 'bhcFundo_v1';

function fundoMsg(texto, erro) {
  const el = document.getElementById('fundoMsg');
  el.textContent = texto || '';
  el.classList.toggle('erro', !!erro);
}

function aplicarFundo(valor) {
  const raiz = document.documentElement;
  if (valor) {
    raiz.style.setProperty('--fundo-img', `url("${valor.replace(/["\\\n\r]/g, encodeURIComponent)}")`);
    raiz.classList.add('tem-fundo');
  } else {
    raiz.style.removeProperty('--fundo-img');
    raiz.classList.remove('tem-fundo');
  }
}

/** Guarda o fundo; devolve false se o navegador não deixou (imagem grande demais). */
function guardarFundo(valor) {
  try {
    if (valor) localStorage.setItem(FUNDO_KEY, valor);
    else localStorage.removeItem(FUNDO_KEY);
    return true;
  } catch (err) {
    return false;
  }
}

function wireFundo() {
  const arquivo = document.getElementById('fundoArquivo');
  const campoUrl = document.getElementById('fundoUrl');

  try {
    const salvo = localStorage.getItem(FUNDO_KEY);
    if (salvo && /^https?:/i.test(salvo)) campoUrl.value = salvo;
  } catch (err) { /* sem armazenamento */ }

  document.getElementById('fundoEscolher').addEventListener('click', () => arquivo.click());

  arquivo.addEventListener('change', () => {
    const file = arquivo.files && arquivo.files[0];
    arquivo.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        // Reduz para no máximo 1920px: o navegador guarda pouca coisa e o fundo não precisa de mais
        let { naturalWidth: w, naturalHeight: h } = img;
        const escala = Math.min(1, 1920 / Math.max(w, h));
        w = Math.round(w * escala);
        h = Math.round(h * escala);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        aplicarFundo(dataUrl);
        campoUrl.value = '';
        const guardou = guardarFundo(dataUrl);
        fundoMsg(guardou
          ? 'Fundo aplicado.'
          : 'Fundo aplicado, mas o navegador não conseguiu guardar. Ele some ao recarregar.', !guardou);
      };
      img.onerror = () => fundoMsg('Não consegui ler essa imagem. Tente outro arquivo.', true);
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });

  const usarUrl = () => {
    const url = campoUrl.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      fundoMsg('Cole o endereço completo da imagem, começando com http:// ou https://', true);
      return;
    }
    fundoMsg('Carregando...');
    const teste = new Image();
    teste.onload = () => {
      aplicarFundo(url);
      fundoMsg(guardarFundo(url) ? 'Fundo aplicado.' : 'Fundo aplicado, mas o navegador não conseguiu guardar.', false);
    };
    teste.onerror = () => fundoMsg('Não consegui carregar essa imagem. Confira o endereço (precisa ser o link direto da imagem).', true);
    teste.src = url;
  };
  document.getElementById('fundoUsarUrl').addEventListener('click', usarUrl);
  campoUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') usarUrl(); });

  document.getElementById('fundoRemover').addEventListener('click', () => {
    aplicarFundo(null);
    guardarFundo(null);
    campoUrl.value = '';
    fundoMsg('Fundo removido.');
  });
}

/* ==========================================================================
   PÁGINA 3 — PERSONAGEM (descrição, aparência, personalidade, aliados, história)
   ========================================================================== */

/** Tabela simples (cabeçalho + N linhas de texto livre) no estilo das de Combate. */
function buildTabelaLivre(containerId, prefixo, colunas, linhas) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  const table = document.createElement('table');
  table.className = 'combat-table inv-table';
  const cg = document.createElement('colgroup');
  colunas.forEach(([, , w]) => { const col = document.createElement('col'); col.style.width = w + '%'; cg.appendChild(col); });
  table.appendChild(cg);
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  colunas.forEach(([, t]) => { const th = document.createElement('th'); th.textContent = t; trh.appendChild(th); });
  thead.appendChild(trh);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  for (let n = 0; n < linhas; n++) {
    const tr = document.createElement('tr');
    colunas.forEach(([k, t, , centro]) => {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.type = 'text';
      input.dataset.key = `${prefixo}-${n}-${k}`;
      input.setAttribute('aria-label', `${t} (linha ${n + 1})`);
      if (centro) input.classList.add('num-centro');
      td.appendChild(input);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
}

/** Página 3 (Personagem): tabela de Aliados e rivais e retrato grande. */
function buildPaginaPersonagem() {
  // Aliados e rivais (uma tabela só; a coluna "Relação" diz quem é quem)
  buildTabelaLivre('aliadosGrid', 'aliado', [['nome', 'Nome', 28], ['relacao', 'Relação', 24], ['obs', 'Observações', 48]], 6);

  // Retrato grande
  setupPortraitUpload('portraitBtn-pers', 'portraitInput-pers', 'portraitImg-pers');
}

/* ==========================================================================
   5d) ANOTAÇÕES — página extra aberta pelo "+" embaixo da ficha
   Sem título, sem formatação. A página cresce conforme a pessoa escreve,
   pode ser minimizada (o texto fica guardado) e sai no PDF junto com a ficha.
   O texto é salvo como um campo comum da ficha (data-key="notas-livres").
   ========================================================================== */

function notesEls() {
  return {
    page: document.getElementById('notesPage'),
    text: document.getElementById('notesText'),
    mirror: document.getElementById('notesPrint'),
    add: document.getElementById('notesAdd'),
    addWrap: document.getElementById('notesAddWrap'),
  };
}

/** Ajusta a altura ao texto, atualiza a cópia de impressão e as marcas "tem texto". */
function refreshNotes(abrirSeTemTexto) {
  const { page, text, mirror, add } = notesEls();
  if (!page) return;
  const temTexto = text.value.trim() !== '';
  mirror.textContent = text.value;
  atualizarQDInfo();
  page.classList.toggle('tem-texto', temTexto);
  add.classList.toggle('tem-texto', temTexto);
  if (abrirSeTemTexto && temTexto) setNotesOpen(true);
  if (page.classList.contains('open')) {
    text.style.height = 'auto';
    text.style.height = text.scrollHeight + 'px';
  }
}

function setNotesOpen(aberta, focar) {
  const { page, text, addWrap } = notesEls();
  page.classList.toggle('open', aberta);
  addWrap.classList.toggle('oculto', aberta);
  if (aberta) {
    refreshNotes(false);
    if (focar) text.focus();
  }
}

function wireNotes() {
  const { text, add } = notesEls();
  add.addEventListener('click', () => setNotesOpen(true, true));
  document.getElementById('notesMin').addEventListener('click', () => {
    setNotesOpen(false);
    add.focus();
  });
  text.addEventListener('input', () => refreshNotes(false));
}


document.addEventListener('DOMContentLoaded', () => {
  // Monta as seções repetitivas da ficha a partir dos dados.
  buildStatusRows(document.querySelector('#statusBlock-saude .status-rows'), SAUDE_STATES, 'saude');
  buildStatusRows(document.querySelector('#statusBlock-sanidade .status-rows'), SANIDADE_STATES, 'sanidade');
  buildAttributesGrid();
  buildSkillsGrid();
  buildBlankRows('outrasRows', 5, 'outras');
  buildBlankRows('antecedentesRows', 5, 'antecedentes');
  buildQDRows('qualidadesRows', 'qualidade', 6);
  buildQDRows('defeitosRows', 'defeito', 6);
  buildWeaponsAndArmor();
  buildBolsa();
  buildPaginaPersonagem();
  montarDurabilidade();
  buildDescription();

  // Valores padrão do modelo original.
  setDefaults();
  estadoPadrao = collectState(); // usado pra "limpar" a ficha antes de carregar a do Firebase

  // Liga toda a interatividade.
  wireBarArrows();
  wireEditableNumberFields();
  wireEnterBlurs();
  wirePortraits();
  wireToolbar();
  wireDelegatedInput();
  wireRollSystem();
  wireAjusteManual();
  wireIniciativa();
  wireNotes();
  wireQDPop();
  wireSettings();

  // Atalhos vindos da página inicial: ficha.html#config e ficha.html#anotacoes
  if (location.hash === '#config') setCfgPanel(true);
  if (location.hash === '#anotacoes') setNotesOpen(true, true);

  // Restaura dados salvos (se existirem), sobrepondo os padrões.
  // Com a ficha conectada à Artemis, quem carrega os dados é o integracao.js.
  if (FICHA_ID) {
    prepararBarraDeFichas();
    carregarFichaLocal();
  } else if (!window.ARTEMIS_ONLINE) {
    applyState(loadState());
  }
});

/* ==========================================================================
   FICHA DA LISTA "MINHAS FICHAS" (ficha.html?id=...)
   ========================================================================== */

/** Barra do topo sem o atalho da Mesa: só volta para a lista e exporta esta ficha. */
function prepararBarraDeFichas() {
  const voltar = document.querySelector('.toolbar-back');
  if (voltar) { voltar.href = 'fichas.html'; voltar.setAttribute('aria-label', 'Voltar às minhas fichas'); }
  const seg = document.querySelector('.toolbar-seg');
  if (seg) {
    seg.setAttribute('aria-label', 'Minhas fichas');
    seg.innerHTML = '<a href="fichas.html" class="on">Minhas fichas</a>';
  }
  const ex = document.getElementById('btnExportar');
  if (ex) {
    ex.hidden = false;
    ex.addEventListener('click', () => {
      if (window.BHCFichas) window.BHCFichas.baixarEstado(collectState());
    });
  }
  // Ao fechar a aba, grava na hora o que estiver pendente
  const gravarJa = () => { clearTimeout(saveTimeout); salvarFichaLocal(); };
  window.addEventListener('pagehide', gravarJa);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravarJa(); });
}

function avisoDeFicha(titulo, texto) {
  const d = document.createElement('div');
  d.className = 'ficha-aviso no-print';
  d.innerHTML = '<div class="ficha-aviso-caixa"><strong></strong><p></p><a class="ficha-aviso-btn" href="fichas.html">Ir para Minhas fichas</a></div>';
  d.querySelector('strong').textContent = titulo;
  d.querySelector('p').textContent = texto;
  document.body.appendChild(d);
}

async function carregarFichaLocal() {
  if (!window.BHCFichas) { avisoDeFicha('Não consegui abrir', 'Faltou um arquivo do site. Recarregue a página.'); return; }
  try {
    const f = await window.BHCFichas.obter(FICHA_ID);
    if (!f) { avisoDeFicha('Ficha não encontrada', 'Essa ficha não existe neste navegador. Ela pode ter sido excluída, ou você está em outro navegador ou aparelho.'); return; }
    if (f.estado) applyState(f.estado);
    document.title = (f.nome ? f.nome + ' — ' : '') + 'Ficha Universal — Black Hole Clube';
    fichaCarregada = true;
  } catch (err) {
    console.error(err);
    avisoDeFicha('Não consegui abrir a ficha', 'Este navegador não está deixando ler as fichas guardadas (isso acontece em janelas anônimas).');
  }
}

/* ==========================================================================
   7) PONTE COM A ARTEMIS — usada pelo integracao.js (Firebase)
   ========================================================================== */

let estadoPadrao = null;

/** Volta a ficha ao estado de ficha nova (sem apagar o que está salvo no navegador). */
function limparFicha() {
  if (estadoPadrao) applyState(estadoPadrao);
  document.querySelectorAll('.status-row.checked').forEach((r) => r.classList.remove('checked'));
  document.querySelectorAll('.trait-row.selected').forEach((r) => r.classList.remove('selected'));
  document.querySelectorAll('.portrait-img').forEach((img) => {
    img.removeAttribute('src');
    const btn = img.closest('button');
    if (btn) btn.classList.remove('has-photo');
  });
}

window.FichaBHC = {
  ATTRIBUTES, SKILLS, slug,
  collectState, applyState, loadState, limparFicha,
};
