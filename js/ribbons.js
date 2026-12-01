/* =========================================================================
 *  ribbons.js — 유리볼 오너먼트 상단 금속 캡의 새틴 리본 매듭
 *   · 유광·무광·글리터 유리볼(종·솔방울 제외)의 금속 캡 바로 위에 3D 매듭
 *   · 좌우 입체 루프 2개(납작한 타원 단면을 따라가는 리본 튜브)
 *     + 중앙 둥근 매듭 + 볼 곡면을 감싸며 내려오는 리본 꼬리 2줄(제비꼬리 컷)
 *   · 색상별 병합 메시 → 드로우콜 +3
 *   · 각 매듭은 트리 바깥(방위각)을 향하도록 회전 배치
 *
 *  11단계: 리본 색 3종이 오너먼트 스타일과 함께 4세트로 바뀐다(4번째 세트는 모던 블랙).
 *   · 매듭의 색상 묶음(그룹)은 9단계 그대로 두고 3개 메시의 material.color 만 교체
 *     → 지오메트리 재빌드·드로우콜 증가 없음.
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  /* ---------- 새틴 리본 3색 ---------- */
  var COLORS = {
    crimson: 0x7d0a1c,
    champagne: 0xa8843f,
    deepGreen: 0x114a30
  };
  var ORDER = ['crimson', 'champagne', 'deepGreen'];

  /* ---------- 리본 색 스타일 4종 ----------
   *  각 스타일은 9단계의 3개 색상 그룹(crimson/champagne/deepGreen 순서)에
   *  새 hex 만 지정한다. classic 은 9단계와 같은 값.
   * ---------------------------------------------------- */
  var STYLES = {
    classic: {
      id: 'classic', label: '클래식',
      colors: { crimson: 0x7d0a1c, champagne: 0xa8843f, deepGreen: 0x114a30 }
    },
    snow: {
      id: 'snow', label: '스노우',
      colors: { crimson: 0xc2ccd6, champagne: 0xeef3f7, deepGreen: 0x8dbcdd }
    },
    rosegold: {
      id: 'rosegold', label: '로즈골드',
      colors: { crimson: 0xb08a4a, champagne: 0xa8635c, deepGreen: 0xdcc9a6 }
    },
    black: {
      id: 'black', label: '모던 블랙',
      colors: { crimson: 0x1c1e24, champagne: 0xb58d3e, deepGreen: 0xd4bc84 }
    }
  };

  // 볼 색 → 리본 색 후보(첫 번째가 우선, 두 번째는 가끔)
  var PAIRS = {};
  PAIRS[0xb0122c] = ['champagne', 'deepGreen'];   // 크림슨 볼
  PAIRS[0x7d0d20] = ['champagne', 'deepGreen'];   // 진크림슨 볼
  PAIRS[0xd8b878] = ['crimson', 'deepGreen'];     // 샴페인 볼
  PAIRS[0xd3cfc4] = ['crimson', 'deepGreen'];     // 실버 볼
  PAIRS[0x1c5a37] = ['champagne', 'crimson'];     // 딥그린 볼
  PAIRS[0xd9ab52] = ['deepGreen', 'crimson'];     // 골드 글리터 볼
  var PAIR_W = [0.74, 0.26];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* =======================================================================
   *  정점·면 모으기 (로컬 좌표 → 마지막에 월드 행렬 적용)
   * ===================================================================== */
  function Mesh() { this.v = []; this.f = []; }

  Mesh.prototype.vert = function (x, y, z) {
    this.v.push(new THREE.Vector3(x, y, z));
    return this.v.length - 1;
  };

  Mesh.prototype.tri = function (a, b, c) { this.f.push(a, b, c); };

  Mesh.prototype.quad = function (a, b, c, d) {
    this.f.push(a, b, c, a, c, d);
  };

  Mesh.prototype.addGeometry = function (geo, mat4) {
    var pos = geo.attributes.position;
    var base = this.v.length;
    for (var i = 0; i < pos.count; i++) {
      var p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (mat4) p.applyMatrix4(mat4);
      this.v.push(p);
    }
    if (geo.index) {
      var idx = geo.index;
      for (var k = 0; k < idx.count; k += 3) {
        this.tri(base + idx.getX(k), base + idx.getX(k + 1), base + idx.getX(k + 2));
      }
    } else {
      for (var k2 = 0; k2 < pos.count; k2 += 3) this.tri(base + k2, base + k2 + 1, base + k2 + 2);
    }
  };

  // 면적 가중 평균 노멀로 매끄러운 음영. 비인덱스(정점 중복) 지오메트리로 내보낸다.
  Mesh.prototype.geometry = function (matrix) {
    var n = this.v.length;
    var nor = new Array(n);
    var i;
    for (i = 0; i < n; i++) nor[i] = new THREE.Vector3();

    var e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
    for (i = 0; i < this.f.length; i += 3) {
      var a = this.f[i], b = this.f[i + 1], c = this.f[i + 2];
      e1.subVectors(this.v[b], this.v[a]);
      e2.subVectors(this.v[c], this.v[a]);
      fn.crossVectors(e1, e2);
      nor[a].add(fn); nor[b].add(fn); nor[c].add(fn);
    }

    var total = this.f.length;
    var pos = new Float32Array(total * 3);
    var nm = new Float32Array(total * 3);
    for (i = 0; i < total; i++) {
      var idx = this.f[i];
      var p = this.v[idx];
      var nn = nor[idx];
      var len = nn.length();
      if (len < 1e-12) nn.set(0, 1, 0); else nn.multiplyScalar(1 / len);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      nm[i * 3] = nn.x; nm[i * 3 + 1] = nn.y; nm[i * 3 + 2] = nn.z;
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nm, 3));
    if (matrix) g.applyMatrix4(matrix);
    g.computeBoundingSphere();
    return g;
  };

  function mergeGeometries(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].attributes.position.count;
    var pos = new Float32Array(total * 3);
    var nor = new Float32Array(total * 3);
    var off = 0;
    for (i = 0; i < list.length; i++) {
      var pa = list[i].attributes.position.array;
      var na = list[i].attributes.normal.array;
      pos.set(pa, off * 3);
      nor.set(na, off * 3);
      off += pa.length / 3;
      list[i].dispose();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.computeBoundingSphere();
    return g;
  }

  /* =======================================================================
   *  루프 — 납작한 타원 단면을 따라가는 리본 (0 → 바깥 → 0)
   * ===================================================================== */
  function addLoop(mesh, side, s0, rng) {
    var N = 16, radial = 8;
    var s = s0 * 0.78;                                     // 볼 지름 대비 적당한 매듭 크기
    var L = 0.62 * s, Y0 = 0.17 * s, Zb = 0.13 * s;
    var bulge = 0.93 + 0.16 * rng();
    var hgt = 0.94 + 0.14 * rng();
    var i, u;

    var path = [];
    for (i = 0; i < N; i++) {
      u = i / (N - 1);
      var sp = Math.sin(Math.PI * u);
      path.push(new THREE.Vector3(
        side * L * Math.pow(sp, 1.12) * bulge,
        Y0 * Math.sin(TAU * u) * hgt,
        Zb * sp
      ));
    }

    var rings = [];
    var Z = new THREE.Vector3(0, 0, 1);
    for (i = 0; i < N; i++) {
      var a = path[Math.max(0, i - 1)], b = path[Math.min(N - 1, i + 1)];
      var T = new THREE.Vector3().subVectors(b, a).normalize();
      u = i / (N - 1);
      var W = new THREE.Vector3().crossVectors(Z, T);
      if (W.lengthSq() < 1e-9) W.set(0, 1, 0);
      W.normalize();
      var D = new THREE.Vector3().crossVectors(T, W).normalize();
      // 살짝 비틀어 매듭 쪽은 수직, 바깥쪽은 누운 방향으로 → 새틴 반사가 흐른다
      var tw = (18 * Math.sin(Math.PI * u) - 6) * Math.PI / 180;
      var Wr = W.clone().multiplyScalar(Math.cos(tw)).addScaledVector(D, Math.sin(tw));
      var Dr = D.clone().multiplyScalar(Math.cos(tw)).addScaledVector(W, -Math.sin(tw));
      var sp2 = Math.sin(Math.PI * u);
      rings.push({
        p: path[i], W: Wr, D: Dr,
        hw: 0.5 * s * (0.16 + 0.19 * Math.pow(sp2, 0.62)),
        hd: s * (0.017 + 0.012 * sp2)
      });
    }

    var idx = [];
    for (i = 0; i < N; i++) {
      var r = rings[i], row = [];
      for (var j = 0; j < radial; j++) {
        var ang = j / radial * TAU;
        var p = r.p.clone()
          .addScaledVector(r.W, Math.cos(ang) * r.hw)
          .addScaledVector(r.D, Math.sin(ang) * r.hd);
        row.push(mesh.vert(p.x, p.y, p.z));
      }
      idx.push(row);
    }
    for (i = 0; i < N - 1; i++) {
      for (var j2 = 0; j2 < radial; j2++) {
        var j3 = (j2 + 1) % radial;
        mesh.quad(idx[i][j2], idx[i][j3], idx[i + 1][j3], idx[i + 1][j2]);
      }
    }
  }

  /* =======================================================================
   *  꼬리 — 볼 곡면을 따라 내려오는 리본 스트립 (끝은 제비꼬리 컷)
   * ===================================================================== */
  function addTail(mesh, side, s, rng) {
    var ballC = new THREE.Vector3(0, -(s + 0.020), 0);
    var phi = side * (0.56 + 0.14 * rng());
    var dir = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi));
    var thEnd = 1.24 + 0.16 * rng();
    var thetas = [0.38, 0.60, 0.82, 1.00, 1.14];
    thetas.push(thEnd);

    var pts = [new THREE.Vector3(dir.x * 0.012, -0.004, dir.z * 0.012)];
    var prevTh = 0;
    for (var i = 0; i < thetas.length; i++) {
      var f = i / (thetas.length - 1);
      var R = s * 1.02 * (1 + 0.11 * f * f);                 // 끝으로 갈수록 살짝 들뜬다
      var th = Math.max(prevTh + 0.04, thetas[i] * (0.96 + 0.08 * rng()));
      prevTh = th;
      pts.push(new THREE.Vector3(
        dir.x * R * Math.sin(th),
        ballC.y + R * Math.cos(th),
        dir.z * R * Math.sin(th)
      ));
    }

    var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    var SEG = 13;
    var colU = [-1, -0.5, 0, 0.5, 1];
    var rows = [];
    var i2, p, T;
    for (i2 = 0; i2 <= SEG; i2++) {
      var t = i2 / SEG;
      p = curve.getPoint(t);
      var pa = curve.getPoint(Math.max(0, t - 1 / SEG));
      var pb = curve.getPoint(Math.min(1, t + 1 / SEG));
      T = new THREE.Vector3().subVectors(pb, pa);
      if (T.lengthSq() < 1e-12) T.set(0, -1, 0);
      T.normalize();

      var surfN = new THREE.Vector3().subVectors(p, ballC);
      if (surfN.lengthSq() < 1e-12) surfN.set(0, 1, 0);
      surfN.normalize();
      var W = new THREE.Vector3().crossVectors(surfN, T);
      if (W.lengthSq() < 1e-9) W.set(1, 0, 0);
      W.normalize();
      var Nn = new THREE.Vector3().crossVectors(T, W).normalize();

      var hw = 0.5 * s * (0.26 - 0.05 * t);
      var cup = 0.16 * hw * Math.sin(Math.PI * Math.min(1, t * 1.15));
      var row = [];
      for (var c = 0; c < colU.length; c++) {
        var uu = colU[c];
        var q = p.clone()
          .addScaledVector(W, uu * hw)
          .addScaledVector(Nn, cup * (1 - uu * uu));
        // 마지막 줄은 가운데를 뒤로 당겨 제비꼬리(V) 컷
        if (i2 === SEG) q.addScaledVector(T, -0.42 * hw * (1 - Math.abs(uu)));
        row.push(mesh.vert(q.x, q.y, q.z));
      }
      rows.push(row);
    }

    for (i2 = 0; i2 < SEG; i2++) {
      for (var c2 = 0; c2 < colU.length - 1; c2++) {
        mesh.quad(rows[i2][c2], rows[i2][c2 + 1], rows[i2 + 1][c2 + 1], rows[i2 + 1][c2]);
      }
    }
  }

  /* =======================================================================
   *  매듭 — 가운데 둥근 매듭 + 캡을 감는 얇은 띠
   * ===================================================================== */
  function addKnot(mesh, s) {
    var knot = new THREE.SphereGeometry(1, 12, 9);
    var m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0.012 * s),
      new THREE.Quaternion(),
      new THREE.Vector3(0.134 * s, 0.108 * s, 0.100 * s)
    );
    mesh.addGeometry(knot, m);
    knot.dispose();

    // 캡 둘레를 한 바퀴 감는 새틴 띠
    var band = new THREE.CylinderGeometry(0.232 * s, 0.245 * s, 0.058 * s, 12, 1, true);
    mesh.addGeometry(band, new THREE.Matrix4().makeTranslation(0, -0.016 * s, 0));
    band.dispose();
  }

  /* =======================================================================
   *  전체 리본
   * ===================================================================== */
  function buildRibbons(items, opt) {
    var o = Object.assign({ seed: 80221, tiltX: 4.2, tiltZ: 6.0 }, opt || {});
    var rng = global.PropTex.mulberry32(o.seed);

    var glass = [];
    var i;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.type === 'glossy' || it.type === 'matte' || it.type === 'glitter') glass.push(it);
    }

    var perColor = { crimson: [], champagne: [], deepGreen: [] };
    var placed = [];

    for (i = 0; i < glass.length; i++) {
      var it = glass[i];
      var s = it.size;
      var pair = PAIRS[it.color] || ['champagne', 'crimson'];
      var rbColor = rng() < PAIR_W[0] ? pair[0] : pair[1];

      var mesh = new Mesh();
      addKnot(mesh, s);
      addLoop(mesh, 1, s, rng);
      addLoop(mesh, -1, s, rng);
      addTail(mesh, 1, s, rng);
      addTail(mesh, -1, s, rng);

      var az = Math.atan2(it.x, it.z);                       // 로컬 +Z 가 트리 바깥
      var rx = (rng() - 0.5) * 2 * o.tiltX * Math.PI / 180;
      var rz = (rng() - 0.5) * 2 * o.tiltZ * Math.PI / 180;
      var quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, az, rz, 'YXZ'));
      var mat4 = new THREE.Matrix4().compose(
        new THREE.Vector3(it.x, it.y + 0.004, it.z), quat, new THREE.Vector3(1, 1, 1)
      );

      perColor[rbColor].push(mesh.geometry(mat4));
      placed.push({
        x: it.x, y: it.y + 0.004, z: it.z, size: s,
        ballColor: it.color, ballType: it.type,
        ribbon: rbColor, azimuth: az,
        tiltX: rx * 180 / Math.PI, tiltZ: rz * 180 / Math.PI
      });
    }

    /* ---------- 재질 ---------- */
    function makeMat(hex) {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex).convertSRGBToLinear(),
        roughness: 0.42,
        metalness: 0.05,
        envMapIntensity: 0.80,
        side: THREE.DoubleSide
      });
    }

    var group = new THREE.Group();
    group.name = 'ribbons';

    var meshes = {};
    var materials = {};
    var counts = { crimson: 0, champagne: 0, deepGreen: 0 };
    for (var k = 0; k < ORDER.length; k++) {
      var key = ORDER[k];
      if (!perColor[key].length) continue;
      var geo = mergeGeometries(perColor[key]);
      var mat = makeMat(COLORS[key]);
      var me = new THREE.Mesh(geo, mat);
      me.name = 'ribbon-' + key;
      me.castShadow = true;
      me.receiveShadow = false;
      me.frustumCulled = false;
      group.add(me);
      meshes[key] = me;
      materials[key] = mat;
      counts[key] = perColor[key].length;
    }

    var result = {
      group: group,
      meshes: meshes,
      materials: materials,
      colors: COLORS,
      count: placed.length,
      counts: counts,
      items: placed,
      setStyle: setStyle,
      probe: probe,
      styles: STYLES,
      style: 'classic',
      stats: {
        total: placed.length,
        byColor: counts,
        drawCalls: Object.keys(meshes).length,
        loops: placed.length * 2,
        tails: placed.length * 2,
        roughness: 0.42
      }
    };

    /* 스타일 적용: 리본 3개 메시의 material.color 만 교체 */
    function setStyle(id) {
      var st = STYLES[id];
      if (!st) return false;
      for (var si = 0; si < ORDER.length; si++) {
        var sk = ORDER[si];
        var mat = materials[sk];
        if (!mat) continue;
        mat.color = new THREE.Color(st.colors[sk]).convertSRGBToLinear();
      }
      result.style = id;
      return true;
    }

    /* 검증용: 그룹별 실제 리본 색(선형/ sRGB)과 메시 수 */
    function probe() {
      var out = { style: result.style, meshes: {}, counts: counts, groupUuid: group.uuid };
      for (var pi = 0; pi < ORDER.length; pi++) {
        var pk = ORDER[pi];
        var m = meshes[pk];
        if (!m) continue;
        var c = m.material.color;
        out.meshes[pk] = {
          name: m.name,
          uuid: m.geometry.uuid,
          hex: '#' + c.clone().convertLinearToSRGB().getHexString(),
          linear: [+c.r.toFixed(6), +c.g.toFixed(6), +c.b.toFixed(6)],
          triangles: m.geometry.attributes.position.count / 3
        };
      }
      return out;
    }

    return result;
  }

  global.Ribbons = {
    buildRibbons: buildRibbons,
    COLORS: COLORS,
    STYLES: STYLES
  };
})(this);
