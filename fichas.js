/* Página "Minhas fichas": lista, cria, duplica, exporta, importa e exclui fichas guardadas no navegador. */
(function () {
  'use strict';

  var DB = window.BHCFichas;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var CHAVE_LEGADO = 'bhcFichaUniversal_v1';
  var DIAS_AVISO = 14;

  var toastTimer = null;
  function toast(texto) {
    var el = $('toast');
    el.textContent = texto;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 5000);
  }

  function ha(ts) {
    if (!ts) return 'nunca';
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'agora há pouco';
    if (s < 3600) return 'há ' + Math.floor(s / 60) + ' min';
    if (s < 86400) return 'há ' + Math.floor(s / 3600) + ' h';
    var d = Math.floor(s / 86400);
    return 'há ' + d + (d === 1 ? ' dia' : ' dias');
  }

  function textoBarras(f) {
    var p = [];
    if (f.vida) p.push('Vida ' + f.vida.cur + '/' + f.vida.max);
    if (f.sanidade) p.push('Sanidade ' + f.sanidade.cur + '/' + f.sanidade.max);
    return p.join(' · ');
  }

  function cartao(f) {
    var nome = f.nome || 'Sem nome';
    var inicial = esc((nome.trim()[0] || '?').toUpperCase());
    var av = f.mini ? '<img src="' + esc(f.mini) + '" alt="">' : '<span>' + inicial + '</span>';
    var href = 'ficha.html?id=' + encodeURIComponent(f.id);
    return '<article class="fi-card" data-id="' + esc(f.id) + '">' +
      '<a class="fi-av" href="' + href + '" aria-label="Abrir ' + esc(nome) + '">' + av + '</a>' +
      '<div class="fi-info"><strong>' + esc(nome) + '</strong>' +
      (textoBarras(f) ? '<span>' + esc(textoBarras(f)) + '</span>' : '') +
      '<small>Editada ' + esc(ha(f.atualizado)) + '</small></div>' +
      '<div class="fi-botoes">' +
      '<a class="bhc-btn mini verm" href="' + href + '">Abrir</a>' +
      '<button class="bhc-btn mini" type="button" data-acao="duplicar">Duplicar</button>' +
      '<button class="bhc-btn mini" type="button" data-acao="exportar">Exportar</button>' +
      '<button class="bhc-btn mini perigo" type="button" data-acao="excluir">Excluir</button>' +
      '</div></article>';
  }

  /** Cartão da ficha ligada ao Discord (se este navegador tiver uma): abre a ficha de sempre. */
  function cartaoArtemis() {
    var vinculado = false;
    try { vinculado = !!localStorage.getItem('artemis_vinculo'); } catch (e) { /* sem acesso */ }
    if (!vinculado) return '';
    var nome = '';
    try { nome = (JSON.parse(localStorage.getItem('bhcResumo_v1') || '{}') || {}).nome || ''; } catch (e) { /* tanto faz */ }
    return '<article class="fi-card artemis">' +
      '<a class="fi-av" href="ficha.html" aria-label="Abrir a ficha ligada ao Discord"><span>D</span></a>' +
      '<div class="fi-info"><strong>' + esc(nome || 'Ficha ligada ao Discord') + '</strong>' +
      '<span>Ligada à Artemis</span><small>Fica salva no Discord, não nesta lista</small></div>' +
      '<div class="fi-botoes"><a class="bhc-btn mini verm" href="ficha.html">Abrir</a></div></article>';
  }

  async function atualizarRodape(lista) {
    var ultimo = null, protegido = false, uso = null;
    try { ultimo = await DB.lerMeta('ultimoBackup'); } catch (e) { /* tanto faz */ }
    try { protegido = await DB.protegido(); } catch (e) { /* tanto faz */ }
    try { uso = await DB.uso(); } catch (e) { /* tanto faz */ }

    var partes = ['Último backup: ' + (ultimo ? ha(ultimo) : 'nunca')];
    if (uso && uso.usage != null) partes.push('Espaço usado: ' + (uso.usage / 1048576).toFixed(1) + ' MB');
    partes.push(protegido ? 'Armazenamento protegido pelo navegador' : 'Armazenamento comum do navegador');
    $('rodape').textContent = partes.join(' · ');

    var velho = !ultimo || (Date.now() - ultimo) > DIAS_AVISO * 86400000;
    var aviso = $('avisoBackup');
    if (lista.length && velho) {
      aviso.hidden = false;
      aviso.innerHTML = ultimo
        ? 'Faz ' + esc(ha(ultimo).replace('há ', '')) + ' que você não exporta suas fichas. Clique em <b>Exportar todas</b> para guardar uma cópia.'
        : 'Você ainda não fez backup das suas fichas. Clique em <b>Exportar todas</b> para guardar uma cópia no seu aparelho.';
    } else {
      aviso.hidden = true;
    }
  }

  async function renderizar() {
    var lista = await DB.listar();
    $('lista').innerHTML = cartaoArtemis() + lista.map(cartao).join('');
    $('vazio').hidden = lista.length > 0 || !!$('lista').firstChild;
    $('btnExportarTodas').disabled = lista.length === 0;
    await atualizarRodape(lista);
  }

  /** Primeira vez: traz para a lista a ficha que já estava salva no navegador (a de "Minha ficha"). */
  async function migrarFichaAntiga() {
    var feito = await DB.lerMeta('legado_migrado');
    if (feito) return;
    var trouxe = false;
    try {
      var bruto = localStorage.getItem(CHAVE_LEGADO);
      if (bruto) {
        var estado = DB.limparEstado(JSON.parse(bruto));
        if (estado) { await DB.criar(estado); trouxe = true; }
      }
    } catch (e) { /* ficha antiga ilegível: segue sem ela */ }
    await DB.gravarMeta('legado_migrado', true);
    if (trouxe) toast('Trouxe para a lista a ficha que estava salva neste navegador.');
  }

  async function acao(botao) {
    var card = botao.closest('.fi-card');
    var id = card && card.dataset.id;
    if (!id) return;
    var tipo = botao.dataset.acao;
    try {
      if (tipo === 'duplicar') {
        await DB.duplicar(id);
        toast('Ficha duplicada.');
      } else if (tipo === 'exportar') {
        var f = await DB.obter(id);
        if (!f) throw new Error('nao-existe');
        DB.baixar(DB.nomeDeArquivo(f.nome), DB.pacoteUma(f));
        toast('Ficha exportada.');
      } else if (tipo === 'excluir') {
        var nome = card.querySelector('.fi-info strong').textContent;
        if (!confirm('Excluir "' + nome + '"? Isso não tem volta. Exporte antes se quiser guardar uma cópia.')) return;
        await DB.remover(id);
        toast('Ficha excluída.');
      }
    } catch (e) {
      console.error(e);
      toast('Não consegui fazer isso. Tente de novo.');
    }
    await renderizar();
  }

  async function importarArquivos(arquivos) {
    var criadas = 0, ignoradas = 0, ruins = [];
    for (var i = 0; i < arquivos.length; i++) {
      var a = arquivos[i];
      try {
        if (a.size > 40 * 1048576) throw new Error('grande');
        var r = await DB.importar(await a.text());
        criadas += r.criadas.length;
        ignoradas += r.ignoradas;
      } catch (e) { ruins.push(a.name); }
    }
    var msg = [];
    if (criadas) msg.push(criadas + (criadas === 1 ? ' ficha importada' : ' fichas importadas'));
    if (ignoradas) msg.push(ignoradas + ' sem dados aproveitáveis');
    if (ruins.length) msg.push('não reconheci: ' + ruins.join(', '));
    toast(msg.join('; ') + '.');
    await renderizar();
  }

  function ligar() {
    $('btnNova').addEventListener('click', async function () {
      try {
        DB.pedirPersistencia();
        var id = await DB.criar(null);
        location.href = 'ficha.html?id=' + encodeURIComponent(id);
      } catch (e) { console.error(e); toast('Não consegui criar a ficha.'); }
    });
    $('btnImportar').addEventListener('click', function () { $('arquivo').click(); });
    $('arquivo').addEventListener('change', async function (e) {
      var arquivos = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      if (arquivos.length) { DB.pedirPersistencia(); await importarArquivos(arquivos); }
    });
    $('btnExportarTodas').addEventListener('click', async function () {
      try {
        var todas = await DB.todasCompletas();
        if (!todas.length) return;
        var d = new Date();
        var pad = function (n) { return String(n).padStart(2, '0'); };
        DB.baixar('fichas-bhc-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json', DB.pacoteTodas(todas));
        await DB.gravarMeta('ultimoBackup', Date.now());
        toast('Backup feito: ' + todas.length + (todas.length === 1 ? ' ficha.' : ' fichas.'));
        await renderizar();
      } catch (e) { console.error(e); toast('Não consegui exportar.'); }
    });
    $('lista').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-acao]');
      if (b) acao(b);
    });
  }

  async function iniciar() {
    ligar();
    try {
      await DB.disponivel();
    } catch (e) {
      var er = $('avisoErro');
      er.hidden = false;
      er.textContent = 'Este navegador não está deixando guardar fichas (isso acontece em algumas janelas anônimas). Abra em uma janela normal.';
      ['btnNova', 'btnImportar', 'btnExportarTodas'].forEach(function (id) { $(id).disabled = true; });
      return;
    }
    await migrarFichaAntiga();
    await renderizar();
  }

  iniciar().catch(function (e) { console.error(e); toast('Algo deu errado ao abrir as fichas.'); });
})();
