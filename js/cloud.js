/* =========================================================================
 *  cloud.js — 16단계: Supabase 연동 UI
 *
 *  · 이메일 6자리 코드(OTP) 로그인 모달 — 일회용 메일 도메인 차단 · 60초 재전송 쿨타임
 *  · '공유 링크 만들기' → cards 저장 → ?id=xxxxxxxx 짧은 링크
 *  · 작성 창의 '내 카드' 탭 — 목록 · 열기 · 링크 복사 · 삭제
 *  · ?id= 수신자 뷰 — 로그인 없이 열람, 출처 주의 문구, 신고 모달(스미싱·욕설·기타)
 *  · 스미싱·욕설 기본 금칙어 경고/한 번 더 확인
 *
 *  설정이 비어 있으면(window.__SUPABASE_CONFIG__) 아무 것도 깨지지 않고
 *  기존 15단계의 로컬 링크(#c=...) 공유로 그대로 동작한다.
 * ========================================================================= */
(function () {
  'use strict';

  var SUPA = window.__SUPA__;
  var $ = function (id) { return document.getElementById(id); };

  function CARD() { return window.__CARD__; }
  function MUSIC() { return window.__MUSIC__; }

  var el = {
    /* 작성 창 */
    composer: $('note-composer'),
    share: $('note-share'),
    preview: $('note-preview'),
    to: $('note-to'),
    from: $('note-from'),
    msg: $('note-msg'),
    linkWrap: $('note-link-wrap'),
    link: $('note-link'),
    linkNote: $('note-link-note'),
    cloudNote: $('nc-cloud-note'),
    warn: $('nc-warn'),
    account: $('nc-account'),
    who: $('nc-who'),
    login: $('nc-login'),
    logout: $('nc-logout'),
    tabWrite: $('nc-tab-write'),
    tabMine: $('nc-tab-mine'),
    panelWrite: $('nc-panel-write'),
    panelMine: $('nc-panel-mine'),
    mineList: $('nc-mine-list'),
    mineEmpty: $('nc-mine-empty'),
    mineStatus: $('nc-mine-status'),

    /* 로그인 모달 */
    authModal: $('auth-modal'),
    authClose: $('auth-close'),
    authTitle: $('auth-title'),
    authDesc: $('auth-desc'),
    stepEmail: $('auth-step-email'),
    email: $('auth-email'),
    emailErr: $('auth-email-err'),
    send: $('auth-send'),
    stepCode: $('auth-step-code'),
    codeSent: $('auth-code-sent'),
    code: $('auth-code'),
    codeErr: $('auth-code-err'),
    verify: $('auth-verify'),
    resend: $('auth-resend'),
    back: $('auth-back'),

    /* 신고 모달 */
    reportModal: $('report-modal'),
    reportClose: $('report-close'),
    reportTarget: $('report-card-id'),
    reportDetail: $('report-detail'),
    reportErr: $('report-err'),
    reportSubmit: $('report-submit'),
    reportCancel: $('report-cancel'),
    reportReasons: $('report-reasons'),

    /* 카드 */
    cardReport: $('card-report'),
    cardCaution: $('card-caution'),

    /* 볼 수 없는 카드 */
    idError: $('id-error'),
    idErrorTitle: $('id-error-title'),
    idErrorText: $('id-error-text'),
    idErrorCta: $('id-error-cta'),

    toast: $('cloud-toast')
  };

  if (!el.composer || !SUPA) return;

  /* ---------------------------------------------------------------- 상태 */
  var state = {
    busy: false,
    pending: null,          // 'share' | 'mine' | null
    email: '',
    cooldownUntil: 0,
    cooldownTimer: 0,
    armed: false,
    armTimer: 0,
    myCards: [],
    mineLoaded: false,
    reportCardId: '',
    reportBusy: false,
    viewingId: '',
    confirmDelete: '',
    confirmTimer: 0,
    toastTimer: 0
  };

  var DISPOSABLE = [
    '10minutemail.com', '10minutemail.net', 'tempmail.com', 'tempmail.net', 'temp-mail.org',
    'temp-mail.io', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'mailinator.com',
    'yopmail.com', 'yopmail.fr', 'dispostable.com', 'getnada.com', 'nada.email', 'trashmail.com',
    'maildrop.cc', '33mail.com', 'spam4.me', 'fakeinbox.com', 'throwawaymail.com', 'tempinbox.com',
    'emailondeck.com', 'mohmal.com', 'mintemail.com', 'discard.email', 'mailnesia.com',
    'tempr.email', 'dropmail.me', 'moakt.com', 'burnermail.io', 'emailfake.com', 'generator.email'
  ];

  var SHARE_LABEL = '공유 링크 만들기';
  var CAUTION = '작성자가 직접 쓴 비공식 메시지입니다. 출처가 불분명한 링크·계좌·금전 요구에 주의하세요.';

  /* ---------------------------------------------------------------- 도우미 */
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) : s;
  }
  /* 제어문자·방향 제어문자·폭 0 문자를 지운다 (복사해 붙인 문장에 섞여 들어오는 경우) */
  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '');
  }
  function trimmed(v) { return clean(v).trim(); }

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-shown');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-shown');
      state.toastTimer = 0;
    }, 3200);
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function makeId() {
    var CH = 'abcdefghijkmnpqrstuvwxyz23456789';
    var out = '';
    var buf = null;
    try {
      if (window.crypto && crypto.getRandomValues) {
        buf = new Uint8Array(8);
        crypto.getRandomValues(buf);
      }
    } catch (e) { buf = null; }
    for (var i = 0; i < 8; i++) {
      var v = buf ? buf[i] : Math.floor(Math.random() * 256);
      out += CH.charAt(v % CH.length);
    }
    return out;
  }

  /* ---------------------------------------------------------------- 금칙어 */
  var RE_PROFANITY = /(씨발|시발|ㅅㅂ|씹|병신|ㅂㅅ|개새끼|지랄|닥쳐|꺼져|죽어버|미친놈|미친년|좆|엠창|창녀|호로새끼)/;
  var RE_MONEY = /(계좌\s*번호|입금|송금|이체|현금|상품권|기프트카드|문화상품권|비트코인|usdt)/i;
  var RE_PUSH = /(보내\s*주|보내줘|입금해|송금해|이체해|바로\s*보내|즉시|급해|급합니다|요청드립니다)/;
  var RE_CRED = /(비밀번호|인증번호|otp|카드\s*번호|cvc|주민등록|신분증)/i;
  var RE_CRED_ACT = /(알려\s*주|보내\s*주|입력해|불러\s*주|말해\s*주)/;
  var RE_SHORT = /(bit\.ly|tinyurl|t\.co|goo\.gl|is\.gd|url\.kr|han\.gl|me2\.do|buly\.kr)/i;
  var RE_URL = /(https?:\/\/|www\.[a-z0-9-]|\b[a-z0-9-]+\.(com|net|kr|co|io|ly|me|cc|xyz|top)\b)/i;
  var RE_CLICK = /(클릭|접속|링크\s*눌러|링크\s*누르|눌러\s*주|확인\s*바랍니다)/;
  var RE_WIN = /(당첨|환급|지원금|상금|축하합니다)/;

  function analyze(text) {
    var t = String(text || '');
    var profanity = RE_PROFANITY.test(t);
    var money = RE_MONEY.test(t);
    var push = RE_PUSH.test(t);
    var cred = RE_CRED.test(t) && RE_CRED_ACT.test(t);
    var short = RE_SHORT.test(t);
    var win = RE_WIN.test(t);
    var url = RE_URL.test(t);
    var click = RE_CLICK.test(t);
    var phishing = short || cred || (money && push) || (win && (url || push)) || (money && url && click);
    return {
      profanity: profanity,
      phishing: phishing,
      level: (profanity || phishing) ? 'warn' : 'none',
      reason: profanity && phishing ? '둘 다' : (profanity ? '욕설' : (phishing ? '스미싱' : ''))
    };
  }

  function warnText(a) {
    if (a.profanity && a.phishing) {
      return '⚠️ 욕설과 스미싱으로 보이는 표현이 함께 있어요. 받는 분이 오해할 수 있으니 한 번 더 확인해 주세요.';
    }
    if (a.profanity) {
      return '⚠️ 욕설로 보이는 표현이 들어 있어요. 받는 분이 상처받지 않도록 표현을 다듬어 주세요.';
    }
    return '⚠️ 계좌·송금·인증번호·짧은 링크처럼 스미싱에 쓰이는 표현이 보여요. 정말 보낼 내용인지 확인해 주세요.';
  }

  function readDraft() {
    return {
      to: trimmed(el.to ? el.to.value : ''),
      from: trimmed(el.from ? el.from.value : ''),
      msg: clean(el.msg ? el.msg.value : '').replace(/\r\n/g, '\n')
    };
  }
  function sceneJson() {
    var st = {};
    var song = 0;
    try { st = CARD().collectScene(); } catch (e) { st = {}; }
    try { song = MUSIC().state().index || 0; } catch (e) { song = 0; }
    return { v: 1, st: st, m: song };
  }
  function payloadFromRow(row) {
    var scene = row.scene_json || {};
    if (typeof scene === 'string') { try { scene = JSON.parse(scene); } catch (e) { scene = {}; } }
    return {
      v: 1,
      id: row.id,
      to: clip(clean(row.to_name || ''), 40),
      from: clip(clean(row.from_name || ''), 40),
      msg: clip(clean(row.message || ''), 1200),
      st: scene.st || {},
      m: (typeof scene.m === 'number' ? scene.m : 0)
    };
  }
  function shareUrl(id) {
    var base = (location.href || '').split('#')[0].split('?')[0];
    return base + '?id=' + id;
  }
  function isAppReady() {
    return !!(window.__READY__ === true && window.__XMAS__ && window.__APP__);
  }
  function waitReady() {
    if (isAppReady()) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        if (isAppReady() || tries > 600) { clearInterval(t); resolve(isAppReady()); }
      }, 100);
    });
  }

  /* ---------------------------------------------------------------- 계정 표시 */
  function updateAccount() {
    var u = SUPA.currentUser();
    if (el.who) el.who.textContent = u ? u.email : '로그인 전';
    if (el.login) el.login.hidden = !!u;
    if (el.logout) el.logout.hidden = !u;
    if (el.account) el.account.classList.toggle('is-signed-in', !!u);
    if (!u) {
      state.myCards = [];
      state.mineLoaded = false;
      state.mineReqId = (state.mineReqId || 0) + 1;
      if (isMineTab()) {
        showMineStatus(SUPA.isConfigured()
          ? '로그인하면 내가 만든 카드를 모아 볼 수 있어요.'
          : 'Supabase 설정이 연결되면 내 카드를 볼 수 있어요.');
      } else {
        renderMine();
      }
    }
  }

  /* ---------------------------------------------------------------- 안내 문구 */
  function setCloudNote(text, kind) {
    if (!el.cloudNote) return;
    el.cloudNote.textContent = text;
    el.cloudNote.className = 'nc-note nc-cloud-note' + (kind ? ' is-' + kind : '');
  }
  function defaultCloudNote() {
    if (!SUPA.isConfigured()) {
      setCloudNote('Supabase 설정이 아직 연결되지 않았습니다. 지금은 주소에 내용을 담은 링크(#c=…)로 공유하며, 내 카드·신고는 연결 후 쓸 수 있어요.', 'warn');
      return;
    }
    var u = SUPA.currentUser();
    setCloudNote(u
      ? '공유 링크는 서버에 저장됩니다. 받는 분은 로그인 없이 열 수 있어요.'
      : '공유 링크를 만들려면 이메일 6자리 코드로 한 번만 확인하면 됩니다. 받는 분은 로그인 없이 열람해요.', '');
  }

  /* ---------------------------------------------------------------- 로그인 모달 */
  function isDisposable(email) {
    var d = String(email || '').split('@')[1] || '';
    d = d.toLowerCase().trim();
    if (!d) return false;
    for (var i = 0; i < DISPOSABLE.length; i++) {
      var bad = DISPOSABLE[i];
      if (d === bad || d.slice(-(bad.length + 1)) === '.' + bad || d.indexOf(bad + '.') === 0) return true;
    }
    return false;
  }
  function validEmail(e) {
    return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(e);
  }

  function stepEmail(show) {
    if (el.stepEmail) el.stepEmail.hidden = !show;
    if (el.stepCode) el.stepCode.hidden = show;
    if (el.authTitle) el.authTitle.textContent = show ? '이메일로 로그인' : '인증 코드 입력';
    if (el.authDesc) {
      el.authDesc.textContent = show
        ? '공유 링크를 만들 때 한 번만 확인해요. 비밀번호는 없고 6자리 코드를 메일로 보내 드립니다.'
        : '메일로 받은 6자리 코드를 입력해 주세요.';
    }
    if (show) {
      if (el.emailErr) { el.emailErr.textContent = ''; el.emailErr.classList.remove('is-shown'); }
    } else {
      if (el.codeErr) { el.codeErr.textContent = ''; el.codeErr.classList.remove('is-shown'); }
    }
  }

  function openAuth(pending) {
    state.pending = pending || null;
    stepEmail(true);
    if (el.code) el.code.value = '';
    if (el.email && !el.email.value && state.email) el.email.value = state.email;
    if (el.authModal) {
      el.authModal.classList.add('is-open');
      el.authModal.setAttribute('aria-hidden', 'false');
    }
    setTimeout(function () { try { el.email && el.email.focus(); } catch (e) {} }, 60);
    return true;
  }
  function blurInside(node) {
    var a = document.activeElement;
    if (node && a && node.contains(a) && typeof a.blur === 'function') a.blur();
  }
  function closeAuth() {
    state.pending = null;
    if (el.authModal) {
      blurInside(el.authModal);
      el.authModal.classList.remove('is-open');
      el.authModal.setAttribute('aria-hidden', 'true');
    }
    return true;
  }
  function authOpen() { return !!(el.authModal && el.authModal.classList.contains('is-open')); }

  function showEmailError(msg) {
    if (!el.emailErr) return;
    el.emailErr.textContent = msg;
    el.emailErr.classList.add('is-shown');
  }
  function showCodeError(msg) {
    if (!el.codeErr) return;
    el.codeErr.textContent = msg;
    el.codeErr.classList.add('is-shown');
  }
  function describeAuthError(err) {
    var m = String((err && err.message) || '');
    var st = err && err.status;
    if (st === 429 || /rate|too many/i.test(m)) return '요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.';
    if (/expired|invalid|token/i.test(m)) return '코드가 올바르지 않거나 만료됐어요. 다시 확인해 주세요.';
    if (st === 0 || /network|fetch/i.test(m)) return '네트워크에 연결하지 못했어요. 연결 상태를 확인해 주세요.';
    return '인증에 실패했어요. 잠시 뒤 다시 시도해 주세요.';
  }

  function startCooldown(sec) {
    state.cooldownUntil = Date.now() + sec * 1000;
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    function tick() {
      var left = Math.ceil((state.cooldownUntil - Date.now()) / 1000);
      if (left > 0) {
        if (el.resend) {
          el.resend.disabled = true;
          el.resend.textContent = '다시 보내기 (' + left + ')';
        }
      } else {
        if (el.resend) {
          el.resend.disabled = false;
          el.resend.textContent = '다시 보내기';
        }
        clearInterval(state.cooldownTimer);
        state.cooldownTimer = 0;
      }
    }
    tick();
    state.cooldownTimer = setInterval(tick, 500);
  }

  function sendCode() {
    var email = String(el.email && el.email.value || '').trim().toLowerCase();
    if (!validEmail(email)) { showEmailError('이메일 주소를 정확히 입력해 주세요.'); return false; }
    if (isDisposable(email)) {
      showEmailError('일회용 메일 주소로는 공유 링크를 만들 수 없어요. 평소 쓰는 이메일을 입력해 주세요.');
      return false;
    }
    var waitLeft = Math.ceil((state.cooldownUntil - Date.now()) / 1000);
    if (waitLeft > 0) {
      showEmailError(waitLeft + '초 뒤에 다시 요청할 수 있어요.');
      return false;
    }
    if (el.emailErr) el.emailErr.classList.remove('is-shown');

    var label = el.send ? el.send.textContent : '';
    if (el.send) { el.send.disabled = true; el.send.textContent = '보내는 중…'; }
    SUPA.sendOtp(email).then(function () {
      state.email = email;
      if (el.codeSent) el.codeSent.textContent = email + ' 로 6자리 코드를 보냈어요.';
      stepEmail(false);
      if (el.code) { el.code.value = ''; try { el.code.focus(); } catch (e) {} }
      startCooldown(60);
      if (el.send) { el.send.disabled = false; el.send.textContent = label || '인증 코드 받기'; }
    }, function (err) {
      if (el.send) { el.send.disabled = false; el.send.textContent = label || '인증 코드 받기'; }
      showEmailError(describeAuthError(err));
    });
    return true;
  }

  function verifyCode() {
    var code = String(el.code && el.code.value || '').replace(/\D/g, '');
    if (code.length !== 6) { showCodeError('6자리 숫자를 입력해 주세요.'); return false; }
    if (el.codeErr) el.codeErr.classList.remove('is-shown');
    var label = el.verify ? el.verify.textContent : '';
    if (el.verify) { el.verify.disabled = true; el.verify.textContent = '확인하는 중…'; }
    SUPA.verifyOtp(state.email || (el.email && el.email.value), code).then(function () {
      if (el.verify) { el.verify.disabled = false; el.verify.textContent = label || '확인'; }
      var pending = state.pending;
      closeAuth();
      updateAccount();
      defaultCloudNote();
      var u = SUPA.currentUser();
      toast('로그인되었습니다' + (u && u.email ? ' · ' + u.email : ''));
      if (pending === 'share') createAndShare();
      else if (pending === 'mine') { switchTab('mine'); loadMine(true); }
    }, function (err) {
      if (el.verify) { el.verify.disabled = false; el.verify.textContent = label || '확인'; }
      showCodeError(describeAuthError(err));
    });
    return true;
  }

  function resendCode() {
    if (state.resending || Date.now() < state.cooldownUntil) return false;
    var email = (state.email || String(el.email && el.email.value || '')).trim().toLowerCase();
    if (!email || !validEmail(email) || isDisposable(email)) { stepEmail(true); return false; }
    state.resending = true;
    if (el.resend) { el.resend.disabled = true; el.resend.textContent = '보내는 중…'; }
    SUPA.sendOtp(email).then(function () {
      state.resending = false;
      startCooldown(60);
      if (el.codeErr) el.codeErr.classList.remove('is-shown');
      toast('코드를 다시 보냈어요.');
    }, function (err) {
      state.resending = false;
      if (el.resend && Date.now() >= state.cooldownUntil) {
        el.resend.disabled = false;
        el.resend.textContent = '다시 보내기';
      }
      showCodeError(describeAuthError(err));
    });
    return true;
  }

  function logout() {
    SUPA.signOut().then(function () {
      updateAccount();
      defaultCloudNote();
      toast('로그아웃했습니다.');
    });
    return true;
  }

  /* ---------------------------------------------------------------- 탭 */
  function isMineTab() { return !!(el.panelMine && el.panelMine.hidden === false); }
  function switchTab(which) {
    var mine = which === 'mine';
    if (el.tabWrite) { el.tabWrite.classList.toggle('is-active', !mine); el.tabWrite.setAttribute('aria-selected', mine ? 'false' : 'true'); }
    if (el.tabMine) { el.tabMine.classList.toggle('is-active', mine); el.tabMine.setAttribute('aria-selected', mine ? 'true' : 'false'); }
    if (el.panelWrite) el.panelWrite.hidden = mine;
    if (el.panelMine) el.panelMine.hidden = !mine;
    if (mine) {
      if (!SUPA.isConfigured()) {
        showMineStatus('Supabase 설정이 연결되면 내 카드를 볼 수 있어요.');
      } else if (!SUPA.currentUser()) {
        showMineStatus('로그인하면 내가 만든 카드를 모아 볼 수 있어요.');
      } else {
        loadMine(false);
      }
    }
    return mine;
  }
  function showMineStatus(text) {
    if (el.mineStatus) { el.mineStatus.textContent = text; el.mineStatus.hidden = false; }
    if (el.mineList) el.mineList.textContent = '';
    if (el.mineEmpty) el.mineEmpty.hidden = true;
  }
  function loadMine(force) {
    if (!SUPA.isConfigured() || !SUPA.currentUser()) return Promise.resolve(false);
    if (state.mineLoaded && !force) return Promise.resolve(true);
    var reqId = (state.mineReqId = (state.mineReqId || 0) + 1);
    if (el.mineStatus) { el.mineStatus.textContent = '불러오는 중…'; el.mineStatus.hidden = false; }
    return SUPA.listMyCards().then(function (rows) {
      if (reqId !== state.mineReqId || !SUPA.currentUser()) return false;
      state.myCards = rows || [];
      state.mineLoaded = true;
      renderMine();
      return true;
    }, function (err) {
      if (reqId !== state.mineReqId) return false;
      if (err && err.status === 401) {
        SUPA.signOut().then(function () {
          updateAccount();
          defaultCloudNote();
          showMineStatus('로그인이 만료됐어요. 다시 로그인해 주세요.');
        });
      } else {
        showMineStatus('내 카드를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      }
      return false;
    });
  }

  function renderMine() {
    if (!el.mineList) return;
    el.mineList.textContent = '';
    var rows = state.myCards || [];
    if (el.mineStatus) { el.mineStatus.hidden = true; el.mineStatus.textContent = ''; }
    if (el.mineEmpty) el.mineEmpty.hidden = rows.length > 0;
    var live = 0;
    rows.forEach(function (row) {
      if (row.status !== 'deleted') live++;
      var item = node('div', 'mir-item');
      item.setAttribute('data-id', row.id);

      var top = node('div', 'mir-top');
      top.appendChild(node('span', 'mir-to', 'To. ' + (clip(clean(row.to_name || ''), 40) || '받는 분')));
      var badge = node('span', 'mir-badge',
        row.status === 'active' ? '공개' : (row.status === 'hidden' ? '가려짐' : '삭제됨'));
      badge.classList.add('is-' + (row.status || 'active'));
      top.appendChild(badge);
      item.appendChild(top);

      item.appendChild(node('div', 'mir-sub',
        'From. ' + (clip(clean(row.from_name || ''), 40) || '—') + ' · ' + fmtDate(row.created_at)));

      var msg = clean(row.message || '').replace(/\s+/g, ' ').trim();
      item.appendChild(node('div', 'mir-msg', msg ? (msg.length > 64 ? msg.slice(0, 64) + '…' : msg) : '쪽지가 비어 있어요.'));

      var acts = node('div', 'mir-acts');
      var bOpen = node('button', 'mir-btn', '열기');
      bOpen.type = 'button'; bOpen.setAttribute('data-act', 'open');
      acts.appendChild(bOpen);

      var bCopy = node('button', 'mir-btn', '링크 복사');
      bCopy.type = 'button'; bCopy.setAttribute('data-act', 'copy');
      if (row.status === 'deleted') bCopy.disabled = true;
      acts.appendChild(bCopy);

      if (row.status !== 'deleted') {
        var bDel = node('button', 'mir-btn mir-danger', '삭제');
        bDel.type = 'button'; bDel.setAttribute('data-act', 'delete');
        acts.appendChild(bDel);
      }
      item.appendChild(acts);
      el.mineList.appendChild(item);
    });
    if (el.tabMine) {
      var label = '내 카드';
      el.tabMine.textContent = live > 0 ? label + ' ' + live : label;
    }
    if (!rows.length) {
      if (el.mineEmpty) el.mineEmpty.hidden = false;
    }
  }

  function itemById(id) {
    for (var i = 0; i < state.myCards.length; i++) if (state.myCards[i].id === id) return state.myCards[i];
    return null;
  }

  function mineClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn) return;
    var item = btn.closest('.mir-item');
    if (!item) return;
    var id = item.getAttribute('data-id');
    var row = itemById(id);
    if (!row) return;
    var act = btn.getAttribute('data-act');

    if (act === 'open') {
      var p = payloadFromRow(row);
      waitReady().then(function (ok) {
        if (!ok) { toast('3D 화면이 준비되지 않았어요. 새로고침 후 다시 시도해 주세요.'); return; }
        CARD().showCard(p, { preview: true, fromCloud: true });
        updateReportButton(p, true);
      });
      return;
    }
    if (act === 'copy') {
      var url = shareUrl(id);
      if (el.link) el.link.value = url;
      if (el.linkWrap) el.linkWrap.classList.add('is-shown');
      Promise.resolve(CARD().copyText(url)).then(function (ok) {
        btn.textContent = ok ? '복사됨!' : '다시';
        toast(ok ? '링크를 복사했어요.' : '링크: ' + url);
        setTimeout(function () { btn.textContent = '링크 복사'; }, 1800);
      });
      return;
    }
    if (act === 'delete') {
      if (state.confirmDelete !== id) {
        if (el.mineList) {
          el.mineList.querySelectorAll('button[data-act="delete"]').forEach(function (b) {
            if (!b.disabled) b.textContent = '삭제';
          });
        }
        state.confirmDelete = id;
        btn.textContent = '삭제 확인';
        if (state.confirmTimer) clearTimeout(state.confirmTimer);
        state.confirmTimer = setTimeout(function () {
          state.confirmTimer = 0;
          state.confirmDelete = '';
          if (el.mineList) {
            el.mineList.querySelectorAll('button[data-act="delete"]').forEach(function (b) {
              if (!b.disabled) b.textContent = '삭제';
            });
          }
        }, 6000);
        return;
      }
      state.confirmDelete = '';
      if (state.confirmTimer) { clearTimeout(state.confirmTimer); state.confirmTimer = 0; }
      btn.disabled = true;
      btn.textContent = '삭제 중…';
      SUPA.updateCard(id, { status: 'deleted' }).then(function (updated) {
        if (!updated) throw new Error('delete-not-applied');
        row.status = 'deleted';
        renderMine();
        toast('카드를 삭제했어요. 링크는 더 이상 열리지 않습니다.');
      }, function () {
        btn.disabled = false;
        btn.textContent = '삭제';
        toast('삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      });
    }
  }

  /* ---------------------------------------------------------------- 공유 */
  function armShare(msg) {
    state.armed = true;
    if (el.share) {
      el.share.textContent = '그래도 공유';
      el.share.classList.add('is-warn');
    }
    showWarn(msg);
    if (state.armTimer) clearTimeout(state.armTimer);
    state.armTimer = setTimeout(disarmShare, 9000);
  }
  function disarmShare() {
    state.armed = false;
    if (!el.share) return;
    el.share.classList.remove('is-warn');
    if (!state.busy) el.share.textContent = SHARE_LABEL;
    if (state.armTimer) { clearTimeout(state.armTimer); state.armTimer = 0; }
  }
  function showWarn(msg) {
    if (!el.warn) return;
    el.warn.textContent = msg;
    el.warn.classList.add('is-shown');
  }
  function hideWarn() {
    if (!el.warn) return;
    el.warn.classList.remove('is-shown');
    el.warn.textContent = '';
  }
  function updateWarn() {
    var a = analyze((el.to ? el.to.value : '') + '\n' + (el.from ? el.from.value : '') + '\n' + (el.msg ? el.msg.value : ''));
    if (a.level === 'none') { hideWarn(); if (state.armed) disarmShare(); return a; }
    showWarn(warnText(a));
    return a;
  }

  /* card.js 가 '공유 링크 만들기' 클릭 때 먼저 부른다. true 를 돌려주면 자체 처리를 멈춘다. */
  function onShare() {
    if (!SUPA.isConfigured()) {
      defaultCloudNote();
      if (el.cloudNote) el.cloudNote.classList.add('is-flash');
      setTimeout(function () { if (el.cloudNote) el.cloudNote.classList.remove('is-flash'); }, 1200);
      return false;   // 15단계 로컬 #c= 링크로 폴백
    }
    var d = readDraft();
    if (!d.msg && !d.to) {
      setCloudNote('받는 분이나 쪽지 내용을 먼저 적어 주세요.', 'warn');
      return true;
    }
    var a = analyze(d.to + '\n' + d.from + '\n' + d.msg);
    if (a.level !== 'none' && !state.armed) {
      armShare(warnText(a));
      return true;
    }
    if (!SUPA.currentUser()) {
      openAuth('share');
      return true;
    }
    createAndShare();
    return true;
  }

  function setShareBusy(on, label) {
    state.busy = on;
    if (!el.share) return;
    el.share.disabled = on;
    if (on) el.share.textContent = label || '저장하는 중…';
    else if (state.armed) el.share.textContent = '그래도 공유';
    else el.share.textContent = SHARE_LABEL;
  }

  function createAndShare() {
    if (state.busy) return false;
    var u = SUPA.currentUser();
    if (!u) { openAuth('share'); return false; }
    var d = readDraft();
    if (!d.msg && !d.to) {
      setCloudNote('받는 분이나 쪽지 내용을 먼저 적어 주세요.', 'warn');
      return false;
    }
    var id = makeId();
    disarmShare();
    setShareBusy(true, '저장하는 중…');
    hideWarn();

    SUPA.insertCard({
      id: id,
      user_id: u.id,
      to_name: clip(d.to, 40),
      from_name: clip(d.from, 40),
      message: clip(d.msg, 1200),
      scene_json: sceneJson(),
      status: 'active'
    }).then(function (row) {
      var url = shareUrl((row && row.id) || id);
      if (el.linkWrap) el.linkWrap.classList.add('is-shown');
      if (el.link) el.link.value = url;
      setShareBusy(false);
      if (state.shareCopyTimer) { clearTimeout(state.shareCopyTimer); state.shareCopyTimer = 0; }
      Promise.resolve(CARD().copyText(url)).then(function (ok) {
        if (el.share && !state.busy && !state.armed) {
          el.share.classList.toggle('is-copied', !!ok);
          el.share.textContent = ok ? '복사됨!' : '링크 생성됨';
          state.shareCopyTimer = setTimeout(function () {
            state.shareCopyTimer = 0;
            if (el.share && !state.busy && !state.armed) {
              el.share.classList.remove('is-copied');
              el.share.textContent = SHARE_LABEL;
            }
          }, 2000);
        }
        if (el.linkNote) {
          el.linkNote.textContent = ok
            ? '복사했어요. 붙여넣기만 하면 됩니다. 링크를 받은 분은 로그인 없이 이 카드를 봅니다.'
            : '링크를 만들었어요. 아래 복사 버튼으로 복사해 주세요.';
        }
      });
      setCloudNote('카드를 서버에 저장했어요. 받는 분은 로그인 없이 ' + url + ' 로 열 수 있습니다.', 'ok');
      state.mineLoaded = false;
      if (isMineTab()) loadMine(true);
      toast('공유 링크를 만들었어요.');
      return true;
    }, function (err) {
      setShareBusy(false);
      var msg = '카드를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      if (err && err.status === 401) {
        msg = '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.';
        SUPA.signOut().then(updateAccount);
      } else if (err && err.status === 0) msg = '네트워크에 연결하지 못했어요. 연결 상태를 확인해 주세요.';
      setCloudNote(msg, 'warn');
      toast(msg);
      return false;
    });
    return true;
  }

  /* ---------------------------------------------------------------- 신고 */
  function updateReportButton(p, preview) {
    if (!el.cardReport) return;
    var show = !!(p && p.id) && !preview;
    el.cardReport.hidden = !show;
    el.cardReport.disabled = false;
    el.cardReport.textContent = '신고';
    if (show) state.reportCardId = p.id;
  }
  function openReport() {
    var p = CARD().payload ? CARD().payload() : null;
    if (!p || !p.id) { toast('신고할 카드 정보를 찾지 못했어요.'); return false; }
    if (!SUPA.isConfigured()) { toast('신고는 Supabase 연결 후 사용할 수 있어요.'); return false; }
    state.reportCardId = p.id;
    if (el.reportTarget) el.reportTarget.textContent = p.to ? ('To. ' + p.to) : ('카드 ' + p.id);
    if (el.reportDetail) el.reportDetail.value = '';
    if (el.reportErr) { el.reportErr.textContent = ''; el.reportErr.classList.remove('is-shown'); }
    var first = el.reportReasons ? el.reportReasons.querySelector('input[type="radio"]') : null;
    if (first) first.checked = true;
    if (el.reportModal) {
      el.reportModal.classList.add('is-open');
      el.reportModal.setAttribute('aria-hidden', 'false');
      setTimeout(function () { try { (first || el.reportClose).focus(); } catch (e) {} }, 60);
    }
    return true;
  }
  function closeReport() {
    if (el.reportModal) {
      blurInside(el.reportModal);
      el.reportModal.classList.remove('is-open');
      el.reportModal.setAttribute('aria-hidden', 'true');
    }
    return true;
  }
  function submitReport() {
    if (state.reportBusy) return false;
    var picked = el.reportReasons ? el.reportReasons.querySelector('input[type="radio"]:checked') : null;
    var reason = picked ? picked.value : 'other';
    var detail = clip(clean(el.reportDetail ? el.reportDetail.value : '').trim(), 300);
    if (!state.reportCardId) { closeReport(); return false; }
    state.reportBusy = true;
    if (el.reportSubmit) { el.reportSubmit.disabled = true; el.reportSubmit.textContent = '신고하는 중…'; }
    SUPA.reportCard(state.reportCardId, reason, detail).then(function () {
      state.reportBusy = false;
      if (el.reportSubmit) { el.reportSubmit.disabled = false; el.reportSubmit.textContent = '신고하기'; }
      closeReport();
      if (el.cardReport) { el.cardReport.disabled = true; el.cardReport.textContent = '신고 접수됨'; }
      toast('신고가 접수되었습니다. 같은 카드에 신고가 3건 모이면 자동으로 가려집니다.');
      return true;
    }, function (err) {
      state.reportBusy = false;
      if (el.reportSubmit) { el.reportSubmit.disabled = false; el.reportSubmit.textContent = '신고하기'; }
      if (el.reportErr) {
        el.reportErr.textContent = (err && err.status === 0)
          ? '네트워크에 연결하지 못했어요.' : '신고를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        el.reportErr.classList.add('is-shown');
      }
      return false;
    });
    return true;
  }

  /* ---------------------------------------------------------------- ?id= 수신자 뷰 */
  var defaultTitle = document.title;
  function queryId() {
    try {
      var p = new URLSearchParams(location.search || '');
      var id = p.get('id');
      return id && /^[A-Za-z0-9]{8,10}$/.test(id) ? id : (id ? 'invalid' : '');
    } catch (e) {
      var m = /[?&]id=([^&#]+)/.exec(location.search || '');
      if (!m) return '';
      var v = '';
      try { v = decodeURIComponent(m[1]); } catch (e2) { return 'invalid'; }
      return /^[A-Za-z0-9]{8,10}$/.test(v) ? v : 'invalid';
    }
  }

  function showIdError(title, text) {
    if (el.idErrorTitle) el.idErrorTitle.textContent = title;
    if (el.idErrorText) el.idErrorText.textContent = text;
    if (el.idErrorCta) el.idErrorCta.hidden = false;
    if (el.idError) {
      el.idError.classList.add('is-open');
      el.idError.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('id-error-mode');
    document.body.classList.remove('card-mode');
    if (CARD() && CARD().isCardOpen && CARD().isCardOpen()) CARD().exitCard({ clearHash: false });
  }
  function hideIdError() {
    if (el.idError) {
      blurInside(el.idError);
      el.idError.classList.remove('is-open');
      el.idError.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('id-error-mode');
  }

  function openById(id) {
    state.viewingId = id;
    hideIdError();
    if (!SUPA.isConfigured()) {
      showIdError('볼 수 없는 카드입니다', '이 페이지에는 아직 Supabase 설정이 연결되지 않았습니다.');
      return Promise.resolve(false);
    }
    if (id === 'invalid') {
      showIdError('볼 수 없는 카드입니다', '링크 주소가 올바르지 않아요. 받은 링크를 다시 확인해 주세요.');
      return Promise.resolve(false);
    }
    document.body.classList.add('card-mode');   // 읽는 동안 편집 UI 숨김
    return SUPA.getCard(id).then(function (row) {
      if (state.viewingId !== id) return false;
      if (!row) {
        showIdError('볼 수 없는 카드입니다', '삭제되었거나 신고로 가려진 카드예요. 보낸 분에게 새 링크를 요청해 주세요.');
        return false;
      }
      var p = payloadFromRow(row);
      return waitReady().then(function (ok) {
        if (state.viewingId !== id) return false;
        if (!ok) {
          showIdError('3D 화면을 준비하지 못했어요', '브라우저의 WebGL 상태를 확인한 뒤 새로고침해 주세요.');
          return false;
        }
        document.body.classList.add('card-mode');
        CARD().showCard(p, { preview: false, fromCloud: true });
        updateReportButton(p, false);
        document.title = (p.to || '받는 분') + '에게 온 크리스마스 카드';
        return true;
      });
    }, function () {
      if (state.viewingId !== id) return false;
      showIdError('카드를 불러오지 못했어요', '네트워크 상태를 확인한 뒤 새로고침해 주세요.');
      return false;
    });
  }

  function leaveIdView() {
    hideIdError();
    document.title = defaultTitle;
    if (state.viewingId) {
      state.viewingId = '';
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* 무시 */ }
    }
  }

  /* ---------------------------------------------------------------- 이벤트 */
  function bind() {
    if (el.login) el.login.addEventListener('click', function () { openAuth(null); });
    if (el.logout) el.logout.addEventListener('click', function () { logout(); });

    if (el.send) el.send.addEventListener('click', function () { sendCode(); });
    if (el.verify) el.verify.addEventListener('click', function () { verifyCode(); });
    if (el.resend) el.resend.addEventListener('click', function () { resendCode(); });
    if (el.back) el.back.addEventListener('click', function () { stepEmail(true); });
    if (el.authClose) el.authClose.addEventListener('click', function () { closeAuth(); });
    if (el.email) {
      el.email.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); sendCode(); }
      });
    }
    if (el.code) {
      el.code.addEventListener('input', function () {
        el.code.value = el.code.value.replace(/\D/g, '').slice(0, 6);
      });
      el.code.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); verifyCode(); }
      });
    }

    if (el.tabWrite) el.tabWrite.addEventListener('click', function () { switchTab('write'); });
    if (el.tabMine) el.tabMine.addEventListener('click', function () {
      if (!SUPA.isConfigured()) { switchTab('mine'); return; }
      if (!SUPA.currentUser()) { switchTab('write'); openAuth('mine'); return; }
      switchTab('mine');
    });
    if (el.mineList) el.mineList.addEventListener('click', mineClick);

    [el.to, el.from, el.msg].forEach(function (n) {
      if (!n) return;
      n.addEventListener('input', function () {
        if (state.armed) disarmShare();
        updateWarn();
      });
    });

    if (el.cardReport) el.cardReport.addEventListener('click', function () { openReport(); });
    if (el.reportClose) el.reportClose.addEventListener('click', function () { closeReport(); });
    if (el.reportCancel) el.reportCancel.addEventListener('click', function () { closeReport(); });
    if (el.reportSubmit) el.reportSubmit.addEventListener('click', function () { submitReport(); });

    if (el.idErrorCta) el.idErrorCta.addEventListener('click', function () {
      leaveIdView();
      if (window.__setDockOpen) window.__setDockOpen(false);
      if (CARD() && CARD().openComposer) CARD().openComposer();
    });

    /* '나도 트리 만들기' / '편집으로 돌아가기' 로 카드에서 나갈 때 ?id= 를 지운다 */
    var editBtn = $('card-edit');
    if (editBtn) {
      editBtn.addEventListener('click', function () { leaveIdView(); }, true);
    }

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (authOpen()) { e.stopPropagation(); closeAuth(); return; }
      if (el.reportModal && el.reportModal.classList.contains('is-open')) { e.stopPropagation(); closeReport(); return; }
    }, true);

    [el.authModal, el.reportModal].forEach(function (modal) {
      if (!modal) return;
      modal.addEventListener('pointerdown', function (e) {
        if (e.target === modal) { if (modal === el.authModal) closeAuth(); else closeReport(); }
      });
    });

    window.addEventListener('popstate', function () {
      var id = queryId();
      if (!id) {
        state.viewingId = '';
        hideIdError();
        closeReport();
        document.title = defaultTitle;
        if (CARD() && CARD().isCardOpen && CARD().isCardOpen()) CARD().exitCard({ clearHash: false });
        else document.body.classList.remove('card-mode');
      } else if (id !== state.viewingId) {
        closeReport();
        openById(id);
      }
    });
  }

  /* ---------------------------------------------------------------- 시작 */
  function boot() {
    bind();
    updateAccount();
    defaultCloudNote();
    if (el.cardCaution) el.cardCaution.textContent = CAUTION;
    if (el.reportDetail) el.reportDetail.setAttribute('maxlength', '300');
    var id = queryId();
    if (id) openById(id);
  }

  window.__CLOUD__ = {
    analyze: analyze,
    isDisposable: isDisposable,
    validEmail: validEmail,
    openAuth: openAuth,
    closeAuth: closeAuth,
    authOpen: authOpen,
    sendCode: sendCode,
    verifyCode: verifyCode,
    logout: logout,
    onShare: onShare,
    createAndShare: createAndShare,
    shareUrl: shareUrl,
    switchTab: switchTab,
    loadMine: loadMine,
    myCards: function () { return state.myCards; },
    openById: openById,
    openReport: openReport,
    submitReport: submitReport,
    closeReport: closeReport,
    updateAccount: updateAccount,
    isConfigured: function () { return SUPA.isConfigured(); },
    state: function () {
      return {
        pending: state.pending, email: state.email, armed: state.armed, busy: state.busy,
        cooldownLeft: Math.max(0, Math.ceil((state.cooldownUntil - Date.now()) / 1000)),
        mineTab: isMineTab(), myCards: state.myCards.length,
        reportCardId: state.reportCardId, viewingId: state.viewingId,
        caution: el.cardCaution ? el.cardCaution.textContent : null,
        cloudNote: el.cloudNote ? el.cloudNote.textContent : null,
        warn: el.warn && el.warn.classList.contains('is-shown') ? el.warn.textContent : '',
        account: el.who ? el.who.textContent : null,
        loginHidden: !!(el.login && el.login.hidden),
        logoutHidden: !!(el.logout && el.logout.hidden),
        resendDisabled: !!(el.resend && el.resend.disabled),
        resendLabel: el.resend ? el.resend.textContent : null,
        shareLabel: el.share ? el.share.textContent : null,
        shareDisabled: !!(el.share && el.share.disabled),
        reportHidden: !!(el.cardReport && el.cardReport.hidden),
        reportLabel: el.cardReport ? el.cardReport.textContent : null,
        idErrorOpen: !!(el.idError && el.idError.classList.contains('is-open')),
        authOpen: authOpen(),
        step: el.stepEmail && !el.stepEmail.hidden ? 'email' : 'code',
        codeSentTo: el.codeSent ? el.codeSent.textContent : null,
        mineStatus: el.mineStatus ? el.mineStatus.textContent : null,
        mineEmpty: !!(el.mineEmpty && !el.mineEmpty.hidden),
        emailError: el.emailErr ? el.emailErr.textContent : '',
        codeError: el.codeErr ? el.codeErr.textContent : '',
        reportError: el.reportErr ? el.reportErr.textContent : ''
      };
    },
    mineItem: function (index) {
      var items = el.mineList ? el.mineList.querySelectorAll('.mir-item') : [];
      var it = items[index];
      if (!it) return null;
      return {
        id: it.getAttribute('data-id'),
        text: it.textContent,
        badge: (it.querySelector('.mir-badge') || {}).textContent,
        buttons: Array.prototype.map.call(it.querySelectorAll('button'), function (b) { return b.textContent; })
      };
    }
  };

  /* card.js 보다 늦게 실렸다면 곧바로, 아니면 준비를 기다렸다가 시작 */
  if (CARD()) boot();
  else {
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (CARD() || n > 300) { clearInterval(t); if (CARD()) boot(); }
    }, 30);
  }
})();
