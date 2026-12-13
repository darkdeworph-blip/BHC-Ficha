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

const DESCRIPTION_FIELDS = ['Idade', 'Data de Nascimento', 'Cabelo', 'Olhos', 'Etnia', 'Nacionalidade', 'Altura', 'Peso', 'Sexo'];
const ARMOR_LABELS = ['Tipo', 'Proteção', 'Penalidade', 'Descrição'];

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
function buildBlankRows(containerId, count, keyPrefix) {
  const container = document.getElementById(containerId);
  for (let i = 0; i < count; i++) {
    const row = document.createElement('div');
    row.className = 'blank-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.key = `${keyPrefix}-${i}-texto`;

    row.append(input, createDots(`${keyPrefix}-${i}-dots`));
    container.appendChild(row);
  }
}

/** Monta as linhas de Qualidades ou Defeitos (nome + tipo + custo). */
function buildQDRows(containerId, keyPrefix, count) {
  const container = document.getElementById(containerId);
  for (let i = 0; i < count; i++) {
    const row = document.createElement('div');
    row.className = 'qd-row';

    const nome = document.createElement('input');
    nome.type = 'text';
    nome.className = 'qd-nome';
    nome.dataset.key = `${keyPrefix}-${i}-nome`;

    const tipo = document.createElement('input');
    tipo.type = 'text';
    tipo.dataset.key = `${keyPrefix}-${i}-tipo`;

    const custo = document.createElement('input');
    custo.type = 'text';
    custo.dataset.key = `${keyPrefix}-${i}-custo`;

    row.append(nome, tipo, custo);
    container.appendChild(row);
  }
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
  { k: 'arma', t: 'Arma', w: 17 },
  { k: 'tipo', t: 'Tipo', w: 11 },
  { k: 'atributo', t: 'Atributo', w: 14, sel: 'attribute' },
  { k: 'habilidade', t: 'Habilidade', w: 15, sel: 'skill' },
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
        sel.dataset.role = c.sel;
        sel.setAttribute('aria-label', `${c.t} do acerto (arma ${w + 1})`);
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

  // Armadura: uma faixa abaixo da tabela (mesmas chaves de antes)
  const strip = document.createElement('div');
  strip.className = 'armor-strip';
  const rot = document.createElement('span');
  rot.className = 'armor-label';
  rot.textContent = 'Armadura';
  strip.appendChild(rot);
  ARMOR_LABELS.forEach((label) => {
    strip.appendChild(buildLabeledField(label, `armadura-${slug(label)}`, 'weapon-field armor-f-' + slug(label)));
  });
  wrap.appendChild(strip);

  preencherSelectsDeTracos();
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
  document.querySelector('.defesa-value').textContent = '16';
  document.querySelector('.deslocamento-box').textContent = '18m/12q';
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
  document.querySelectorAll('.bar-current, .bar-max, .defesa-value').forEach((el) => {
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

  refreshNotes(true); // abre a página de anotações se houver texto salvo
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
  buildBlankRows('outrasRows', 9, 'outras');
  buildBlankRows('antecedentesRows', 9, 'antecedentes');
  buildQDRows('qualidadesRows', 'qualidade', 6);
  buildQDRows('defeitosRows', 'defeito', 6);
  buildWeaponsAndArmor();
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
