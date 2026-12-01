/* =========================================================================
 *  ground.js — 하단 구성
 *   · 패브릭 트리 스커트(+ 금색 트림·리본)
 *   · 리본을 묶은 선물 상자 여러 개(크기·색 다양)
 *   · 전구 빛이 바닥에 번지는 은은한 글로우
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  /* ---------------- 스커트 프로파일 · 파형 (스커트·선물 공용) ---------------- */
  //  [반지름, 높이] — LatheGeometry 로 돌리기 전의 단면
  var SKIRT_PROF = [
    [0.255, 0.134], [0.400, 0.132], [0.560, 0.128], [0.700, 0.120], [0.840, 0.100],
    [0.980, 0.072], [1.130, 0.043], [1.290, 0.020], [1.430, 0.006]
  ];
  var SKIRT_R0 = SKIRT_PROF[0][0];
  var SKIRT_R1 = SKIRT_PROF[SKIRT_PROF.length - 1][0];

  //  단면 위 한 점(반지름 rad0, 높이 y0)이 각도 ang 에서 실제로 놓이는 자리 → [반지름, 높이]
  function skirtWave(rad0, y0, ang) {
    var t = Math.min(1, Math.max(0, (rad0 - SKIRT_R0) / (SKIRT_R1 - SKIRT_R0)));
    var amp = 0.092 * Math.pow(t, 1.25);
    var nr = rad0 + amp * Math.sin(ang * 11.0 + 0.4) + 0.012 * Math.pow(t, 1.2) * Math.sin(ang * 27.0);
    var ny = Math.max(0.005, y0 + 0.030 * Math.pow(t, 1.1) * Math.sin(ang * 11.0 + 2.1));
    return [nr, ny];
  }

  //  (각도, 반지름) 자리에서 스커트 천의 높이. 프로파일 링 사이는 선형 보간,
  //  스커트 바깥이면 바닥(0). 선물상자를 스커트 위에 앉히는 데 쓴다.
  function skirtHeightAt(rad, ang) {
    var prev = null;
    for (var i = 0; i < SKIRT_PROF.length; i++) {
      var w = skirtWave(SKIRT_PROF[i][0], SKIRT_PROF[i][1], ang);
      if (rad <= w[0]) {
        if (!prev) return Math.max(0, w[1]);
        var span = w[0] - prev[0];
        var f = span > 1e-6 ? (rad - prev[0]) / span : 0;
        return Math.max(0, prev[1] + (w[1] - prev[1]) * Math.min(1, Math.max(0, f)));
      }
      prev = w;
    }
    return 0;
  }

  /* ---------------- 트리 스커트 ---------------- */
  function buildSkirt(opt) {
    var o = Object.assign({ radial: 128, seed: 5150 }, opt || {});
    var grp = new THREE.Group();
    grp.name = 'tree-skirt';

    var prof = SKIRT_PROF.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var geo = new THREE.LatheGeometry(prof, o.radial);
    var pos = geo.attributes.position;
    var i;
    for (i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      var rad = Math.hypot(x, z);
      if (rad < 1e-5) continue;
      var ang = Math.atan2(z, x);
      var w = skirtWave(rad, y, ang);
      pos.setXYZ(i, Math.cos(ang) * w[0], w[1], Math.sin(ang) * w[0]);
    }
    geo.computeVertexNormals();

    var tex = global.PropTex.makeFabricTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(7, 2);
    var mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: new THREE.Color(0x8f1a2d).convertSRGBToLinear(),
      roughness: 0.80,
      metalness: 0.05,
      envMapIntensity: 0.55,
      side: THREE.DoubleSide
    });
    var skirt = new THREE.Mesh(geo, mat);
    skirt.name = 'tree-skirt-cloth';
    skirt.receiveShadow = true;
    skirt.castShadow = true;
    grp.add(skirt);

    // 외곽 금색 트림 (스커트 외곽 파형을 따라 밀착)
    var trimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd2a95c).convertSRGBToLinear(),
      metalness: 1.0, roughness: 0.32, envMapIntensity: 1.3
    });
    var trimPts = [];
    for (var ti = 0; ti < o.radial; ti++) {
      var tang = (ti / o.radial) * TAU;
      var tw = skirtWave(SKIRT_R1 + 0.006, 0.008, tang);
      trimPts.push(new THREE.Vector3(Math.cos(tang) * tw[0], tw[1] + 0.002, Math.sin(tang) * tw[0]));
    }
    var trimCurve = new THREE.CatmullRomCurve3(trimPts, true);
    var trim = new THREE.Mesh(new THREE.TubeGeometry(trimCurve, o.radial, 0.009, 6, true), trimMat);
    grp.add(trim);

    // 스커트 앞쪽 리본(Bow)
    var bowGrp = new THREE.Group();
    bowGrp.name = 'skirt-bow';
    var bowAng = 0.86;
    var bowRad = 1.055;
    var bowY = skirtHeightAt(bowRad, bowAng) + 0.016;
    bowGrp.position.set(Math.cos(bowAng) * bowRad, bowY, Math.sin(bowAng) * bowRad);
    bowGrp.rotation.y = -bowAng + Math.PI / 2;
    bowGrp.rotation.x = -0.10;

    var loopGeo = new THREE.TorusGeometry(0.070, 0.0125, 7, 18);
    for (var s = -1; s <= 1; s += 2) {
      var loop = new THREE.Mesh(loopGeo, trimMat);
      loop.scale.set(1, 0.62, 0.5);
      loop.position.x = s * 0.062;
      loop.rotation.z = s * 0.30;
      loop.castShadow = true;
      bowGrp.add(loop);
    }
    var knot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), trimMat);
    bowGrp.add(knot);
    for (s = -1; s <= 1; s += 2) {
      var tail = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.006, 0.085), trimMat);
      tail.position.set(s * 0.024, -0.028, 0.030);
      tail.rotation.z = s * 0.35;
      tail.rotation.x = 0.25;
      bowGrp.add(tail);
    }
    grp.add(bowGrp);

    return {
      group: grp, skirt: skirt, trim: trim, bow: bowGrp,
      radius: 1.436,
      stats: { radialSegments: o.radial }
    };
  }

  /* ---------------- 선물 상자 ---------------- */
  var GIFT_SPEC = [
    { w: 0.38, h: 0.25, d: 0.31, col: 0x9c1226, rib: 0xd8b571, ang: 0.28, rad: 1.30 },
    { w: 0.27, h: 0.17, d: 0.25, col: 0x14512f, rib: 0xe4d6b4, ang: 1.18, rad: 1.24 },
    { w: 0.32, h: 0.30, d: 0.28, col: 0x24476f, rib: 0xc9a45c, ang: 1.55, rad: 1.40 },
    { w: 0.24, h: 0.15, d: 0.22, col: 0xe0d3b6, rib: 0xa8122b, ang: 2.10, rad: 1.16 },
    { w: 0.42, h: 0.22, d: 0.30, col: 0xb08a3a, rib: 0x8f1d2c, ang: 2.72, rad: 1.34 },
    { w: 0.29, h: 0.20, d: 0.29, col: 0xa8adb4, rib: 0x2c5a86, ang: 3.32, rad: 1.19 },
    { w: 0.35, h: 0.28, d: 0.26, col: 0x6b1730, rib: 0xd8b571, ang: 3.95, rad: 1.44 },
    { w: 0.26, h: 0.19, d: 0.23, col: 0x37634a, rib: 0xdccba4, ang: 4.55, rad: 1.16 },
    { w: 0.33, h: 0.24, d: 0.31, col: 0xd8cfbe, rib: 0xa8142b, ang: 5.22, rad: 1.38 },
    { w: 0.23, h: 0.14, d: 0.21, col: 0x8d2036, rib: 0xcaa159, ang: 5.78, rad: 1.10 }
  ];

  function buildGifts(opt) {
    var o = Object.assign({ seed: 8899, spread: 1.0 }, opt || {});
    var rng = global.PropTex.mulberry32(o.seed);
    var grp = new THREE.Group();
    grp.name = 'gifts';

    var wrapTex = global.PropTex.makeWrapTexture();
    wrapTex.wrapS = wrapTex.wrapT = THREE.RepeatWrapping;
    wrapTex.repeat.set(2, 2);

    var bodyParts = [];
    var ribbonParts = [];

    /* 18단계: 기본 지오메트리는 만드는 즉시 toNonIndexed() 로 펼친다.
     *  mergeColoredParts() 는 정점만 이어 붙이고 index 를 옮기지 않으므로,
     *  indexed 지오메트리(Box/Torus/Sphere)를 그대로 넘기면 24개 정점이 순서대로
     *  아무 삼각형이나 이루어져 상자·리본이 뾰족한 파편으로 깨져 보였다. */
    function flat(geo) {
      if (!geo.index) return geo;
      var g = geo.toNonIndexed();
      geo.dispose();
      return g;
    }
    var boxGeo = flat(new THREE.BoxGeometry(1, 1, 1));
    var bandGeoX = flat(new THREE.BoxGeometry(1, 1, 1));
    var bandGeoZ = flat(new THREE.BoxGeometry(1, 1, 1));
    var knotGeo = flat(new THREE.SphereGeometry(0.14, 10, 8));
    var bowGeo = flat(new THREE.SphereGeometry(0.14, 14, 10));
    var tailGeo = flat(new THREE.BoxGeometry(0.14, 0.05, 0.55));

    var placed = [];
    for (var i = 0; i < GIFT_SPEC.length; i++) {
      var g = GIFT_SPEC[i];
      var jitA = (rng() - 0.5) * 0.10;
      var jitR = (rng() - 0.5) * 0.10;
      var GS = 1.30;
      var gw = g.w * GS, gh = g.h * GS, gd = g.d * GS;
      var ang = g.ang + jitA;
      var rad = (g.rad * 1.04 + jitR) * o.spread;
      var rotY = ang + Math.PI / 2 + (rng() - 0.5) * 0.55;

      var bx = Math.cos(ang) * rad;
      var bz = Math.sin(ang) * rad;

      /* 18단계: 바닥 높이 보정
       *  gh/2 + 0.020 으로는 물결치는 스커트(y 최대 ~0.07)에 파묻혔다.
       *  상자 발자국(3×3)을 훑어 스커트 천 높이의 평균에 앉히고,
       *  반경 방향 경사를 따라 살짝 기울여 천 위에 자연스럽게 얹는다. */
      var halfW = gw / 2, halfD = gd / 2;
      var hSum = 0, hN = 0, si, sj;
      for (si = -1; si <= 1; si++) {
        for (sj = -1; sj <= 1; sj++) {
          var rr = rad + sj * halfD * 0.92;
          var aa = ang + Math.atan2(si * halfW * 0.92, Math.max(0.20, rr));
          hSum += skirtHeightAt(rr, aa);
          hN++;
        }
      }
      var seatY = hSum / hN;
      var slope = (skirtHeightAt(rad + halfD, ang) - skirtHeightAt(rad - halfD, ang)) / (2 * halfD);
      var tilt = Math.max(-0.16, Math.min(0.16, Math.atan(slope)));

      var minCenterY = (gh / 2) * Math.cos(tilt) + Math.abs(Math.sin(tilt)) * Math.hypot(halfW, halfD) + 0.002;
      var by = Math.max(minCenterY, seatY + gh / 2 - 0.002);

      // 회전: yaw(상자 방향) 뒤에 스커트 경사만큼 반경 방향으로 눕힌다
      var qYaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
      var qTilt = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang)), tilt);
      var q = qTilt.clone().multiply(qYaw);
      var topC = new THREE.Vector3(bx, by, bz)
        .add(new THREE.Vector3(0, gh / 2, 0).applyQuaternion(q));   // 기울기를 반영한 상자 윗면 중심

      // 상자 본체
      var mBody = new THREE.Matrix4().compose(
        new THREE.Vector3(bx, by, bz), q, new THREE.Vector3(gw, gh, gd));
      var bodyClone = boxGeo.clone();
      bodyClone.applyMatrix4(mBody);
      bodyParts.push({ geo: bodyClone, color: new THREE.Color(g.col).convertSRGBToLinear() });

      // 리본 띠 2개(상자보다 살짝 크게 두되 교차면 Z-fighting 방지를 위해 높이를 미세 분리)
      var bandW = Math.min(gw, gd) * 0.16;
      var mBandX = new THREE.Matrix4().compose(
        new THREE.Vector3(bx, by, bz), q, new THREE.Vector3(gw + 0.006, gh + 0.006, bandW));
      var mBandZ = new THREE.Matrix4().compose(
        new THREE.Vector3(bx, by, bz), q, new THREE.Vector3(bandW, gh + 0.0075, gd + 0.0075));
      var cX = bandGeoX.clone(); cX.applyMatrix4(mBandX);
      var cZ = bandGeoZ.clone(); cZ.applyMatrix4(mBandZ);
      var ribCol = new THREE.Color(g.rib).convertSRGBToLinear();
      ribbonParts.push({ geo: cX, color: ribCol });
      ribbonParts.push({ geo: cZ, color: ribCol });

      /* 리본 매듭
       *  knotGeo = Sphere(0.14, 10, 8), bowGeo = Sphere(0.14, 14, 10)  (반지름 0.14 기준 배율)
       *  부드러운 타원 2개(고리) + 중심 매듭 + 납작한 리본 꼬리 2개. */
      var s, t2;
      var bowR = gw * 0.165;                   // 고리 하나의 가로 반지름
      var k = 1 / 0.14;                       // Sphere(반지름 0.14) → 실제 크기 배율
      for (s = -1; s <= 1; s += 2) {
        var lOff = new THREE.Vector3(s * bowR * 0.56, bowR * 0.32, 0).applyQuaternion(q);
        var qLoop = q.clone().multiply(new THREE.Quaternion().setFromEuler(
          new THREE.Euler(0, s * 0.25, s * 0.55)));
        var mLoop = new THREE.Matrix4().compose(
          topC.clone().add(lOff), qLoop,
          new THREE.Vector3(bowR * k, bowR * 0.58 * k, bowR * 0.42 * k));
        var cL = bowGeo.clone(); cL.applyMatrix4(mLoop);
        ribbonParts.push({ geo: cL, color: ribCol });
      }
      var mKnot = new THREE.Matrix4().compose(
        topC.clone().add(new THREE.Vector3(0, bowR * 0.30, 0).applyQuaternion(q)),
        q, new THREE.Vector3(bowR * 0.34 * k, bowR * 0.32 * k, bowR * 0.34 * k));
      var cK = knotGeo.clone(); cK.applyMatrix4(mKnot);
      ribbonParts.push({ geo: cK, color: ribCol });

      // 리본 꼬리: 매듭에서 상자 윗면을 따라 비스듬히 늘어진 납작한 리본 2개
      for (t2 = -1; t2 <= 1; t2 += 2) {
        var tOff = new THREE.Vector3(t2 * gw * 0.050, 0.006, gw * 0.060).applyQuaternion(q);
        var mTail = new THREE.Matrix4().compose(
          topC.clone().add(tOff),
          q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t2 * 0.62, 0))),
          new THREE.Vector3((gw * 0.080) / 0.14, 0.12, (gw * 0.20) / 0.55));
        var cT = tailGeo.clone(); cT.applyMatrix4(mTail);
        ribbonParts.push({ geo: cT, color: ribCol });
      }

      placed.push({
        x: bx, y: by, z: bz, w: gw, h: gh, d: gd, color: g.col, rad: rad, angle: ang,
        seatY: seatY, tilt: tilt, top: by + gh / 2
      });
    }
    boxGeo.dispose(); bandGeoX.dispose(); bandGeoZ.dispose(); knotGeo.dispose(); bowGeo.dispose(); tailGeo.dispose();

    var bodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: wrapTex, roughness: 0.62, metalness: 0.10, envMapIntensity: 0.55
    });
    var ribMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.34, metalness: 0.85, envMapIntensity: 1.4
    });

    var bodyMesh = new THREE.Mesh(global.PropTex.mergeColoredParts(bodyParts), bodyMat);
    bodyMesh.name = 'gifts-body';
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.frustumCulled = false;
    grp.add(bodyMesh);

    var ribMesh = new THREE.Mesh(global.PropTex.mergeColoredParts(ribbonParts), ribMat);
    ribMesh.name = 'gifts-ribbon';
    ribMesh.castShadow = true;
    ribMesh.receiveShadow = true;
    ribMesh.frustumCulled = false;
    grp.add(ribMesh);

    return {
      group: grp, body: bodyMesh, ribbon: ribMesh, items: placed,
      count: placed.length,
      surf: skirtHeightAt,
      stats: { boxes: placed.length, materials: 2 }
    };
  }

  /* ---------------- 바닥 글로우 ---------------- */
  function buildFloorGlow() {
    var mat = new THREE.MeshBasicMaterial({
      map: global.PropTex.makeGlowTexture(),
      color: new THREE.Color(0xffcf94),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.004;
    mesh.name = 'floor-glow';
    mesh.renderOrder = 3;
    return {
      mesh: mesh,
      set: function (color, strength) {
        mat.color.copy(color);
        mat.opacity = 0.34 * strength;
      }
    };
  }

  global.GroundSet = {
    buildSkirt: buildSkirt,
    buildGifts: buildGifts,
    buildFloorGlow: buildFloorGlow
  };
})(this);
