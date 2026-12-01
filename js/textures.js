/* =========================================================================
 *  textures.js — 절차적 캔버스 텍스처 (나무껍질 / 원목 / 배경)
 *  외부 이미지 없이 file:// 에서 100% 동작하도록 전부 Canvas 2D 로 생성한다.
 * ========================================================================= */
(function (global) {
  'use strict';

  /* ---------------- 결정론적 난수 / 노이즈 ---------------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y, seed) {
    var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }
  function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
  function st(e0, e1, x) { var t = cl((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

  // 값 노이즈. px/py 를 주면 그 주기로 타일링된다(원통 UV 이음새 제거용).
  function vnoise(x, y, seed, px, py) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var u = smooth(x - xi), v = smooth(y - yi);
    var x0, x1, y0, y1;
    if (px) { x0 = ((xi % px) + px) % px; x1 = (((xi + 1) % px) + px) % px; }
    else { x0 = xi; x1 = xi + 1; }
    if (py) { y0 = ((yi % py) + py) % py; y1 = (((yi + 1) % py) + py) % py; }
    else { y0 = yi; y1 = yi + 1; }
    var a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
    var c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbm(x, y, seed, oct, px, py) {
    var sum = 0, amp = 1, norm = 0, fx = x, fy = y, sx = px, sy = py;
    for (var i = 0; i < oct; i++) {
      sum += amp * vnoise(fx, fy, seed + i * 97, sx, sy);
      norm += amp; amp *= 0.5;
      fx *= 2; fy *= 2; if (sx) sx *= 2; if (sy) sy *= 2;
    }
    return sum / norm;
  }

  function dataTexture(S, data, srgb) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(S, S);
    img.data.set(data);
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  /* ---------------- 전나무 껍질 (diffuse + normal + roughness) ----------------
   *  어린 전나무 특유의 회갈색 껍질: 세로로 곧은 섬유질, 좁은 세로 균열,
   *  넓은 명암, 드문 지의류 반점.
   * ------------------------------------------------------------------------ */

  function makeBarkTextures() {
    var S = 1024;
    var hgt = new Float32Array(S * S);
    var alb = new Uint8ClampedArray(S * S * 4);
    var rgh = new Uint8ClampedArray(S * S * 4);
    var x, y, i, j;

    for (y = 0; y < S; y++) {
      var v = y / S;
      for (x = 0; x < S; x++) {
        var u = x / S;

        var fiber = fbm(u * 34.0, v * 2.0, 11, 4, 34, 2);   // 잔 섬유 (U·V 정수 주기 타일링)
        var broad = fbm(u * 6.0, v * 1.0, 37, 3, 6, 1);     // 넓은 명암
        var plate = fbm(u * 12.0, v * 3.0, 53, 3, 12, 3);   // 껍질 판
        var crk = fbm(u * 4.0, v * 1.0, 71, 3, 4, 1);       // 세로 균열
        var crack = 1 - st(0.0, 0.042, Math.abs(crk - 0.5));

        var h = 0.40 * fiber + 0.32 * broad + 0.26 * plate + 0.04;
        h -= 0.34 * crack;
        h = cl(h, 0, 1);
        hgt[y * S + x] = h;

        // 회갈색 껍질
        var t = h;
        var r = 0.082 + 0.245 * t;
        var g = 0.072 + 0.216 * t;
        var b = 0.060 + 0.180 * t;

        // 좁은 지의류 반점 (아주 드물게)
        var li = fbm(u * 9.0, v * 5.0, 191, 3, 9, 5);
        if (li > 0.70) {
          var lt = st(0.70, 0.86, li) * 0.35;
          r = r * (1 - lt) + 0.255 * lt;
          g = g * (1 - lt) + 0.285 * lt;
          b = b * (1 - lt) + 0.225 * lt;
        }

        var shade = 1 - 0.52 * crack;
        i = (y * S + x) * 4;
        alb[i] = cl(r * shade, 0, 1) * 255;
        alb[i + 1] = cl(g * shade, 0, 1) * 255;
        alb[i + 2] = cl(b * shade, 0, 1) * 255;
        alb[i + 3] = 255;

        var ro = 0.76 + 0.16 * (1 - h) + 0.06 * crack;
        rgh[i] = rgh[i + 1] = rgh[i + 2] = cl(ro, 0, 1) * 255;
        rgh[i + 3] = 255;
      }
    }

    // 노멀맵 (소벨)
    var nrm = new Uint8ClampedArray(S * S * 4);
    var strength = 2.2;
    for (y = 0; y < S; y++) {
      for (x = 0; x < S; x++) {
        var xl = (x - 1 + S) % S, xr = (x + 1) % S;
        var yl = (y - 1 + S) % S, yr = (y + 1) % S;
        var hl = hgt[y * S + xl], hr = hgt[y * S + xr];
        var hu = hgt[yl * S + x], hd = hgt[yr * S + x];
        var nx = (hl - hr) * strength;
        var ny = (hd - hu) * strength;
        var nz = 1.0;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        j = (y * S + x) * 4;
        nrm[j] = (nx / len * 0.5 + 0.5) * 255;
        nrm[j + 1] = (ny / len * 0.5 + 0.5) * 255;
        nrm[j + 2] = (nz / len * 0.5 + 0.5) * 255;
        nrm[j + 3] = 255;
      }
    }

    return {
      map: dataTexture(S, alb, true),
      normalMap: dataTexture(S, nrm, false),
      roughnessMap: dataTexture(S, rgh, false)
    };
  }

  /* ---------------- 받침대 원목 ---------------- */

  function makeWoodTextures() {
    var S = 512;

    var topData = new Uint8ClampedArray(S * S * 4);
    var cx = S / 2, cy = S / 2;
    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var dx = (x - cx) / cx, dy = (y - cy) / cy;
        var r = Math.sqrt(dx * dx + dy * dy);
        var warp = fbm(x * 0.012, y * 0.012, 7, 4, 0, 0) * 5.0;
        var rings = Math.sin(r * 44.0 + warp) * 0.5 + 0.5;
        var ring = Math.pow(rings, 1.7);
        var grain = fbm(x * 0.35, y * 0.09, 21, 4, 0, 0);
        var t = cl(0.34 * ring + 0.34 * grain + (1 - r) * 0.08, 0, 1);
        var i = (y * S + x) * 4;
        topData[i] = (0.120 + t * 0.235) * 255;
        topData[i + 1] = (0.086 + t * 0.162) * 255;
        topData[i + 2] = (0.062 + t * 0.108) * 255;
        topData[i + 3] = 255;
      }
    }

    var sideData = new Uint8ClampedArray(S * S * 4);
    for (var y2 = 0; y2 < S; y2++) {
      for (var x2 = 0; x2 < S; x2++) {
        var g1 = fbm(x2 * 0.012, y2 * 0.08, 33, 4, 0, 0);
        var g2 = fbm(x2 * 0.06, y2 * 0.30, 91, 3, 0, 0);
        var t2 = cl(0.55 * g1 + 0.45 * g2, 0, 1);
        var k = (y2 * S + x2) * 4;
        sideData[k] = (0.110 + t2 * 0.210) * 255;
        sideData[k + 1] = (0.078 + t2 * 0.148) * 255;
        sideData[k + 2] = (0.056 + t2 * 0.098) * 255;
        sideData[k + 3] = 255;
      }
    }

    return {
      top: dataTexture(S, topData, true),
      side: dataTexture(S, sideData, true)
    };
  }

  /* ---------------- 배경 / 환경 ---------------- */

  function makeBackdropTexture() {
    var cv = document.createElement('canvas');
    cv.width = 8; cv.height = 512;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 512, 0, 0);
    g.addColorStop(0.00, '#020304');
    g.addColorStop(0.34, '#050809');
    g.addColorStop(0.52, '#0d1213');
    g.addColorStop(0.62, '#141b1c');
    g.addColorStop(0.74, '#0e1415');
    g.addColorStop(0.88, '#070a0b');
    g.addColorStop(1.00, '#030405');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 512);
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeDotTexture() {
    var S = 64;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }


  /* ---------------- 잎가지 카드(알파 컷아웃) ----------------
   *  전나무 잎가지 하나를 위에서 본 모습을 그린 알파 텍스처.
   *  3D 바늘 다발 사이를 메우는 "부피"용으로 쓴다.
   *  카드 로컬 좌표: x 0(밑동)~1(끝), y 0~1(폭).
   * -------------------------------------------------------- */

  function makeNeedleCardTexture() {
    var S = 512;
    var cv = document.createElement('canvas');
    cv.width = cv.height = S;
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, S, S);

    var rng = mulberry32(77123);
    ctx.lineCap = 'round';

    function leafColorAt(t, shade) {
      // t: 0 밑동 ~ 1 끝, shade: 깊이 층 명도 배율
      var sc = shade === undefined ? 1 : shade;
      var r = Math.round((18 + 34 * t) * sc);
      var g = Math.round((42 + 62 * t) * sc);
      var b = Math.round((22 + 36 * t) * sc);
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    // 뒤쪽 층(어두운 바늘) → 앞쪽 층(밝은 바늘) 순으로 그려 깊이를 만든다
    var layers = [
      { n: 62, ang: 0.95, len: [0.20, 0.32], w: 2.6, shade: 0.70, y0: 0.0 },
      { n: 74, ang: 0.82, len: [0.22, 0.36], w: 2.3, shade: 0.88, y0: 0.0 },
      { n: 58, ang: 0.58, len: [0.18, 0.30], w: 1.9, shade: 1.0, y0: 0.0 }
    ];

    for (var L = 0; L < layers.length; L++) {
      var lay = layers[L];
      for (var i = 0; i < lay.n; i++) {
        var t = 0.02 + 0.96 * (i / (lay.n - 1)) + (rng() - 0.5) * 0.03;
        var side = (i % 2 === 0) ? 1 : -1;
        var a = side * (0.30 + rng() * lay.ang);
        var len = (lay.len[0] + rng() * (lay.len[1] - lay.len[0])) * (1 - 0.18 * t);
        var x0 = t * S;
        var y0 = S * 0.5;
        var x1 = x0 + Math.cos(a) * len * S;
        var y1 = y0 + Math.sin(a) * len * S;
        // 끝으로 갈수록 살짝 처지는 곡선
        var mx = (x0 + x1) * 0.5;
        var my = (y0 + y1) * 0.5 + len * S * 0.05;
        var col = leafColorAt(t * 0.85 + 0.15, lay.shade);
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = col;
        ctx.lineWidth = lay.w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(mx, my, x1, y1);
        ctx.stroke();
      }
    }

    // 줄기
    ctx.globalAlpha = 1;
    var g = ctx.createLinearGradient(0, 0, S, 0);
    g.addColorStop(0, '#3a2f24');
    g.addColorStop(1, '#4a3a28');
    ctx.strokeStyle = g;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, S * 0.5);
    ctx.lineTo(S, S * 0.5);
    ctx.stroke();

    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }

  global.ProcTex = {
    mulberry32: mulberry32,
    makeBarkTextures: makeBarkTextures,
    makeWoodTextures: makeWoodTextures,
    makeBackdropTexture: makeBackdropTexture,
    makeDotTexture: makeDotTexture,
    makeNeedleCardTexture: makeNeedleCardTexture
  };
})(this);
