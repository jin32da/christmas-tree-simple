/* =========================================================================
 *  sweet_tex.js — 6단계 소품용 절차적 텍스처 (Canvas 2D)
 *   · 캔디케인: 튜브 u(길이) 방향으로 감기는 빨강·하양 대각선 나선 줄무늬
 *   · 캔디케인 광택용 러프니스 맵
 *   5단계의 진저브래드 쿠키(아이싱·범프·옆면 부스러기) 텍스처는 쿠키 제거와 함께 걷어냈다.
 *  외부 이미지 없이 file:// 에서 100% 동작한다.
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

  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function st(e0, e1, x) { var t = cl((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

  function canvasEl(size) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = size;
    return cv;
  }

  function toTex(cv, srgb, repeat) {
    var t = new THREE.CanvasTexture(cv);
    t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    else { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    t.needsUpdate = true;
    return t;
  }

  /* ---------------- 캔디케인 나선 줄무늬 ---------------- */

  function makeCandyCaneTexture(opt) {
    var o = Object.assign({ size: 512, stripes: 11, redShare: 0.40, hue: 0 }, opt || {});
    var S = o.size;
    var cv = canvasEl(S);
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(S, S);
    var d = img.data;
    var P = o.stripes, Q = 1.0;

    for (var y = 0; y < S; y++) {
      var v = (y + 0.5) / S;
      for (var x = 0; x < S; x++) {
        var u = (x + 0.5) / S;
        var t = u * P + v * Q;
        var f = t - Math.floor(t);
        // 부드러운 경계(안티에일리어싱)
        var e0 = st(0.0, 0.05, f) * (1 - st(o.redShare - 0.05, o.redShare + 0.05, f));
        var red = o.hue >= 1 ? [26, 92, 48] : [188, 24, 46];
        var white = [250, 246, 236];
        // 사탕 특유의 미세한 결 (u·v 모두 2π 정수배로 심리스 타일링)
        var shade = 0.94 + 0.06 * Math.sin(v * Math.PI * 20.0 + u * Math.PI * 8.0);
        var i4 = (y * S + x) * 4;
        d[i4] = (white[0] * (1 - e0) + red[0] * e0) * shade;
        d[i4 + 1] = (white[1] * (1 - e0) + red[1] * e0) * shade;
        d[i4 + 2] = (white[2] * (1 - e0) + red[2] * e0) * shade;
        d[i4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = toTex(cv, true, true);
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /* ---------------- 캔디케인 광택용 러프니스 ---------------- */

  function makeCandyRoughness() {
    var S = 128;
    var cv = canvasEl(S);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(0, 0, S, S);
    var rng = mulberry32(555);
    for (var i = 0; i < 900; i++) {
      ctx.globalAlpha = 0.05 + rng() * 0.10;
      ctx.fillStyle = rng() < 0.5 ? '#000000' : '#909090';
      ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 2, 1 + rng() * 2);
    }
    return toTex(cv, false, true);
  }

  global.SweetTex = {
    mulberry32: mulberry32,
    makeCandyCaneTexture: makeCandyCaneTexture,
    makeCandyRoughness: makeCandyRoughness
  };
})(this);
