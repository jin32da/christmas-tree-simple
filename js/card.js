/* =========================================================================
 *  card.js — 16단계: 쪽지 쓰기 · 받는 사람 카드 (로컬 #c= 는 하위 호환 폴백)
 *
 *  16단계에서 '공유 링크 만들기'는 cloud.js(Supabase)가 먼저 가로챈다. 설정이 없으면
 *  이 파일의 15단계 방식(#c=... 압축 링크)이 그대로 폴백으로 동작한다. 받은 카드의
 *  글자는 textContent 로만 그리고, 길이 제한·제어문자 제거를 여기서 한 번 더 건다.
 *
 *  · 우측 상단 봉투 아이콘(#note-toggle) → 쪽지 작성 창(#note-composer)
 *  · 쪽지 + 지금 트리 꾸미기 상태(점등·색상·장식·눈/적설/오너먼트/선물/바람/자동회전·캐롤 트랙)를
 *    JSON 으로 묶어 UTF-8 → deflate(CompressionStream) → Base64URL 로 URL 해시에 담는다.
 *    (압축을 못 쓰는 브라우저에서는 압축 없이 'u' 접두사로 같은 형식을 쓴다 — 외부 라이브러리 0)
 *  · 미리보기 = 같은 카드를 로컬에서 바로. 공유 링크 = #c=... 전체 URL + 복사.
 *  · #c=... 로 열리면 편집 아이콘을 감추고 다크 유리 + 금박 테두리 카드로 쪽지를 보여 준다.
 *    쪽지는 천천히 자동 스크롤되고, 사용자가 휠·터치·드래그로 만지면 즉시 멈춘다.
 * ========================================================================= */
(function () {
  'use strict';

  var MSG_MAX = 1200;

  /* ---------------------------------------------------------------- DOM */
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    noteToggle: $('note-toggle'),
    composer: $('note-composer'),
    close: $('note-close'),
    to: $('note-to'),
    from: $('note-from'),
    msg: $('note-msg'),
    count: $('note-count'),
    preview: $('note-preview'),
    share: $('note-share'),
    linkWrap: $('note-link-wrap'),
    link: $('note-link'),
    copy: $('note-copy'),
    linkNote: $('note-link-note'),

    cardView: $('card-view'),
    xcard: $('xcard'),
    cardTo: $('card-to'),
    cardFrom: $('card-from'),
    cardBody: $('card-body'),
    cardScroll: $('card-scroll'),
    progress: $('card-progress-bar'),
    scrollToggle: $('card-scroll-toggle'),
    scrollLabel: $('card-scroll-label'),
    scrollIco: $('card-scroll-ico'),
    carol: $('card-carol'),
    carolLabel: $('card-carol-label'),
    fold: $('card-fold'),
    edit: $('card-edit'),
    back: $('card-back'),
    reopen: $('card-reopen')
  };

  if (!el.composer || !el.cardView) return;

  /* ---------------------------------------------------------------- 상태 */
  var draft = { to: '', from: '', msg: '' };
  var payload = null;                 // 지금 카드에 띄운 쪽지
  var cardOpen = false;
  var isPreview = false;
  var folded = false;
  var camSaved = null;
  var autoScroll = {
    paused: false, ended: false, pos: 0, last: 0, startedAt: 0, raf: 0, speed: 22
  };

  var ICON_PAUSE = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">' +
    '<path d="M9 5.6v12.8M15 5.6v12.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">' +
    '<path d="M8 5.4c0-.8.9-1.3 1.6-.9l9 6.6c.6.4.6 1.4 0 1.8l-9 6.6c-.7.4-1.6-.1-1.6-.9z" fill="currentColor"/></svg>';

  function X() { return window.__XMAS__; }
  function APP() { return window.__APP__; }
  function MUSIC() { return window.__MUSIC__; }
  function ready() { return !!(window.__XMAS__ && window.__MUSIC__ && window.__APP__ && window.THREE); }

  /* ---------------------------------------------------------------- 인코딩 */
  function utf8Encode(str) {
    if (window.TextEncoder) return new TextEncoder().encode(str);
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
    }
    return new Uint8Array(out);
  }
  function utf8Decode(bytes) {
    if (window.TextDecoder) return new TextDecoder('utf-8').decode(bytes);
    var s = '', i = 0, b, c;
    while (i < bytes.length) {
      b = bytes[i++];
      if (b < 0x80) s += String.fromCharCode(b);
      else if (b < 0xe0) s += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
      else if (b < 0xf0) s += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
      else {
        c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
        c -= 0x10000;
        s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
      }
    }
    return s;
  }
  function bytesToB64url(bytes) {
    var CH = 0x8000, out = '';
    for (var i = 0; i < bytes.length; i += CH) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CH, bytes.length)));
    }
    return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlToBytes(str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function deflateBytes(bytes) {
    if (typeof CompressionStream !== 'function' || typeof Response !== 'function') return Promise.resolve(null);
    try {
      var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
      return new Response(stream).arrayBuffer().then(function (buf) {
        return new Uint8Array(buf);
      }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  var MAX_INFLATE_BYTES = 65536;
  function inflateBytes(bytes) {
    if (typeof DecompressionStream !== 'function' || typeof Blob !== 'function') {
      return Promise.reject(new Error('inflate-unsupported'));
    }
    try {
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      var reader = stream.getReader();
      var chunks = [], total = 0;
      function pump() {
        return reader.read().then(function (step) {
          if (step.done) {
            var out = new Uint8Array(total), off = 0;
            for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].length; }
            return out;
          }
          var val = step.value;
          total += val.byteLength;
          if (total > MAX_INFLATE_BYTES) {
            try { reader.cancel(); } catch (e) {}
            throw new Error('inflate-too-large');
          }
          chunks.push(val);
          return pump();
        });
      }
      return pump();
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /* 'z' + deflate + base64url  또는  'u' + base64url */
  function encodePayload(obj) {
    var bytes = utf8Encode(JSON.stringify(obj));
    return deflateBytes(bytes).then(function (packed) {
      if (packed && packed.length && packed.length < bytes.length) return 'z' + bytesToB64url(packed);
      return 'u' + bytesToB64url(bytes);
    });
  }
  function decodePayload(token) {
    if (!token) return Promise.reject(new Error('empty-token'));
    var kind = token.charAt(0);
    if (kind !== 'z' && kind !== 'u') return Promise.reject(new Error('bad-token-kind'));
    var bytes;
    try { bytes = b64urlToBytes(token.slice(1)); } catch (e) { return Promise.reject(e); }
    var json = kind === 'z' ? inflateBytes(bytes).then(function (raw) { return utf8Decode(raw); })
      : Promise.resolve(utf8Decode(bytes));
    return json.then(function (text) {
      var obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object') throw new Error('bad-payload');
      delete obj.id;   // 로컬 #c= 링크에서는 서버 카드 id 를 허용하지 않는다(스푸핑 신고 방지)
      return obj;
    });
  }

  /* ---------------------------------------------------------------- 꾸미기 상태 수집/복원 */
  function collectScene() {
    var s = X().state();
    return {
      c: s.color, z: s.ornamentStyle, p: s.pattern,
      o: s.ornamentsOn ? 1 : 0,
      g: s.giftsOn ? 1 : 0,
      w: s.windOn ? 1 : 0,
      r: s.spinOn ? 1 : 0,
      n: s.snowOn ? 1 : 0,
      f: s.snowCoverOn ? 1 : 0
    };
  }
  function buildPayload() {
    var songIndex = 0;
    try { songIndex = MUSIC().state().index || 0; } catch (e) { songIndex = 0; }
    return {
      v: 1,
      to: draft.to || '',
      from: draft.from || '',
      msg: draft.msg || '',
      st: collectScene(),
      m: songIndex
    };
  }

  /* ---------------------------------------------------------------- 받은 데이터 정리
   * DB·URL 해시 어디서 왔든 글자는 여기서 한 번 걸러 쓴다.
   * 길이 제한(받는 분/보낸 분 40자, 쪽지 1,200자) + 제어문자·폭 0 문자 제거 + 장면 값 화이트리스트. */
  function cleanText(v, max) {
    var s = String(v == null ? '' : v)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '');
    return s.length > max ? s.slice(0, max) : s;
  }
  var PATTERNS = ['steady', 'twinkle', 'wave', 'off'];
  var COLORS = ['warm', 'ice', 'redgold', 'multi'];
  var STYLES = ['classic', 'snow', 'rosegold', 'black'];

  function normalizeScene(st) {
    st = (st && typeof st === 'object') ? st : {};
    var out = {};
    if (PATTERNS.indexOf(st.p) >= 0) out.p = st.p;
    if (COLORS.indexOf(st.c) >= 0) out.c = st.c;
    if (STYLES.indexOf(st.z) >= 0) out.z = st.z;
    ['o', 'g', 'w', 'r', 'n', 'f'].forEach(function (k) {
      if (st[k] === 0 || st[k] === 1 || st[k] === true || st[k] === false) out[k] = st[k] ? 1 : 0;
    });
    return out;
  }
  function normalizePayload(p, allowId) {
    if (!p || typeof p !== 'object') p = {};
    var m = (typeof p.m === 'number' && p.m >= 0 && p.m < 64) ? Math.floor(p.m) : 0;
    var out = {
      v: p.v || 1,
      to: cleanText(p.to, 40),
      from: cleanText(p.from, 40),
      msg: cleanText(p.msg, 1200),
      st: normalizeScene(p.st),
      m: m
    };
    if (allowId && typeof p.id === 'string' && /^[A-Za-z0-9]{8,10}$/.test(p.id)) out.id = p.id;
    return out;
  }

  function applyPayload(p) {
    if (!p || !ready()) return false;
    var x = X();
    var st = p.st || {};
    try {
      if (st.p) x.setPattern(st.p);
      if (st.c) x.setColorMode(st.c);
      if (st.z) x.setOrnamentStyle(st.z);
      if (st.o !== undefined) x.toggleOrnaments(!!st.o);
      if (st.g !== undefined) x.toggleGifts(!!st.g);
      if (st.w !== undefined) x.toggleWind(!!st.w);
      if (st.r !== undefined) x.toggleSpin(!!st.r);
      if (st.n !== undefined) x.toggleSnow(!!st.n);
      if (st.f !== undefined) x.setSnowCover(!!st.f);
      if (p.m !== undefined && p.m !== null) MUSIC().select(p.m);
    } catch (e) { return false; }
    return true;
  }

  /* ---------------------------------------------------------------- 카드 프레이밍
   * 카드가 트리를 가리지 않도록 보는 자리를 살짝 옮긴다.
   * (데스크톱: 트리를 오른쪽으로 / 모바일: 아래 카드 위로 트리를 올린다) */
  function frameForCard() {
    if (camSaved || !ready()) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!vw || !vh) return;
    if (APP().cancelTween) APP().cancelTween();
    var cam = APP().camera, ctl = APP().controls;
    camSaved = { pos: cam.position.clone(), target: ctl.target.clone() };
    var dist = cam.position.distanceTo(ctl.target);
    var worldPerPx = (2 * dist * Math.tan(cam.fov * Math.PI / 360)) / vh;
    var right = new THREE.Vector3().subVectors(ctl.target, cam.position)
      .cross(new THREE.Vector3(0, 1, 0)).normalize();
    var dxPx = vw >= 900 ? Math.max(90, Math.min(250, vw * 0.16)) : 0;
    var dyPx = vw >= 900 ? 0 : Math.max(34, Math.min(80, vh * 0.075));
    var off = right.multiplyScalar(-dxPx * worldPerPx);
    off.y -= dyPx * worldPerPx;
    cam.position.add(off);
    ctl.target.add(off);
    ctl.update();
  }
  function restoreCamera() {
    if (!camSaved || !ready()) { camSaved = null; return; }
    APP().camera.position.copy(camSaved.pos);
    APP().controls.target.copy(camSaved.target);
    camSaved = null;
    APP().controls.update();
  }

  /* ---------------------------------------------------------------- 자동 스크롤 */
  function scrollMax() {
    return Math.max(0, el.cardScroll.scrollHeight - el.cardScroll.clientHeight);
  }
  function updateProgress() {
    var max = scrollMax();
    var p = max > 0 ? el.cardScroll.scrollTop / max : 0;
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    if (el.progress) el.progress.style.width = (p * 100).toFixed(1) + '%';
  }
  function autoTick() {
    if (!cardOpen || folded || autoScroll.paused) { autoLoopStop(); syncAutoUI(); return; }
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var dt = autoScroll.last ? Math.min(0.4, (now - autoScroll.last) / 1000) : 0;
    autoScroll.last = now;
    if (now - autoScroll.startedAt < 900) return;
    var max = scrollMax();
    if (max <= 4) { autoScroll.paused = true; autoLoopStop(); syncAutoUI(); return; }
    autoScroll.pos = Math.min(max, autoScroll.pos + autoScroll.speed * dt);
    el.cardScroll.scrollTop = autoScroll.pos;
    updateProgress();
    if (autoScroll.pos >= max - 0.6) {
      autoScroll.pos = max;
      el.cardScroll.scrollTop = max;
      autoScroll.paused = true;
      autoScroll.ended = true;
      autoLoopStop();
      syncAutoUI();
    }
  }
  /* rAF 는 화면이 그려질 때만 도는데, 3D 루프를 멈춰 둔 상태(검증·절전)에서도
     쪽지가 계속 흘러가도록 33ms 타이머로 돌린다. 실시간 차이로 보정하므로 속도는 그대로다. */
  function autoLoopStart() {
    if (autoScroll.raf) return false;
    autoScroll.raf = setInterval(autoTick, 33);
    return true;
  }
  function autoLoopStop() {
    if (autoScroll.raf) { clearInterval(autoScroll.raf); autoScroll.raf = 0; }
  }
  function startAuto(reset) {
    if (reset) {
      el.cardScroll.scrollTop = 0;
      autoScroll.pos = 0;
      autoScroll.ended = false;
    } else {
      autoScroll.pos = el.cardScroll.scrollTop;
    }
    autoScroll.paused = false;
    autoScroll.last = 0;
    autoScroll.startedAt = (window.performance && performance.now) ? performance.now() : Date.now();
    autoLoopStop();
    updateProgress();
    scheduleAuto();
    /* 첫 레이아웃이 끝난 뒤에도 한 번 더 확인한다(카드가 막 열렸을 때 높이가 0으로 잡히는 경우) */
    setTimeout(scheduleAuto, 320);
    syncAutoUI();
  }
  function scheduleAuto() {
    if (autoScroll.raf || !cardOpen || folded || autoScroll.paused) return false;
    if (scrollMax() <= 4) return false;
    return autoLoopStart();
  }
  function pauseAuto() {
    if (!cardOpen) return;
    autoScroll.paused = true;
    autoScroll.pos = el.cardScroll.scrollTop;
    autoScroll.last = 0;
    autoLoopStop();
    syncAutoUI();
  }
  function stopAuto() {
    autoScroll.paused = true;
    autoScroll.ended = false;
    autoScroll.last = 0;
    autoLoopStop();
  }
  function toggleAuto() {
    if (!cardOpen) return false;
    var max = scrollMax();
    if (max <= 4) { autoScroll.paused = true; syncAutoUI(); return true; }
    if (autoScroll.paused) {
      if (autoScroll.ended || el.cardScroll.scrollTop >= max - 2) startAuto(true);
      else {
        autoScroll.pos = el.cardScroll.scrollTop;
        autoScroll.ended = false;
        autoScroll.paused = false;
        autoScroll.last = 0;
        autoScroll.startedAt = ((window.performance && performance.now) ? performance.now() : Date.now()) - 900;
        autoLoopStart();
        syncAutoUI();
      }
    } else {
      pauseAuto();
    }
    return autoScroll.paused;
  }
  function syncAutoUI() {
    var playing = cardOpen && !folded && !autoScroll.paused && scrollMax() > 4;
    var label = autoScroll.ended ? '처음부터' : (autoScroll.paused ? '계속 읽기' : '자동 스크롤');
    if (el.scrollToggle) {
      el.scrollToggle.classList.toggle('is-on', playing);
      el.scrollToggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
      el.scrollToggle.setAttribute('aria-label', label);
    }
    if (el.scrollLabel) el.scrollLabel.textContent = label;
    if (el.scrollIco) el.scrollIco.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
  }

  /* ---------------------------------------------------------------- 쪽지 카드 */
  function setText(node, text) { if (node) node.textContent = text; }

  function fillCard(p) {
    setText(el.cardTo, (p.to && p.to.trim()) || '받는 분');
    setText(el.cardFrom, (p.from && p.from.trim()) || '—');
    var msg = (p.msg || '').replace(/\r\n/g, '\n');
    el.cardBody.textContent = msg || '아직 쪽지가 비어 있어요.';
    el.cardBody.classList.toggle('is-empty', !msg);
  }

  function showCard(p, opts) {
    opts = opts || {};
    if (!ready()) return false;
    p = normalizePayload(p, !!opts.fromCloud);
    payload = p;
    isPreview = !!opts.preview;
    folded = false;
    applyPayload(p);
    fillCard(p);

    document.body.classList.add('card-mode');
    el.cardView.classList.add('is-open');
    el.cardView.classList.remove('is-folded');
    el.cardView.classList.toggle('is-preview', isPreview);
    el.cardView.setAttribute('aria-hidden', 'false');
    cardOpen = true;

    var rb = document.getElementById('card-report');
    if (rb) {
      rb.hidden = !(opts.fromCloud && p.id && !isPreview);
      rb.disabled = false;
      rb.textContent = '신고';
    }

    frameForCard();
    closeComposer();
    startAuto(true);
    syncCarolUI();
    return true;
  }

  function setFolded(f) {
    folded = !!f;
    el.cardView.classList.toggle('is-folded', folded);
    if (folded) {
      pauseAuto();
    } else {
      startAuto(false);
    }
    syncAutoUI();
    return folded;
  }

  function blurInside(node) {
    var a = document.activeElement;
    if (node && a && node.contains(a) && typeof a.blur === 'function') a.blur();
  }

  function exitCard(opts) {
    opts = opts || {};
    stopAuto();
    blurInside(el.cardView);
    el.cardView.classList.remove('is-open', 'is-folded', 'is-preview');
    el.cardView.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('card-mode');
    cardOpen = false;
    isPreview = false;
    folded = false;
    lastToken = null;
    payload = null;
    var rb = document.getElementById('card-report');
    if (rb) { rb.hidden = true; rb.disabled = false; rb.textContent = '신고'; }
    restoreCamera();
    if (opts.clearHash) clearHash();
    return true;
  }

  function clearHash() {
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      try { location.hash = ''; } catch (e2) { /* 무시 */ }
    }
  }

  /* ---------------------------------------------------------------- 캐롤 */
  function syncCarolUI() {
    var playing = false;
    try { playing = !!MUSIC().state().playing; } catch (e) { playing = false; }
    var label = playing ? '캐롤 끄기' : '캐롤 켜기';
    if (el.carol) {
      el.carol.classList.toggle('is-on', playing);
      el.carol.setAttribute('aria-pressed', playing ? 'true' : 'false');
      el.carol.setAttribute('aria-label', label);
    }
    if (el.carolLabel) el.carolLabel.textContent = label;
  }
  function toggleCarol() {
    try {
      var r = MUSIC().toggle();
      if (r && typeof r.then === 'function') r.then(syncCarolUI, syncCarolUI);
    } catch (e) { /* 무시 */ }
    syncCarolUI();
    return true;
  }
  try { MUSIC().player.onChange(function () { syncCarolUI(); }); } catch (e) { /* 무시 */ }

  /* ---------------------------------------------------------------- 작성 창 */
  var draftDirty = false;
  function readDraft() {
    draft = {
      to: (el.to.value || '').trim(),
      from: (el.from.value || '').trim(),
      msg: (el.msg.value || '').replace(/\r\n/g, '\n')
    };
    return draft;
  }
  function syncDraftDot() {
    var has = !!(el.msg.value.trim() || el.to.value.trim() || el.from.value.trim());
    el.noteToggle.classList.toggle('has-draft', has);
    el.count.textContent = el.msg.value.length + ' / ' + MSG_MAX + '자';
  }
  function isComposerOpen() { return el.composer.classList.contains('is-open'); }
  function openComposer() {
    if (cardOpen) return false;
    if (window.__setDockOpen) window.__setDockOpen(false);
    if (window.__setCarolsOpen) window.__setCarolsOpen(false);
    el.composer.classList.add('is-open');
    el.composer.setAttribute('aria-hidden', 'false');
    el.noteToggle.setAttribute('aria-expanded', 'true');
    el.noteToggle.setAttribute('aria-label', '쪽지 쓰기 닫기');
    syncDraftDot();
    return true;
  }
  function closeComposer() {
    if (!isComposerOpen()) return false;
    blurInside(el.composer);
    el.composer.classList.remove('is-open');
    el.composer.setAttribute('aria-hidden', 'true');
    el.noteToggle.setAttribute('aria-expanded', 'false');
    el.noteToggle.setAttribute('aria-label', '쪽지 쓰기 열기');
    return true;
  }

  /* ---------------------------------------------------------------- 링크 */
  function shareBase() { return (location.href || '').split('#')[0].split('?')[0]; }
  function makeUrl(token) { return shareBase() + '#c=' + token; }

  function generateShare() {
    readDraft();
    return encodePayload(buildPayload()).then(function (token) {
      var url = makeUrl(token);
      el.link.value = url;
      el.linkWrap.classList.add('is-shown');
      el.linkNote.innerHTML = '링크를 받은 사람은 이 트리 모습과 쪽지를 그대로 보게 됩니다.';
      return url;
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; },
        function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-2000px;left:-2000px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  var shareLabelTimer = 0;
  function shareAndCopy() {
    var original = '공유 링크 만들기';
    el.share.disabled = true;
    return generateShare().then(function (url) {
      return copyText(url).then(function (ok) { return { url: url, ok: ok }; });
    }).then(function (res) {
      el.share.disabled = false;
      el.share.classList.toggle('is-copied', res.ok);
      el.share.textContent = res.ok ? '복사됨!' : '링크 생성됨';
      if (res.ok) {
        el.linkNote.innerHTML = '<b>복사됨!</b> 붙여넣기만 하면 돼요.';
      } else {
        el.linkNote.innerHTML = '링크를 만들었어요. 아래 <b>복사</b> 버튼을 눌러 주세요.';
      }
      if (shareLabelTimer) clearTimeout(shareLabelTimer);
      shareLabelTimer = setTimeout(function () {
        el.share.textContent = original;
        el.share.classList.remove('is-copied');
      }, 2000);
      return res;
    }, function (err) {
      el.share.disabled = false;
      el.share.textContent = original;
      el.linkWrap.classList.add('is-shown');
      el.link.value = '';
      el.linkNote.textContent = '링크를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      throw err;
    });
  }

  /* ---------------------------------------------------------------- 이벤트 */
  if (el.noteToggle) {
    el.noteToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isComposerOpen()) closeComposer(); else openComposer();
    });
  }
  if (el.close) el.close.addEventListener('click', function () { closeComposer(); });

  ['input', 'change'].forEach(function (ev) {
    [el.to, el.from, el.msg].forEach(function (node) {
      if (node) node.addEventListener(ev, function () { draftDirty = true; syncDraftDot(); });
    });
  });

  document.addEventListener('pointerdown', function (e) {
    if (!isComposerOpen()) return;
    if (el.composer.contains(e.target) || el.noteToggle.contains(e.target)) return;
    /* 16단계: 로그인·신고 모달·토스트 안을 누를 때는 작성 창을 닫지 않는다 */
    if (e.target && e.target.closest && e.target.closest('.modal, .cloud-toast')) return;
    closeComposer();
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isComposerOpen()) closeComposer();
  });

  el.preview.addEventListener('click', function () {
    readDraft();
    showCard(buildPayload(), { preview: true });
  });
  el.share.addEventListener('click', function () {
    readDraft();
    /* 16단계: Supabase 연동(cloud.js)이 있으면 그쪽이 저장·링크를 맡는다.
       false 를 돌려주면(설정 없음) 15단계 로컬 #c= 링크로 폴백한다. */
    if (window.__CLOUD__ && typeof window.__CLOUD__.onShare === 'function') {
      if (window.__CLOUD__.onShare()) return;
    }
    shareAndCopy().catch(function () { /* 안내는 위에서 처리 */ });
  });
  var copyBtnTimer = 0;
  el.copy.addEventListener('click', function () {
    var url = el.link.value;
    if (!url) return;
    copyText(url).then(function (ok) {
      el.copy.textContent = ok ? '복사됨!' : '다시';
      if (copyBtnTimer) clearTimeout(copyBtnTimer);
      copyBtnTimer = setTimeout(function () { copyBtnTimer = 0; el.copy.textContent = '복사'; }, 1600);
    });
  });
  el.link.addEventListener('focus', function () { el.link.select(); });

  el.scrollToggle.addEventListener('click', function () { toggleAuto(); });
  el.carol.addEventListener('click', function () { toggleCarol(); });
  el.fold.addEventListener('click', function () { setFolded(true); });
  el.reopen.addEventListener('click', function () { setFolded(false); });
  el.edit.addEventListener('click', function () {
    exitCard({ clearHash: true });
    if (window.__setDockOpen) window.__setDockOpen(true);
    renderUi();
  });
  el.back.addEventListener('click', function () {
    exitCard({ clearHash: false });
    openComposer();
    renderUi();
  });

  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (ev) {
    el.cardScroll.addEventListener(ev, function () { pauseAuto(); }, { passive: true });
  });
  el.cardScroll.addEventListener('scroll', function () {
    if (autoScroll.paused) {
      autoScroll.pos = el.cardScroll.scrollTop;
      var max = scrollMax();
      autoScroll.ended = max > 4 && el.cardScroll.scrollTop >= max - 2;
      syncAutoUI();
    }
    updateProgress();
  }, { passive: true });
  el.cardScroll.addEventListener('focus', function () { /* 키보드 스크롤 대비 */ });

  window.addEventListener('resize', function () {
    if (!cardOpen) return;
    var saved = camSaved;
    camSaved = null;
    if (saved && ready()) {
      APP().camera.position.copy(saved.pos);
      APP().controls.target.copy(saved.target);
      APP().controls.update();
    }
    frameForCard();
    updateProgress();
  });

  /* ---------------------------------------------------------------- URL 해시 */
  function tokenFromHash() {
    var h = location.hash || '';
    if (h.indexOf('#c=') !== 0) return null;
    var t = h.slice(3);
    return t || null;
  }

  var lastToken = null;
  function hasQueryId() {
    return /[?&]id=[^&#]+/.test(location.search || '');
  }
  function openFromHash(ignoreQueryId) {
    if (!ignoreQueryId && hasQueryId()) return Promise.resolve(false);
    var token = tokenFromHash();
    if (!token || token === lastToken) return Promise.resolve(false);
    if (!ready()) return Promise.resolve(false);
    lastToken = token;
    document.body.classList.add('card-mode');   // 편집 아이콘은 바로 감춘다
    return decodePayload(token).then(function (p) {
      if (token !== tokenFromHash()) return false;   // 그 사이 해시가 바뀌면 무시
      var shown = showCard(p, { preview: false, fromCloud: false });
      if (!shown) {
        lastToken = null;
        document.body.classList.remove('card-mode');
      }
      return shown;
    }, function () {
      lastToken = null;
      exitCard({ clearHash: true });
      return false;
    });
  }

  window.addEventListener('hashchange', function () {
    var token = tokenFromHash();
    if (!token) {
      // ?id= 클라우드 카드를 보고 있는 중에는 무관한 해시 변경으로 카드를 닫지 않는다
      if (cardOpen && !(payload && payload.id)) {
        exitCard({ clearHash: false });
      }
      lastToken = null;
      if (!cardOpen && !document.body.classList.contains('id-error-mode')) {
        document.body.classList.remove('card-mode');
      }
      return;
    }
    if (cardOpen) exitCard({ clearHash: false });
    openFromHash(true);
  });

  /* ---------------------------------------------------------------- 검증용 인터페이스 */
  function renderUi() {
    if (ready() && APP().renderOnce) APP().renderOnce();
  }

  window.__CARD__ = {
    isComposerOpen: isComposerOpen,
    openComposer: openComposer,
    closeComposer: closeComposer,
    isCardOpen: function () { return cardOpen; },
    isPreview: function () { return isPreview; },
    isFolded: function () { return folded; },
    setFolded: setFolded,
    showCard: showCard,
    exitCard: exitCard,
    payload: function () { return payload; },
    buildPayload: function () { readDraft(); return buildPayload(); },
    collectScene: collectScene,
    applyPayload: applyPayload,
    encode: function (obj) { return encodePayload(obj || buildPayload()); },
    decode: decodePayload,
    share: generateShare,
    shareAndCopy: shareAndCopy,
    copyText: copyText,
    openFromHash: openFromHash,
    tokenFromHash: tokenFromHash,
    auto: function () {
      return {
        paused: autoScroll.paused, ended: autoScroll.ended,
        speed: autoScroll.speed, pos: Math.round(autoScroll.pos * 10) / 10,
        top: Math.round(el.cardScroll.scrollTop * 10) / 10,
        max: scrollMax(),
        clientHeight: el.cardScroll.clientHeight,
        scrollHeight: el.cardScroll.scrollHeight,
        label: el.scrollLabel ? el.scrollLabel.textContent : null,
        ariaPressed: el.scrollToggle ? el.scrollToggle.getAttribute('aria-pressed') : null,
        playing: cardOpen && !folded && !autoScroll.paused && scrollMax() > 4
      };
    },
    scrollTo: function (v) { el.cardScroll.scrollTop = v; autoScroll.pos = el.cardScroll.scrollTop; updateProgress(); return el.cardScroll.scrollTop; },
    setSpeed: function (v) { autoScroll.speed = Math.max(4, Math.min(80, +v || 22)); return autoScroll.speed; },
    letter: function () { return payload; },
    ui: function () {
      var cs = getComputedStyle(el.cardView);
      var card = getComputedStyle(el.xcard);
      var cardRect = el.xcard.getBoundingClientRect();
      return {
        cardOpen: cardOpen, preview: isPreview, folded: folded,
        cardMode: document.body.classList.contains('card-mode'),
        visibility: cs.visibility, opacity: parseFloat(cs.opacity),
        borderColor: card.borderTopColor,
        borderWidth: card.borderTopWidth,
        backdrop: card.backdropFilter || card.webkitBackdropFilter,
        radius: card.borderTopLeftRadius,
        rect: { x: Math.round(cardRect.x), y: Math.round(cardRect.y), w: Math.round(cardRect.width), h: Math.round(cardRect.height) },
        to: el.cardTo.textContent, from: el.cardFrom.textContent,
        body: el.cardBody.textContent, bodyLines: el.cardBody.textContent.split('\n').length,
        dockToggleHidden: getComputedStyle($('dock-toggle')).display === 'none',
        noteToggleHidden: getComputedStyle($('note-toggle')).display === 'none',
        dockHidden: getComputedStyle($('dock')).display === 'none',
        hintHidden: getComputedStyle(document.querySelector('.hint')).display === 'none',
        carolsToggleHidden: getComputedStyle($('carols-toggle')).display === 'none',
        backVisible: getComputedStyle(el.back).display !== 'none',
        hash: location.hash,
        link: el.link.value,
        linkShown: el.linkWrap.classList.contains('is-shown'),
        shareLabel: el.share.textContent,
        scrollLabel: el.scrollLabel.textContent,
        composerOpen: isComposerOpen(),
        composerRect: (function () {
          var r = el.composer.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        })(),
        noteToggleRect: (function () {
          var r = el.noteToggle.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        })(),
        dockToggleRect: (function () {
          var r = $('dock-toggle').getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        })(),
        scenesState: ready() ? X().state() : null
      };
    }
  };

  /* ---------------------------------------------------------------- 시작 */
  function boot() {
    syncDraftDot();
    syncCarolUI();
    syncAutoUI();
    el.cardView.setAttribute('aria-hidden', 'true');
    openFromHash();
  }
  if (ready()) boot();
  else {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (ready() || tries > 200) { clearInterval(timer); if (ready()) boot(); }
    }, 50);
  }
})();
