/* =========================================================================
 *  snow.js — 3단계: 눈 내리는 효과 (Snowfall)
 *
 *   · 절차적 soft circle / bokeh 셰이더(텍스처 없음)로 그리는 다층 THREE.Points
 *       전경  : 카메라를 감싸는 부피를 채우는 눈 — 큰 보케 입자 + 작은 눈송이 혼합
 *       중간층: 트리 둘레를 채우는 눈
 *       원경  : 멀리 흩날리는 잔눈
 *   · 층마다 낙하 속도·크기·투명도를 다르게 주고, 사인파 기반 잔잔한 좌우 흔들림
 *   · W(바람) 가 켜지면 횡풍이 세지고 흔들림도 조금 커진다
 *   · 전구 반경(트리 중심)에 가까운 눈은 따뜻한 빛을 머금고, 바깥은 겨울 화이트
 *   · 바닥(y <= 0.02)에서 부드럽게 사라지고 상단(y ~ 8.5)에서 리스폰
 *     (전경 층은 카메라를 따라가는 상자 안에서 위/아래로 순환)
 * ========================================================================= */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  /* ---------------- 셰이더 ---------------- */
  var VERT = [
    'attribute float aSize;',
    'attribute float aAlpha;',
    'attribute float aWarm;',
    'attribute float aBokeh;',
    'attribute float aFollow;',
    'uniform float uScale;',
    'uniform float uMaxPoint;',
    'varying float vAlpha;',
    'varying float vWarm;',
    'varying float vBokeh;',
    'varying float vFollow;',
    'varying vec3 vWorld;',
    'void main() {',
    '  vec4 world = modelMatrix * vec4(position, 1.0);',
    '  vWorld = world.xyz;',
    '  vec4 mv = viewMatrix * world;',
    '  float dist = max(-mv.z, 0.06);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(aSize * uScale / dist, 1.0, uMaxPoint);',
    // 카메라 바로 앞을 지나는 입자는 화면을 덮지 않도록 옅게
    '  float nearFade = smoothstep(0.15, 0.70, dist);',
    '  vAlpha = aAlpha * nearFade;',
    '  vWarm = aWarm;',
    '  vBokeh = aBokeh;',
    '  vFollow = aFollow;',
    '}'
  ].join('\n');

  var FRAG = [
    'uniform vec3 uCool;',
    'uniform vec3 uWarm;',
    'uniform float uOpacity;',
    'uniform vec3 uCamPos;',
    'uniform vec3 uBox;',
    'varying float vAlpha;',
    'varying float vWarm;',
    'varying float vBokeh;',
    'varying float vFollow;',
    'varying vec3 vWorld;',
    'void main() {',
    '  vec2 pc = gl_PointCoord - vec2(0.5);',
    '  float d = length(pc) * 2.0;',
    '  if (d > 1.0) discard;',
    // 눈송이: 넓게 번지는 헤일로 + 살짝 밝은 중심
    '  float ring = 1.0 - smoothstep(0.0, 1.0, d);',
    '  float flake = pow(max(1e-5, ring), 2.6) * 0.78 + pow(max(1e-5, ring), 0.75) * 0.22 + (1.0 - smoothstep(0.0, 0.40, d)) * 0.34;',
    // 보케: 초점이 나간 빛망울 — 평평한 원판 + 살짝 밝은 테두리
    '  float disc = 1.0 - smoothstep(0.58, 1.00, d);',
    '  float rim = smoothstep(0.60, 0.88, d) * (1.0 - smoothstep(0.88, 1.00, d));',
    '  float bokeh = disc * 0.60 + rim * 0.26;',
    '  float shape = mix(flake, bokeh, vBokeh);',
    // 위/아래 페이드: 바닥에 닿기 전에 옅어지고, 상단에서 스며든다
    '  float yF = smoothstep(0.015, 0.62, vWorld.y) * (1.0 - smoothstep(7.80, 8.45, vWorld.y));',
    // 전구 반경(트리 중심)에 가까울수록 따뜻한 빛을 머금는다
    '  float h = clamp((vWorld.y - 0.11) / 6.0, 0.0, 1.0);',
    '  float crown = 1.80 * pow(max(1e-5, 1.0 - h), 0.66) + 0.05;',
    '  float rad = length(vWorld.xz);',
    '  float inside = 1.0 - smoothstep(crown * 0.55, crown * 1.55, rad);',
    '  float warm = clamp(inside * (0.55 + 0.75 * vWarm), 0.0, 1.0);',
    '  vec3 col = mix(uCool, uWarm, warm);',
    '  col *= 0.88 + 0.34 * warm;',
    // 전경 층은 카메라를 따라가는 상자 경계에서 옅어져 순환 순간이 보이지 않게
    '  vec3 rel = abs(vWorld - uCamPos);',
    '  float bx = 1.0 - smoothstep(uBox.x * 0.62, uBox.x * 0.97, rel.x);',
    '  float bz = 1.0 - smoothstep(uBox.y * 0.62, uBox.y * 0.97, rel.z);',
    '  float by = 1.0 - smoothstep(uBox.z * 0.62, uBox.z * 0.97, rel.y);',
    '  float boxFade = mix(1.0, bx * bz * by, vFollow);',
    '  float alpha = shape * vAlpha * uOpacity * yF * boxFade;',
    '  if (alpha < 0.002) discard;',
    '  gl_FragColor = vec4(col, alpha);',
    '}'
  ].join('\n');

  /* ---------------- 유틸 ---------------- */
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  // 셰이더와 같은 식으로 한 점의 “따뜻한 정도”를 계산 (검증용)
  function warmAt(x, y, z, warmBias) {
    var h = Math.min(1, Math.max(0, (y - 0.11) / 6.0));
    var crown = 1.80 * Math.pow(Math.max(0, 1 - h), 0.66) + 0.05;
    var rad = Math.hypot(x, z);
    var inside = 1 - smoothstep(crown * 0.55, crown * 1.55, rad);
    return Math.min(1, Math.max(0, inside * (0.55 + 0.75 * (warmBias === undefined ? 0.5 : warmBias))));
  }

  /* ---------------- 눈 시스템 ---------------- */
  function buildSnowfall(opt) {
    var o = Object.assign({
      seed: 20261224,
      ground: 0.02,
      top: 8.5,
      layers: [
        /* 전경: 카메라를 감싸는 상자 안에서 순환.
           큰 보케 입자(초점 나간 눈)와 작은 눈송이를 섞어 깊이감을 만든다. */
        {
          key: 'fore', follow: true, count: 900,
          box: { hx: 2.20, hz: 2.20, hy: 1.90 },
          radius: [0.35, 3.2], disc: 'area',
          fall: [0.26, 1.05], sway: [0.045, 0.220], freq: [0.40, 1.15], drift: [0.6, 1.5],
          groups: [
            { share: 0.26, size: [0.120, 0.380], alpha: [0.070, 0.185], bokeh: [0.85, 1.0] },
            { share: 0.74, size: [0.030, 0.090], alpha: [0.500, 0.950], bokeh: [0.0, 0.18] }
          ]
        },
        /* 중간층: 트리 둘레 */
        {
          key: 'mid', count: 1000,
          size: [0.036, 0.104], alpha: [0.420, 0.880],
          fall: [0.24, 0.62], radius: [0.0, 5.4], disc: 'concentrate',
          sway: [0.045, 0.200], freq: [0.40, 1.30], drift: [0.7, 1.6]
        },
        /* 원경: 작고 옅은 잔눈 */
        {
          key: 'far', count: 600,
          size: [0.011, 0.040], alpha: [0.150, 0.460],
          fall: [0.08, 0.24], radius: [3.2, 13.0], disc: 'area',
          sway: [0.015, 0.095], freq: [0.22, 0.80], drift: [0.6, 1.4]
        }
      ]
    }, opt || {});

    var rng = (global.PropTex && global.PropTex.mulberry32)
      ? global.PropTex.mulberry32(o.seed)
      : (function () { var s = o.seed; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();

    var total = 0;
    for (var li = 0; li < o.layers.length; li++) total += o.layers[li].count;

    /* ---------- 버퍼 ---------- */
    var pos = new Float32Array(total * 3);
    var aSize = new Float32Array(total);
    var aAlpha = new Float32Array(total);
    var aWarm = new Float32Array(total);
    var aBokeh = new Float32Array(total);
    var aFollow = new Float32Array(total);
    var px = new Float32Array(total);   // 흔들림 제외한 기준 위치
    var py = new Float32Array(total);
    var pz = new Float32Array(total);
    var fall = new Float32Array(total);
    var swAmp = new Float32Array(total);
    var swFreq = new Float32Array(total);
    var ph = new Float32Array(total);
    var drift = new Float32Array(total);
    var layerOf = new Uint8Array(total);
    var radiusOf = new Float32Array(total);   // 이 입자가 속한 층의 최대 반경
    var followOf = new Uint8Array(total);

    var geo = new THREE.BufferGeometry();
    var group = new THREE.Group();
    group.name = 'snowfall';

    var idx = 0, i, k, li2;
    var layerStats = [];

    function pickRadius(L) {
      var u = rng();
      var rmin = L.radius[0], rmax = L.radius[1];
      if (L.disc === 'concentrate') return rmin + (rmax - rmin) * Math.pow(u, 0.78);
      return Math.sqrt(rmin * rmin + (rmax * rmax - rmin * rmin) * u);
    }

    for (li = 0; li < o.layers.length; li++) {
      var L = o.layers[li];
      layerStats.push({ key: L.key, count: L.count, follow: !!L.follow });
      for (k = 0; k < L.count; k++, idx++) {
        layerOf[idx] = li;
        followOf[idx] = L.follow ? 1 : 0;
        aFollow[idx] = L.follow ? 1 : 0;
        radiusOf[idx] = L.radius[1];

        if (L.follow && L.box) {
          px[idx] = (rng() * 2 - 1) * L.box.hx;
          pz[idx] = (rng() * 2 - 1) * L.box.hz;
          py[idx] = 0.75 + (7.90 - 0.75) * rng();
        } else {
          var r = pickRadius(L);
          var ang = rng() * TAU;
          px[idx] = Math.cos(ang) * r;
          pz[idx] = Math.sin(ang) * r;
          py[idx] = o.ground + (o.top - o.ground) * rng();
        }

        aWarm[idx] = rng();
        fall[idx] = lerp(L.fall[0], L.fall[1], Math.pow(rng(), 0.85));
        swAmp[idx] = lerp(L.sway[0], L.sway[1], rng());
        swFreq[idx] = lerp(L.freq[0], L.freq[1], rng());
        ph[idx] = rng() * TAU;
        drift[idx] = lerp(L.drift[0], L.drift[1], rng());

        if (L.groups) {
          // 한 층 안에서 크기·투명도 그룹(보케 / 눈송이)을 섞는다
          var gsel = rng(), g = L.groups[0], gacc = 0;
          for (var gi = 0; gi < L.groups.length; gi++) {
            gacc += L.groups[gi].share;
            if (gsel <= gacc) { g = L.groups[gi]; break; }
          }
          var sz2 = Math.pow(rng(), 1.3);
          aSize[idx] = lerp(g.size[0], g.size[1], sz2);
          aAlpha[idx] = lerp(g.alpha[0], g.alpha[1], rng());
          aBokeh[idx] = lerp(g.bokeh[0], g.bokeh[1], rng());
        } else {
          var sz = Math.pow(rng(), 1.35);
          aSize[idx] = lerp(L.size[0], L.size[1], sz);
          aAlpha[idx] = lerp(L.alpha[0], L.alpha[1], rng());
          aBokeh[idx] = 0;
        }

        i = idx * 3;
        pos[i] = px[idx] + Math.sin(ph[idx]) * swAmp[idx];
        pos[i + 1] = py[idx];
        pos[i + 2] = pz[idx] + Math.cos(ph[idx] * 1.7) * swAmp[idx] * 0.85;
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(aAlpha, 1));
    geo.setAttribute('aWarm', new THREE.BufferAttribute(aWarm, 1));
    geo.setAttribute('aBokeh', new THREE.BufferAttribute(aBokeh, 1));
    geo.setAttribute('aFollow', new THREE.BufferAttribute(aFollow, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 900.0 },
        uMaxPoint: { value: 210.0 },
        uOpacity: { value: 1.0 },
        uCamPos: { value: new THREE.Vector3(0, 3.2, 0) },
        uBox: { value: new THREE.Vector3(2.2, 2.2, 1.9) },       // 전경 층 상자(hx, hz, hy)
        uCool: { value: new THREE.Color(0.795, 0.875, 1.0) },   // 은은한 겨울 화이트
        uWarm: { value: new THREE.Color(1.0, 0.845, 0.605) }    // 전구 빛을 머금은 톤
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false
    });

    // 전경 층 상자 크기를 셰이더 페이드에 그대로 전달
    for (li2 = 0; li2 < o.layers.length; li2++) {
      if (o.layers[li2].follow && o.layers[li2].box) {
        var bb = o.layers[li2].box;
        mat.uniforms.uBox.value.set(bb.hx, bb.hz, bb.hy);
      }
    }

    var points = new THREE.Points(geo, mat);
    points.name = 'snow-points';
    points.frustumCulled = false;
    points.renderOrder = 7;
    group.add(points);

    /* ---------- 상태 ---------- */
    var enabled = true;
    var time = 0;
    var wind = 0.0;        // 부드럽게 보간되는 바람 세기 0~1
    var windTarget = 0.0;
    var lastDt = 0;
    var cam = new THREE.Vector3(0, 3.2, 0);

    function respawn(j, L) {
      var r = pickRadius(L);
      var a = rng() * TAU;
      px[j] = Math.cos(a) * r;
      pz[j] = Math.sin(a) * r;
      ph[j] = rng() * TAU;
    }

    function setCamera(v) {
      if (v) {
        cam.copy(v);
        mat.uniforms.uCamPos.value.copy(cam);
      }
      return cam;
    }

    function update(dt) {
      if (!enabled) return;
      dt = Math.min(Math.max(dt, 0), 0.1);
      lastDt = dt;
      if (dt > 0) time += dt;

      if (Math.abs(wind - windTarget) > 1e-4) {
        wind += (windTarget - wind) * Math.min(1, dt * 1.7);
      } else {
        wind = windTarget;
      }

      writePositions(dt);
    }

    function wrapRange(v, lo, span) {
      if (span <= 1e-6) return lo;
      return lo + ((((v - lo) % span) + span) % span);
    }

    function writePositions(dt) {
      var windDrift = 0.055 + 0.62 * wind;          // 바람이 켜지면 횡풍
      var swayGain = 1.0 + 1.25 * wind;             // 흔들림도 조금 커진다
      var swayFreqGain = 1.0 + 0.25 * wind;

      for (var j = 0; j < total; j++) {
        if (dt > 0) {
          var f = fall[j] * (1.0 + 0.12 * Math.sin(time * 0.63 + ph[j]));
          py[j] -= f * dt;

          // 횡풍 누적
          px[j] += windDrift * drift[j] * dt;
          pz[j] += windDrift * drift[j] * dt * 0.45;
        }

        if (followOf[j]) {
          // 전경 층: dt === 0(첫 프레임·시점 전환) 포함 항상 카메라 상자 안으로 모듈로 순환
          var Lb = o.layers[layerOf[j]].box;
          var loY = Math.max(0.75, Math.min(7.30, cam.y - Lb.hy));
          var hiY = Math.min(7.90, Math.max(loY + 0.6, cam.y + Lb.hy));
          px[j] = wrapRange(px[j], cam.x - Lb.hx, 2 * Lb.hx);
          pz[j] = wrapRange(pz[j], cam.z - Lb.hz, 2 * Lb.hz);
          py[j] = wrapRange(py[j], loY, hiY - loY);
        } else if (dt > 0) {
          // 바닥에 닿으면 상단에서 다시 내려온다 (지면 아래로 박히지 않음)
          if (py[j] <= o.ground) {
            respawn(j, o.layers[layerOf[j]]);
            py[j] = o.top - (o.ground - py[j]);
          }
          var lim = radiusOf[j];
          if (px[j] > lim) px[j] -= 2 * lim; else if (px[j] < -lim) px[j] += 2 * lim;
          if (pz[j] > lim) pz[j] -= 2 * lim; else if (pz[j] < -lim) pz[j] += 2 * lim;
        }

        var amp = swAmp[j] * swayGain;
        var w = swFreq[j] * swayFreqGain;
        var i3 = j * 3;
        pos[i3] = px[j] + Math.sin(time * w + ph[j]) * amp;
        pos[i3 + 1] = py[j];
        pos[i3 + 2] = pz[j] + Math.cos(time * w * 0.87 + ph[j] * 1.7) * amp * 0.85;
      }
      geo.attributes.position.needsUpdate = true;
    }

    function setViewport(pxHeight, fovDeg, dpr) {
      // gl_PointSize = size * uScale / dist  (three PointsMaterial 과 같은 sizeAttenuation)
      var h = pxHeight || 1000;
      var fov = (fovDeg || 35) * Math.PI / 180;
      mat.uniforms.uScale.value = h / (2 * Math.tan(fov * 0.5));
      if (dpr) mat.uniforms.uMaxPoint.value = 210.0 * Math.max(1, Math.min(2, dpr));
    }

    function setEnabled(v) {
      enabled = v === undefined ? !enabled : !!v;
      group.visible = enabled;
      return enabled;
    }

    function setWind(v) {
      windTarget = Math.max(0, Math.min(1, v));
      return windTarget;
    }

    function setOpacity(v) {
      mat.uniforms.uOpacity.value = v;
    }

    function bbox() {
      if (total === 0) {
        return { min: [0, 0, 0], max: [0, 0, 0], meanY: 0, meanRadius: 0, nearTree: 0, outsideTree: 0 };
      }
      var minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      var minZ = Infinity, maxZ = -Infinity, sumY = 0, sumR = 0, warmNear = 0, warmFar = 0;
      for (var j = 0; j < total; j++) {
        var x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2];
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        sumY += y;
        var r = Math.hypot(x, z);
        sumR += r;
        // 셰이더와 같은 근사식으로 트리 근처 눈의 비중을 뽑아 둔다 (검증용)
        var hh = Math.min(1, Math.max(0, (y - 0.11) / 6.0));
        var crown = 1.80 * Math.pow(Math.max(0, 1 - hh), 0.66) + 0.05;
        if (r < crown * 1.05) warmNear++; else if (r > crown * 1.55) warmFar++;
      }
      return {
        min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
        meanY: sumY / total, meanRadius: sumR / total,
        nearTree: warmNear, outsideTree: warmFar
      };
    }

    function sample(n) {
      n = Math.min(n || 8, total);
      var out = [];
      for (var j = 0; j < n; j++) {
        out.push({
          p: [pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]],
          size: aSize[j], alpha: aAlpha[j], bokeh: aBokeh[j],
          layer: o.layers[layerOf[j]].key
        });
      }
      return out;
    }

    var stats = {
      count: total,
      layers: layerStats,
      top: o.top,
      ground: o.ground
    };

    // 초기 상태를 한 번 반영
    writePositions(0);

    return {
      group: group,
      points: points,
      material: mat,
      geometry: geo,
      update: update,
      setCamera: setCamera,
      setViewport: setViewport,
      setEnabled: setEnabled,
      setWind: setWind,
      setOpacity: setOpacity,
      isEnabled: function () { return enabled; },
      getState: function () {
        var b = bbox();
        return {
          enabled: enabled,
          visible: group.visible,
          count: total,
          layers: layerStats,
          time: time,
          wind: wind,
          windTarget: windTarget,
          camera: [cam.x, cam.y, cam.z],
          box: b,
          pointSizeMax: mat.uniforms.uMaxPoint.value,
          pointScale: mat.uniforms.uScale.value
        };
      },
      sample: sample,
      warmAt: warmAt,
      stats: stats
    };
  }

  global.Snowfall = { buildSnowfall: buildSnowfall };
})(this);
