/* OBSIDIANA — Beta privada: acceso rápido con autorización temporal.
   El almacenamiento local solo agiliza la interfaz, NO sustituye RLS/RPC
   de Supabase ni constituye DRM. La revocación de datos compartidos es
   responsabilidad de los permisos del servidor. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const gate = $('obsBetaGate');
  if (!gate) return;

  const status = $('obsBetaStatus');
  const note = $('obsBetaNote');
  const login = $('obsBetaLogin');
  const retry = $('obsBetaRetry');
  const logout = $('obsBetaLogout');
  const STORAGE_KEY = 'obsidiana.beta.last-authorization.v2';
  const OFFLINE_WINDOW = 7 * 24 * 60 * 60 * 1000; // 7 días, NO prorrogables sin servidor.
  const RECHECK_INTERVAL = 30 * 60 * 1000; // revisar mientras está en uso.
  const RETRY_INTERVAL = 2 * 60 * 1000;

  let api = null;
  let currentUser = null;
  let generation = 0;
  let working = false;
  let lastAttempt = 0;
  let lastSuccess = 0;
  let lastFailure = 0;
  let initialized = false;
  let receivedAuthEvent = false;

  function loadCache() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!data || data.enabled !== true || typeof data.userId !== 'string' ||
          !Number.isFinite(data.checkedAt) || data.checkedAt > Date.now() + 60000 ||
          Date.now() - data.checkedAt > OFFLINE_WINDOW) return null;
      return data;
    } catch { return null; }
  }
  function saveCache(userId) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({userId, enabled:true, checkedAt:Date.now()})); }
    catch { /* Almacenamiento no disponible: en siguientes aperturas se verificará online. */ }
  }
  function clearCache() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }
  function validFor(userId) {
    const data = loadCache();
    return !!(data && data.userId === userId);
  }
  function block(title, description, actions = {}) {
    gate.hidden = false;
    document.body.classList.add('obs-beta-locked');
    status.textContent = title;
    note.textContent = description;
    login.hidden = !actions.login;
    retry.hidden = !actions.retry;
    logout.hidden = !actions.logout;
  }
  function allow() {
    gate.hidden = true;
    document.body.classList.remove('obs-beta-locked');
  }
  function unauthorized() {
    block('Cuenta pendiente de autorización',
      'Esta cuenta no está habilitada para la beta. Pedile al administrador que la autorice en Supabase.',
      {retry:true, logout:true});
  }
  function needsLogin() {
    block('Obsidiana · Beta privada', 'Iniciá sesión con Google para continuar.',
      {login:true, retry:true});
  }
  function isAuthOrPermissionError(error) {
    const statusCode = Number(error?.status || error?.code);
    const message = String(error?.message || '').toLowerCase();
    return statusCode === 401 || statusCode === 403 ||
      /invalid.*(jwt|token)|jwt.*(expired|invalid)|refresh.token.*(invalid|expired)|permission denied|not authenticated/.test(message);
  }

  async function checkServer(force = false) {
    if (!currentUser || !api || working) return;
    const userId = currentUser;
    const now = Date.now();
    if (!force && ((lastSuccess && now - lastSuccess < RECHECK_INTERVAL) ||
        (lastFailure && now - lastFailure < RETRY_INTERVAL))) return;
    lastAttempt = now;
    const myGeneration = generation;
    working = true;
    try {
      // Consultar en servidor: la sesión/JWT del cliente se valida por Supabase y
      // RLS solo permite que el usuario consulte su propia autorización.
      const {data, error} = await api.from('beta_access')
        .select('enabled').eq('user_id', userId).maybeSingle();
      if (myGeneration !== generation || userId !== currentUser) return;
      if (error) throw error;
      lastFailure = 0;
      lastSuccess = Date.now();
      if (data?.enabled === true) {
        saveCache(userId);
        allow();
      } else {
        clearCache();
        unauthorized();
      }
    } catch (error) {
      if (myGeneration !== generation || userId !== currentUser) return;
      lastFailure = Date.now();
      if (isAuthOrPermissionError(error)) {
        clearCache();
        block('No se pudo validar tu sesión',
          'La autorización fue rechazada. Iniciá sesión de nuevo o contactá al administrador.',
          {retry:true, logout:true});
      } else if (validFor(userId)) {
        // Sin red: se conserva el acceso LOCAL hasta 7 días desde la última
        // comprobación online. No se renueva la fecha por estar offline.
        allow();
      } else {
        block('Necesitamos verificar tu cuenta',
          'Conectate a internet y tocá Reintentar. Tus entrenamientos no se borraron.',
          {retry:true, logout:true});
      }
    } finally {
      working = false;
      // Si cambió la cuenta mientras consultábamos, verificar la nueva.
      if (currentUser && (myGeneration !== generation || userId !== currentUser)) {
        setTimeout(() => void checkServer(true), 0);
      }
    }
  }

  function setSession(session, event) {
    const userId = session?.user?.id || null;
    if (!userId) {
      currentUser = null;
      generation++;
      clearCache();
      lastSuccess = 0;
      needsLogin();
      return;
    }
    const changed = currentUser !== userId;
    if (changed) {
      generation++;
      currentUser = userId;
      lastSuccess = 0;
      lastFailure = 0;
    }
    const cached = loadCache();
    if (cached && cached.userId !== userId) clearCache();
    if (validFor(userId)) {
      allow(); // Sin espera visible por red, Supabase se consulta después.
    } else {
      block('Verificando tu acceso…',
        'Es la primera validación de esta cuenta o venció la autorización anterior.',
        {retry:true, logout:true});
    }
    // Los callbacks de auth pueden ejecutarse bajo bloqueo interno de Supabase;
    // no iniciar aquí otra consulta. Programarla fuera del callback.
    if (changed || event === 'INITIAL_SESSION') {
      setTimeout(() => void checkServer(true), 0);
    } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      setTimeout(() => void checkServer(false), 0);
    }
  }

  login?.addEventListener('click', () => {
    const authButton = $('authButton');
    if (authButton) authButton.click();
    else block('Google no está listo', 'Cerrá y volvé a abrir Obsidiana.', {retry:true});
  });
  retry?.addEventListener('click', () => {
    if (!api) { start(); return; }
    if (currentUser) void checkServer(true);
    else void api.auth.getSession().then(({data,error}) => {
      if (error) throw error;
      setSession(data?.session, 'RETRY');
    }).catch(() => needsLogin());
  });
  logout?.addEventListener('click', async () => {
    clearCache();
    currentUser = null;
    generation++;
    needsLogin();
    try { await api?.auth.signOut(); }
    catch (error) {
      block('No se pudo cerrar sesión', String(error?.message || error), {retry:true, logout:true});
    }
  });

  function start() {
    if (initialized) return;
    api = window.obsidianaSupabase;
    if (!api?.auth?.onAuthStateChange) {
      // Una autorización local reciente evita el bloqueo visual mientras
      // el módulo de Supabase termina de inicializarse.
      if (loadCache()) allow();
      else block('Preparando Obsidiana…', 'Cargando el acceso con Google.');
      setTimeout(start, 150);
      return;
    }
    initialized = true;
    api.auth.onAuthStateChange((event, session) => {
      receivedAuthEvent = true;
      if (['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','TOKEN_REFRESHED','USER_UPDATED'].includes(event)) {
        setSession(session, event);
      }
    });
    // Fallback únicamente si el SDK no emite INITIAL_SESSION.
    setTimeout(() => {
      if (!receivedAuthEvent) {
        void api.auth.getSession().then(({data,error}) => {
          if (error) throw error;
          setSession(data?.session || null, 'FALLBACK');
        }).catch(() => {
          if (!loadCache()) block('No se pudo comprobar tu sesión', 'Conectate a internet y tocá Reintentar.', {retry:true});
        });
      }
    }, 2500);
  }

  // Apertura optimista: autorización verificada recientemente. La primera
  // sesión nueva o una revocación online siempre vuelven a bloquear si procede.
  if (loadCache()) allow();
  else block('Obsidiana · Beta privada', 'Comprobando tu cuenta…');
  start();

  setInterval(() => {
    if (currentUser && document.visibilityState === 'visible' &&
        Date.now() - lastSuccess >= RECHECK_INTERVAL) void checkServer();
    // Si la autorización local llegó a los 7 días sin verificarse,
    // bloquear incluso aunque la app permanezca abierta sin internet.
    if (currentUser && !validFor(currentUser)) {
      block('Necesitamos verificar tu cuenta',
        'Conectate a internet para renovar tu autorización. Tus entrenamientos siguen guardados.',
        {retry:true, logout:true});
    }
  }, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentUser) {
      if (!validFor(currentUser)) {
        block('Necesitamos verificar tu cuenta', 'Conectate a internet para renovar el acceso.',
          {retry:true, logout:true});
      }
      void checkServer(false);
    }
  });
})();
