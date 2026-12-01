/* =========================================================================
 *  supa.js — 16단계: Supabase 경량 클라이언트 (외부 CDN 없음 · fetch 만 사용)
 *
 *  supabase-js 를 불러오지 않고 필요한 REST/Auth 엔드포인트만 직접 호출한다.
 *    · Auth  : POST /auth/v1/otp        (이메일 6자리 코드 발송)
 *              POST /auth/v1/verify     (type=email, token)
 *              POST /auth/v1/token?grant_type=refresh_token
 *    · REST  : GET/POST/PATCH/DELETE /rest/v1/cards, POST /rest/v1/reports
 *
 *  설정은 shell.html 상단 한 곳(window.__SUPABASE_CONFIG__)에서 주입한다.
 *    window.__SUPABASE_CONFIG__ = { url: 'https://xxxx.supabase.co', anonKey: 'eyJ...' };
 *  세션(access/refresh token)은 localStorage 에만 두고 어디로도 보내지 않는다.
 * ========================================================================= */
(function () {
  'use strict';

  var SESSION_KEY = 'xmas16.session.v1';
  var TIMEOUT_MS = 20000;

  function cfg() {
    var c = (window.__SUPABASE_CONFIG__ || {});
    return {
      url: String(c.url || '').trim().replace(/\/+(rest|auth)\/v1\/?$/i, '').replace(/\/+$/, ''),
      anonKey: String(c.anonKey || '').trim()
    };
  }
  function isConfigured() {
    var c = cfg();
    return !!(c.url && c.anonKey);
  }

  /* ------------------------------------------------------------- 세션 */
  var session = null;
  var sessionEpoch = 0;
  var refreshPromise = null;

  function decodeJwtExp(token) {
    try {
      var body = String(token).split('.')[1];
      if (!body) return 0;
      var s = body.replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      var json = JSON.parse(decodeURIComponent(escape(atob(s))));
      return (json && json.exp) ? json.exp * 1000 : 0;
    } catch (e) { return 0; }
  }

  function readSession() {
    if (session) return session;
    try {
      var raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token || !s.user_id) return null;
      session = s;
      return session;
    } catch (e) { return null; }
  }
  function writeSession(s) {
    session = s || null;
    try {
      if (s) window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else window.localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* 저장 불가(사생활 보호 모드 등) — 메모리 세션으로만 동작 */ }
    return session;
  }
  function clearSession() {
    sessionEpoch++;
    refreshPromise = null;
    return writeSession(null);
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (e) {
      if (!e || e.key !== SESSION_KEY) return;
      session = null;
      sessionEpoch++;
      refreshPromise = null;
      readSession();
      if (window.__CLOUD__ && typeof window.__CLOUD__.updateAccount === 'function') {
        window.__CLOUD__.updateAccount();
      }
    });
  }

  function makeSession(payload, email) {
    var user = (payload && payload.user) || {};
    var access = payload.access_token || '';
    var exp = decodeJwtExp(access);
    return {
      access_token: access,
      refresh_token: payload.refresh_token || '',
      expires_at: exp || (Date.now() + ((payload.expires_in || 3600) * 1000)),
      user_id: user.id || '',
      email: user.email || email || '',
      saved_at: Date.now()
    };
  }

  function currentUser() {
    var s = readSession();
    if (!s) return null;
    return { id: s.user_id, email: s.email };
  }

  function friendlyError(status, data) {
    var msg = (data && (data.error_description || data.msg || data.message || data.error)) || '';
    if (!msg && status === 429) msg = 'too many requests';
    var err = new Error(msg || ('HTTP ' + status));
    err.status = status;
    err.code = (data && data.error_code) || '';
    return err;
  }

  /* ------------------------------------------------------------- fetch */
  function request(path, opts) {
    opts = opts || {};
    var c = cfg();
    if (!c.url || !c.anonKey) return Promise.reject(new Error('supabase-not-configured'));

    var headers = {
      'apikey': c.anonKey,
      'Accept': 'application/json'
    };
    /* 새 sb_publishable_ 키는 JWT가 아니므로 Authorization 헤더에 넣지 않고 apikey만 보낸다.
       로그인 세션 토큰(opts.token)이나 레거시 JWT anon 키(eyJ...)일 때만 Bearer 헤더를 붙인다. */
    if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;
    else if (/^eyJ/.test(c.anonKey)) headers['Authorization'] = 'Bearer ' + c.anonKey;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.prefer) headers['Prefer'] = opts.prefer;

    var ctl = null, timer = 0;
    var init = { method: opts.method || 'GET', headers: headers };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    if (typeof AbortController === 'function') {
      ctl = new AbortController();
      init.signal = ctl.signal;
      timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, TIMEOUT_MS);
    }

    return fetch(c.url + path, init).then(function (res) {
      if (res.status === 204) {
        if (timer) { clearTimeout(timer); timer = 0; }
        return null;
      }
      return res.text().then(function (text) {
        if (timer) { clearTimeout(timer); timer = 0; }
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = { message: text.slice(0, 300) }; } }
        if (!res.ok) throw friendlyError(res.status, data);
        return data;
      }, function (e) {
        if (timer) { clearTimeout(timer); timer = 0; }
        var err = new Error(e && e.name === 'AbortError' ? 'network-timeout' : 'network-error');
        err.status = 0;
        throw err;
      });
    }, function (e) {
      if (timer) { clearTimeout(timer); timer = 0; }
      var err = new Error(e && e.name === 'AbortError' ? 'network-timeout' : 'network-error');
      err.status = 0;
      throw err;
    });
  }

  /* 세션이 만료됐으면 refresh_token 으로 갱신한다(동시 호출은 단일 요청으로 합친다). */
  function ensureToken() {
    var s = readSession();
    if (!s) return Promise.reject(new Error('not-signed-in'));
    var fresh = s.expires_at && (s.expires_at - 60000 > Date.now());
    if (fresh && s.access_token) return Promise.resolve(s);
    if (!s.refresh_token) return Promise.reject(new Error('session-expired'));
    if (refreshPromise) return refreshPromise;

    var epoch = sessionEpoch;
    var p = request('/auth/v1/token?grant_type=refresh_token',
      { method: 'POST', body: { refresh_token: s.refresh_token } })
      .then(function (payload) {
        refreshPromise = null;
        if (epoch !== sessionEpoch) throw new Error('not-signed-in');
        if (!payload || !payload.access_token) throw friendlyError(401, payload);
        var next = makeSession(payload, s.email);
        if (!next.user_id) next.user_id = s.user_id;
        if (!next.email) next.email = s.email;
        if (!next.user_id) throw friendlyError(401, payload);
        return writeSession(next);
      }, function (err) {
        refreshPromise = null;
        var st = err && err.status;
        if (epoch === sessionEpoch && (st === 400 || st === 401 || st === 403)) {
          clearSession();
        }
        throw err;
      });
    refreshPromise = p;
    return p;
  }

  /* ------------------------------------------------------------- Auth */
  function sendOtp(email) {
    return request('/auth/v1/otp', {
      method: 'POST',
      body: { email: String(email || '').trim(), create_user: true }
    });
  }

  function verifyOtp(email, token) {
    return request('/auth/v1/verify', {
      method: 'POST',
      body: { type: 'email', email: String(email || '').trim(), token: String(token || '').trim() }
    }).then(function (payload) {
      if (!payload || !payload.access_token || !payload.user || !payload.user.id) {
        throw friendlyError(400, payload);
      }
      sessionEpoch++;
      refreshPromise = null;
      return writeSession(makeSession(payload, email));
    });
  }

  function signOut() {
    var s = readSession();
    clearSession();
    if (!s || !s.access_token) return Promise.resolve(true);
    /* 서버 세션도 정리하되, 실패해도 로컬 로그아웃은 유지한다. */
    return request('/auth/v1/logout', { method: 'POST', token: s.access_token })
      .then(function () { return true; }, function () { return true; });
  }

  /* ------------------------------------------------------------- REST */
  var CARD_COLUMNS = 'id,user_id,to_name,from_name,message,scene_json,status,report_count,created_at,updated_at';

  function insertCard(row) {
    return ensureToken().then(function (s) {
      return request('/rest/v1/cards', {
        method: 'POST', token: s.access_token, prefer: 'return=representation',
        body: [row]
      });
    }).then(function (rows) {
      if (!rows || !rows.length) throw new Error('insert-failed');
      return rows[0];
    });
  }

  function updateCard(id, patch) {
    return ensureToken().then(function (s) {
      return request('/rest/v1/cards?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH', token: s.access_token, prefer: 'return=representation',
        body: patch
      });
    }).then(function (rows) { return (rows && rows[0]) || null; });
  }

  function deleteCard(id) {
    return ensureToken().then(function (s) {
      return request('/rest/v1/cards?id=eq.' + encodeURIComponent(id), {
        method: 'DELETE', token: s.access_token, prefer: 'return=minimal'
      });
    }).then(function () { return true; });
  }

  function listMyCards() {
    return ensureToken().then(function (s) {
      return request('/rest/v1/cards?select=' + CARD_COLUMNS +
        '&user_id=eq.' + encodeURIComponent(s.user_id) +
        '&order=created_at.desc&limit=50', { token: s.access_token });
    }).then(function (rows) { return rows || []; });
  }

  /* 로그인 없이 읽는 수신자 조회 — RLS 가 active 카드만 돌려준다. */
  function getCard(id) {
    return request('/rest/v1/cards?select=' + CARD_COLUMNS +
      '&id=eq.' + encodeURIComponent(id) + '&limit=1', {}).then(function (rows) {
      return (rows && rows[0]) || null;
    });
  }

  function reportCard(cardId, reason, detail) {
    return request('/rest/v1/reports', {
      method: 'POST', prefer: 'return=minimal',
      body: { card_id: cardId, reason: reason, detail: detail || '' }
    }).then(function () { return true; });
  }

  window.__SUPA__ = {
    isConfigured: isConfigured,
    config: cfg,
    currentUser: currentUser,
    session: readSession,
    sendOtp: sendOtp,
    verifyOtp: verifyOtp,
    signOut: signOut,
    insertCard: insertCard,
    updateCard: updateCard,
    deleteCard: deleteCard,
    listMyCards: listMyCards,
    getCard: getCard,
    reportCard: reportCard
  };
})();
