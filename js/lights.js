/* =========================================================================
 *  lights.js — 전구 줄(Fairy Lights)
 *   · spiralAnchors 를 따라 나무를 감아 올라가는 암녹색 전선(TubeGeometry)
 *   · 수백 개 전구(InstancedMesh, 자체 발광) + additive 글로우(Points)
 *   · 침엽에 빛을 번지게 하는 다수 PointLight
 *   · 색상 모드 4종(웜화이트 / 아이스 / 레드·골드 / 멀티컬러) · 점등 패턴 4종(상시/반짝임/파도/끄기)
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  var PALETTE_WARM = [0xffd9a0, 0xffc473, 0xffb75e, 0xffe0b4];
  // 겨울 눈빛에 어울리는 쿨화이트 · 아이스블루 (차가운 흰색이 주, 얼음빛 파랑이 포인트)
  var PALETTE_ICE = [0xdff2ff, 0xbfe0ff, 0xeafcff, 0x9fd6ff];
  // 클래식 홀리데이 루비 레드 + 웜골드
  var PALETTE_REDGOLD = [0xff3a30, 0xffb340, 0xf23a26, 0xffe6b8];
  var PALETTE_MULTI = [0xff4433, 0xffb52e, 0x3f8bff, 0x35e07a, 0xffe3b4];

  // 모드별 배색 규칙 — warm 은 기존과 완전히 동일한 인덱스 순환을 유지한다.
  var MODE_SPECS = {
    warm:    { palette: PALETTE_WARM,    weights: null,                                   rule: 'cycle' },
    ice:     { palette: PALETTE_ICE,     weights: [0.34, 0.26, 0.24, 0.16],               rule: 'weighted' },
    redgold: { palette: PALETTE_REDGOLD, weights: [0.32, 0.26, 0.22, 0.20],               rule: 'weighted' },
    multi:   { palette: PALETTE_MULTI,   weights: null,                                   rule: 'multi' }
  };
  var COLOR_MODES = ['warm', 'ice', 'redgold', 'multi'];

  function buildFairyLights(anchors, opt) {
    var o = Object.assign({
      bulbs: 330,
      wireRadius: 0.0042,
      pointLightCount: 18,
      seed: 20261225
    }, opt || {});

    var rng = global.PropTex.mulberry32(o.seed);
    var spiral = anchors.spiralAnchors;
    var group = new THREE.Group();
    group.name = 'fairy-lights';

    /* ---------- 전선 경로 ---------- */
    var pts = [];
    for (var i = 0; i < spiral.length; i++) {
      var sp = spiral[i].position;
      pts.push(new THREE.Vector3(sp.x, sp.y, sp.z));
    }
    var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);

    var wireMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x1d2f20).convertSRGBToLinear(),
      roughness: 0.66,
      metalness: 0.30,
      envMapIntensity: 0.35
    });
    var wireGeo = new THREE.TubeGeometry(curve, 1200, o.wireRadius, 5, false);
    var wire = new THREE.Mesh(wireGeo, wireMat);
    wire.name = 'fairy-wire';
    wire.castShadow = false;
    group.add(wire);

    // 바닥으로 내려가는 인입선
    var p0 = pts[0];
    var leadPts = [
      p0.clone(),
      new THREE.Vector3(p0.x * 1.02, p0.y * 0.55, p0.z * 1.02),
      new THREE.Vector3(p0.x * 1.12, 0.10, p0.z * 1.12),
      new THREE.Vector3(p0.x * 1.30, 0.012, p0.z * 1.30),
      new THREE.Vector3(p0.x * 1.62, 0.008, p0.z * 1.62)
    ];
    var leadCurve = new THREE.CatmullRomCurve3(leadPts, false, 'catmullrom', 0.4);
    var lead = new THREE.Mesh(new THREE.TubeGeometry(leadCurve, 90, o.wireRadius * 0.9, 5, false), wireMat);
    lead.name = 'fairy-lead-wire';
    group.add(lead);

    /* ---------- 전구 배치 ---------- */
    var N = o.bulbs;
    var bulbPos = new Array(N);
    var bulbS = new Float32Array(N);
    var bulbYaw = new Float32Array(N);
    var phaseA = new Float32Array(N);
    var phaseB = new Float32Array(N);
    var speedA = new Float32Array(N);

    for (i = 0; i < N; i++) {
      var s = (i + 0.5) / N;
      var p = curve.getPointAt(s);
      var out = new THREE.Vector3(p.x, 0, p.z);
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
      out.normalize();

      bulbPos[i] = p.clone().addScaledVector(out, 0.008).add(new THREE.Vector3(0, -0.013, 0));
      bulbS[i] = s;
      bulbYaw[i] = Math.atan2(out.z, out.x);
      phaseA[i] = rng();
      phaseB[i] = rng();
      speedA[i] = 0.55 + rng() * 0.9;
    }

    /* ---------- 전구 메시 (자체 발광) ---------- */
    var bulbGeo = new THREE.SphereGeometry(1, 10, 8);
    bulbGeo.scale(0.0165, 0.0215, 0.0165);       // 작은 물방울 모양
    var bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    var bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, N);
    bulbs.name = 'fairy-bulbs';
    bulbs.frustumCulled = false;
    var mm = new THREE.Matrix4();
    var qq = new THREE.Quaternion();
    var eu = new THREE.Euler();
    var one = new THREE.Vector3(1, 1, 1);
    for (i = 0; i < N; i++) {
      eu.set(0, bulbYaw[i], 0);
      qq.setFromEuler(eu);
      mm.compose(bulbPos[i], qq, one);
      bulbs.setMatrixAt(i, mm);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    group.add(bulbs);

    /* ---------- 소켓(전선에 붙는 작은 캡) ---------- */
    var sockGeo = new THREE.CylinderGeometry(0.0095, 0.0075, 0.016, 6, 1, false);
    var sockMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x23331f).convertSRGBToLinear(), roughness: 0.6, metalness: 0.2
    });
    var sockets = new THREE.InstancedMesh(sockGeo, sockMat, N);
    sockets.name = 'fairy-sockets';
    sockets.frustumCulled = false;
    for (i = 0; i < N; i++) {
      var pos = bulbPos[i];
      eu.set(0, bulbYaw[i], 0);
      qq.setFromEuler(eu);
      mm.compose(new THREE.Vector3(pos.x, pos.y + 0.02, pos.z), qq, one);
      sockets.setMatrixAt(i, mm);
    }
    sockets.instanceMatrix.needsUpdate = true;
    group.add(sockets);

    /* ---------- 글로우 (additive Points 2겹: 코어 + 헤일로 · 텍스처 1회 공유) ---------- */
    var sharedGlowTex = global.PropTex.makeGlowTexture();
    function makeGlowLayer(size, gain, opacity) {
      var posArr = new Float32Array(N * 3);
      var colArr = new Float32Array(N * 3);
      for (var g = 0; g < N; g++) {
        posArr[g * 3] = bulbPos[g].x;
        posArr[g * 3 + 1] = bulbPos[g].y - 0.004;
        posArr[g * 3 + 2] = bulbPos[g].z;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      var mat = new THREE.PointsMaterial({
        size: size,
        map: sharedGlowTex,
        vertexColors: true,
        transparent: true,
        opacity: opacity,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
        fog: false
      });
      var pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 6;
      group.add(pts);
      return { points: pts, geo: geo, mat: mat, gain: gain, baseOpacity: opacity };
    }

    var glowLayers = [
      makeGlowLayer(0.60, 0.62, 0.90),   // 넓게 번지는 헤일로
      makeGlowLayer(0.135, 2.00, 1.0)    // 전구 심지의 밝은 코어
    ];
    var glow = glowLayers[1].points;
    /* ---------- 침엽을 비추는 포인트 라이트 ---------- */
    var L = Math.min(o.pointLightCount, N);
    var lightIdx = [];
    for (var j = 0; j < L; j++) lightIdx.push(Math.min(N - 1, Math.floor((j + 0.5) * N / L)));
    var points = [];
    var lights = [];
    for (j = 0; j < L; j++) {
      var bi = lightIdx[j];
      var bp = bulbPos[bi];
      var outv = new THREE.Vector3(bp.x, 0, bp.z).normalize();
      var pl = new THREE.PointLight(0xffd9a4, 0.0, 2.4, 2.0);
      pl.position.set(bp.x + outv.x * 0.05, bp.y, bp.z + outv.z * 0.05);
      pl.castShadow = false;
      group.add(pl);
      points.push(pl);
      lights.push(bi);
    }

    /* ---------- 색 / 패턴 상태 ---------- */
    var colorMode = 'warm';
    var pattern = 'steady';
    var baseColors = new Array(N);
    var cur = new THREE.Color();
    var tmpC = new THREE.Color();
    var tNow = 0;

    function paletteOf(mode) {
      var spec = MODE_SPECS[mode];
      return spec ? spec.palette : PALETTE_WARM;
    }

    function pickWeighted(pal, weights, r) {
      var acc = 0;
      for (var wi = 0; wi < pal.length; wi++) {
        acc += weights[wi];
        if (r <= acc) return pal[wi];
      }
      return pal[pal.length - 1];
    }

    function assignColors(mode) {
      var spec = MODE_SPECS[mode];
      if (!spec) return false;
      colorMode = mode;
      var pal = spec.palette;
      var idx, h;

      if (spec.rule === 'multi') {
        // 멀티컬러: 기존 규칙 그대로
        for (idx = 0; idx < N; idx++) {
          h = pal[(idx * 3 + 1) % pal.length];
          if (phaseB[idx] > 0.80) h = pal[(idx * 3 + 3) % pal.length];
          baseColors[idx] = new THREE.Color(h);
        }
        return true;
      }

      if (spec.rule === 'cycle') {
        // 웜화이트: 기존 규칙 그대로 (i % 4 순환)
        for (idx = 0; idx < N; idx++) baseColors[idx] = new THREE.Color(pal[idx % pal.length]);
        return true;
      }

      // 아이스 · 레드·골드: 색마다 무게를 두고, 결정적 난수로 흩뿌려 같은 색이
      // 일정 간격으로 규칙 반복되는 느낌을 없앤다(모드 전환마다 같은 배색이 재현된다).
      var pick = global.PropTex.mulberry32(o.seed + 911);
      for (idx = 0; idx < N; idx++) {
        h = pickWeighted(pal, spec.weights, pick());
        baseColors[idx] = new THREE.Color(h);
      }
      return true;
    }

    function factorAt(idx, t) {
      var s = bulbS[idx];
      if (pattern === 'off') return 0;
      if (pattern === 'steady') {
        return 0.86 + 0.14 * Math.sin(t * 1.05 + phaseA[idx] * TAU);
      }
      if (pattern === 'twinkle') {
        var osc = 0.5 + 0.5 * Math.sin(t * (1.5 + 2.7 * speedA[idx]) + phaseA[idx] * TAU);
        var spark = osc * osc * osc * osc;
        var slow = 0.5 + 0.5 * Math.sin(t * 0.7 + phaseB[idx] * TAU);
        return 0.14 + 0.86 * spark + 0.10 * slow;
      }
      // wave
      var w = 0.5 + 0.5 * Math.sin(s * 13.5 - t * 2.3 + 0.7);
      var w2 = Math.pow(w, 1.9);
      return 0.13 + 0.87 * w2;
    }

    function apply(t) {
      tNow = t;
      var i2, L2;
      for (i2 = 0; i2 < N; i2++) {
        var f = factorAt(i2, t);
        var b = baseColors[i2];

        // 전구 자체
        if (pattern === 'off') {
          tmpC.setRGB(b.r * 0.045 + 0.012, b.g * 0.045 + 0.012, b.b * 0.05 + 0.014);
        } else {
          tmpC.copy(b).multiplyScalar(0.18 + 0.92 * f);
        }
        bulbs.setColorAt(i2, tmpC);

        // 글로우(코어/헤일로)
        for (L2 = 0; L2 < glowLayers.length; L2++) {
          var arr = glowLayers[L2].geo.attributes.color.array;
          var g2 = pattern === 'off' ? 0 : f * glowLayers[L2].gain;
          arr[i2 * 3] = b.r * g2;
          arr[i2 * 3 + 1] = b.g * g2;
          arr[i2 * 3 + 2] = b.b * g2;
        }
      }
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      for (L2 = 0; L2 < glowLayers.length; L2++) {
        glowLayers[L2].geo.attributes.color.needsUpdate = true;
        glowLayers[L2].mat.opacity = pattern === 'off' ? 0 : glowLayers[L2].baseOpacity;
      }

      for (var k = 0; k < lights.length; k++) {
        var idx = lights[k];
        var li = points[k];
        var fc = factorAt(idx, t);
        var bc = baseColors[idx];
        li.color.copy(bc);
        li.intensity = pattern === 'off' ? 0 : (1.9 + 3.3 * fc);
      }
    }

    assignColors('warm');
    apply(0);

    /* ---------- API ---------- */
    function setColorMode(mode) {
      if (COLOR_MODES.indexOf(mode) < 0) return false;
      if (!assignColors(mode)) return false;
      apply(tNow);
      return true;
    }
    function colorModeIndex() { return COLOR_MODES.indexOf(colorMode); }
    function setPattern(p) {
      if (['steady', 'twinkle', 'wave', 'off'].indexOf(p) < 0) return false;
      pattern = p;
      apply(tNow);
      return true;
    }
    function update(t) { apply(t); }

    function getState() {
      var i3, sum = 0, sum2 = 0, colSum = [0, 0, 0];
      for (i3 = 0; i3 < N; i3++) {
        var f = factorAt(i3, tNow);
        sum += f; sum2 += f * f;
        colSum[0] += baseColors[i3].r;
        colSum[1] += baseColors[i3].g;
        colSum[2] += baseColors[i3].b;
      }
      var lightIntensity = 0;
      for (var k = 0; k < points.length; k++) lightIntensity += points[k].intensity;
      return {
        colorMode: colorMode,
        colorModeIndex: colorModeIndex(),
        palette: paletteOf(colorMode).map(function (h) { return '#' + new THREE.Color(h).getHexString(); }),
        pointLightColors: points.map(function (pl) { return '#' + pl.color.getHexString(); }),
        sampleColors: (function () {
          var out = [];
          var lim = Math.min(12, N);
          for (var s = 0; s < lim; s++) out.push('#' + baseColors[s].getHexString());
          return out;
        })(),
        pattern: pattern,
        bulbs: N,
        pointLights: points.length,
        glowPoints: N,
        meanFactor: N ? sum / N : 0,
        varFactor: N ? Math.max(0, sum2 / N - (sum / N) * (sum / N)) : 0,
        pointLightIntensity: lightIntensity,
        meanColor: N ? [colSum[0] / N, colSum[1] / N, colSum[2] / N] : [0, 0, 0],
        uniqueBulbColors: (function () {
          var m = {};
          for (var u = 0; u < N; u++) {
            m[baseColors[u].getHexString()] = 1;
          }
          return Object.keys(m).length;
        })()
      };
    }

    return {
      group: group,
      wire: wire,
      bulbs: bulbs,
      glow: glow,
      pointLights: points,
      curve: curve,
      setColorMode: setColorMode,
      setPattern: setPattern,
      update: update,
      getState: getState,
      stats: { bulbs: N, pointLights: points.length, wireSegments: 1200, sockets: N, spiralAnchors: spiral.length }
    };
  }

  global.FairyLights = {
    buildFairyLights: buildFairyLights,
    COLOR_MODES: COLOR_MODES,
    MODE_SPECS: MODE_SPECS,
    PALETTE_WARM: PALETTE_WARM,
    PALETTE_ICE: PALETTE_ICE,
    PALETTE_REDGOLD: PALETTE_REDGOLD,
    PALETTE_MULTI: PALETTE_MULTI
  };
})(this);
