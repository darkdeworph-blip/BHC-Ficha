/* Fichas guardadas no navegador (IndexedDB) — Black Hole Clube.
   Usado pela página "Minhas fichas" (fichas.html) e pela ficha aberta com ?id=...
   Nada aqui fala com o Discord ou com o Firebase. */
(function () {
  'use strict';

  var NOME_BD = 'bhcFichas_v1';
  var VERSAO = 1;
  var _bd = null;

  function abrir() {
    if (_bd) return _bd;
    _bd = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('sem-indexeddb')); return; }
      var req;
      try { req = indexedDB.open(NOME_BD, VERSAO); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('indice')) d.createObjectStore('indice', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('estados')) d.createObjectStore('estados', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('falha-ao-abrir')); };
      req.onblocked = function () { reject(new Error('bloqueado')); };
    });
    _bd.catch(function () { _bd = null; }); // permite tentar de novo
    return _bd;
  }

  function pedir(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  /** Executa fn(transação) e resolve quando a transação termina; o valor devolvido por fn é o resultado. */
  function tx(lojas, modo, fn) {
    return abrir().then(function (bd) {
      return new Promise(function (resolve, reject) {
        var t = bd.transaction(lojas, modo);
        var saida;
        t.oncomplete = function () { Promise.resolve(saida).then(resolve, reject); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error('abortado')); };
        try { saida = fn(t); } catch (e) { try { t.abort(); } catch (x) { /* já abortou */ } reject(e); }
      });
    });
  }

  function novoId() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  var num = function (v) { return parseInt(v, 10) || 0; };

  /** O que a lista de fichas mostra (nome, barras, retrato) tirado do estado completo. */
  function resumoDe(estado) {
    var f = (estado && estado.fields) || {};
    var b = (estado && estado.bars) || {};
    var barra = function (k) { return b[k] ? { cur: num(b[k].cur), max: num(b[k].max) } : null; };
    var retrato = (estado && estado.portraits && estado.portraits['portraitImg-main']) || null;
    return {
      nome: String(f['nome-personagem'] || '').trim(),
      vida: barra('vida'), sanidade: barra('sanidade'), forca: barra('forca'),
      retrato: retrato,
    };
  }

  /** Miniatura quadrada do retrato, pequena, para a lista não carregar as imagens grandes. */
  function miniatura(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var img = new Image();
      img.onload = function () {
        try {
          var lado = 112;
          var c = document.createElement('canvas');
          c.width = lado; c.height = lado;
          var g = c.getContext('2d');
          var s = Math.min(img.width, img.height);
          g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado);
          resolve(c.toDataURL('image/jpeg', 0.8));
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  /** Grava o índice + o estado completo de uma ficha. */
  function gravar(id, estado, anterior) {
    var r = resumoDe(estado);
    var chave = r.retrato ? r.retrato.length + ':' + r.retrato.slice(-40) : '';
    var pronto = (anterior && anterior.retratoChave === chave)
      ? Promise.resolve(anterior.mini || null)
      : miniatura(r.retrato);
    return pronto.then(function (mini) {
      var agora = Date.now();
      var indice = {
        id: id, nome: r.nome, vida: r.vida, sanidade: r.sanidade, forca: r.forca,
        mini: mini, retratoChave: chave,
        criado: anterior && anterior.criado ? anterior.criado : agora,
        atualizado: agora,
      };
      return tx(['indice', 'estados'], 'readwrite', function (t) {
        t.objectStore('indice').put(indice);
        t.objectStore('estados').put({ id: id, estado: estado || null });
        return indice;
      });
    });
  }

  function lerIndice(id) {
    return tx(['indice'], 'readonly', function (t) { return pedir(t.objectStore('indice').get(id)); });
  }

  var API = {
    /** Resolve com true se o navegador deixa guardar fichas; rejeita se não. */
    disponivel: function () { return abrir().then(function () { return true; }); },

    listar: function () {
      return tx(['indice'], 'readonly', function (t) { return pedir(t.objectStore('indice').getAll()); })
        .then(function (l) { return (l || []).sort(function (a, b) { return (b.atualizado || 0) - (a.atualizado || 0); }); });
    },

    obter: function (id) {
      return tx(['indice', 'estados'], 'readonly', function (t) {
        return Promise.all([pedir(t.objectStore('indice').get(id)), pedir(t.objectStore('estados').get(id))]);
      }).then(function (par) {
        if (!par[0]) return null;
        return Object.assign({}, par[0], { estado: par[1] ? par[1].estado : null });
      });
    },

    criar: function (estado) {
      return gravar(novoId(), estado || null, null).then(function (i) { return i.id; });
    },

    salvar: function (id, estado) {
      return lerIndice(id).then(function (ant) { return gravar(id, estado, ant); });
    },

    remover: function (id) {
      return tx(['indice', 'estados'], 'readwrite', function (t) {
        t.objectStore('indice').delete(id);
        t.objectStore('estados').delete(id);
      });
    },

    duplicar: function (id) {
      return API.obter(id).then(function (f) {
        if (!f) throw new Error('nao-existe');
        var estado = f.estado ? JSON.parse(JSON.stringify(f.estado)) : null;
        if (estado && estado.fields && String(estado.fields['nome-personagem'] || '').trim()) {
          estado.fields['nome-personagem'] = String(estado.fields['nome-personagem']).trim() + ' (cópia)';
        }
        return API.criar(estado);
      });
    },

    lerMeta: function (k) {
      return tx(['meta'], 'readonly', function (t) { return pedir(t.objectStore('meta').get(k)); })
        .then(function (r) { return r ? r.v : null; });
    },
    gravarMeta: function (k, v) {
      return tx(['meta'], 'readwrite', function (t) { t.objectStore('meta').put({ k: k, v: v }); });
    },

    /* ---------- exportar ---------- */

    pacoteUma: function (f) {
      return { formato: 'bhc-ficha', versao: 1, exportado_em: new Date().toISOString(), ficha: { nome: f.nome || '', estado: f.estado } };
    },
    pacoteTodas: function (lista) {
      return {
        formato: 'bhc-fichas', versao: 1, exportado_em: new Date().toISOString(),
        fichas: lista.map(function (f) { return { nome: f.nome || '', estado: f.estado }; }),
      };
    },
    todasCompletas: function () {
      return API.listar().then(function (l) {
        return Promise.all(l.map(function (i) { return API.obter(i.id); }));
      }).then(function (l) { return l.filter(Boolean); });
    },
    nomeDeArquivo: function (nome) {
      var s = String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40);
      return (s || 'ficha') + '.bhc.json';
    },
    baixar: function (nomeArquivo, objeto) {
      var blob = new Blob([JSON.stringify(objeto)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = nomeArquivo;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    },
    /** Baixa uma ficha que está na tela (estado vindo do collectState). */
    baixarEstado: function (estado) {
      var nome = resumoDe(estado).nome;
      API.baixar(API.nomeDeArquivo(nome), API.pacoteUma({ nome: nome, estado: estado }));
    },

    /* ---------- importar ---------- */

    /** Deixa só o que a ficha entende, com os tipos certos (o arquivo pode vir de qualquer lugar). */
    limparEstado: function (e) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
      var obj = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
      var ruim = function (k) { return k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 120; };
      var out = { fields: {}, dots: {}, checks: {}, bars: {}, portraits: {} };
      var temAlgo = false;
      Object.keys(obj(e.fields)).forEach(function (k) {
        var v = e.fields[k];
        if (ruim(k) || (typeof v !== 'string' && typeof v !== 'number')) return;
        v = String(v);
        if (v.length <= 200000) { out.fields[k] = v; temAlgo = true; }
      });
      Object.keys(obj(e.dots)).forEach(function (k) {
        var v = String(e.dots[k]);
        if (!ruim(k) && /^\d{1,2}$/.test(v)) { out.dots[k] = v; temAlgo = true; }
      });
      Object.keys(obj(e.checks)).forEach(function (k) {
        var v = e.checks[k];
        if (!ruim(k) && typeof v === 'string' && v.length <= 120) { out.checks[k] = v; temAlgo = true; }
      });
      Object.keys(obj(e.bars)).forEach(function (k) {
        var b = obj(e.bars[k]);
        if (!ruim(k)) { out.bars[k] = { cur: String(num(b.cur)), max: String(num(b.max)) }; temAlgo = true; }
      });
      Object.keys(obj(e.portraits)).forEach(function (k) {
        var v = e.portraits[k];
        if (!ruim(k) && /^portraitImg-/.test(k) && typeof v === 'string' && v.length <= 4000000 &&
            /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(v)) { out.portraits[k] = v; temAlgo = true; }
      });
      return temAlgo ? out : null;
    },

    /** Lê o texto de um arquivo e cria as fichas. Resolve { criadas: [ids], ignoradas: n }. */
    importar: function (texto) {
      var dados;
      try { dados = JSON.parse(texto); } catch (e) { return Promise.reject(new Error('json-invalido')); }
      var itens = [];
      if (dados && dados.formato === 'bhc-fichas' && Array.isArray(dados.fichas)) itens = dados.fichas.map(function (x) { return x && x.estado; });
      else if (dados && dados.formato === 'bhc-ficha' && dados.ficha) itens = [dados.ficha.estado];
      else if (dados && dados.fields && typeof dados.fields === 'object') itens = [dados]; // estado puro
      else return Promise.reject(new Error('formato-desconhecido'));
      itens = itens.slice(0, 200);
      var limpos = itens.map(API.limparEstado);
      var bons = limpos.filter(Boolean);
      var ids = [];
      return bons.reduce(function (p, estado) {
        return p.then(function () { return API.criar(estado).then(function (id) { ids.push(id); }); });
      }, Promise.resolve()).then(function () {
        return { criadas: ids, ignoradas: itens.length - bons.length };
      });
    },

    /* ---------- armazenamento do navegador ---------- */

    pedirPersistencia: function () {
      try {
        if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
      } catch (e) { /* sem suporte */ }
      return Promise.resolve(false);
    },
    protegido: function () {
      try {
        if (navigator.storage && navigator.storage.persisted) return navigator.storage.persisted();
      } catch (e) { /* sem suporte */ }
      return Promise.resolve(false);
    },
    uso: function () {
      try {
        if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
      } catch (e) { /* sem suporte */ }
      return Promise.resolve(null);
    },
  };

  window.BHCFichas = API;
})();
