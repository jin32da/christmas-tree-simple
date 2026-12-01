/* =========================================================================
 *  tree.js — 절차적 전나무(Fir) 생성기
 *   · 줄기: 곡선을 따라 반경이 줄어드는 튜브 + 절차적 껍질 텍스처
 *   · 가지: 15단 비대칭 윤생지(whorl), 처졌다 끝이 들리는 곡선, 잔가지
 *   · 침엽: 전나무 특유의 납작한 잎가지(frond)를 수만 개 InstancedMesh 로 배치
 *   · 앵커: 2단계 장식 모듈용 좌표(topper / branchTips / ornament / spiral)
 *  buildFirTree() 는 장식 요소를 전혀 만들지 않는다.
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var UP = new THREE.Vector3(0, 1, 0);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function v3(x, y, z) { return new THREE.Vector3(x, y, z); }

  /* ---------------- 곡선을 따라 반경이 변하는 튜브 ---------------- */

  function taperedTube(curve, radiusFn, tubularSegments, radialSegments, uvScale) {
    var frames = curve.computeFrenetFrames(tubularSegments, false);
    var lengths = curve.getLengths(tubularSegments);
    var positions = [], normals = [], uvs = [], indices = [];
    var i, j, P = new THREE.Vector3();

    uvScale = uvScale || 0.3;

    for (i = 0; i <= tubularSegments; i++) {
      var t = i / tubularSegments;
      curve.getPointAt(t, P);
      var N = frames.normals[i], B = frames.binormals[i];
      var r = Math.max(radiusFn(t), 0.0005);
      var vLen = lengths[i] / uvScale;
      var uRep = TAU * r / uvScale;
      for (j = 0; j <= radialSegments; j++) {
        var ang = j / radialSegments * TAU;
        var sx = Math.sin(ang), cx = -Math.cos(ang);
        var nx = cx * N.x + sx * B.x;
        var ny = cx * N.y + sx * B.y;
        var nz = cx * N.z + sx * B.z;
        positions.push(P.x + r * nx, P.y + r * ny, P.z + r * nz);
        normals.push(nx, ny, nz);
        uvs.push(uRep * (j / radialSegments), vLen);
      }
    }

    var stride = radialSegments + 1;
    for (i = 0; i < tubularSegments; i++) {
      for (j = 0; j < radialSegments; j++) {
        var a = i * stride + j, b = (i + 1) * stride + j;
        var c = (i + 1) * stride + j + 1, d = i * stride + j + 1;
        indices.push(a, b, d, b, c, d);
      }
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    return g;
  }

  function mergeGeometries(list) {
    var vCount = 0, iCount = 0, k;
    for (k = 0; k < list.length; k++) {
      vCount += list[k].attributes.position.count;
      iCount += list[k].index ? list[k].index.count : list[k].attributes.position.count;
    }
    var pos = new Float32Array(vCount * 3);
    var nor = new Float32Array(vCount * 3);
    var uv = new Float32Array(vCount * 2);
    var idx = new Uint32Array(iCount);
    var vo = 0, io = 0;
    for (k = 0; k < list.length; k++) {
      var g = list[k];
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      uv.set(g.attributes.uv.array, vo * 2);
      var gl = g.index ? g.index.array : null;
      var n = g.attributes.position.count;
      if (gl) {
        for (var q = 0; q < gl.length; q++) idx[io + q] = gl[q] + vo;
        io += gl.length;
      } else {
        for (var w = 0; w < n; w++) idx[io + w] = w + vo;
        io += n;
      }
      vo += n;
      g.dispose();
    }
    var m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.setIndex(new THREE.BufferAttribute(idx, 1));
    m.computeBoundingSphere();
    return m;
  }

  /* ---------------- 잎가지(frond) 지오메트리 ----------------
   *  로컬 +X 로 뻗는 길이 1 의 전나무 잎가지.
   *  납작하게 깔린 바늘 2열 + 위·아래로 뻗은 바늘 + 짧은 중앙 바늘로
   *  잎가지 하나가 작은 깃털처럼 보이도록 만든다. (바늘당 삼각형 1개)
   * ------------------------------------------------------------ */

  function makeNeedleFrondGeometry(seed) {
    var rng = (global.ProcTex && global.ProcTex.mulberry32) ? global.ProcTex.mulberry32(seed) : Math.random;
    var pos = [], nrm = [], col = [], idx = [];
    var i, s;

    function addTri(a, b, c, n, ca, cb, cc) {
      var i0 = pos.length / 3;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (var k = 0; k < 3; k++) nrm.push(n.x, n.y, n.z);
      col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
      idx.push(i0, i0 + 1, i0 + 2);
    }

    // --- 줄기: 직교하는 얇은 쿼드 2장 ---
    var stemHalf = 0.006;
    var stemPlanes = [v3(0, 0, 1), v3(0, 1, 0)];
    for (s = 0; s < 2; s++) {
      var sideV = stemPlanes[s];
      var nv = v3(1, 0, 0).cross(sideV).normalize();
      var quad = [
        v3(0, sideV.y * stemHalf, sideV.z * stemHalf), v3(1, sideV.y * stemHalf, sideV.z * stemHalf),
        v3(1, -sideV.y * stemHalf, -sideV.z * stemHalf), v3(0, -sideV.y * stemHalf, -sideV.z * stemHalf)
      ];
      var b0 = pos.length / 3;
      for (var q = 0; q < 4; q++) {
        pos.push(quad[q].x, quad[q].y, quad[q].z);
        nrm.push(nv.x, nv.y, nv.z);
        col.push(0.42, 0.42, 0.40);
      }
      idx.push(b0, b0 + 1, b0 + 3, b0 + 1, b0 + 2, b0 + 3);
    }

    var baseP = new THREE.Vector3(), dir = new THREE.Vector3();
    var nrmV = new THREE.Vector3(), sideDir = new THREE.Vector3();
    var C_BASE = [0.76, 0.83, 0.76];
    var C_TIP = [1.06, 1.03, 0.98];

    function needle(x, dirLocal, w, len, rollTilt) {
      baseP.set(x, (rng() - 0.5) * 0.004, (rng() - 0.5) * 0.004);
      dir.copy(dirLocal).normalize();
      // 바늘 법선은 잎가지의 윗면 법선(+Y) 쪽으로 크게 기울여
      // 잎가지 전체가 하나의 잎처럼 부드럽게 명암을 받도록 한다(스페클 방지).
      nrmV.set(0, 1, 0).applyAxisAngle(dir, rollTilt).multiplyScalar(0.28)
        .add(new THREE.Vector3(0, 1, 0).multiplyScalar(0.72)).normalize();
      sideDir.crossVectors(nrmV, dir).normalize().multiplyScalar(w * 0.5);
      var b0v = baseP.clone().add(sideDir);
      var b1v = baseP.clone().sub(sideDir);
      var tip = baseP.clone().addScaledVector(dir, len);
      addTri(b0v, b1v, tip, nrmV, C_BASE, C_BASE, C_TIP);
    }

    // --- 납작한 2열 바늘 + 위/아래 바늘 ---
    var stations = 30;
    for (i = 0; i < stations; i++) {
      var t = 0.02 + 0.98 * (i / (stations - 1));
      var taper = 1.0 - 0.25 * t;
      for (s = -1; s <= 1; s += 2) {
        var ang = s * (0.98 + rng() * 0.38);
        var dirL = v3(Math.cos(ang), -0.06 - rng() * 0.16, Math.sin(ang));
        needle(t, dirL, 0.0050 * taper, (0.135 + rng() * 0.040) * taper, (rng() - 0.5) * 0.75);
      }
      // 위·아래로 뻗는 짧은 바늘 (잎가지에 부피를 준다)
      if (i % 2 === 0) {
        var sgn = (i % 4 === 0) ? 1 : -1;
        needle(t, v3(0.42, sgn * 0.86, (rng() - 0.5) * 0.5), 0.0046 * taper,
          (0.115 + rng() * 0.035) * taper, (rng() - 0.5) * 0.6);
      }
    }

    // --- 끝동: 앞으로 모이는 바늘 다발 ---
    for (i = 0; i < 4; i++) {
      var a2 = i * 1.5708 + 0.3;
      needle(0.97, v3(0.72, Math.cos(a2) * 0.5, Math.sin(a2) * 0.5), 0.0042, 0.125 + rng() * 0.035, (rng() - 0.5) * 0.5);
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.userData.needleCount = (idx.length / 3) - 4;
    return g;
  }

  /* ---------------- 전나무 본체 ---------------- */

  function buildFirTree(opt) {
    var o = Object.assign({
      height: 6.0,
      seed: 20261121,
      whorls: 17,
      crownRadius: 1.62,
      trunkBase: 0.105,
      frondScale: 1.0,
      frondSpacing: 0.065,
      twigDensity: 1.15
    }, opt || {});

    var rng = (global.ProcTex && global.ProcTex.mulberry32) ? global.ProcTex.mulberry32(o.seed) : Math.random;
    var H = o.height;
    var Rmax = o.crownRadius;

    var group = new THREE.Group();
    group.name = 'FirTree';

    var trunkGeos = [];
    var branchGeos = [];
    var fronds = [];
    var cards = [];
    var anchors = {
      topperAnchor: null,
      branchTips: [],
      ornamentAnchors: [],
      spiralAnchors: []
    };
    var stats = { branches: 0, twigs: 0, sprigs: 0, needles: 0, trunkSegments: 34 };

    // --- 수관 외곽 반경(높이 비율 t 기준) ---
    function crownRadius(t) {
      t = clamp(t, 0, 1);
      var base = Math.pow(1 - t, 0.70);
      var shoulder = 0.87 + 0.13 * sstep(0, 0.16, t);
      var ripple = 1 + 0.026 * Math.sin(t * 7.3 + 1.1);
      return Rmax * base * shoulder * ripple + 0.012;
    }

    // --- 줄기 곡선: 미세한 자연 곡률 ---
    var trunkPts = [];
    for (var tp = 0; tp <= 7; tp++) {
      var tt = tp / 7;
      trunkPts.push(v3(
        0.028 * Math.sin(tt * 2.45 + 0.55) * tt + 0.007 * Math.sin(tt * 6.1),
        tt * H * 0.995,
        0.022 * Math.sin(tt * 3.15 + 2.05) * tt + 0.006 * Math.cos(tt * 5.3)
      ));
    }
    var trunkCurve = new THREE.CatmullRomCurve3(trunkPts, false, 'catmullrom', 0.42);
    var trunkRadius = function (t) {
      return o.trunkBase * Math.pow(1 - t, 0.60) + 0.0042;
    };
    trunkGeos.push(taperedTube(trunkCurve, trunkRadius, 36, 14, 0.55));

    function trunkAt(t) {
      var p = trunkCurve.getPointAt(clamp(t, 0, 1));
      return { p: p, r: trunkRadius(clamp(t, 0, 1)) };
    }

    /* ---------- 침엽 배색 ---------- */
    var COL_DEEP = new THREE.Color(0x142918);
    var COL_IN = new THREE.Color(0x1d3b22);
    var COL_OUT = new THREE.Color(0x2a522e);
    var COL_FRESH = new THREE.Color(0x366638);

    function leafColor(innerT, rnd) {
      var c = COL_DEEP.clone();
      c.lerp(COL_IN, sstep(0.02, 0.42, innerT));
      c.lerp(COL_OUT, sstep(0.42, 0.85, innerT));
      c.lerp(COL_FRESH, sstep(0.60, 1.0, innerT) * 0.55);
      c.multiplyScalar(0.86 + rnd * 0.24);
      c.convertSRGBToLinear();
      // 조명 아래에서 팔레트가 그대로 읽히도록 렌더 게인
      c.multiplyScalar(1.45);
      return c;
    }

    /* ---------- 잎가지 1개 추가 ---------- */
    var tmpZ = new THREE.Vector3(), tmpY = new THREE.Vector3(), tmpM = new THREE.Matrix4();
    var tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

    function addFrond(p, dirVec, scale, innerT) {
      var d = dirVec.clone().normalize();
      d.x += (rng() - 0.5) * 0.24;
      d.y += (rng() - 0.5) * 0.30;
      d.z += (rng() - 0.5) * 0.24;
      d.normalize();

      tmpZ.crossVectors(d, UP);
      if (tmpZ.lengthSq() < 1e-6) tmpZ.set(0, 0, 1);
      tmpZ.normalize();
      tmpY.crossVectors(tmpZ, d).normalize();

      var roll = (rng() - 0.5) * 1.5;
      tmpY.applyAxisAngle(d, roll);
      tmpZ.applyAxisAngle(d, roll);

      tmpM.makeBasis(d, tmpY, tmpZ);
      tmpQ.setFromRotationMatrix(tmpM);

      tmpP.copy(p);
      var s = scale * (0.84 + rng() * 0.32);
      tmpS.set(s * (0.94 + rng() * 0.14), s, s * (0.94 + rng() * 0.14));

      var m = new THREE.Matrix4().compose(tmpP, tmpQ, tmpS);
      fronds.push({ m: m, c: leafColor(innerT, rng()) });
    }

    /* ---------- 알파 카드(잎가지 스프레이) 1장 ----------
     *  3D 바늘 다발 사이를 메워 수관에 부피를 준다. 색은 텍스처가 이미 갖고 있으므로
     *  인스턴스 색은 밝기 배율로만 쓴다(안쪽은 어둡게).
     * -------------------------------------------------- */
    var cardUp = new THREE.Vector3(), cardSide = new THREE.Vector3(), cardQ = new THREE.Quaternion();
    var cardM = new THREE.Matrix4(), cardS = new THREE.Vector3();

    function addCard(p, dirVec, len, wid, innerT) {
      var d = dirVec.clone().normalize();
      d.x += (rng() - 0.5) * 0.22;
      d.y += (rng() - 0.5) * 0.42;
      d.z += (rng() - 0.5) * 0.22;
      d.normalize();

      cardSide.crossVectors(d, UP);
      if (cardSide.lengthSq() < 1e-6) cardSide.set(0, 0, 1);
      cardSide.normalize();
      cardUp.crossVectors(cardSide, d).normalize();

      var roll = (rng() - 0.5) * 2.2;
      cardUp.applyAxisAngle(d, roll);
      cardSide.applyAxisAngle(d, roll);

      var basis = new THREE.Matrix4().makeBasis(d, cardUp, cardSide);
      cardQ.setFromRotationMatrix(basis);
      cardS.set(len * (0.85 + rng() * 0.35), 1, wid * (0.85 + rng() * 0.3));
      cardM = new THREE.Matrix4().compose(p, cardQ, cardS);

      var k = (0.34 + 0.52 * clamp(innerT, 0, 1) + (rng() - 0.5) * 0.10) * 1.15;
      cards.push({ m: cardM.clone(), c: new THREE.Color(k, k, k) });
    }

    /* ---------- 곡선 위에 잎가지 배치 ---------- */
    function frondsOnCurve(curve, t0, t1, spacing, scale, innerT0, innerT1) {
      var L = curve.getLength() * (t1 - t0);
      var n = Math.max(2, Math.round(L / spacing));
      for (var i = 0; i < n; i++) {
        var f = n === 1 ? 0.5 : i / (n - 1);
        var t = clamp(lerp(t0, t1, f) + (rng() - 0.5) * (0.4 / n), 0, 1);
        var p = curve.getPointAt(t);
        var d = curve.getTangentAt(t).normalize();
        var innerT = lerp(innerT0, innerT1, f) + (rng() - 0.5) * 0.12;
        addFrond(p, d, scale, clamp(innerT, 0, 1));
      }
    }

    /* ---------- 주 가지 ---------- */

    function branchTipRecord(level, curve, length, yaw) {
      var p = curve.getPointAt(1);
      var d = curve.getTangentAt(1).normalize();
      anchors.branchTips.push({
        level: level,
        position: { x: p.x, y: p.y, z: p.z },
        direction: { x: d.x, y: d.y, z: d.z },
        length: length,
        yaw: yaw
      });
    }

    function ornamentRecord(level, idx, curve, t) {
      var p = curve.getPointAt(t);
      var d = curve.getTangentAt(t).normalize();
      var pos = v3(p.x, p.y - 0.075, p.z);
      anchors.ornamentAnchors.push({
        level: level, branch: idx, t: t, type: 'hang',
        position: { x: pos.x, y: pos.y, z: pos.z },
        normal: { x: 0, y: -1, z: 0 },
        outward: { x: d.x, y: 0, z: d.z }
      });
    }

    function makeBranch(yaw, tH, length, level, sk, idx) {
      var base = trunkAt(tH);
      var origin = base.p.clone();
      var startR = base.r;

      var elev = lerp(0.10, 0.22, sk) * (0.75 + 0.5 * rng());
      var droop = lerp(0.22, 0.05, sk) * (0.7 + 0.6 * rng());
      var lift = lerp(0.058, 0.03, sk) * (0.7 + 0.6 * rng());
      var sweep = (rng() - 0.5) * 0.17;
      var wobble = (rng() - 0.5) * 0.10;

      var dx = Math.cos(yaw), dz = Math.sin(yaw);
      var px = -dz, pz = dx;

      origin.x += dx * startR * 0.85;
      origin.z += dz * startR * 0.85;

      var pts = [], N = 7;
      for (var i = 0; i <= N; i++) {
        var t = i / N;
        var r = length * t;
        var y = origin.y
          + length * elev * t
          - length * droop * Math.pow(t, 1.75)
          + length * lift * sstep(0.70, 1.0, t);
        var sOff = length * sweep * Math.sin(Math.PI * t * 0.92) * 0.5
          + length * wobble * Math.sin(t * 3.6 + yaw * 1.7) * t * 0.5;
        pts.push(v3(origin.x + dx * r + px * sOff, y, origin.z + dz * r + pz * sOff));
      }
      var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.38);

      var r0 = lerp(0.0105, 0.0055, sk) * (0.80 + 0.42 * rng()) * Math.pow(length / 1.2, 0.6);
      var rFn = function (t) { return r0 * (1 - 0.90 * Math.pow(t, 0.8)) + 0.0012; };
      branchGeos.push(taperedTube(curve, rFn, 14, 6, 0.22));

      stats.branches++;
      branchTipRecord(level, curve, length, yaw);

      if (length > 0.60) {
        ornamentRecord(level, idx, curve, 0.42);
        ornamentRecord(level, idx, curve, 0.68);
      }

      var radialNormAt = function (p) {
        return clamp(Math.hypot(p.x, p.z) / (crownRadius(p.y / H) + 1e-4), 0, 1);
      };

      // --- 잔가지 ---
      var twigN = Math.round(lerp(11, 5, Math.pow(sk, 0.8)) * o.twigDensity);
      twigN = Math.max(4, twigN + Math.round((rng() - 0.5) * 2));

      for (var w = 0; w < twigN; w++) {
        var tt = clamp(0.20 + 0.79 * ((w + 0.5) / twigN) + (rng() - 0.5) * 0.035, 0.1, 0.995);
        var bp = curve.getPointAt(tt);
        var bTan = curve.getTangentAt(tt).normalize();
        var lateral = v3(0, 0, 0).crossVectors(bTan, UP);
        if (lateral.lengthSq() < 1e-6) lateral.set(1, 0, 0);
        lateral.normalize().multiplyScalar((w % 2 === 0) ? 1 : -1);

        var dir = bTan.clone().multiplyScalar(0.80)
          .addScaledVector(lateral, 0.50 + rng() * 0.35)
          .add(v3(0, -0.20 - rng() * 0.16, 0)).normalize();

        var twigLen = length * lerp(0.47, 0.18, tt) * (0.80 + 0.45 * rng());
        if (twigLen < 0.10) continue;

        var t0p = bp.clone().addScaledVector(dir, 0.008);
        var mid = bp.clone().addScaledVector(dir, twigLen * 0.55).add(v3(0, -twigLen * 0.09, 0));
        var end = bp.clone().addScaledVector(dir, twigLen).add(v3(0, -twigLen * 0.13 + twigLen * 0.06, 0));
        var twigCurve = new THREE.CatmullRomCurve3([t0p, mid, end], false, 'catmullrom', 0.4);

        var tr = 0.0026 * (0.7 + 0.55 * rng());
        branchGeos.push(taperedTube(twigCurve, (function (rr) {
          return function (t) { return rr * (1 - 0.85 * t) + 0.0004; };
        })(tr), 5, 4, 0.07));
        stats.twigs++;

        var innerBase = 0.34 * radialNormAt(bp) + 0.30 * tt + 0.16 * (bp.y / H);
        frondsOnCurve(twigCurve, 0.03, 1.0, o.frondSpacing * (0.9 + rng() * 0.25),
          o.frondScale * 0.300 * (0.9 + 0.2 * rng()),
          clamp(innerBase, 0, 1), clamp(innerBase + 0.42, 0, 1));

        // 카드: 잔가지마다 2~3장
        var nCard = Math.max(3, Math.round(twigLen / 0.085));
        for (var ci = 0; ci < nCard; ci++) {
          var ct = 0.10 + 0.85 * (ci / Math.max(1, nCard - 1));
          var cp = twigCurve.getPointAt(ct);
          var cd = twigCurve.getTangentAt(ct).normalize();
          addCard(cp, cd, 0.26 * (0.85 + 0.3 * rng()), 0.22 * (0.85 + 0.3 * rng()),
            clamp(innerBase + 0.30 * ct, 0, 1));
        }
      }

      // --- 주 가지 자체의 카드 (수관 부피) ---
      var innerMain2 = 0.10 + 0.20 * (origin.y / H);
      var nMainCard = Math.max(4, Math.round(length / 0.12));
      for (var mc = 0; mc < nMainCard; mc++) {
        var mt = 0.18 + 0.80 * (mc / Math.max(1, nMainCard - 1));
        var mp = curve.getPointAt(mt);
        var md = curve.getTangentAt(mt).normalize();
        addCard(mp, md, 0.26 * (0.85 + 0.3 * rng()), 0.22 * (0.85 + 0.3 * rng()),
          clamp(innerMain2 + 0.55 * mt, 0, 1));
      }

      // --- 주 가지 자체의 침엽 ---
      var innerMain = 0.10 + 0.14 * (origin.y / H);
      frondsOnCurve(curve, 0.15, 1.0, o.frondSpacing * 2.1,
        o.frondScale * 0.265 * (0.9 + 0.2 * rng()),
        clamp(innerMain, 0, 1), 0.82);
    }

    /* ---------- 윤생지(whorl) ---------- */
    var nW = o.whorls;
    for (var k = 0; k < nW; k++) {
      var sk = k / (nW - 1);
      var tH = 0.115 + 0.845 * Math.pow(sk, 1.02) + (rng() - 0.5) * 0.022;
      tH = clamp(tH, 0.10, 0.965);

      var count = Math.round(lerp(13, 8, Math.pow(sk, 0.82)));
      count = Math.max(4, count + Math.round((rng() - 0.5) * 2));
      var yawBase = k * 1.31 + rng() * 0.9;

      for (var bi = 0; bi < count; bi++) {
        var yaw = yawBase + (bi / count) * TAU + (rng() - 0.5) * 0.26;
        var tHb = clamp(tH + (rng() - 0.5) * 0.012, 0.10, 0.968);
        var len = crownRadius(tH) * (0.83 + 0.25 * rng());
        makeBranch(yaw, tHb, len, k, sk, bi);
      }

      // 윤생지 사이의 작은 가지
      if (k < nW - 1) {
        var tMid = clamp(tH + 0.845 / (nW - 1) * 0.52, 0.1, 0.965);
        var smallCount = Math.round(lerp(7, 3, sk));
        for (var si = 0; si < smallCount; si++) {
          var yaw2 = yawBase + TAU * (si / smallCount) + 0.9 + (rng() - 0.5) * 0.7;
          var len2 = crownRadius(tMid) * (0.64 + 0.16 * rng());
          makeBranch(yaw2, tMid, len2, k, clamp(sk + 0.03, 0, 1), 100 + si);
        }
      }
    }

    /* ---------- 정수리 리더(맨 꼭대기 순) ---------- */
    var leaderTop = trunkCurve.getPointAt(1.0);
    for (var li = 0; li < 64; li++) {
      var lt = 0.900 + 0.097 * (li / 63);
      var lp = trunkCurve.getPointAt(clamp(lt, 0, 1));
      var ang = li * 2.39996323;
      var ld = v3(Math.cos(ang) * 0.74, 0.58 + 0.34 * (li / 63), Math.sin(ang) * 0.74).normalize();
      addFrond(lp, ld, o.frondScale * 0.185 * (1.02 - 0.30 * (li / 63)), 0.80 + 0.18 * (li / 63));
    }
    // 정수리 위쪽으로 곧게 뻗는 어린 순
    for (var ui = 0; ui < 22; ui++) {
      var ut = 0.955 + 0.043 * (ui / 21);
      var up = trunkCurve.getPointAt(clamp(ut, 0, 1));
      var ua = ui * 2.39996323;
      addFrond(up, v3(Math.cos(ua) * 0.34, 1.0, Math.sin(ua) * 0.34).normalize(),
        o.frondScale * 0.150 * (1.0 - 0.28 * (ui / 21)), 0.86 + 0.12 * (ui / 21));
    }
    for (var ai = 0; ai < 12; ai++) {
      var aa = ai * 2.39996323;
      addFrond(leaderTop.clone().add(v3(0, -0.012, 0)),
        v3(Math.cos(aa) * 0.40, 0.94, Math.sin(aa) * 0.40).normalize(),
        o.frondScale * 0.115, 0.95);
    }

    /* ---------- 앵커: 정수리 ---------- */
    anchors.topperAnchor = {
      position: { x: leaderTop.x, y: leaderTop.y + 0.02, z: leaderTop.z },
      normal: { x: 0, y: 1, z: 0 }
    };

    /* ---------- 나무 재질 메쉬 ---------- */
    var bark = global.ProcTex ? global.ProcTex.makeBarkTextures() : null;
    function barkMaterial(tint, uvNorm) {
      var m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(tint).convertSRGBToLinear(),
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.30
      });
      if (bark) {
        m.map = bark.map;
        m.normalMap = bark.normalMap;
        m.roughnessMap = bark.roughnessMap;
        m.normalScale = new THREE.Vector2(uvNorm, uvNorm);
        m.map.encoding = THREE.sRGBEncoding;
      }
      return m;
    }
    var trunkMat = barkMaterial(0x5f5549, 0.9);
    var woodMat = barkMaterial(0x554a3e, 0.7);   // 가지·잔가지는 어둡게

    var trunkMesh = new THREE.Mesh(mergeGeometries(trunkGeos), trunkMat);
    trunkMesh.name = 'fir-trunk';
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    var woodMesh = new THREE.Mesh(mergeGeometries(branchGeos), woodMat);
    woodMesh.name = 'fir-branches';
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    group.add(woodMesh);

    /* ---------- 침엽 인스턴스 ---------- */
    var frondGeo = makeNeedleFrondGeometry(o.seed + 7);
    var needleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.12
    });

    var inst = new THREE.InstancedMesh(frondGeo, needleMat, fronds.length);
    inst.name = 'fir-needles';
    inst.castShadow = false;
    inst.receiveShadow = false;
    for (var q = 0; q < fronds.length; q++) {
      inst.setMatrixAt(q, fronds[q].m);
      inst.setColorAt(q, fronds[q].c);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);

    stats.sprigs = fronds.length;
    stats.needles = fronds.length * (frondGeo.userData.needleCount || 0);
    stats.cards = cards.length;

    if (cards.length && global.ProcTex) {
      var cardGeo = new THREE.PlaneGeometry(1, 1);
      cardGeo.rotateX(-Math.PI / 2);
      cardGeo.translate(0.5, 0, 0);
      var cardTex = global.ProcTex.makeNeedleCardTexture();
      var cardMat = new THREE.MeshStandardMaterial({
        map: cardTex, color: 0xffffff, alphaTest: 0.42,
        side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0,
        envMapIntensity: 0.10
      });
      var cardMesh = new THREE.InstancedMesh(cardGeo, cardMat, cards.length);
      cardMesh.name = 'fir-cards';
      for (var cq = 0; cq < cards.length; cq++) {
        cardMesh.setMatrixAt(cq, cards[cq].m);
        cardMesh.setColorAt(cq, cards[cq].c);
      }
      cardMesh.instanceMatrix.needsUpdate = true;
      if (cardMesh.instanceColor) cardMesh.instanceColor.needsUpdate = true;
      cardMesh.castShadow = true;
      cardMesh.receiveShadow = false;
      cardMesh.frustumCulled = false;
      var cardDepth = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking, map: cardTex, alphaTest: 0.42
      });
      cardMesh.customDepthMaterial = cardDepth;
      group.add(cardMesh);
    }

    /* ---------- 앵커: 전구 줄 나선 ---------- */
    var turns = 6.5, SN = 520;
    var prev = null;
    for (var si2 = 0; si2 <= SN; si2++) {
      var u = si2 / SN;
      var tS = lerp(0.112, 0.955, u);
      var yS = tS * H;
      var angS = u * TAU * turns + 0.55;
      var rS = crownRadius(tS) * (0.945 + 0.045 * Math.sin(u * 23.0));
      var pS = v3(Math.cos(angS) * rS, yS, Math.sin(angS) * rS);
      var tanS = prev ? pS.clone().sub(prev).normalize() : v3(0, 0.1, 0);
      anchors.spiralAnchors.push({
        u: u,
        position: { x: pS.x, y: pS.y, z: pS.z },
        tangent: { x: tanS.x, y: tanS.y, z: tanS.z },
        normal: { x: Math.cos(angS), y: 0, z: Math.sin(angS) }
      });
      prev = pS;
    }

    return {
      group: group,
      anchors: anchors,
      stats: stats,
      materials: { wood: woodMat, needles: needleMat },
      crownRadius: crownRadius,
      height: H
    };
  }

  /* =========================================================================
   *  셰이더 적설(눈 덮임) — 12단계
   *   needleMat(fir-needles InstancedMesh) · cardMat(fir-cards 스프레이 카드) ·
   *   woodMat(가지) 에 onBeforeCompile 로 같은 GLSL 을 주입한다.
   *   · 유니폼 uSnowCover 하나만 0.0 ↔ 1.0 으로 바꾸므로 드로우콜 증가 0,
   *     지오메트리 재빌드 0, 즉시 ON/OFF.
   *   · 버텍스: 월드 위치(instanceMatrix 반영)와 월드 법선(varying) 전달.
   *   · 프래그먼트: 위쪽을 향한 면 + 줄기 바깥쪽 + 3D 노이즈로 적설 마스크를 만들고
   *     차가운 눈색으로 섞으면서 roughness 를 0.88 로 올린다. 아래쪽 면은 초록 유지.
   * ====================================================================== */
  var SNOW = {
    uniforms: { uSnowCover: { value: 1.0 } },
    apply: applySnowShader
  };

  var SNOW_VERT_HEAD = [
    'varying vec3 vSnowWorldPos;',
    'varying vec3 vSnowWorldNormal;',
    ''
  ].join('\n');

  var SNOW_FRAG_HEAD = [
    'uniform float uSnowCover;',
    'varying vec3 vSnowWorldPos;',
    'varying vec3 vSnowWorldNormal;',
    '',
    'float snowHash( vec3 p ) {',
    '  p = fract( p * 0.1031 );',
    '  p += dot( p, p.yzx + 33.33 );',
    '  return fract( ( p.x + p.y ) * p.z );',
    '}',
    '',
    'float snowNoise( vec3 p ) {',
    '  vec3 i = floor( p );',
    '  vec3 f = fract( p );',
    '  f = f * f * ( 3.0 - 2.0 * f );',
    '  float n000 = snowHash( i );',
    '  float n100 = snowHash( i + vec3( 1.0, 0.0, 0.0 ) );',
    '  float n010 = snowHash( i + vec3( 0.0, 1.0, 0.0 ) );',
    '  float n110 = snowHash( i + vec3( 1.0, 1.0, 0.0 ) );',
    '  float n001 = snowHash( i + vec3( 0.0, 0.0, 1.0 ) );',
    '  float n101 = snowHash( i + vec3( 1.0, 0.0, 1.0 ) );',
    '  float n011 = snowHash( i + vec3( 0.0, 1.0, 1.0 ) );',
    '  float n111 = snowHash( i + vec3( 1.0, 1.0, 1.0 ) );',
    '  float nx00 = mix( n000, n100, f.x );',
    '  float nx10 = mix( n010, n110, f.x );',
    '  float nx01 = mix( n001, n101, f.x );',
    '  float nx11 = mix( n011, n111, f.x );',
    '  return mix( mix( nx00, nx10, f.y ), mix( nx01, nx11, f.y ), f.z );',
    '}',
    ''
  ].join('\n');

  /* 프래그먼트: roughnessFactor·metalnessFactor 가 정해진 직후에 적설을 섞는다.
   * (diffuseColor 는 map/vertexColor/alphaTest 가 모두 끝난 상태)
   * uSnowCover 가 0 이면 mix 계수가 정확히 0 이라 11단계와 같은 색이 나온다. */
  /* 재질별 적설 임계값 — 같은 uSnowCover 유니폼을 쓰되 기하 특성만 다르게 본다.
   *  1 = 침엽(잎가지 인스턴스), 2 = 스프레이 카드, 3 = 가지(목질) */
  var SNOW_FRAG_BODY = [
    '#include <metalnessmap_fragment>',
    '{',
    '  vec3 snowN = normalize( vSnowWorldNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );',
    '  float snowUp = clamp( snowN.y, 0.0, 1.0 );',
    '  float snowRadial = length( vSnowWorldPos.xz );',
    '  float snowOutward = smoothstep( 0.22, 0.72, snowRadial );',
    '  float snowField = snowNoise( vSnowWorldPos * 2.6 ) * 0.52',
    '                  + snowNoise( vSnowWorldPos * 7.2 ) * 0.33',
    '                  + snowNoise( vSnowWorldPos * 21.0 ) * 0.15;',
    '#if SNOW_KIND == 2',
    '  float snowFine = snowNoise( vSnowWorldPos * 9.0 ) * 0.42',
    '                 + snowNoise( vSnowWorldPos * 24.0 ) * 0.35',
    '                 + snowNoise( vSnowWorldPos * 58.0 ) * 0.23;',
    '  float snowLift = smoothstep( 0.25, 0.85, snowUp );',
    '  float snowClump = smoothstep( 0.498, 0.556, snowField * 0.60 + snowFine * 0.40 );',
    '  float snowLo = 0.30, snowHi = 0.46;',
    '#elif SNOW_KIND == 3',
    '  float snowLift = smoothstep( 0.48, 0.95, snowUp );',
    '  float snowClump = smoothstep( 0.462, 0.540, snowField );',
    '  float snowLo = 0.30, snowHi = 0.48;',
    '#else',
    '  float snowLift = smoothstep( 0.34, 0.92, snowUp );',
    '  float snowClump = smoothstep( 0.508, 0.562, snowField );',
    '  float snowLo = 0.30, snowHi = 0.48;',
    '#endif',
    '  float snowMask = clamp( uSnowCover, 0.0, 1.0 ) * snowLift * snowOutward * snowClump;',
    '  float snowBlend = smoothstep( snowLo, snowHi, snowMask );',
    '  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.90, 0.94, 0.99 ), snowBlend * 0.92 );',
    '  roughnessFactor = mix( roughnessFactor, 0.88, snowBlend );',
    '  metalnessFactor = mix( metalnessFactor, 0.0, snowBlend );',
    '}'
  ].join('\n');

  var SNOW_KIND_ID = { needle: 1, card: 2, wood: 3 };

  function applySnowShader(shader, kind) {
    shader.uniforms.uSnowCover = SNOW.uniforms.uSnowCover;
    shader.fragmentShader = '#define SNOW_KIND ' + (SNOW_KIND_ID[kind] || 1) + '\n' + shader.fragmentShader;

    shader.vertexShader = SNOW_VERT_HEAD + shader.vertexShader;
    // 월드 법선: instanceMatrix(USE_INSTANCING)와 모델 회전이 모두 반영된 값
    shader.vertexShader = shader.vertexShader.replace(
      '#include <defaultnormal_vertex>',
      [
        '#include <defaultnormal_vertex>',
        'vSnowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );'
      ].join('\n')
    );
    // 월드 위치: 인스턴스 변환까지 적용한 뒤 modelMatrix 를 곱한다
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      [
        '#include <project_vertex>',
        '{',
        '  vec4 snowLocal = vec4( position, 1.0 );',
        '  #ifdef USE_INSTANCING',
        '  snowLocal = instanceMatrix * snowLocal;',
        '  #endif',
        '  vSnowWorldPos = ( modelMatrix * snowLocal ).xyz;',
        '}'
      ].join('\n')
    );

    shader.fragmentShader = SNOW_FRAG_HEAD + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      SNOW_FRAG_BODY
    );
  }

  global.FirTree = {
    buildFirTree: buildFirTree,
    makeNeedleFrondGeometry: makeNeedleFrondGeometry,
    snow: SNOW
  };
})(this);
