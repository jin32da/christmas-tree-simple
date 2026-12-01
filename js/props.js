/* =========================================================================
 *  props.js — 2단계 장식용 절차적 텍스처 / 병합 도우미
 *   · glow  : 전구 글로우 스프라이트, 별빛
 *   · fabric: 트리 스커트(벨벳 결), 포장지 결, 글리터 범프
 *  외부 이미지 없이 Canvas 2D 로만 만든다.
 * ========================================================================= */
(function (global) {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvasTex(cv, srgb) {
    var t = new THREE.CanvasTexture(cv);
    t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  /* ---------------- 전구 글로우 (부드러운 코어 + 큰 헤일로) ---------------- */
  function makeGlowTexture() {
    var S = 128;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var c = cv.getContext('2d');
    var g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.08, 'rgba(255,252,240,0.98)');
    g.addColorStop(0.18, 'rgba(255,240,205,0.62)');
    g.addColorStop(0.34, 'rgba(255,225,175,0.26)');
    g.addColorStop(0.58, 'rgba(255,214,160,0.075)');
    g.addColorStop(1.00, 'rgba(255,200,140,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
    return canvasTex(cv, true);
  }

  /* 별 전용: 코어가 조금 더 날카로운 8방향 광선 */
  function makeStarGlowTexture() {
    var S = 256;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var c = cv.getContext('2d');
    var g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.00, 'rgba(255,255,255,1)');
    g.addColorStop(0.10, 'rgba(255,247,224,0.85)');
    g.addColorStop(0.26, 'rgba(255,232,180,0.30)');
    g.addColorStop(0.55, 'rgba(255,220,160,0.08)');
    g.addColorStop(1.00, 'rgba(255,210,150,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);

    // 가는 광선 8가닥
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4 + 0.2;
      var len = (i % 2 === 0) ? S * 0.49 : S * 0.34;
      var lg = c.createLinearGradient(S / 2, S / 2, S / 2 + Math.cos(a) * len, S / 2 + Math.sin(a) * len);
      lg.addColorStop(0, 'rgba(255,246,220,0.55)');
      lg.addColorStop(1, 'rgba(255,230,180,0)');
      c.strokeStyle = lg;
      c.lineWidth = (i % 2 === 0) ? 3.2 : 1.8;
      c.beginPath();
      c.moveTo(S / 2, S / 2);
      c.lineTo(S / 2 + Math.cos(a) * len, S / 2 + Math.sin(a) * len);
      c.stroke();
    }
    return canvasTex(cv, true);
  }

  /* ---------------- 패브릭(스커트) — 벨벳 결 + 미세 주름 ---------------- */
  function makeFabricTexture() {
    var S = 512;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var c = cv.getContext('2d');
    var rng = mulberry32(4411);

    c.fillStyle = '#efe3d4';
    c.fillRect(0, 0, S, S);

    // 씨실·날실
    var i, j;
    for (i = 0; i < S; i += 2) {
      c.globalAlpha = 0.05 + rng() * 0.05;
      c.fillStyle = (i % 4 === 0) ? '#8f7c66' : '#ffffff';
      c.fillRect(i, 0, 1, S);
    }
    for (j = 0; j < S; j += 2) {
      c.globalAlpha = 0.04 + rng() * 0.05;
      c.fillStyle = (j % 4 === 0) ? '#8a7761' : '#ffffff';
      c.fillRect(0, j, S, 1);
    }

    // 부드러운 얼룩(벨벳 광택 편차)
    c.globalAlpha = 1;
    for (i = 0; i < 90; i++) {
      var x = rng() * S, y = rng() * S, r = 20 + rng() * 70;
      var g = c.createRadialGradient(x, y, 0, x, y, r);
      var dark = rng() > 0.5;
      g.addColorStop(0, dark ? 'rgba(150,126,102,0.10)' : 'rgba(255,252,244,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return canvasTex(cv, true);
  }

  /* ---------------- 포장지 — 은은한 종이 결 + 미세 금속 광 ---------------- */
  function makeWrapTexture() {
    var S = 256;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var c = cv.getContext('2d');
    var rng = mulberry32(90210);
    c.fillStyle = '#f2f2f2';
    c.fillRect(0, 0, S, S);
    for (var i = 0; i < 2600; i++) {
      var x = rng() * S, y = rng() * S;
      c.globalAlpha = 0.03 + rng() * 0.10;
      c.fillStyle = rng() > 0.5 ? '#ffffff' : '#9a9a9a';
      c.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
    }
    // 대각선 미세 압인
    c.globalAlpha = 0.05;
    c.strokeStyle = '#7d7d7d';
    c.lineWidth = 1;
    for (var k = -S; k < S * 2; k += 7) {
      c.beginPath(); c.moveTo(k, 0); c.lineTo(k + S, S); c.stroke();
    }
    return canvasTex(cv, true);
  }

  /* ---------------- 글리터 범프(노멀) ---------------- */
  function makeGlitterNormal() {
    var S = 256;
    var h = new Float32Array(S * S);
    var rng = mulberry32(13579);
    var i, j;
    for (i = 0; i < S * S; i++) h[i] = 0.5;
    // 작은 잔 알갱이
    for (i = 0; i < 5200; i++) {
      var cx = (rng() * S) | 0, cy = (rng() * S) | 0;
      var rad = 1 + (rng() * 1.6) | 0;
      var amp = (rng() - 0.5) * 1.2;
      for (var y = -rad; y <= rad; y++) {
        for (var x = -rad; x <= rad; x++) {
          var d = Math.sqrt(x * x + y * y) / (rad + 0.001);
          if (d > 1) continue;
          var px = (cx + x + S) % S, py = (cy + y + S) % S;
          h[py * S + px] += amp * (1 - d);
        }
      }
    }
    var data = new Uint8ClampedArray(S * S * 4);
    for (j = 0; j < S; j++) {
      for (i = 0; i < S; i++) {
        var xl = (i - 1 + S) % S, xr = (i + 1) % S;
        var yl = (j - 1 + S) % S, yr = (j + 1) % S;
        var nx = (h[j * S + xl] - h[j * S + xr]) * 1.6;
        var ny = (h[yl * S + i] - h[yr * S + i]) * 1.6;
        var len = Math.sqrt(nx * nx + ny * ny + 1);
        var o = (j * S + i) * 4;
        data[o] = (nx / len * 0.5 + 0.5) * 255;
        data[o + 1] = (ny / len * 0.5 + 0.5) * 255;
        data[o + 2] = (1 / len * 0.5 + 0.5) * 255;
        data[o + 3] = 255;
      }
    }
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    cv.getContext('2d').putImageData(new ImageData(data, S, S), 0, 0);
    var t = canvasTex(cv, false);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  /* ---------------- 기하 병합(정점 색) ----------------
   *  같은 재질 계열의 장식 조각들을 하나의 메시로 합쳐 드로우콜을 줄인다.
   * ---------------------------------------------------- */
  function mergeColoredParts(parts) {
    var total = 0, i, k;
    for (i = 0; i < parts.length; i++) {
      var g0 = parts[i].geo;
      // 18단계: indexed 지오메트리(Box/Torus/Sphere 등)는 펼쳐서 합친다.
      //  index 를 버리고 정점만 이어 붙이면 24개 정점이 순서대로 아무 삼각형이나
      //  이루어져 조각이 깨진다(선물상자가 뾰족한 삼각 파편으로 보이던 원인).
      if (g0.index) {
        var flat = g0.toNonIndexed();
        g0.dispose();
        parts[i].geo = g0 = flat;
      }
      if (!g0.attributes.normal) g0.computeVertexNormals();
      parts[i].count = g0.attributes.position.count;
      total += parts[i].count;
    }
    var pos = new Float32Array(total * 3);
    var nor = new Float32Array(total * 3);
    var col = new Float32Array(total * 3);
    var uv = new Float32Array(total * 2);   // 18단계: uv 병합(포장지 텍스처)
    var vo = 0;
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      var pa = p.geo.attributes.position.array;
      var na = p.geo.attributes.normal ? p.geo.attributes.normal.array : null;
      var ua = p.geo.attributes.uv ? p.geo.attributes.uv.array : null;
      var n = p.count;
      pos.set(pa, vo * 3);
      if (na) nor.set(na, vo * 3);
      if (ua) uv.set(ua, vo * 2);           // uv 가 없는 부품은 0 으로 남긴다
      var c = p.color;
      for (k = 0; k < n; k++) {
        col[(vo + k) * 3] = c.r;
        col[(vo + k) * 3 + 1] = c.g;
        col[(vo + k) * 3 + 2] = c.b;
      }
      vo += n;
      p.geo.dispose();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return g;
  }

  var _m = new THREE.Matrix4();
  var _q = new THREE.Quaternion();
  var _e = new THREE.Euler();

  // 위치/회전/스케일로 조각을 변환해 목록에 담는다.
  function addPart(list, geo, colorHex, px, py, pz, rx, ry, rz, sx, sy, sz) {
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(px || 0, py || 0, pz || 0), _q,
      new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
    g.applyMatrix4(_m);
    list.push({ geo: g, color: new THREE.Color(colorHex).convertSRGBToLinear() });
    return list;
  }

  global.PropTex = {
    makeGlowTexture: makeGlowTexture,
    makeStarGlowTexture: makeStarGlowTexture,
    makeFabricTexture: makeFabricTexture,
    makeWrapTexture: makeWrapTexture,
    makeGlitterNormal: makeGlitterNormal,
    mergeColoredParts: mergeColoredParts,
    addPart: addPart,
    mulberry32: mulberry32
  };
})(this);
