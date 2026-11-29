/* ==========================================================================
   CONEXÃO COMPARTILHADA COM O FIREBASE (página inicial e mesa)
   --------------------------------------------------------------------------
   O comando /mesa da Artemis entrega um link tipo
       .../mesa.html?s=SERVIDOR#t=TOKEN
   O TOKEN faz o login (e carrega no login se a pessoa é mestre ou jogador).
   O navegador continua logado depois; s fica salvo para as próximas vezes.
   A ficha (integracao.js) usa o mesmo login, então não precisa logar duas vezes.

   CONVITE SEM BOT: o mestre copia, dentro da mesa, um link tipo
       .../mesa.html?s=SERVIDOR&c=CODIGO
   Quem abre digita o nome e entra como JOGADOR (login anônimo do Firebase + um
   registro em mesa_membros, que só é aceito se o código for o vigente).
   ========================================================================== */

export const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const CHAVE_MESA = 'artemis_mesa';
const CHAVE_VINCULO = 'artemis_vinculo';
const CHAVE_CONVITE = 'bhcConvite_v1';
const CHAVE_NOME_CONVIDADO = 'bhcConvidadoNome';

const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const gravar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } };

export function firebaseConfigurado() {
  const cfg = window.FIREBASE_CONFIG || {};
  return !!(cfg.apiKey && String(cfg.apiKey).indexOf('COLE_') !== 0);
}

/** Qual servidor (Discord) está ligado a este navegador, ou null. */
export function servidorSalvo() {
  const m = ler(CHAVE_MESA);
  if (m && m.s) return String(m.s);
  const v = ler(CHAVE_VINCULO);
  return v && v.s ? String(v.s) : null;
}

export function esquecerMesa() { gravar(CHAVE_MESA, null); }

export function nomeConvidadoSalvo() { return String(ler(CHAVE_NOME_CONVIDADO) || ''); }

const MSG_ANONIMO = 'O login anônimo ainda não está ligado no Firebase. O mestre precisa ligar em Authentication > Método de login > Anônimo.';

/**
 * Entra no Firebase. Devolve:
 *   null                       -> sem link / sem Firebase (modo local)
 *   { erro: '...' }            -> não deu (link vencido etc.)
 *   { fb, app, auth, db, s, uid, mesa: bool, mestre: bool }
 */
export async function abrirSessao() {
  if (!firebaseConfigurado()) return null;
  const consulta = new URLSearchParams(location.search);
  const fragmento = new URLSearchParams(location.hash.slice(1));
  const token = fragmento.get('t');
  if (consulta.get('s')) gravar(CHAVE_MESA, { s: String(consulta.get('s')) });
  if (consulta.get('s') && consulta.get('c')) {
    // guarda o convite: o endereço é limpo logo abaixo, mas a pessoa ainda vai digitar o nome
    try { sessionStorage.setItem(CHAVE_CONVITE, JSON.stringify({ s: String(consulta.get('s')), c: String(consulta.get('c')) })); } catch (e) { /* sem sessionStorage */ }
  }
  if (token || consulta.has('s')) history.replaceState(null, '', location.pathname);

  const s = servidorSalvo();
  if (!s) return null;
  let convite = null;
  try { const c = JSON.parse(sessionStorage.getItem(CHAVE_CONVITE) || 'null'); if (c && c.s === s && c.c) convite = c; } catch (e) { /* sem convite */ }

  const mods = await Promise.all([
    import(FIREBASE_SDK + 'firebase-app.js'),
    import(FIREBASE_SDK + 'firebase-auth.js'),
    import(FIREBASE_SDK + 'firebase-firestore.js'),
  ]);
  const fb = Object.assign({}, ...mods);
  const app = fb.getApps().length ? fb.getApp() : fb.initializeApp(window.FIREBASE_CONFIG);
  const auth = fb.getAuth(app);
  const db = fb.getFirestore(app);

  if (token) {
    try { await fb.signInWithCustomToken(auth, token); }
    catch (e) { console.error(e); return { erro: 'Esse link expirou ou é inválido. Peça um novo com /mesa no Discord.' }; }
  }
  await auth.authStateReady();

  let claims = {};
  if (auth.currentUser) { try { claims = (await auth.currentUser.getIdTokenResult()).claims || {}; } catch (e) { /* sem claims */ } }
  const mesa = !!auth.currentUser && String(claims.mesa || '') === s;
  if (mesa) return { fb, app, auth, db, s, uid: auth.currentUser.uid, mesa, mestre: claims.mestre === true, nome: claims.nome || '' };

  // não veio pela Artemis: talvez já seja convidado desta mesa (volta pelo mesmo navegador)
  if (auth.currentUser) {
    let membro = null;
    try { const d = await fb.getDoc(fb.doc(db, 'servidores', s, 'mesa_membros', auth.currentUser.uid)); if (d.exists()) membro = d.data(); } catch (e) { /* sem acesso: não é membro */ }
    if (membro) return { fb, app, auth, db, s, uid: auth.currentUser.uid, mesa: true, mestre: false, nome: membro.nome || '', convidado: true };
  }

  if (convite) {
    const base = { fb, app, auth, db, s, uid: auth.currentUser ? auth.currentUser.uid : '', mesa: false, mestre: false, nome: '' };
    return {
      ...base,
      convite: true,
      /** Entra como convidado com o nome dado. Lança Error com texto para mostrar na tela. */
      entrar: async (nomeBruto) => {
        const nome = String(nomeBruto || '').trim().slice(0, 40);
        if (!nome) throw new Error('Digite o seu nome.');
        if (!auth.currentUser) {
          try { await fb.signInAnonymously(auth); }
          catch (e) {
            console.error(e);
            throw new Error(/operation-not-allowed|admin-restricted/.test(String(e.code || e.message)) ? MSG_ANONIMO : 'Não consegui entrar. Tente de novo em instantes.');
          }
        }
        const uid = auth.currentUser.uid;
        try { await fb.setDoc(fb.doc(db, 'servidores', s, 'mesa_membros', uid), { nome, codigo: convite.c, criado: Date.now() }); }
        catch (e) {
          console.error(e);
          throw new Error(/permission/.test(String(e.code || e.message)) ? 'Esse convite não vale mais. Peça um link novo ao mestre.' : 'Não consegui entrar. Tente de novo em instantes.');
        }
        gravar(CHAVE_NOME_CONVIDADO, nome);
        try { sessionStorage.removeItem(CHAVE_CONVITE); } catch (e) { /* tanto faz */ }
        return { ...base, uid, mesa: true, nome, convidado: true };
      },
    };
  }

  if (!auth.currentUser) return { erro: 'Sessão expirada. Peça um link novo com /mesa no Discord.' };
  return { fb, app, auth, db, s, uid: auth.currentUser.uid, mesa: false, mestre: false, nome: claims.nome || '' };
}
