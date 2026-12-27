/* ==========================================================================
   MESA — ONDE OS DADOS FICAM
   Dois "bancos" com a mesma interface:
     - criarLocal():    modo de teste, tudo só neste navegador
     - criarFirebase(): mesa de verdade, em tempo real para todo mundo (Firestore)
   A tela (mesa.js) não sabe qual dos dois está usando.

   Onde fica no Firestore (servidores/{s}/...):
     mesa/estado                    campanha, próxima sessão, cena ativa
     mesa_cenas/{cena}              nome, mapa (link), escala, grade, ativa
     mesa_cenas/{cena}/itens/{id}   bonecos, notas e traços do desenho
     mesa_presenca/{uid}            quem está conectado agora
     mesa_midia/{mid}_{n}           imagem/GIF/vídeo enviado (em pedaços; some sozinho em 24 h)
     mesa_atividade/{id}            o que aconteceu (cena trocada, alguém entrou)
   ========================================================================== */

/* Mídia enviada do aparelho (imagem, GIF, vídeo curto): vira texto base64 e é guardada em pedaços
   de 600 mil caracteres (o Firestore aceita até ~1 MB por documento). É temporária: some junto com
   a cena/item e o mestre limpa o que passou de 24 h ao abrir a mesa. */
const PARTE = 600000;
export const LIMITE_MIDIA = 3.4 * 1024 * 1024; // bytes (cerca de 7 pedaços)
const blobParaBase64 = (blob) => new Promise((ok, erro) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => erro(r.error);
  r.readAsDataURL(blob);
});
const base64ParaBlob = (b64, tipo) => {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: tipo || 'application/octet-stream' });
};

const agora = () => Date.now();
const novoId = () => Math.random().toString(36).slice(2, 10) + agora().toString(36).slice(-4);

/* --------------------------------------------------------------------------
   LOCAL (modo de teste)
   -------------------------------------------------------------------------- */
export function criarLocal() {
  const CHAVE = 'bhcMesaLocal_v1';
  let dados;
  try { dados = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { dados = null; }
  if (!dados) dados = { estado: {}, cenas: {}, itens: {}, atividade: [] };
  const ouvintes = new Set();
  const salvar = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch (e) { /* cheio: segue só na memória */ }
    ouvintes.forEach((f) => f());
  };
  const ouvir = (fn) => { ouvintes.add(fn); queueMicrotask(fn); return () => ouvintes.delete(fn); };
  const copia = (o) => JSON.parse(JSON.stringify(o));
  const memoria = new Map(); // mídia enviada: só dura enquanto a página estiver aberta

  return {
    tipo: 'local',
    uid: 'local',
    mestre: true,
    mesa: true,
    nome: 'Você',

    estado: {
      ouvir: (cb) => ouvir(() => cb(copia(dados.estado))),
      salvar: async (patch) => { Object.assign(dados.estado, patch); salvar(); },
    },
    cenas: {
      ouvir: (cb) => ouvir(() => cb(Object.entries(dados.cenas).map(([id, c]) => ({ id, ...copia(c) })))),
      criar: async (c) => { const id = novoId(); dados.cenas[id] = { ativa: false, criado: agora(), ...c }; salvar(); return id; },
      atualizar: async (id, patch) => { if (dados.cenas[id]) { Object.assign(dados.cenas[id], patch); salvar(); } },
      apagar: async (id) => { delete dados.cenas[id]; delete dados.itens[id]; salvar(); },
      ativar: async (id, estadoNovo) => {
        Object.keys(dados.cenas).forEach((k) => { dados.cenas[k].ativa = k === id; });
        Object.assign(dados.estado, estadoNovo); salvar();
      },
    },
    itens: {
      ouvir: (cenaId, opcoes, cb) => ouvir(() => {
        const todos = Object.entries(dados.itens[cenaId] || {}).map(([id, i]) => ({ id, ...copia(i) }));
        cb(opcoes.ocultos ? todos : todos.filter((i) => !i.oculto));
      }),
      criar: async (cenaId, item) => { const id = novoId(); (dados.itens[cenaId] = dados.itens[cenaId] || {})[id] = { oculto: false, ...item }; salvar(); return id; },
      salvar: async (cenaId, id, patch) => { const o = (dados.itens[cenaId] || {})[id]; if (o) { Object.assign(o, patch, { atualizado: agora() }); salvar(); } },
      apagar: async (cenaId, id) => { if (dados.itens[cenaId]) { delete dados.itens[cenaId][id]; salvar(); } },
      apagarLote: async (cenaId, ids) => { ids.forEach((id) => { if (dados.itens[cenaId]) delete dados.itens[cenaId][id]; }); salvar(); },
      restaurarLote: async (cenaId, lista) => { lista.forEach(([id, d]) => { (dados.itens[cenaId] = dados.itens[cenaId] || {})[id] = copia(d); }); salvar(); },
      salvarLote: async (cenaId, lista) => { lista.forEach(([id, patch]) => { const o = (dados.itens[cenaId] || {})[id]; if (o) Object.assign(o, patch, { atualizado: agora() }); }); salvar(); },
    },
    midia: {
      enviar: async (blob) => { const mid = novoId(); memoria.set(mid, URL.createObjectURL(blob)); return mid; },
      obter: async (mid) => memoria.get(mid) || null,
      apagar: async (mid) => { const u = memoria.get(mid); if (u) URL.revokeObjectURL(u); memoria.delete(mid); },
      limparAntigas: async () => {},
    },
    convite: { ouvir: (cb) => { queueMicrotask(() => cb(null)); return () => {}; }, salvar: async () => {} },
    membros: { ouvir: (cb) => { queueMicrotask(() => cb([])); return () => {}; }, remover: async () => {} },
    presenca: {
      ouvir: (cb) => { queueMicrotask(() => cb([{ id: 'local', nome: 'Você', sigla: 'VC', cor: '#CC7A00', mestre: true, visto: agora() }])); return () => {}; },
      bater: async () => {},
    },
    rolagens: { ouvir: (cb) => { queueMicrotask(() => cb([])); return () => {}; }, limpar: async () => {} },
    atividade: { registrar: async (texto) => { dados.atividade.unshift({ texto, em: agora() }); dados.atividade.length = Math.min(dados.atividade.length, 20); salvar(); } },
    fichas: {
      // no modo de teste só existe a ficha deste navegador
      ouvirTodas: (cb) => {
        let r = null;
        try { r = JSON.parse(localStorage.getItem('bhcResumo_v1') || 'null'); } catch (e) { /* sem ficha */ }
        const lista = r ? [{ id: 'local', nome: r.nome || 'Minha ficha', dono: 'local', retrato: r.retrato || null, retrato_corpo: r.retrato_corpo || null, barras: { vida: { atual: r.vida?.cur ?? 10, max: r.vida?.max ?? 10 } } }] : [];
        queueMicrotask(() => cb(lista));
        return () => {};
      },
      ouvir: () => () => {},
      salvarBarras: async () => {},
    },
  };
}

/* --------------------------------------------------------------------------
   FIREBASE (mesa de verdade)
   -------------------------------------------------------------------------- */
export function criarFirebase(sessao) {
  const { fb, db, s, uid, mestre } = sessao;
  const base = ['servidores', s];
  const col = (...p) => fb.collection(db, ...base, ...p);
  const ref = (...p) => fb.doc(db, ...base, ...p);
  const limpar = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));
  const falhou = (onde) => (e) => { console.error('Mesa (' + onde + '):', e); throw e; };
  const erroOuvir = (onde) => (e) => console.warn('Mesa: sem acesso a ' + onde, e);
  const cacheMidia = new Map(); // mid -> Promise<url do navegador>
  const apagarPartes = async (snap) => { await Promise.all(snap.docs.map((d) => fb.deleteDoc(d.ref))); };
  const carregarMidia = async (mid) => {
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const snap = await fb.getDocs(fb.query(col('mesa_midia'), fb.where('mid', '==', mid)));
      const partes = snap.docs.map((d) => d.data()).sort((a, b) => a.i - b.i);
      if (partes.length && partes.length >= partes[0].n) {
        return URL.createObjectURL(base64ParaBlob(partes.map((p) => p.dados).join(''), partes[0].tipo));
      }
      await new Promise((r) => setTimeout(r, 900)); // ainda chegando: espera um pouco
    }
    return null;
  };

  const dadosMidiaApagar = async (mid) => {
    const snap = await fb.getDocs(fb.query(col('mesa_midia'), fb.where('mid', '==', mid)));
    await apagarPartes(snap);
    cacheMidia.delete(mid);
  };

  return {
    tipo: 'firebase',
    uid, mestre, mesa: sessao.mesa, nome: sessao.nome || '',

    estado: {
      ouvir: (cb) => fb.onSnapshot(ref('mesa', 'estado'), (d) => cb(d.exists() ? d.data() : {}), erroOuvir('à campanha')),
      salvar: (patch) => fb.setDoc(ref('mesa', 'estado'), limpar(patch), { merge: true }).catch(falhou('estado')),
    },

    cenas: {
      ouvir: (cb) => {
        const q = mestre ? col('mesa_cenas') : fb.query(col('mesa_cenas'), fb.where('ativa', '==', true));
        return fb.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('às cenas'));
      },
      criar: async (c) => {
        const r = await fb.addDoc(col('mesa_cenas'), limpar({ ativa: false, criado: agora(), ...c })).catch(falhou('cena'));
        return r.id;
      },
      atualizar: (id, patch) => fb.updateDoc(ref('mesa_cenas', id), limpar(patch)).catch(falhou('cena')),
      apagar: async (id) => {
        // apaga os itens da cena junto (o Firestore não faz isso sozinho), e a mídia enviada que era dela
        const itens = await fb.getDocs(col('mesa_cenas', id, 'itens'));
        const todas = await fb.getDocs(col('mesa_cenas'));
        const mids = new Set();
        itens.forEach((d) => { const m = d.data().midia; if (m) mids.add(m); });
        todas.forEach((d) => { if (d.id === id && d.data().mapaMidia) mids.add(d.data().mapaMidia); });
        const lote = fb.writeBatch(db);
        itens.forEach((d) => lote.delete(d.ref));
        lote.delete(ref('mesa_cenas', id));
        await lote.commit().catch(falhou('apagar cena'));
        for (const m of mids) { try { await dadosMidiaApagar(m); } catch (e) { console.warn('Mesa: mídia não apagada', e); } }
      },
      ativar: async (id, estadoNovo) => {
        const todas = await fb.getDocs(col('mesa_cenas'));
        const lote = fb.writeBatch(db);
        todas.forEach((d) => lote.update(d.ref, { ativa: d.id === id }));
        lote.set(ref('mesa', 'estado'), limpar(estadoNovo), { merge: true });
        await lote.commit().catch(falhou('ativar cena'));
      },
    },

    itens: {
      ouvir: (cenaId, opcoes, cb) => {
        const c = col('mesa_cenas', cenaId, 'itens');
        const q = opcoes.ocultos ? c : fb.query(c, fb.where('oculto', '==', false));
        return fb.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('aos itens'));
      },
      criar: async (cenaId, item) => {
        const r = await fb.addDoc(col('mesa_cenas', cenaId, 'itens'), limpar({ oculto: false, dono: '', ...item, atualizado: agora() })).catch(falhou('criar item'));
        return r.id;
      },
      salvar: (cenaId, id, patch) => fb.updateDoc(ref('mesa_cenas', cenaId, 'itens', id), limpar({ ...patch, atualizado: agora() })).catch((e) => console.warn('Mesa: item não salvo', e)),
      apagar: (cenaId, id) => fb.deleteDoc(ref('mesa_cenas', cenaId, 'itens', id)).catch(falhou('apagar item')),
      apagarLote: async (cenaId, ids) => {
        for (let i = 0; i < ids.length; i += 400) {
          const lote = fb.writeBatch(db);
          ids.slice(i, i + 400).forEach((id) => lote.delete(ref('mesa_cenas', cenaId, 'itens', id)));
          await lote.commit().catch(falhou('apagar itens'));
        }
      },
      restaurarLote: async (cenaId, lista) => {
        for (let i = 0; i < lista.length; i += 400) {
          const lote = fb.writeBatch(db);
          lista.slice(i, i + 400).forEach(([id, d]) => lote.set(ref('mesa_cenas', cenaId, 'itens', id), limpar(d)));
          await lote.commit().catch(falhou('restaurar itens'));
        }
      },
      salvarLote: async (cenaId, lista) => {
        for (let i = 0; i < lista.length; i += 400) {
          const lote = fb.writeBatch(db);
          lista.slice(i, i + 400).forEach(([id, patch]) => lote.update(ref('mesa_cenas', cenaId, 'itens', id), limpar({ ...patch, atualizado: agora() })));
          await lote.commit().catch(falhou('salvar itens'));
        }
      },
    },

    midia: {
      enviar: async (blob) => {
        const b64 = await blobParaBase64(blob);
        const n = Math.max(1, Math.ceil(b64.length / PARTE));
        const mid = novoId();
        for (let i = 0; i < n; i++) {
          await fb.setDoc(ref('mesa_midia', `${mid}_${i}`), { mid, i, n, tipo: blob.type || 'application/octet-stream', dados: b64.slice(i * PARTE, (i + 1) * PARTE), criado: agora() }).catch(falhou('enviar mídia'));
        }
        cacheMidia.set(mid, Promise.resolve(URL.createObjectURL(blob))); // quem enviou já tem o arquivo
        return mid;
      },
      obter: (mid) => {
        if (!cacheMidia.has(mid)) cacheMidia.set(mid, carregarMidia(mid).catch((e) => { console.warn('Mesa: mídia', e); cacheMidia.delete(mid); return null; }));
        return cacheMidia.get(mid);
      },
      apagar: (mid) => dadosMidiaApagar(mid),
      // o mestre limpa o que ficou com mais de 24 h (nada de lixo acumulando no banco)
      limparAntigas: async () => {
        if (!mestre) return;
        try {
          const snap = await fb.getDocs(fb.query(col('mesa_midia'), fb.where('criado', '<', agora() - 24 * 3600 * 1000)));
          await apagarPartes(snap);
        } catch (e) { console.warn('Mesa: limpeza de mídia antiga', e); }
      },
    },

    // convite por link (sem bot): código vigente + lista de convidados (só o mestre mexe)
    convite: {
      ouvir: (cb) => fb.onSnapshot(ref('mesa_convite', 'atual'), (d) => cb(d.exists() ? d.data() : null), erroOuvir('ao convite')),
      salvar: (patch) => fb.setDoc(ref('mesa_convite', 'atual'), limpar(patch), { merge: true }).catch(falhou('convite')),
    },
    membros: {
      ouvir: (cb) => fb.onSnapshot(col('mesa_membros'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('aos convidados')),
      remover: (id) => fb.deleteDoc(ref('mesa_membros', id)).catch(falhou('convidado')),
    },

    presenca: {
      ouvir: (cb) => fb.onSnapshot(col('mesa_presenca'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('à presença')),
      bater: (info) => fb.setDoc(ref('mesa_presenca', uid), limpar({ ...info, visto: agora() })).catch((e) => console.warn('Mesa: presença', e)),
    },

    rolagens: {
      ouvir: (cb) => fb.onSnapshot(fb.query(col('mesa_rolagens'), fb.orderBy('criado_em', 'desc'), fb.limit(40)), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('ao histórico de rolagens')),
      limpar: async () => {
        const snap = await fb.getDocs(col('mesa_rolagens'));
        for (let i = 0; i < snap.docs.length; i += 400) {
          const lote = fb.writeBatch(db);
          snap.docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
          await lote.commit();
        }
      },
    },

    atividade: {
      registrar: (texto) => fb.addDoc(col('mesa_atividade'), { texto: String(texto).slice(0, 140), uid, criado: fb.serverTimestamp() }).catch((e) => console.warn('Mesa: atividade', e)),
    },

    fichas: {
      // mestre: todas as fichas do servidor; jogador: não usa
      ouvirTodas: (cb) => fb.onSnapshot(col('personagens'), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), erroOuvir('às fichas')),
      ouvir: (id, cb) => fb.onSnapshot(ref('personagens', id), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null), erroOuvir('à ficha')),
      salvarBarras: (id, barras) => fb.updateDoc(ref('personagens', id), { barras: limpar(barras), atualizado_em: new Date().toISOString() }).catch((e) => console.warn('Mesa: ficha não atualizada', e)),
    },
  };
}
