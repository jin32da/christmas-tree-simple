/* =========================================================================
 *  ornaments.js — 오너먼트 + 트리 탑 별
 *   · ornamentAnchors / branchTips 에 금속 캡과 걸이 끈으로 매다는 장식
 *   · 유광·무광·글리터 유리볼, 골드 종, 솔방울을 크기·색으로 섞어 배치
 *   · topperAnchor 에 입체 금속 발광 별(Star Topper)
 *   · 재질 계열별로 지오메트리를 병합해 드로우콜을 최소화한다
 *
 *  11단계: 오너먼트 스타일 4종(클래식 · 스노우 · 로즈골드 · 모던 블랙)
 *   · 10단계의 4번째 테마를 모던 블랙(black)으로 교체했다. 나머지 3종은 10단계 그대로.
 *   · 색조 이름(tone)은 9단계 배색에서 온 의미 키다(crimson / champagne /
 *     silver / deepGreen / gold / crimsonDeep). classic 팔레트는 COLORS 와
 *     값이 같아 9단계와 완전히 같은 배색이 된다.
 *   · 스타일 전환은 지오메트리 재빌드 없이 유리볼 3개 메시의 정점 색
 *     (geometry.attributes.color)만 다시 써 넣는다 → 드로우콜·지오메트리 수 그대로.
 *   · 종(금속) 17 · 솔방울 17 은 스타일과 무관하게 유지된다.
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var UP = new THREE.Vector3(0, 1, 0);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

  /* ---------- 재질 계열 ---------- */
  var COLORS = {
    crimson: 0xb0122c,
    crimsonDeep: 0x7d0d20,
    champagne: 0xd8b878,
    silver: 0xd3cfc4,
    deepGreen: 0x1c5a37,
    gold: 0xd9ab52,
    pine: 0x6a4a2c
  };

  /* ---------- 오너먼트 스타일 4종 (유리볼 배색) ----------
   *  balls 의 키는 9단계 배색의 색조 이름이다. classic 은 COLORS 와 동일.
   *  밝은 계열(스노우)은 금속 반사가 살도록 살짝 채도를 낮췄고,
   *  모던 블랙은 매트 블랙·다크 차콜·스모키 건메탈 위에 골드 3색을 얹은 배색이다.
   * ------------------------------------------------------------ */
  var STYLES = {
    classic: {
      id: 'classic', label: '클래식',
      balls: { crimson: 0xb0122c, crimsonDeep: 0x7d0d20, champagne: 0xd8b878, silver: 0xd3cfc4, deepGreen: 0x1c5a37, gold: 0xd9ab52 }
    },
    snow: {
      id: 'snow', label: '스노우',
      balls: { crimson: 0xf3f8fb, crimsonDeep: 0x8cbde4, champagne: 0xe3edf5, silver: 0xbccad6, deepGreen: 0x77b0d9, gold: 0x9fcbea }
    },
    rosegold: {
      id: 'rosegold', label: '로즈골드',
      balls: { crimson: 0xc9826c, crimsonDeep: 0xa45f4c, champagne: 0xd8b87e, silver: 0xeab7ab, deepGreen: 0xd99b8e, gold: 0xddbe8c }
    },
    black: {
      id: 'black', label: '모던 블랙',
      balls: {
        crimson: 0x17181c,      // 매트 블랙
        crimsonDeep: 0x2b2e36,  // 다크 차콜
        champagne: 0xdfbf77,    // 샴페인 골드
        silver: 0x424752,       // 스모키 건메탈
        deepGreen: 0xb58732,    // 딥 골드
        gold: 0xcfa44c          // 메탈릭 골드
      }
    }
  };
  var STYLE_ORDER = ['classic', 'snow', 'rosegold', 'black'];

  function categoryMaterials(glitterNormal) {
    return {
      glossy: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.07, metalness: 0.38, envMapIntensity: 1.75
      }),
      matte: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.42
      }),
      glitter: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.42, metalness: 0.9,
        normalMap: glitterNormal, normalScale: new THREE.Vector2(0.55, 0.55),
        envMapIntensity: 1.6
      }),
      metal: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.24, metalness: 1.0, envMapIntensity: 1.7
      }),
      pine: new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.86, metalness: 0.06, envMapIntensity: 0.4
      })
    };
  }

  /* ---------- 조각 넣기(행렬 직접 지정) ---------- */
  var _nm = new THREE.Matrix3();
  function addPartM(list, geo, colorHex, mat4, tone) {
    var g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(mat4);
    list.push({ geo: g, color: new THREE.Color(colorHex).convertSRGBToLinear(), tone: tone || null });
    return list;
  }

  /* ---------- 장식 배치 후보 고르기 ---------- */
  function pickPlacements(A, ctx, opt) {
    var rng = ctx.rng;
    var yMin = opt.yMin, yMax = opt.yMax;
    var bands = opt.bands;
    var bandH = (yMax - yMin) / bands;
    var cand = [];
    var i;

    for (i = 0; i < A.ornamentAnchors.length; i++) {
      var a = A.ornamentAnchors[i];
      if (a.t < 0.58) continue;
      var p = new THREE.Vector3(a.position.x, a.position.y, a.position.z);
      var out = new THREE.Vector3(a.outward.x, 0, a.outward.z);
      if (out.lengthSq() < 1e-6) out.set(p.x, 0, p.z);
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
      out.normalize();
      cand.push({ p: p, out: out, src: 'anchor', t: a.t });
    }
    for (i = 0; i < A.branchTips.length; i++) {
      var t0 = A.branchTips[i];
      var tp = new THREE.Vector3(t0.position.x, t0.position.y, t0.position.z);
      var o2 = new THREE.Vector3(t0.direction.x, 0, t0.direction.z);
      if (o2.lengthSq() < 1e-6) o2.set(tp.x, 0, tp.z);
      if (o2.lengthSq() < 1e-6) o2.set(1, 0, 0);
      o2.normalize();
      cand.push({ p: tp, out: o2, src: 'tip', t: 1.0 });
    }

    // 높이 밴드로 나누고, 밴드별로 고르게 뽑는다(아래가 넓으니 더 많이).
    var byBand = [];
    for (i = 0; i < bands; i++) byBand.push([]);
    for (i = 0; i < cand.length; i++) {
      var c = cand[i];
      if (c.p.y < yMin || c.p.y >= yMax) continue;
      var bi = Math.floor((c.p.y - yMin) / bandH);
      if (bi < 0 || bi >= bands) continue;
      byBand[bi].push(c);
    }

    var chosen = [];
    for (i = 0; i < bands; i++) {
      var list = byBand[i];
      if (!list.length) continue;
      // 바깥(수관 표면)에 가까운 후보를 우선한다 → 침엽에 묻히지 않는다
      for (var q = 0; q < list.length; q++) {
        var cq = list[q];
        var rad = Math.hypot(cq.p.x, cq.p.z);
        var crown = ctx.crownRadius(clamp((cq.p.y - opt.pedTop) / ctx.treeHeight, 0, 1));
        cq.outer = crown > 1e-4 ? rad / crown : 0;
        cq.score = cq.outer + (cq.src === 'tip' ? 0.08 : 0) + (rng() - 0.5) * 0.16;
      }
      list.sort(function (a, b) { return b.score - a.score; });

      var want = Math.round(lerp(opt.perBandBottom, opt.perBandTop, i / (bands - 1)));
      var picked = 0;
      for (var k = 0; k < list.length && picked < want; k++) {
        var cc = list[k];
        var ok = true;
        for (var m = 0; m < chosen.length; m++) {
          if (chosen[m].p.distanceToSquared(cc.p) < opt.minDist * opt.minDist) { ok = false; break; }
        }
        if (!ok) continue;
        chosen.push(cc);
        picked++;
      }
    }
    return chosen;
  }

  /* ---------- 오너먼트 하나 ---------- */
  function buildOneOrnament(c, ctx, lists, rng) {
    var yFrac = clamp((c.p.y - ctx.pedTop) / ctx.treeHeight, 0, 1);
    var sk = 1 - yFrac;                               // 아래일수록 큼
    var isTip = c.src === 'tip';

    // 종류
    var r = rng();
    var type;
    if (r < 0.42) type = 'glossy';
    else if (r < 0.58) type = 'matte';
    else if (r < 0.74) type = 'glitter';
    else if (r < 0.88) type = 'bell';
    else type = 'pine';

    // 색 — 9단계와 같은 rng 소비 순서/확률을 유지한 채 색조(tone)만 고른다
    var toneMap = {
      glossy: ['crimson', 'champagne', 'silver', 'deepGreen', 'crimsonDeep'],
      matte: ['crimsonDeep', 'champagne', 'silver', 'deepGreen'],
      glitter: ['crimson', 'gold', 'silver', 'deepGreen']
    };
    var toneList = toneMap[type];
    var tone = toneList ? toneList[Math.floor(rng() * toneList.length)] : 'gold';
    var colorHex = COLORS[tone] !== undefined ? COLORS[tone] : COLORS.gold;

    // 크기
    var size = (0.067 + 0.040 * sk) * (0.90 + 0.24 * rng());
    if (isTip) size *= 0.92;

    // 걸이: 끈 길이 + 캡
    var hang = (isTip ? 0.12 : 0.10) + 0.085 * rng() + 0.02;
    var p = c.p.clone();

    // 가지에서 살짝 바깥·아래로: 침엽에 과하게 파묻히지 않게
    var rad = Math.hypot(p.x, p.z);
    var crown = ctx.crownRadius(clamp((p.y - ctx.pedTop) / ctx.treeHeight, 0, 1));
    var push = 0.05 + 0.11 * rng();
    if (rad > 1e-4) {
      var target = Math.min(rad + push, crown * 0.99 + 0.015);
      var k2 = target / rad;
      p.x *= k2; p.z *= k2;
    }

    var topY = p.y - hang;                    // 캡/끈이 붙는 지점
    var ballGap = 0.020;                      // 캡·고리 높이

    var capCol = 0xc9a86a;
    var strCol = 0xcbb488;

    // 1) 걸이 끈
    var strGeo = new THREE.CylinderGeometry(0.0017, 0.0017, hang, 4, 1, true);
    var strM = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, p.y - hang / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    addPartM(lists.metal, strGeo, strCol, strM);
    strGeo.dispose();

    var capGeo = new THREE.CylinderGeometry(size * 0.20, size * 0.24, 0.018, 12, 1, false);
    var ringGeo = new THREE.TorusGeometry(size * 0.105, 0.0022, 5, 12);

    if (type === 'bell') {
      var s = size / 0.062;
      var prof = [
        [0.062, 0.000], [0.068, 0.006], [0.062, 0.014], [0.050, 0.028],
        [0.036, 0.048], [0.026, 0.068], [0.021, 0.084], [0.011, 0.098], [0.007, 0.106]
      ].map(function (q) { return new THREE.Vector2(q[0] * s, q[1] * s); });
      var bellGeo = new THREE.LatheGeometry(prof, 20);
      var bellTopY = topY;
      var mB = new THREE.Matrix4().makeTranslation(p.x, bellTopY - 0.106 * s, p.z);
      addPartM(lists.metal, bellGeo, colorHex === COLORS.deepGreen ? COLORS.gold : COLORS.gold, mB);
      bellGeo.dispose();

      var clap = new THREE.SphereGeometry(0.011 * s, 8, 6);
      addPartM(lists.metal, clap, 0x8a6a33,
        new THREE.Matrix4().makeTranslation(p.x, bellTopY - 0.106 * s + 0.012, p.z));
      clap.dispose();

      var handle = new THREE.TorusGeometry(0.012 * s, 0.0024, 5, 12);
      addPartM(lists.metal, handle, COLORS.gold,
        new THREE.Matrix4().compose(new THREE.Vector3(p.x, bellTopY - 0.004, p.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)), new THREE.Vector3(1, 1, 1)));
      handle.dispose();

      // 캡·고리는 생략(종 자체 손잡이가 끈을 받는다)
      capGeo.dispose();
      ringGeo.dispose();
      return { type: type, color: colorHex, size: size, y: topY, x: p.x, z: p.z };
    }

    var centerY = topY - size - ballGap;

    if (type === 'pine') {
      var spineH = size * 1.55;
      var ringN = 7;
      var scaleGeo = new THREE.ConeGeometry(size * 0.34, size * 0.55, 4, 1);
      var baseY = centerY - spineH / 2 + size * 0.1;
      for (var ri = 0; ri < ringN; ri++) {
        var fy = ri / (ringN - 1);
        var ringR = size * 0.92 * Math.sin(Math.PI * (0.30 + 0.62 * fy));
        var cnt = 8 - (ri > 3 ? 1 : 0);
        for (var ci = 0; ci < cnt; ci++) {
          var ang = ci / cnt * TAU + ri * 0.42;
          var dir = new THREE.Vector3(Math.cos(ang), -0.42 - 0.30 * fy, Math.sin(ang)).normalize();
          var q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
          var pos = new THREE.Vector3(p.x + Math.cos(ang) * ringR, baseY + fy * spineH, p.z + Math.sin(ang) * ringR);
          var mS = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
          addPartM(lists.pine, scaleGeo, (ri % 2 ? 0x775433 : 0x5f4028), mS);
        }
      }
      scaleGeo.dispose();
      // 고리 (끈 끝 topY 에 수직으로 맞물리도록 배치)
      addPartM(lists.metal, capGeo, capCol,
        new THREE.Matrix4().makeTranslation(p.x, topY - 0.011, p.z));
      addPartM(lists.metal, ringGeo, capCol,
        new THREE.Matrix4().compose(new THREE.Vector3(p.x, topY + size * 0.06, p.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * TAU, 0)), new THREE.Vector3(1, 1, 1)));
      capGeo.dispose();
      ringGeo.dispose();
      return { type: type, color: COLORS.pine, size: size, y: topY, x: p.x, z: p.z };
    }

    // 유리볼(유광/무광/글리터) — tone 을 함께 남겨 두면 스타일 전환 때 이 구간만 다시 칠한다
    var ballGeo = new THREE.SphereGeometry(size, 20, 14);
    var list = lists[type];
    addPartM(list, ballGeo, colorHex, new THREE.Matrix4().makeTranslation(p.x, centerY, p.z), tone);
    ballGeo.dispose();

    // 유리볼의 목(작은 목 부분)
    var neck = new THREE.CylinderGeometry(size * 0.19, size * 0.30, size * 0.22, 12, 1, true);
    addPartM(list, neck, colorHex,
      new THREE.Matrix4().makeTranslation(p.x, centerY + size * 0.99, p.z), tone);
    neck.dispose();

    // 금속 캡 + 고리 (수직 고리로 캡 상단과 끈을 연결)
    addPartM(lists.metal, capGeo, capCol,
      new THREE.Matrix4().makeTranslation(p.x, topY - 0.009, p.z));
    addPartM(lists.metal, ringGeo, capCol,
      new THREE.Matrix4().compose(new THREE.Vector3(p.x, topY + size * 0.06, p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * TAU, 0)), new THREE.Vector3(1, 1, 1)));
    capGeo.dispose();
    ringGeo.dispose();

    return { type: type, color: colorHex, tone: tone, size: size, y: topY, x: p.x, z: p.z };
  }

  /* ---------- 전체 오너먼트 ---------- */
  function buildOrnaments(anchors, tree, opt) {
    var o = Object.assign({
      pedTop: 0.112,
      treeHeight: 6.0,
      bands: 10,
      perBandBottom: 14,
      perBandTop: 7,
      minDist: 0.235,
      seed: 31415,
      yMin: 0.55
    }, opt || {});

    var rng = global.PropTex.mulberry32(o.seed);
    var crownRadius = tree.crownRadius;
    var yMax = o.pedTop + o.treeHeight * 0.925;

    var ctx = {
      rng: rng,
      pedTop: o.pedTop,
      treeHeight: o.treeHeight,
      crownRadius: crownRadius
    };

    var placements = pickPlacements(anchors, ctx, {
      yMin: o.yMin, yMax: yMax, bands: o.bands, pedTop: o.pedTop, treeHeight: o.treeHeight,
      perBandBottom: o.perBandBottom, perBandTop: o.perBandTop, minDist: o.minDist
    });

    var lists = { glossy: [], matte: [], glitter: [], metal: [], pine: [] };
    var items = [];
    for (var i = 0; i < placements.length; i++) {
      items.push(buildOneOrnament(placements[i], ctx, lists, rng));
    }

    var mats = categoryMaterials(global.PropTex.makeGlitterNormal());

    var group = new THREE.Group();
    group.name = 'ornaments';

    var counts = { glossy: 0, matte: 0, glitter: 0, bell: 0, pine: 0 };
    for (i = 0; i < items.length; i++) counts[items[i].type] = (counts[items[i].type] || 0) + 1;

    var names = { glossy: 'ornaments-glass-glossy', matte: 'ornaments-glass-matte', glitter: 'ornaments-glitter', metal: 'ornaments-metal', pine: 'ornaments-pinecone' };
    var keys = ['glossy', 'matte', 'glitter', 'metal', 'pine'];
    var meshes = {};
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (!lists[key].length) continue;
      var geo = global.PropTex.mergeColoredParts(lists[key]);
      var mesh = new THREE.Mesh(geo, mats[key]);
      mesh.name = names[key];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      meshes[key] = mesh;
    }

    /* ---------- 스타일 전환용 정점 색 구간(paint map) ----------
     *  mergeColoredParts 는 목록 순서대로 정점을 이어 붙이므로, 같은 순서로
     *  누적한 구간만 다시 칠하면 지오메트리를 그대로 둘 수 있다.
     * ------------------------------------------------------------ */
    var paint = {};
    for (var pk = 0; pk < keys.length; pk++) {
      var pkey = keys[pk];
      if (!meshes[pkey]) continue;
      var parts = lists[pkey];
      var ranges = [];
      var off = 0;
      for (var pi = 0; pi < parts.length; pi++) {
        var pn = parts[pi].count !== undefined ? parts[pi].count : parts[pi].geo.attributes.position.count;
        if (parts[pi].tone) ranges.push({ tone: parts[pi].tone, start: off, count: pn });
        off += pn;
      }
      paint[pkey] = { ranges: ranges, total: off };
      meshes[pkey].userData.paint = paint[pkey];
    }

    var result = {
      group: group,
      count: items.length,
      counts: counts,
      items: items,
      meshes: meshes,
      setStyle: setStyle,
      paintProbe: paintProbe,
      styles: STYLES,
      styleOrder: STYLE_ORDER,
      style: 'classic',
      stats: { total: items.length, byType: counts, materials: keys.length }
    };

    var toneCache = {};
    function toneLinear(hex) {
      var key2 = hex + '';
      var hit = toneCache[key2];
      if (hit) return hit;
      var cc = new THREE.Color(hex).convertSRGBToLinear();
      var out = [cc.r, cc.g, cc.b];
      toneCache[key2] = out;
      return out;
    }

    /* 스타일 적용: 유리볼 3개 메시의 정점 색만 갱신(지오메트리 재빌드·드로우콜 증가 없음) */
    function setStyle(id) {
      var st = STYLES[id];
      if (!st) return false;
      var glassKeys = ['glossy', 'matte', 'glitter'];
      for (var gi = 0; gi < glassKeys.length; gi++) {
        var gk = glassKeys[gi];
        var mesh = meshes[gk];
        if (!mesh) continue;
        var pm = mesh.userData.paint;
        var attr = mesh.geometry.attributes.color;
        if (!pm || !attr) continue;
        var arr = attr.array;
        var cache = {};
        for (var ri = 0; ri < pm.ranges.length; ri++) {
          var rg = pm.ranges[ri];
          var hex = st.balls[rg.tone];
          if (hex === undefined) hex = st.balls.gold !== undefined ? st.balls.gold : 0xffffff;
          var t = cache[rg.tone] || (cache[rg.tone] = toneLinear(hex));
          var end = (rg.start + rg.count) * 3;
          for (var vi = rg.start * 3; vi < end; vi += 3) {
            arr[vi] = t[0]; arr[vi + 1] = t[1]; arr[vi + 2] = t[2];
          }
        }
        attr.needsUpdate = true;
      }
      result.style = id;
      return true;
    }

    /* 검증용: 메시·색조별 실제 정점 색(선형/ sRGB)과 구간 수 */
    function paintProbe() {
      var out = { style: result.style, meshes: {}, totals: { vertices: 0, parts: 0, tones: 0 } };
      var glassKeys = ['glossy', 'matte', 'glitter'];
      for (var gi = 0; gi < glassKeys.length; gi++) {
        var gk = glassKeys[gi];
        var mesh = meshes[gk];
        if (!mesh) continue;
        var pm = mesh.userData.paint;
        var attr = mesh.geometry.attributes.color;
        var arr = attr.array;
        var byTone = {};
        var order = [];
        for (var ri = 0; ri < pm.ranges.length; ri++) {
          var rg = pm.ranges[ri];
          var o3 = rg.start * 3;
          var lin = [arr[o3], arr[o3 + 1], arr[o3 + 2]];
          var srgb = '#' + new THREE.Color(lin[0], lin[1], lin[2]).convertLinearToSRGB().getHexString();
          var rec = byTone[rg.tone];
          if (!rec) {
            rec = byTone[rg.tone] = {
              tone: rg.tone, hex: srgb,
              linear: [+lin[0].toFixed(6), +lin[1].toFixed(6), +lin[2].toFixed(6)],
              vertices: 0, parts: 0
            };
            order.push(rec);
          }
          rec.vertices += rg.count;
          rec.parts += 1;
        }
        out.meshes[gk] = {
          name: mesh.name,
          uuid: mesh.geometry.uuid,
          vertices: attr.count,
          ranges: pm.ranges.length,
          tiles: order
        };
        out.totals.vertices += attr.count;
        out.totals.parts += pm.ranges.length;
        out.totals.tones += order.length;
      }
      out.groupUuid = group.uuid;
      return out;
    }

    return result;
  }

  /* =======================================================================
   *  트리 탑 별
   * ===================================================================== */
  function makeStarShape(outer, inner, points) {
    var shape = new THREE.Shape();
    for (var i = 0; i < points * 2; i++) {
      var r = (i % 2 === 0) ? outer : inner;
      var a = Math.PI / 2 + i * Math.PI / points;
      var x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }

  function buildStarTopper(anchor, opt) {
    var o = Object.assign({ outer: 0.195, inner: 0.082, thickness: 0.042, seed: 7 }, opt || {});
    var group = new THREE.Group();
    group.name = 'star-topper';
    group.position.set(anchor.position.x, anchor.position.y, anchor.position.z);

    var shape = makeStarShape(o.outer, o.inner, 5);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: o.thickness,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 2,
      curveSegments: 1,
      steps: 1
    });
    geo.center();

    var starMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xe8bd63).convertSRGBToLinear(),
      metalness: 1.0,
      roughness: 0.18,
      emissive: new THREE.Color(0xffb64a).convertSRGBToLinear(),
      emissiveIntensity: 0.55,
      envMapIntensity: 2.1
    });
    var star = new THREE.Mesh(geo, starMat);
    star.name = 'star-topper-mesh';
    star.position.y = o.outer + 0.055;
    star.castShadow = true;
    group.add(star);

    // 별빛 글로우 스프라이트
    var glowTex = global.PropTex.makeStarGlowTexture();
    var glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color(0xffdfae), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
      toneMapped: false, opacity: 0.52
    });
    var glow = new THREE.Sprite(glowMat);
    glow.scale.set(1.12, 1.12, 1);
    glow.position.y = o.outer + 0.055;
    glow.renderOrder = 12;
    group.add(glow);

    // 장착 받침(작은 금속 콘)
    var mountMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xb9913f).convertSRGBToLinear(),
      metalness: 1.0, roughness: 0.35, envMapIntensity: 1.4
    });
    var mount = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 0.075, 12), mountMat);
    mount.position.y = 0.030;
    group.add(mount);

    // 별 자체 발광이 위쪽 침엽을 비추게
    var light = new THREE.PointLight(0xffcf94, 1.0, 2.6, 2.0);
    light.position.y = o.outer + 0.02;
    group.add(light);

    var t0 = 0;
    function update(t) {
      t0 = t;
      star.rotation.y = t * 0.42;
      var pulse = 0.5 + 0.5 * Math.sin(t * 1.35);
      starMat.emissiveIntensity = 0.42 + 0.30 * pulse;
      glowMat.opacity = 0.46 + 0.10 * pulse;
      glow.scale.setScalar(1.07 + 0.07 * pulse);
      light.intensity = 0.85 + 0.35 * pulse;
    }

    return {
      group: group, star: star, glow: glow, light: light, update: update,
      stats: { outer: o.outer, thickness: o.thickness, glowScale: 1.55 }
    };
  }

  global.Ornaments = {
    buildOrnaments: buildOrnaments,
    buildStarTopper: buildStarTopper,
    COLORS: COLORS,
    STYLES: STYLES,
    STYLE_ORDER: STYLE_ORDER
  };
})(this);
