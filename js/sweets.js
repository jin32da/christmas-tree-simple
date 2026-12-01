/* =========================================================================
 *  sweets.js — 6단계 소품: 캔디케인(막대사탕)만 · 튜브 굵기 200%
 *   · 5단계에서 진저브래드 맨 쿠키를 완전히 걷어내고 캔디케인 25개만 남긴다.
 *   · 캔디케인의 굵기(TubeGeometry 반지름 + 양 끝 마개 구 반지름)만 정확히 2.0배.
 *     길이(CANE_STICK)·갈고리 곡선·배치 위치(25개)·기울기는 5단계와 동일하다.
 *   · 배치는 5단계와 같은 "홀수 칸 = 캔디케인" 슬롯 탐색을 그대로 돌린다.
 *     짝수 칸은 쿠키가 있던 자리(자리 표시 슬롯)로, 지오메트리는 만들지 않지만
 *     이웃 간격 판정에 참여한다. 그래야 캔디케인 25개의 위치가 5단계와 1mm도
 *     달라지지 않는다(쿠키를 빼고 25개를 새로 채우면 자리가 전부 밀린다).
 *   · 갈고리가 가지 앵커를 감싸도록 방향·오프셋 조정, 재질별 병합으로 드로우콜 최소화
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var UP = new THREE.Vector3(0, 1, 0);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------------- 정점 누적기(위치·노멀·UV·인덱스) ---------------- */

  function Acc() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.n = 0; }

  Acc.prototype.addGeo = function (geo, matrix, uvFn) {
    var pa = geo.attributes.position;
    var na = geo.attributes.normal;
    var ua = geo.attributes.uv;
    var nm = new THREE.Matrix3().getNormalMatrix(matrix);
    var v = new THREE.Vector3();
    var n = new THREE.Vector3();
    var base = this.n;
    var i;
    for (i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      if (na) n.fromBufferAttribute(na, i); else n.set(0, 0, 1);
      var uv;
      if (uvFn) uv = uvFn(v.x, v.y, v.z);
      else if (ua) uv = [ua.getX(i), ua.getY(i)];
      else uv = [0, 0];
      this.uv.push(uv[0], uv[1]);
      n.applyMatrix3(nm).normalize();
      this.nor.push(n.x, n.y, n.z);
      v.applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
    }
    if (geo.index) {
      var idx = geo.index;
      for (i = 0; i < idx.count; i++) this.idx.push(base + idx.getX(i));
    } else {
      for (i = 0; i < pa.count; i++) this.idx.push(base + i);
    }
    this.n += pa.count;
    return this;
  };

  Acc.prototype.build = function (name) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    if (name) g.name = name;
    return g;
  };

  /* ---------------- 캔디케인 로컬 지오메트리 ---------------- */

  var CANE_R_BASE = 0.0118;            // 4·5단계 캔디케인 튜브 반지름
  var CANE_RADIUS_SCALE = 2.0;         // 6단계: 굵기(반지름)만 200%
  var CANE_R = CANE_R_BASE * CANE_RADIUS_SCALE;   // 0.0236
  var CANE_STICK = 0.300;              // 곧은 몸통 길이(길이는 그대로)
  var CANE_HOOK_R = 0.068;             // 갈고리 곡선 반지름(형태는 그대로)
  var CANE_ANCHOR = new THREE.Vector3(0.060, CANE_STICK, 0);   // 갈고리 안쪽 걸이점

  function buildCaneLocal() {
    var pts = [];
    var i;
    // 곧은 몸통(아래 → 위)
    for (i = 0; i <= 6; i++) pts.push(new THREE.Vector3(0, CANE_STICK * (i / 6), 0));
    // 갈고리: 중심 (CANE_HOOK_R, CANE_STICK), 180° → -25° 로 말아 내린다
    for (i = 1; i <= 14; i++) {
      var ang = Math.PI - (Math.PI - (-25 * Math.PI / 180)) * (i / 14);
      pts.push(new THREE.Vector3(
        CANE_HOOK_R + CANE_HOOK_R * Math.cos(ang),
        CANE_STICK + CANE_HOOK_R * Math.sin(ang),
        0
      ));
    }
    var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4);
    var acc = new Acc();
    var tube = new THREE.TubeGeometry(curve, 104, CANE_R, 14, false);
    acc.addGeo(tube, new THREE.Matrix4(), null);
    tube.dispose();

    // 양 끝을 둥글게 막는 작은 구 — 반지름도 같은 비율(200%)로
    var endA = curve.getPointAt(0);
    var endB = curve.getPointAt(1);
    var s1 = new THREE.SphereGeometry(CANE_R, 12, 8);
    acc.addGeo(s1, new THREE.Matrix4().makeTranslation(endA.x, endA.y, endA.z), null);
    acc.addGeo(s1, new THREE.Matrix4().makeTranslation(endB.x, endB.y, endB.z), null);
    s1.dispose();

    var g = acc.build('candycane');
    // 걸이점이 원점에 오도록 이동
    g.translate(-CANE_ANCHOR.x, -CANE_ANCHOR.y, -CANE_ANCHOR.z);
    g.computeBoundingBox();
    return g;
  }

  /* ---------------- 배치 슬롯 간격(5단계 쿠키 자리) ---------------- */
  /* 5단계는 50칸을 채우며 짝수 칸에 쿠키, 홀수 칸에 캔디케인을 놓았다.
   * 6단계는 그중 캔디케인 25개만 그리되, 쿠키가 있던 칸의 "자리 크기"는
   * 이웃 간격(minSweetGap) 판정에 그대로 쓴다. 아래 PARTS/BBOX 는 그 자리 크기를
   * 5단계와 같은 산술로 재현하기 위한 값이며, 쿠키 메시는 만들지 않는다. */
  var PARTS = [
    { type: 'circle', x: 0, y: 0.615, r: 0.215 },                          // 머리
    { type: 'capsule', x1: 0, y1: 0.462, x2: 0, y2: -0.020, r: 0.226 },    // 몸통
    { type: 'capsule', x1: -0.150, y1: 0.355, x2: -0.445, y2: 0.180, r: 0.091 }, // 왼팔
    { type: 'capsule', x1: 0.150, y1: 0.355, x2: 0.445, y2: 0.180, r: 0.091 },   // 오른팔
    { type: 'capsule', x1: -0.125, y1: -0.050, x2: -0.155, y2: -0.455, r: 0.093 }, // 왼다리
    { type: 'capsule', x1: 0.125, y1: -0.050, x2: 0.155, y2: -0.455, r: 0.093 }    // 오른다리
  ];

  var BBOX = (function () {
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (var i = 0; i < PARTS.length; i++) {
      var p = PARTS[i];
      if (p.type === 'circle') {
        minX = Math.min(minX, p.x - p.r); maxX = Math.max(maxX, p.x + p.r);
        minY = Math.min(minY, p.y - p.r); maxY = Math.max(maxY, p.y + p.r);
      } else {
        minX = Math.min(minX, p.x1 - p.r, p.x2 - p.r);
        maxX = Math.max(maxX, p.x1 + p.r, p.x2 + p.r);
        minY = Math.min(minY, p.y1 - p.r, p.y2 - p.r);
        maxY = Math.max(maxY, p.y1 + p.r, p.y2 + p.r);
      }
    }
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  })();

  var COOKIE_SCALE = 1.5;                       // 5단계 쿠키 배율(자리 산술 재현용)
  var RING_R = 0.031;
  var RING_TUBE = 0.0026;
  var RING_Y = BBOX.maxY + 0.036;               // 고리 중심(로컬)
  var TOP_LOCAL = RING_Y + RING_R + RING_TUBE;  // 슬롯 꼭대기(로컬)

  /* ---------------- 배치 후보 ---------------- */

  function collectCandidates(A, rng, opt) {
    var cands = [];
    var i;
    for (i = 0; i < A.ornamentAnchors.length; i++) {
      var a = A.ornamentAnchors[i];
      if (a.t < 0.50) continue;
      var p = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
      var out = new THREE.Vector3(a.outward.x, 0, a.outward.z);
      if (out.lengthSq() < 1e-6) out.set(p.x, 0, p.z);
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
      cands.push({ p: p, out: out.normalize(), src: 'anchor', t: a.t });
    }
    for (i = 0; i < A.branchTips.length; i++) {
      var b = A.branchTips[i];
      var tp = new THREE.Vector3(b.position.x, b.position.y, b.position.z);
      var o2 = new THREE.Vector3(b.direction.x, 0, b.direction.z);
      if (o2.lengthSq() < 1e-6) o2.set(tp.x, 0, tp.z);
      if (o2.lengthSq() < 1e-6) o2.set(1, 0, 0);
      cands.push({ p: tp, out: o2.normalize(), src: 'tip', t: 1.0 });
    }
    for (i = 0; i < cands.length; i++) {
      var c = cands[i];
      c.az = Math.atan2(c.p.z, c.p.x);
      if (c.az < 0) c.az += TAU;
      var yF = clamp((c.p.y - opt.pedTop) / opt.treeHeight, 0, 1);
      var crown = opt.crownRadius(yF);
      var rad = Math.hypot(c.p.x, c.p.z);
      c.yFrac = yF;
      c.crown = crown;
      c.rad = rad;
      c.outer = crown > 1e-4 ? rad / crown : 0;
      // 수관 표면에 가까운 곳 + 약간의 무작위성
      c.score = c.outer * 1.6 + (c.src === 'tip' ? 0.10 : 0) + (rng() - 0.5) * 0.30;
    }
    return cands;
  }

  // 걸이 높이의 수관 반경보다 살짝 바깥에 오도록 밀어낸다(침엽에 묻히지 않게)
  function pushOut(c, cy, extra, opt) {
    var yF = clamp((cy - opt.pedTop) / opt.treeHeight, 0, 1);
    var crownHere = opt.crownRadius(yF);
    var target = Math.max(c.rad + 0.02, crownHere * 1.10 + extra);
    target = Math.min(target, c.rad + 0.135);
    return target;
  }

  // 자리 표시 슬롯(5단계 쿠키 자리)의 중심 — 간격 판정에만 쓴다
  function slotCenterFor(c, s, hang, opt) {
    var cy = c.p.y - hang - TOP_LOCAL * s;
    var target = pushOut(c, cy, 0.040, opt);
    var k = c.rad > 1e-4 ? target / c.rad : 1;
    return new THREE.Vector3(c.p.x * k, cy, c.p.z * k);
  }

  function caneCenterFor(c, s, opt) {
    var cy = c.p.y + 0.02 - s * CANE_STICK * 0.55;
    var target = pushOut(c, cy, 0.055, opt);
    var k = c.rad > 1e-4 ? target / c.rad : 1;
    // 걸이점은 가지에 남아야 하므로 무게중심만 바깥으로 (기울기와 함께)
    var kk = 1 + (k - 1) * 0.45;
    return new THREE.Vector3(c.p.x * kk, cy, c.p.z * kk);
  }

  function transformedBox(geo, m) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    var b = geo.boundingBox;
    var out = new THREE.Box3();
    var v = new THREE.Vector3();
    for (var xi = 0; xi < 2; xi++) {
      for (var yi = 0; yi < 2; yi++) {
        for (var zi = 0; zi < 2; zi++) {
          v.set(xi ? b.max.x : b.min.x, yi ? b.max.y : b.min.y, zi ? b.max.z : b.min.z).applyMatrix4(m);
          out.expandByPoint(v);
        }
      }
    }
    return out;
  }

  /* ---------------- 전체 소품 ---------------- */

  function buildCandyCanes(A, tree, opt) {
    var o = Object.assign({
      pedTop: 0.112,
      treeHeight: 6.0,
      yMin: 0.62,
      bands: 9,
      slots: 50,          // 5단계와 같은 50칸(짝수=쿠키 자리, 홀수=캔디케인)
      wantCanes: 25,
      minAnchorGap: 0.30,
      minOrnamentGap: 0.27,
      minOuter: 0.86,
      minSweetGap: 0.26,
      ornamentItems: [],
      seed: 777
    }, opt || {});

    var rng = global.SweetTex.mulberry32(o.seed);
    var crownRadius = tree.crownRadius;
    var optC = { pedTop: o.pedTop, treeHeight: o.treeHeight, crownRadius: crownRadius };

    var all = collectCandidates(A, rng, optC);
    var yMax = o.pedTop + o.treeHeight * 0.905;

    // 높이 밴드로 나눈다
    var bandH = (yMax - o.yMin) / o.bands;
    var bands = [];
    var i;
    for (i = 0; i < o.bands; i++) bands.push([]);
    for (i = 0; i < all.length; i++) {
      var c = all[i];
      if (c.p.y < o.yMin || c.p.y >= yMax) continue;
      if (c.outer < o.minOuter * 0.85) continue;   // 완화 패스(0.88)까지 수용하되 깊숙한 앵커는 제외
      var bi = Math.floor((c.p.y - o.yMin) / bandH);
      if (bi < 0) continue;
      if (bi >= o.bands) bi = o.bands - 1;
      bands[bi].push(c);
    }
    for (i = 0; i < bands.length; i++) bands[i].sort(function (a, b) { return b.score - a.score; });

    // 기존 오너먼트의 실제 위치(공 중심 근사)
    var ornCenters = [];
    for (i = 0; i < o.ornamentItems.length; i++) {
      var it = o.ornamentItems[i];
      ornCenters.push(new THREE.Vector3(it.x, it.y - it.size - 0.02, it.z));
    }

    var chosen = [];
    var azBins = 12;

    function tryPlace(c, relaxBin, relaxOrn, relaxGap, relaxOuter) {
      relaxGap = relaxGap === undefined ? 1.0 : relaxGap;
      relaxOuter = relaxOuter === undefined ? 1.0 : relaxOuter;
      var isCookieSlot = (chosen.length % 2) === 0;   // 5단계와 같은 칸 배분
      var yF = c.yFrac;
      // 5단계와 같은 난수 소비·같은 산술 → 슬롯 선택·자리·이웃 배치가 동일하다.
      var sPlace = isCookieSlot
        ? (0.120 + 0.014 * rng()) * (1 - 0.10 * yF)
        : (0.90 + 0.12 * rng()) * (1 - 0.09 * yF);
      var s = isCookieSlot ? sPlace * COOKIE_SCALE : sPlace;
      var hang = 0.05 + 0.05 * rng();
      var center = isCookieSlot ? slotCenterFor(c, sPlace, hang, optC) : caneCenterFor(c, s, optC);

      // 1) 기존 장식과의 거리
      var minO = 1e9;
      for (var k = 0; k < ornCenters.length; k++) {
        var d = center.distanceToSquared(ornCenters[k]);
        if (d < minO) minO = d;
      }
      if (minO < (o.minOrnamentGap * relaxOrn) * (o.minOrnamentGap * relaxOrn)) return null;

      // 2) 새 소품끼리의 거리(걸이점 + 중심)
      for (k = 0; k < chosen.length; k++) {
        var gap = o.minSweetGap * relaxGap * (isCookieSlot && chosen[k].type === 'cookie-slot' ? 1.0 : 0.94);
        if (center.distanceToSquared(chosen[k].center) < gap * gap) return null;
        var ag = o.minAnchorGap * 0.80 * relaxGap;
        if (c.p.distanceToSquared(chosen[k].anchor) < ag * ag) return null;
      }

      if (c.outer < o.minOuter * relaxOuter) return null;

      // 3) 같은 밴드 안 각도 분산(1차: 빈 칸만, 이후 완화)
      var bin = Math.floor(c.az / TAU * azBins) % azBins;
      if (!relaxBin) {
        for (k = 0; k < chosen.length; k++) {
          if (chosen[k].bin === bin && Math.abs(chosen[k].anchor.y - c.p.y) < bandH * 1.15) return null;
        }
      }

      return { type: isCookieSlot ? 'cookie-slot' : 'cane', c: c, s: s, sPlace: sPlace, hang: hang, center: center, bin: bin };
    }

    // 밴드별 목표 개수(아래가 넓으니 조금 더)
    var weights = [], sumW = 0;
    for (i = 0; i < o.bands; i++) {
      var midY = o.yMin + bandH * (i + 0.5);
      var w = 0.78 + 0.42 * (crownRadius(clamp((midY - o.pedTop) / o.treeHeight, 0, 1)) / 1.62);
      weights.push(w); sumW += w;
    }
    var targets = weights.map(function (w) { return Math.max(2, Math.round(o.slots * w / sumW)); });

    var passes = [
      { bin: false, orn: 1.00, gap: 1.00, outer: 1.00 },
      { bin: true, orn: 1.00, gap: 0.97, outer: 1.00 },
      { bin: true, orn: 0.94, gap: 0.94, outer: 0.99 },
      { bin: true, orn: 0.88, gap: 0.91, outer: 0.96 },
      { bin: true, orn: 0.82, gap: 0.88, outer: 0.93 },
      { bin: true, orn: 0.76, gap: 0.86, outer: 0.90 },
      { bin: true, orn: 0.74, gap: 0.85, outer: 0.88 }
    ];

    // 밴드를 번갈아 채워 높이 구간이 고르게 퍼지도록 한다(덜 채워진 밴드 우선)
    for (var pi = 0; pi < passes.length && chosen.length < o.slots; pi++) {
      var pass = passes[pi];
      var banks = [];
      for (var bb = 0; bb < o.bands; bb++) {
        banks.push({ b: bb, list: bands[bb], idx: 0, count: 0, cap: targets[bb] * (pass.bin ? 1.6 : 1.0) });
      }
      var progress = true;
      while (progress && chosen.length < o.slots) {
        progress = false;
        banks.sort(function (x, y) { return (x.count / targets[x.b]) - (y.count / targets[y.b]); });
        for (var oi2 = 0; oi2 < banks.length && chosen.length < o.slots; oi2++) {
          var bt = banks[oi2];
          if (bt.count >= bt.cap) continue;
          while (bt.idx < bt.list.length) {
            var cd = bt.list[bt.idx++];
            if (cd.used) continue;
            var res2 = tryPlace(cd, pass.bin, pass.orn, pass.gap, pass.outer);
            if (!res2) continue;
            res2.band = bt.b; res2.pass = pi;
            res2.anchor = cd.p.clone(); res2.out = cd.out.clone();
            cd.used = true;
            chosen.push(res2);
            bt.count++;
            progress = true;
            break;
          }
        }
      }
    }

    // 그래도 모자라면 마지막 완화 조건으로 남은 후보를 채운다
    if (chosen.length < o.slots) {
      var relaxed = passes[passes.length - 1];
      for (var bi2 = 0; bi2 < o.bands && chosen.length < o.slots; bi2++) {
        for (var lj = 0; lj < bands[bi2].length && chosen.length < o.slots; lj++) {
          var cd2 = bands[bi2][lj];
          if (cd2.used) continue;
          var r3 = tryPlace(cd2, true, relaxed.orn, relaxed.gap, relaxed.outer);
          if (!r3) continue;
          r3.band = bi2; r3.pass = passes.length;
          r3.anchor = cd2.p.clone(); r3.out = cd2.out.clone();
          cd2.used = true;
          chosen.push(r3);
        }
      }
    }
    // 정확히 slots 개로 맞춘다
    while (chosen.length > o.slots) chosen.pop();

    /* ---------- 텍스처 / 재질 (캔디케인만) ---------- */
    var candyTex = global.SweetTex.makeCandyCaneTexture({ stripes: 11, redShare: 0.40 });
    var candyRough = global.SweetTex.makeCandyRoughness();

    var candyMat = new THREE.MeshPhysicalMaterial({
      map: candyTex,
      roughnessMap: candyRough,
      roughness: 0.40,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.045,
      envMapIntensity: 1.75
    });

    /* ---------- 로컬 지오메트리 ---------- */
    var caneLocal = buildCaneLocal();

    var accCane = new Acc();
    var items = [];

    for (i = 0; i < chosen.length; i++) {
      var ch = chosen[i];
      if (ch.type !== 'cane') {
        // 5단계 쿠키 칸이 쓰던 난수(roll) 1회만 소비 → 캔디 난수 흐름을 그대로 잇는다.
        rng();
        continue;
      }
      var anchor = ch.anchor;
      var outD = ch.out;

      var cn = caneCenterFor(ch.c, ch.s, optC);
      var az = Math.atan2(outD.z, outD.x);
      var tilt = 0.14 + rng() * 0.15;
      var qy = new THREE.Quaternion().setFromAxisAngle(UP, -az);
      var qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt);
      qy.multiply(qz);
      var anchorOut = outD.clone().normalize().multiplyScalar(0.018 + rng() * 0.022);
      var place = anchor.clone().add(anchorOut);
      var M2 = new THREE.Matrix4().compose(place, qy, new THREE.Vector3(ch.s, ch.s, ch.s));
      accCane.addGeo(caneLocal, M2, null);
      var wb = transformedBox(caneLocal, M2);
      items.push({
        type: 'cane', center: cn, anchor: anchor,
        pos: [anchor.x, anchor.y, anchor.z], place: [place.x, place.y, place.z],
        size: ch.s * CANE_STICK, scale: ch.s, tilt: tilt,
        box: { min: [wb.min.x, wb.min.y, wb.min.z], max: [wb.max.x, wb.max.y, wb.max.z] }
      });
    }

    var group = new THREE.Group();
    group.name = 'candycanes';

    var mats = { candyCane: candyMat };
    var geos = { candyCane: accCane.build('sweets-candycane') };
    var meshes = {};
    if (geos.candyCane.index && geos.candyCane.index.count > 0) {
      var mesh = new THREE.Mesh(geos.candyCane, candyMat);
      mesh.name = 'sweets-candy-cane';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      meshes.candyCane = mesh;
    }

    var counts = { gingerbread: 0, cane: items.length };

    return {
      group: group,
      meshes: meshes,
      items: items,
      count: items.length,
      caneLocal: caneLocal,        // 검증용: 캔디케인 1개 로컬 지오메트리
      counts: counts,
      materials: mats,
      textures: { candyMap: candyTex },
      caneLocalBox: {
        min: [caneLocal.boundingBox.min.x, caneLocal.boundingBox.min.y, caneLocal.boundingBox.min.z],
        max: [caneLocal.boundingBox.max.x, caneLocal.boundingBox.max.y, caneLocal.boundingBox.max.z]
      },
      stats: {
        total: items.length,
        byType: counts,
        meshes: group.children.length,
        caneRadius: CANE_R,
        caneRadiusBase: CANE_R_BASE,
        caneRadiusScale: CANE_RADIUS_SCALE,
        slots: chosen.length,
        slotBreak: chosen.reduce(function (acc, x) {
          acc[x.type] = (acc[x.type] || 0) + 1;
          return acc;
        }, {})
      }
    };
  }

  /* ---------------- 캔디케인이 크게 잡히는 근접 뷰 ---------------- */

  function computeCaneView(items, tree, opt) {
    var o = Object.assign({ pedTop: 0.112, treeHeight: 6.0, aspect: 1.6, ornamentItems: [] }, opt || {});
    var ornC = [];
    var i;
    for (i = 0; i < o.ornamentItems.length; i++) {
      var oi = o.ornamentItems[i];
      ornC.push(new THREE.Vector3(oi.x, oi.y - oi.size - 0.02, oi.z));
    }

    /* 캔디케인 하나를 골라 정면 3/4 에서 프레임을 맞춘다.
     * 1순위: 중간 높이(3.25~3.62m) · 수관 표면(rad>=0.97) · 앞을 가리는 장식·솔방울과 0.30m 이상
     * 2·3순위: 같은 조건을 조금씩 완화(후보가 없을 때만) */
    var best = null, bestScore = -1e9;
    var passes = [
      { yLo: 3.25, yHi: 3.62, radMin: 0.97, clrMin: 0.30 },
      { yLo: 3.05, yHi: 3.75, radMin: 0.97, clrMin: 0.22 },
      { yLo: 0.0, yHi: 99, radMin: 0.95, clrMin: 0.15 }
    ];
    for (var pi = 0; pi < passes.length && !best; pi++) {
      var P = passes[pi];
      bestScore = -1e9;
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.type !== 'cane') continue;
        var midY = (it.box.min[1] + it.box.max[1]) / 2;
        if (midY < P.yLo || midY > P.yHi) continue;
        var yF = clamp((midY - o.pedTop) / o.treeHeight, 0, 1);
        var crown = tree.crownRadius(yF);
        var rad = Math.hypot(it.center.x, it.center.z) / Math.max(crown, 1e-4);
        if (rad < P.radMin) continue;
        if (Math.hypot(it.center.x, it.center.z) < 0.55) continue;   // 줄기 바로 앞은 피한다
        var clearance = 9;
        for (var k = 0; k < ornC.length; k++) {
          var dc = it.center.distanceTo(ornC[k]);
          if (dc < clearance) clearance = dc;
        }
        if (clearance < P.clrMin) continue;
        var score = rad * 2.0 + Math.min(clearance, 0.60) * 1.4 + it.scale * 1.0;
        if (score > bestScore) { bestScore = score; best = it; }
      }
    }
    if (!best) return null;

    var box = best.box;
    var center = new THREE.Vector3(
      (box.min[0] + box.max[0]) / 2,
      (box.min[1] + box.max[1]) / 2,
      (box.min[2] + box.max[2]) / 2
    );
    var dir = new THREE.Vector3(center.x, 0, center.z);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    var side = new THREE.Vector3().crossVectors(UP, dir).normalize();

    var fov = 33;
    var tanH = Math.tan(fov * Math.PI / 360);
    var aspect = Math.max(0.6, o.aspect || 1.6);
    var halfH = (box.max[1] - box.min[1]) / 2 * 1.10 + 0.012;
    // 가로(화면 옆 방향) 반폭도 프레임에 들어오게
    var halfW = 0;
    for (var xi = 0; xi < 2; xi++) {
      for (var yi = 0; yi < 2; yi++) {
        for (var zi = 0; zi < 2; zi++) {
          var p = new THREE.Vector3(xi ? box.max[0] : box.min[0], yi ? box.max[1] : box.min[1], zi ? box.max[2] : box.min[2]);
          halfW = Math.max(halfW, Math.abs(p.clone().sub(center).dot(side)));
        }
      }
    }
    var dist = Math.max(halfH / (0.70 * tanH), (halfW + 0.02) / (0.70 * tanH * aspect), 0.55);
    dist = Math.min(dist, 1.9);

    // 정면에서 살짝 옆으로 돌아 J자 갈고리가 실루엣으로 읽히게
    var cam = center.clone()
      .addScaledVector(dir, dist)
      .addScaledVector(side, dist * 0.30)
      .addScaledVector(UP, 0.02);
    var tgt = center.clone();

    return {
      pos: [cam.x, cam.y, cam.z],
      target: [tgt.x, tgt.y, tgt.z],
      fov: fov,
      dist: dist,
      cane: {
        anchor: [best.anchor.x, best.anchor.y, best.anchor.z],
        center: [center.x, center.y, center.z],
        scale: best.scale,
        tilt: best.tilt,
        radius: CANE_R,
        box: box
      },
      focus: [center.x, center.y, center.z]
    };
  }

  global.Sweets = {
    PARTS: PARTS,
    BBOX: BBOX,
    TOP_LOCAL: TOP_LOCAL,
    CANE_R: CANE_R,
    CANE_R_BASE: CANE_R_BASE,
    CANE_RADIUS_SCALE: CANE_RADIUS_SCALE,
    CANE_STICK: CANE_STICK,
    CANE_HOOK_R: CANE_HOOK_R,
    buildCandyCanes: buildCandyCanes,
    computeCaneView: computeCaneView
  };
})(this);
