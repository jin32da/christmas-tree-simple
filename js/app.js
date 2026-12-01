/* =========================================================================
 *  app.js — 12단계 크리스마스 트리
 *   11단계 그대로(전나무·전구 330·전구 색상 4종·리본 116·오너먼트 150·캐롤 6곡·
 *   캔디케인 25·별·스커트·선물·눈·바람·프리셋·장식 스타일 4종) +
 *   침엽·스프레이 카드·가지 재질의 셰이더 적설(uSnowCover 유니폼, 기본 ON).
 *   · 적설은 프래그먼트 셰이더에서만 섞으므로 드로우콜·지오메트리 변화 0.
 * ========================================================================= */
(function () {
  'use strict';

  var PED_TOP = 0.112;
  var TREE_HEIGHT = 6.0;

  var container = document.getElementById('app');
  if (!container) return;

  /* ---------------- 렌더러 ---------------- */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
  } catch (err) {
    var failLoader = document.getElementById('loader');
    if (failLoader) {
      failLoader.innerHTML = '<div style="text-align:center;max-width:300px;line-height:1.6">WebGL 3D 화면을 초기화하지 못했어요.<br>브라우저 하드웨어 가속을 확인한 뒤 새로고침해 주세요.</div>';
    }
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.30;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    loopPaused = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', function () {
    renderer.shadowMap.needsUpdate = true;
    if (loopPaused) {
      loopPaused = false;
      clock.getDelta();
      rafId = requestAnimationFrame(animate);
    }
  }, false);

  /* ---------------- 장면 / 카메라 ---------------- */
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070a0b);
  scene.fog = new THREE.FogExp2(0x0a1112, 0.0135);

  var camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 400);
  camera.position.set(8.60, 4.75, 10.40);

  /* ---------------- 조명 (1단계보다 림을 부드럽게) ---------------- */
  var hemi = new THREE.HemisphereLight(0x2f3b38, 0x0a0806, 0.34);
  scene.add(hemi);

  var key = new THREE.DirectionalLight(0xfff1de, 2.15);
  key.position.set(6.2, 6.4, 4.2);
  key.target.position.set(0, 2.6, 0);
  key.castShadow = true;
  key.shadow.mapSize.width = 2048;
  key.shadow.mapSize.height = 2048;
  key.shadow.camera.near = 1.0;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -5.0;
  key.shadow.camera.right = 5.0;
  key.shadow.camera.top = 6.0;
  key.shadow.camera.bottom = -6.0;
  key.shadow.bias = -0.0007;
  key.shadow.normalBias = 0.022;
  key.shadow.radius = 3;
  scene.add(key);
  scene.add(key.target);

  var fill = new THREE.DirectionalLight(0x9fb8e0, 0.44);
  fill.position.set(-7.0, 3.4, 4.2);
  fill.target.position.set(0, 2.4, 0);
  scene.add(fill);
  scene.add(fill.target);

  // 1단계에서 침엽 위쪽에 하얗게 튀던 림: 세기를 낮추고 색을 살짝 따뜻하게
  var rim = new THREE.DirectionalLight(0xd8e4f4, 0.62);
  rim.position.set(-3.4, 6.4, -7.2);
  rim.target.position.set(0, 3.2, 0);
  scene.add(rim);
  scene.add(rim.target);

  var rim2 = new THREE.DirectionalLight(0xc6d8f0, 0.18);
  rim2.position.set(5.0, 4.4, -5.6);
  rim2.target.position.set(0, 3.0, 0);
  scene.add(rim2);
  scene.add(rim2.target);

  // 선물·스커트가 어둠에 묻히지 않도록 낮은 위치의 따뜻한 필
  var lowFill = new THREE.DirectionalLight(0xffb877, 0.95);
  lowFill.position.set(2.6, 0.9, 4.4);
  lowFill.target.position.set(0, 0.35, 0);
  scene.add(lowFill);
  scene.add(lowFill.target);

  /* ---------------- 환경맵 (PMREM, 절차적) ---------------- */
  function makeEnvMap() {
    var pmrem = new THREE.PMREMGenerator(renderer);
    var envScene = new THREE.Scene();

    var cv = document.createElement('canvas');
    cv.width = 8; cv.height = 256;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0.0, '#050708');
    g.addColorStop(0.42, '#0b1011');
    g.addColorStop(0.62, '#1a2222');
    g.addColorStop(0.80, '#0a0f10');
    g.addColorStop(1.0, '#040505');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
    var tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;

    var dome = new THREE.Mesh(
      new THREE.SphereGeometry(60, 32, 24),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
    );
    envScene.add(dome);

    var softboxes = [];
    function softbox(w, h, intensity, pos, warm) {
      var c = warm ? new THREE.Color(intensity, intensity * 0.82, intensity * 0.58)
        : new THREE.Color(intensity, intensity, intensity * 0.98);
      var m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(0, 1.2, 0);
      envScene.add(m);
      softboxes.push(m);
    }
    softbox(12, 18, 1.15, [16, 15, 12]);
    softbox(9, 14, 0.52, [-15, 9, -13]);
    softbox(20, 6, 0.16, [0, -9, 6]);
    softbox(7, 9, 0.55, [0, 2.0, 15], true);   // 전구 빛을 흉내낸 따뜻한 면광원

    var rt = pmrem.fromScene(envScene, 0.03, 0.1, 200);
    scene.environment = rt.texture;
    pmrem.dispose();
    dome.geometry.dispose();
    dome.material.dispose();
    tex.dispose();
    for (var sb = 0; sb < softboxes.length; sb++) {
      softboxes[sb].geometry.dispose();
      softboxes[sb].material.dispose();
    }
    return rt.texture;
  }
  makeEnvMap();

  /* ---------------- 배경 / 바닥 / 받침대 ---------------- */
  var backdrop = new THREE.Mesh(
    new THREE.CylinderGeometry(38, 38, 60, 72, 1, true),
    new THREE.MeshBasicMaterial({ map: ProcTex.makeBackdropTexture(), side: THREE.BackSide, fog: false })
  );
  backdrop.position.y = 28;
  scene.add(backdrop);

  var floorMat = new THREE.MeshLambertMaterial({
    color: new THREE.Color(0x1a2122).convertSRGBToLinear()
  });
  var floor = new THREE.Mesh(new THREE.CircleGeometry(28, 96), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.0;
  floor.receiveShadow = true;
  scene.add(floor);

  (function buildPedestal() {
    var wood = ProcTex.makeWoodTextures();
    wood.top.repeat.set(1, 1);
    wood.side.repeat.set(4, 1);

    var sideMat = new THREE.MeshStandardMaterial({
      map: wood.side, color: new THREE.Color(0xb9a893).convertSRGBToLinear(), roughness: 0.55, metalness: 0.0, envMapIntensity: 0.35
    });
    var topMat = new THREE.MeshStandardMaterial({
      map: wood.top, color: new THREE.Color(0xae9c85).convertSRGBToLinear(), roughness: 0.48, metalness: 0.0, envMapIntensity: 0.4
    });
    var botMat = new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 0.95 });

    var lower = new THREE.Mesh(new THREE.CylinderGeometry(0.745, 0.775, 0.048, 96), [sideMat, topMat, botMat]);
    lower.position.y = 0.024;
    lower.castShadow = true;
    lower.receiveShadow = true;
    scene.add(lower);

    var upper = new THREE.Mesh(new THREE.CylinderGeometry(0.605, 0.645, 0.064, 96), [sideMat, topMat, botMat]);
    upper.position.y = 0.048 + 0.032;
    upper.castShadow = true;
    upper.receiveShadow = true;
    scene.add(upper);

    var lip = new THREE.Mesh(
      new THREE.TorusGeometry(0.607, 0.006, 8, 96),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9a8770).convertSRGBToLinear(), roughness: 0.45, metalness: 0.1 })
    );
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.1105;
    scene.add(lip);
  })();

  /* ---------------- 전나무 ---------------- */
  var tree = FirTree.buildFirTree({
    height: TREE_HEIGHT,
    whorls: 18,
    crownRadius: 1.62,
    trunkBase: 0.118,
    seed: 20261121
  });
  tree.group.position.y = PED_TOP;
  scene.add(tree.group);

  function shiftAnchor(a, dy) {
    a.position.y += dy;
    return a;
  }
  var A = tree.anchors;
  A.branchTips.forEach(function (a) { shiftAnchor(a, PED_TOP); });
  A.ornamentAnchors.forEach(function (a) { shiftAnchor(a, PED_TOP); });
  A.spiralAnchors.forEach(function (a) { shiftAnchor(a, PED_TOP); });
  shiftAnchor(A.topperAnchor, PED_TOP);

  window.TREE_ANCHORS = A;
  window.TREE_STATS = tree.stats;
  window.FIR_HEIGHT = TREE_HEIGHT + PED_TOP;

  /* ---------------- 전구 줄 ---------------- */
  var lights = FairyLights.buildFairyLights(A, { bulbs: 330, pointLightCount: 18, seed: 20261225 });
  scene.add(lights.group);

  /* ---------------- 오너먼트 ---------------- */
  var ornaments = Ornaments.buildOrnaments(A, tree, {
    pedTop: PED_TOP, treeHeight: TREE_HEIGHT,
    bands: 10, perBandBottom: 21, perBandTop: 9, minDist: 0.198, seed: 31415, yMin: 0.55
  });
  scene.add(ornaments.group);

  /* ---------------- 새틴 리본 매듭 (8단계) ---------------- */
  var ribbons = Ribbons.buildRibbons(ornaments.items, { seed: 80221 });
  ornaments.group.add(ribbons.group);          // 오너먼트(O) 토글에 함께 연동

  /* ---------------- 소품: 캔디케인 25개 (6단계 · 굵기 200%) ---------------- */
  var canes = Sweets.buildCandyCanes(A, tree, {
    pedTop: PED_TOP, treeHeight: TREE_HEIGHT,
    yMin: 0.62, bands: 9, slots: 50, wantCanes: 25,
    ornamentItems: ornaments.items,
    seed: 777
  });
  scene.add(canes.group);

  /* ---------------- 트리 탑 별 ---------------- */
  var star = Ornaments.buildStarTopper(A.topperAnchor);
  scene.add(star.group);

  /* ---------------- 스커트 / 선물 / 바닥 글로우 ---------------- */
  var skirt = GroundSet.buildSkirt();
  scene.add(skirt.group);

  var gifts = GroundSet.buildGifts();
  scene.add(gifts.group);

  var floorGlow = GroundSet.buildFloorGlow();
  scene.add(floorGlow.mesh);

  /* ---------------- 눈 (3단계) ---------------- */
  var snow = Snowfall.buildSnowfall({ seed: 20261224, top: 8.5, ground: 0.02 });
  scene.add(snow.group);
  snow.setViewport(renderer.domElement.height, camera.fov);
  snow.setWind(0);
  window.__SNOW__ = snow;

  /* ---------------- 바람 (정점 셰이더 흔들림) + 적설(프래그먼트) ---------------- */
  var windUniforms = { uTime: { value: 0 }, uWind: { value: 0.0 } };
  var windTarget = 0.0;

  /* 적설 유니폼: FirTree.snow.uniforms.uSnowCover 하나를 needle·card·wood 세 재질이 공유한다.
   * 0.0 ↔ 1.0 만 바꾸면 되므로 드로우콜·지오메트리 변화가 없다. */
  var snowCoverUniform = FirTree.snow.uniforms.uSnowCover;

  /* 한 재질에 바람(정점)과 적설(정점 varying + 프래그먼트)을 함께 주입한다.
   * snowKind 가 없으면(그림자 깊이 재질) 바람만 주입한다. */
  function patchFoliage(mat, specScale, snowKind) {
    mat.onBeforeCompile = function (shader) {
      if (snowKind) FirTree.snow.apply(shader, snowKind);
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWind = windUniforms.uWind;
      shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader;
      // 인스턴스 변환 이후(트리 모델 공간)에 수평 바람 변위를 적용해 방향 일관성을 유지한다
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        [
          'vec4 mvPosition = vec4( transformed, 1.0 );',
          '#ifdef USE_INSTANCING',
          '  mvPosition = instanceMatrix * mvPosition;',
          '#endif',
          '{',
          '  float wH = clamp( mvPosition.y * 0.155, 0.0, 1.0 );',
          '  float wAmp = uWind * pow( max( 1e-5, wH ), 1.55 );',
          '  float wPh = mvPosition.x * 0.62 + mvPosition.z * 0.47;',
          '  mvPosition.x += sin( uTime * 1.12 + wPh ) * wAmp;',
          '  mvPosition.z += cos( uTime * 0.91 + wPh * 1.27 ) * wAmp * 0.8;',
          '}',
          'mvPosition = modelViewMatrix * mvPosition;',
          'gl_Position = projectionMatrix * mvPosition;'
        ].join('\n')
      );
      // 상단 침엽에 하얗게 튀던 강한 스페큘러를 부드럽게 (디퓨즈는 그대로)
      if (specScale) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          '#include <lights_physical_fragment>\n\tmaterial.specularColor *= ' + specScale.toFixed(2) + ';'
        );
      }
    };
    mat.customProgramCacheKey = function () {
      return 'firwind4-' + (snowKind || 'plain') + '-' + (specScale || 0);
    };
  }

  patchFoliage(tree.materials.needles, 0.34, 'needle');
  patchFoliage(tree.materials.wood, 0, 'wood');
  var depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchFoliage(depthMat);
  var treeBranches = tree.group.getObjectByName('fir-branches');
  if (treeBranches) treeBranches.customDepthMaterial = depthMat;

  var treeCards = tree.group.getObjectByName('fir-cards');
  if (treeCards) {
    patchFoliage(treeCards.material, 0, 'card');
    if (treeCards.customDepthMaterial) treeCards.customDepthMaterial.dispose();
    var cardDepth2 = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, map: treeCards.material.map, alphaTest: 0.42
    });
    patchFoliage(cardDepth2);
    treeCards.customDepthMaterial = cardDepth2;
  }

  /* ---------------- 컨트롤 ---------------- */
  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.75;
  controls.panSpeed = 0.6;
  controls.enablePan = false;
  controls.minDistance = 0.45;
  controls.maxDistance = 24;
  controls.minPolarAngle = 0.04;
  controls.maxPolarAngle = Math.PI * 0.66;
  controls.target.set(0, 3.05, 0);
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.55;
  controls.addEventListener('start', function () { tween = null; });
  controls.update();

  /* ---------------- 카메라 프리셋 ---------------- */
  var starY = A.topperAnchor.position.y + star.stats.outer + 0.055;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  var closeView = (function () {
    var best = null, bestScore = -1e9;
    for (var i = 0; i < ornaments.items.length; i++) {
      var it = ornaments.items[i];
      var az = Math.atan2(it.z, it.x);
      if (it.y < 3.15 || it.y > 4.35) continue;
      if (az < 0.35 || az > 1.35) continue;
      // 수관 표면에 가까운(침엽에 묻히지 않는) 장식을 고른다
      var r = Math.hypot(it.x, it.z);
      var crown = tree.crownRadius(clamp01((it.y - PED_TOP) / TREE_HEIGHT));
      var score = (crown > 1e-4 ? r / crown : 0) * 2 + it.size * 2 - Math.abs(it.y - 3.62) * 1.2;
      if (score > bestScore) { bestScore = score; best = it; }
    }
    if (!best) {
      var p0 = ornaments.items[0];
      best = { x: p0.x, y: p0.y, z: p0.z, size: p0.size };
    }
    var tp = new THREE.Vector3(best.x, best.y, best.z);
    var dir = new THREE.Vector3(tp.x, 0, tp.z).normalize();
    var side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    var cam = tp.clone().addScaledVector(dir, 1.30).addScaledVector(side, 0.30).add(new THREE.Vector3(0, 0.06, 0));
    var tgt = tp.clone().addScaledVector(dir, -0.22).add(new THREE.Vector3(0, -0.02, 0));
    return {
      pos: [cam.x, cam.y, cam.z],
      target: [tgt.x, tgt.y, tgt.z],
      fov: 33,
      focus: { x: tp.x, y: tp.y, z: tp.z }
    };
  })();
  window.__CLOSE_VIEW__ = closeView;

  var VIEWS = {
    full: { pos: [8.60, 4.75, 10.40], target: [0, 3.35, 0], fov: 35 },
    close: closeView,
    top: { pos: [-1.85, starY - 0.72, -2.35], target: [0, starY - 0.55, 0], fov: 35 },
    cane: null
  };

  // 굵어진 캔디케인이 한 프레임에 크게 잡히는 근접 뷰(화면 비율에 맞춰 매번 계산)
  function caneViewFor() {
    var v = Sweets.computeCaneView(canes.items, tree, {
      pedTop: PED_TOP, treeHeight: TREE_HEIGHT, aspect: camera.aspect,
      ornamentItems: ornaments.items
    }) || closeView;
    VIEWS.cane = v;
    window.__CANE_VIEW__ = v;
    return v;
  }
  caneViewFor();
  var tween = null;
  var currentView = 'full';

  function setView(name, instant) {
    if (name === 'sweets') name = 'cane';   // 5단계 이름 호환
    var v = name === 'cane' ? caneViewFor() : VIEWS[name];
    if (!v) return false;
    currentView = name;
    var pos = new THREE.Vector3().fromArray(v.pos);
    var tgt = new THREE.Vector3().fromArray(v.target);
    if (instant) {
      camera.position.copy(pos);
      controls.target.copy(tgt);
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
      controls.update();
      tween = null;
    } else {
      tween = {
        p0: camera.position.clone(), p1: pos,
        t0: controls.target.clone(), t1: tgt,
        f0: camera.fov, f1: v.fov,
        t: 0, dur: 1.15
      };
    }
    window.__VIEW__ = name;
    return true;
  }
  window.__setView = setView;

  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function updateTween(dt) {
    if (!tween) return;
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    var e = easeInOut(tween.t);
    camera.position.lerpVectors(tween.p0, tween.p1, e);
    controls.target.lerpVectors(tween.t0, tween.t1, e);
    camera.fov = lerp(tween.f0, tween.f1, e);
    camera.updateProjectionMatrix();
    if (tween.t >= 1) tween = null;
  }

  /* ---------------- UI 상태 ---------------- */
  var state = {
    color: 'warm',
    style: 'classic',
    pattern: 'steady',
    ornamentsOn: true,
    giftsOn: true,
    windOn: false,
    spinOn: false,
    snowOn: true,
    snowCoverOn: true
  };

  function syncUI() {
    document.querySelectorAll('#patterns button').forEach(function (b) {
      var on = b.getAttribute('data-pattern') === state.pattern;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelectorAll('#colors button').forEach(function (b) {
      var on = b.getAttribute('data-color') === state.color;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelectorAll('#styles button').forEach(function (b) {
      var on = b.getAttribute('data-style') === state.style;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var m = {
      snow: state.snowOn,
      ornaments: state.ornamentsOn, gifts: state.giftsOn,
      wind: state.windOn, spin: state.spinOn,
      snowcover: state.snowCoverOn
    };
    Object.keys(m).forEach(function (k) {
      var b = document.querySelector('[data-toggle="' + k + '"]');
      if (b) {
        b.classList.toggle('on', m[k]);
        b.setAttribute('aria-pressed', m[k] ? 'true' : 'false');
      }
    });
  }
  window.__ORNAMENT_STYLE__ = state.style;

  function setPattern(p) {
    if (!lights.setPattern(p)) return false;
    state.pattern = p;
    syncUI();
    updateFloorGlow(0);
    return true;
  }
  function setColorMode(c) {
    if (!lights.setColorMode(c)) return false;
    state.color = c;
    syncUI();
    updateFloorGlow(0);
    return true;
  }

  /* 오너먼트 스타일: 유리볼 정점 색 + 리본 메시 색만 갱신(지오메트리 재빌드 없음) */
  var STYLE_ORDER = Ornaments.STYLE_ORDER.slice();
  window.__STYLE_ORDER__ = STYLE_ORDER;
  function setOrnamentStyle(s) {
    if (STYLE_ORDER.indexOf(s) < 0) return false;
    if (!ornaments.setStyle(s)) return false;
    ribbons.setStyle(s);
    state.style = s;
    window.__ORNAMENT_STYLE__ = s;
    syncUI();
    return true;
  }
  function cycleOrnamentStyle() {
    var i = STYLE_ORDER.indexOf(state.style);
    return setOrnamentStyle(STYLE_ORDER[(i + 1) % STYLE_ORDER.length]);
  }
  function toggleOrnaments(force) {
    state.ornamentsOn = force === undefined ? !state.ornamentsOn : !!force;
    ornaments.group.visible = state.ornamentsOn;
    canes.group.visible = state.ornamentsOn;    // 캔디케인 25개도 오너먼트 토글에 함께 연동
    renderer.shadowMap.needsUpdate = true;
    syncUI();
    return state.ornamentsOn;
  }
  function toggleGifts(force) {
    state.giftsOn = force === undefined ? !state.giftsOn : !!force;
    gifts.group.visible = state.giftsOn;
    renderer.shadowMap.needsUpdate = true;
    syncUI();
    return state.giftsOn;
  }
  function toggleWind(force) {
    state.windOn = force === undefined ? !state.windOn : !!force;
    windTarget = state.windOn ? 0.030 : 0.0;
    snow.setWind(state.windOn ? 1.0 : 0.0);   // 바람이 켜지면 눈에도 횡풍
    // 바람을 끌 때도 uWind 가 0 으로 감쇠할 때까지 그림자를 갱신한 뒤 정지 자세에서 고정한다
    renderer.shadowMap.autoUpdate = state.windOn || windUniforms.uWind.value > 1e-4;
    renderer.shadowMap.needsUpdate = true;
    syncUI();
    return state.windOn;
  }
  function toggleSnow(force) {
    state.snowOn = force === undefined ? !state.snowOn : !!force;
    snow.setEnabled(state.snowOn);
    syncUI();
    return state.snowOn;
  }
  /* 잎 위 적설: 셰이더 유니폼 uSnowCover 만 1 ↔ 0 으로 바꿔 즉시 토글 */
  function setSnowCover(force) {
    state.snowCoverOn = force === undefined ? !state.snowCoverOn : !!force;
    snowCoverUniform.value = state.snowCoverOn ? 1.0 : 0.0;
    window.__SNOW_COVER__ = state.snowCoverOn;
    syncUI();
    return state.snowCoverOn;
  }
  window.__SNOW_COVER__ = state.snowCoverOn;
  function toggleSpin(force) {
    state.spinOn = force === undefined ? !state.spinOn : !!force;
    controls.autoRotate = state.spinOn;
    syncUI();
    return state.spinOn;
  }

  var glowWarm = new THREE.Color(0xffcf94);
  var glowMulti = new THREE.Color(0xffbf86);
  var glowIce = new THREE.Color(0xa9d3ff);
  var glowRedGold = new THREE.Color(0xffa878);
  var GLOW_COLORS = { warm: glowWarm, ice: glowIce, redgold: glowRedGold, multi: glowMulti };
  function updateFloorGlow() {
    var strength = state.pattern === 'off' ? 0 : state.pattern === 'steady' ? 1.0 : state.pattern === 'twinkle' ? 0.82 : 0.90;
    floorGlow.set(GLOW_COLORS[state.color] || glowWarm, strength);
  }

  var COLOR_ORDER = window.FairyLights.COLOR_MODES.slice();   // 웜화이트 → 아이스 → 레드·골드 → 멀티컬러
  window.__COLOR_ORDER__ = COLOR_ORDER;

  window.__toggleAnchors = function () { return false; };
  window.__toggleSnow = toggleSnow;
  window.__toggleSnowCover = setSnowCover;
  window.__toggleWind = toggleWind;
  window.__toggleSpin = toggleSpin;
  window.__setPattern = setPattern;
  window.__setColorMode = setColorMode;
  window.__setOrnamentStyle = setOrnamentStyle;
  window.__cycleOrnamentStyle = cycleOrnamentStyle;
  window.__toggleOrnaments = toggleOrnaments;
  window.__toggleGifts = toggleGifts;

  document.querySelectorAll('#patterns button').forEach(function (b) {
    b.addEventListener('click', function () { setPattern(b.getAttribute('data-pattern')); });
  });
  document.querySelectorAll('#colors button').forEach(function (b) {
    b.addEventListener('click', function () { setColorMode(b.getAttribute('data-color')); });
  });
  document.querySelectorAll('#styles button').forEach(function (b) {
    b.addEventListener('click', function () { setOrnamentStyle(b.getAttribute('data-style')); });
  });
  document.querySelectorAll('#toggles button').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-toggle');
      if (k === 'snow') toggleSnow();
      else if (k === 'ornaments') toggleOrnaments();
      else if (k === 'gifts') toggleGifts();
      else if (k === 'wind') toggleWind();
      else if (k === 'spin') toggleSpin();
      else if (k === 'snowcover') setSnowCover();
    });
  });

  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || !e.key) return;
    /* 쪽지 작성 창의 입력칸에 글자를 칠 때는 단축키가 먹지 않게 한다 (15단계) */
    var t = e.target;
    var tag = (t && t.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    if (document.body.classList.contains('card-mode') || document.body.classList.contains('id-error-mode')) return;
    var authM = document.getElementById('auth-modal');
    var repM = document.getElementById('report-modal');
    if ((authM && authM.classList.contains('is-open')) || (repM && repM.classList.contains('is-open'))) return;
    var k = e.key.toLowerCase();
    if (k === '1') setView('full', false);
    else if (k === '2') setView('close', false);
    else if (k === '3') setView('top', false);
    else if (k === '4') setView('cane', false);
    else if (k === 'c') setColorMode(COLOR_ORDER[(COLOR_ORDER.indexOf(state.color) + 1) % COLOR_ORDER.length]);
    else if (k === 't') cycleOrnamentStyle();
    else if (k === 'p') {
      var order = ['steady', 'twinkle', 'wave', 'off'];
      setPattern(order[(order.indexOf(state.pattern) + 1) % order.length]);
    }
    else if (k === 'o') toggleOrnaments();
    else if (k === 'g') toggleGifts();
    else if (k === 's') toggleSnow();
    else if (k === 'f') setSnowCover();
    else if (k === 'w') toggleWind();
    else if (k === 'r') toggleSpin();
    else if (k === 'm') toggleCarolMusic();   // 캐롤 재생/일시정지
  });

  /* ---------------- 통계 표시 ---------------- */
  function nf(n) { return n.toLocaleString('ko-KR'); }
  (function renderStats() {
    var s = tree.stats;
    var el = document.getElementById('stats');
    if (!el) return;
    el.innerHTML =
      '전구 <b>' + nf(lights.stats.bulbs) + '</b> &middot; 포인트 라이트 <b>' + nf(lights.stats.pointLights) + '</b><br>' +
      '오너먼트 <b>' + nf(ornaments.count) + '</b> &middot; 리본 <b>' + nf(ribbons.count) + '</b>' +
      ' &middot; 캔디케인 <b>' + nf(canes.count) + '</b>' +
      ' &middot; 선물 <b>' + nf(gifts.count) + '</b> &middot; 별 <b>1</b><br>' +
      '눈송이 <b>' + nf(snow.stats.count) + '</b> &middot; ' +
      '침엽 다발 <b>' + nf(s.sprigs) + '</b> &middot; 바늘 <b>' + nf(s.needles) + '</b><br>' +
      '캐롤 <b>' + nf(window.Carols.scores.length) + '</b>곡 &middot; 오르골 · 다성부 화음 &middot; 자동 순환';
  })();

  /* ---------------- 비네트 ---------------- */
  var vig = document.createElement('div');
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;' +
    'background:radial-gradient(ellipse 78% 72% at 50% 46%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.46) 100%)';
  document.body.appendChild(vig);

  /* ---------------- 리사이즈 ---------------- */
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    caneViewFor();
  }
  window.addEventListener('resize', onResize);

  /* ---------------- 캐롤 플레이어 (7단계) ---------------- */
  var carols = window.Carols.createPlayer({ volume: 0.7 });
  window.Carols.bindUI(carols);
  window.__CAROLS_PLAYER__ = carols;

  function toggleCarolMusic() {
    var r = carols.toggle();
    if (r && typeof r.then === 'function') r.then(function () { syncCarolUI(); });
    return r;
  }
  function syncCarolUI() { carols._emit(); }

  window.__MUSIC__ = {
    player: carols,
    songs: window.Carols.directory(),
    directory: function () { return window.Carols.directory(); },
    validate: function () { return window.Carols.validate(); },
    state: function () { return carols.getState(); },
    play: function () { return carols.play(); },
    pause: function () { return carols.pause(); },
    stop: function () { return carols.stop(); },
    toggle: function () { return carols.toggle(); },
    next: function () { return carols.next(); },
    prev: function () { return carols.prev(); },
    select: function (i) { return carols.select(i); },
    setVolume: function (v) { return carols.setVolume(v); },
    rms: function () { return carols.rms(); },
    spectrum: function (n) { return carols.spectrum(n); },
    analyseMelody: window.Carols.analyseMelody,
    analyseHarmony: window.Carols.analyseHarmony,
    analyseClip: window.Carols.analyseClip,
    analyseFull: window.Carols.analyseFull,
    analyseTimbre: window.Carols.analyseTimbre,
    analyseArp: window.Carols.analyseArp,
    analyseSchedule: window.Carols.analyseSchedule,
    engine: window.Carols.engine,
    score: function (i) {
      var d = window.Carols.song(i === undefined ? carols.index : i);
      return {
        meta: d.meta, events: d.events, pads: d.pads,
        bars: d.bars, totalBeats: d.totalBeats, notes: d.notes
      };
    }
  };

  /* ---------------- 캐롤 패널 열기/닫기 (13단계: 음표 아이콘 토글) ---------------- */
  var carolsPanel = document.getElementById('carols');
  var carolsToggle = document.getElementById('carols-toggle');

  function blurInside(el) {
    var a = document.activeElement;
    if (el && a && el.contains(a) && typeof a.blur === 'function') a.blur();
  }

  function setCarolsOpen(open) {
    if (!carolsPanel || !carolsToggle) return false;
    open = !!open;
    if (open) {
      if (isDockOpen()) setDockOpen(false);
      if (window.__CARD__ && window.__CARD__.closeComposer) window.__CARD__.closeComposer();
    } else {
      blurInside(carolsPanel);
    }
    carolsPanel.classList.toggle('is-open', open);
    carolsPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
    carolsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    carolsToggle.setAttribute('aria-label', open ? '캐롤 플레이어 닫기' : '캐롤 플레이어 열기');
    return open;
  }
  function isCarolsOpen() { return !!(carolsPanel && carolsPanel.classList.contains('is-open')); }
  function toggleCarolsPanel() { return setCarolsOpen(!isCarolsOpen()); }
  window.__setCarolsOpen = setCarolsOpen;

  if (carolsToggle && carolsPanel) {
    carolsToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleCarolsPanel();
    });
    /* 재생 중 표시는 패널을 닫아 둬도 음표 아이콘에 그대로 남긴다 */
    carols.onChange(function (s) {
      carolsToggle.classList.toggle('is-playing', !!(s && s.playing));
    });
    /* 패널 밖(3D 화면 포함)을 누르거나 Esc 를 누르면 접는다 */
    document.addEventListener('pointerdown', function (e) {
      if (!isCarolsOpen()) return;
      if (carolsPanel.contains(e.target) || carolsToggle.contains(e.target)) return;
      setCarolsOpen(false);
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isCarolsOpen()) setCarolsOpen(false);
    });
  }

  /* ---------------- 트리 꾸미기 창 열기/닫기 (14단계: 톱니바퀴 아이콘 토글) ---------------- */
  var dockPanel = document.getElementById('dock');
  var dockToggle = document.getElementById('dock-toggle');

  function setDockOpen(open) {
    if (!dockPanel || !dockToggle) return false;
    open = !!open;
    if (open) {
      if (isCarolsOpen()) setCarolsOpen(false);
      if (window.__CARD__ && window.__CARD__.closeComposer) window.__CARD__.closeComposer();
    } else {
      blurInside(dockPanel);
    }
    dockPanel.classList.toggle('is-open', open);
    dockPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
    dockToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    dockToggle.setAttribute('aria-label', open ? '트리 꾸미기 닫기' : '트리 꾸미기 열기');
    document.body.classList.toggle('dock-open', open);
    return open;
  }
  function isDockOpen() { return !!(dockPanel && dockPanel.classList.contains('is-open')); }
  function toggleDockPanel() { return setDockOpen(!isDockOpen()); }
  window.__setDockOpen = setDockOpen;
  window.__isDockOpen = isDockOpen;

  if (dockToggle && dockPanel) {
    dockToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleDockPanel();
    });
    /* 창 밖(3D 화면·다른 패널)을 누르거나 Esc 를 누르면 접는다.
       창 안의 점등·색상·장식·토글 버튼을 누르는 동안에는 닫히지 않는다. */
    document.addEventListener('pointerdown', function (e) {
      if (!isDockOpen()) return;
      if (dockPanel.contains(e.target) || dockToggle.contains(e.target)) return;
      setDockOpen(false);
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isDockOpen()) setDockOpen(false);
    });
  }

  /* ---------------- 렌더 루프 ---------------- */
  var clock = new THREE.Clock();
  var elapsed = 0;
  var firstFrame = false;
  var loopPaused = false;
  var rafId = 0;

  function animate() {
    rafId = 0;
    if (loopPaused) return;
    rafId = requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    updateTween(dt);

    if (Math.abs(windUniforms.uWind.value - windTarget) > 1e-4) {
      windUniforms.uWind.value += (windTarget - windUniforms.uWind.value) * Math.min(1, dt * 2.2);
    } else if (windUniforms.uWind.value !== windTarget) {
      windUniforms.uWind.value = windTarget;
      if (!state.windOn && firstFrame) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = true;
      }
    }
    windUniforms.uTime.value = elapsed;

    lights.update(elapsed);
    star.update(elapsed);

    controls.update();
    if (camera.position.y < 0.14) {
      camera.position.y = 0.14;
      camera.lookAt(controls.target);
    }

    snow.setViewport(renderer.domElement.height, camera.fov, renderer.getPixelRatio());
    snow.setCamera(camera.position);
    snow.update(dt);

    renderer.render(scene, camera);

    if (!firstFrame) {
      firstFrame = true;
      if (!state.windOn && windUniforms.uWind.value === 0) renderer.shadowMap.autoUpdate = false;
      var loader = document.getElementById('loader');
      if (loader) {
        loader.classList.add('hidden');
        loader.setAttribute('aria-hidden', 'true');
      }
      window.__READY__ = true;
      window.__FRAME_INFO__ = {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        programs: renderer.info.programs ? renderer.info.programs.length : -1,
        context: renderer.capabilities.isWebGL2 ? 'webgl2' : 'webgl1'
      };
    }
  }

  setView('full', true);
  updateFloorGlow();
  lights.update(0);
  syncUI();
  animate();

  /* ---------------- 검증용 인터페이스 ---------------- */
  window.__APP__ = {
    renderer: renderer,
    scene: scene,
    camera: camera,
    controls: controls,
    tree: tree,
    anchors: A,
    stats: tree.stats,
    setView: setView,
    cancelTween: function () { tween = null; },
    pauseLoop: function () {
      loopPaused = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      return true;
    },
    resumeLoop: function () {
      if (!loopPaused) return false;
      loopPaused = false;
      clock.getDelta();
      if (!rafId) rafId = requestAnimationFrame(animate);
      return true;
    },
    renderOnce: function () {
      updateTween(1.0);
      lights.update(elapsed);
      star.update(elapsed);
      controls.update();
      if (camera.position.y < 0.14) {
        camera.position.y = 0.14;
        camera.lookAt(controls.target);
      }
      snow.setViewport(renderer.domElement.height, camera.fov, renderer.getPixelRatio());
      snow.setCamera(camera.position);
      snow.update(0);
      renderer.render(scene, camera);
      return true;
    },
    stepSnow: function (dt) {
      snow.setCamera(camera.position);
      snow.update(dt);
      return snow.getState();
    },
    frameInfo: function () {
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    }
  };

  function effVisible(o) {
    while (o) { if (!o.visible) return false; o = o.parent; }
    return true;
  }

  window.__XMAS__ = {
    lights: lights,
    ornaments: ornaments,
    ribbons: ribbons,
    canesGroup: canes,
    gifts: gifts,
    star: star,
    skirt: skirt,
    snow: snow,
    state: function () {
      return {
        color: state.color,
        style: state.style,
        pattern: state.pattern,
        ornamentsOn: state.ornamentsOn,
        giftsOn: state.giftsOn,
        windOn: state.windOn,
        spinOn: state.spinOn,
        snowOn: state.snowOn,
        snowCoverOn: state.snowCoverOn,
        snowCover: snowCoverUniform.value,
        snowVisible: snow.group.visible,
        ornamentsVisible: ornaments.group.visible,
        ornamentsMeshVisible: Object.keys(ornaments.meshes).every(function (k) { return ornaments.meshes[k].visible; }),
        ribbonsVisible: effVisible(ribbons.group),
        canesVisible: canes.group.visible,
        giftsVisible: gifts.group.visible,
        starVisible: star.group.visible,
        view: window.__VIEW__,
        ornamentStyle: ornaments.style,
        ribbonStyle: ribbons.style
      };
    },
    counts: {
      bulbs: lights.stats.bulbs,
      pointLights: lights.stats.pointLights,
      ornaments: ornaments.count,
      ornamentsByType: ornaments.counts,
      ribbons: ribbons.count,
      ribbonsByColor: ribbons.counts,
      canes: canes.count,
      candyCanes: canes.counts.cane,
      gingerbread: canes.counts.gingerbread,
      gifts: gifts.count,
      star: 1,
      skirt: 1,
      snow: snow.stats.count
    },
    canes: canes,
    caneView: function () { return VIEWS.cane; },
    setPattern: setPattern,
    setColorMode: setColorMode,
    setOrnamentStyle: setOrnamentStyle,
    cycleOrnamentStyle: cycleOrnamentStyle,
    ornamentStyles: STYLE_ORDER.slice(),
    styleLabels: STYLE_ORDER.map(function (k) { return Ornaments.STYLES[k].label; }),
    styleProbe: function () {
      return { style: state.style, ornaments: ornaments.paintProbe(), ribbons: ribbons.probe() };
    },
    memoryInfo: function () {
      return {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs ? renderer.info.programs.length : -1,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles
      };
    },
    toggleOrnaments: toggleOrnaments,
    toggleGifts: toggleGifts,
    toggleWind: toggleWind,
    toggleSpin: toggleSpin,
    toggleSnow: toggleSnow,
    setSnowCover: setSnowCover,
    toggleSnowCover: setSnowCover,
    snowCoverProbe: function () {
      return {
        cover: snowCoverUniform.value,
        shared: FirTree.snow.uniforms.uSnowCover === snowCoverUniform,
        materials: [
          { name: 'needles', mat: tree.materials.needles },
          { name: 'wood', mat: tree.materials.wood },
          { name: 'cards', mat: treeCards ? treeCards.material : null }
        ].map(function (o) {
          return {
            name: o.name,
            present: !!o.mat,
            patched: !!(o.mat && o.mat.onBeforeCompile),
            cacheKey: o.mat && o.mat.customProgramCacheKey ? o.mat.customProgramCacheKey() : null,
            roughness: o.mat ? o.mat.roughness : null,
            vertexColors: o.mat ? !!o.mat.vertexColors : null
          };
        })
      };
    },
    snowState: function () { return snow.getState(); },
    stepSnow: function (dt) {
      snow.setCamera(camera.position);
      snow.update(dt);
      return snow.getState();
    },
    lightsState: function () { return lights.getState(); },
    colorModes: window.FairyLights.COLOR_MODES.slice(),
    colorOrder: COLOR_ORDER.slice(),
    probes: {
      ribbonWorldBox: function () {
        var b = new THREE.Box3().setFromObject(ribbons.group);
        return { min: b.min.toArray(), max: b.max.toArray() };
      },
      ribbonSample: function (idx) {
        var r = ribbons.items[idx || 0];
        if (!r) return null;
        return {
          pos: [r.x, r.y, r.z], size: r.size, ballColor: r.ballColor, ballType: r.ballType,
          ribbon: r.ribbon, azimuth: r.azimuth, tiltX: r.tiltX, tiltZ: r.tiltZ,
          outward: [+Math.sin(r.azimuth).toFixed(4), 0, +Math.cos(r.azimuth).toFixed(4)],
          centerAzimuth: +Math.atan2(r.x, r.z).toFixed(6)
        };
      },
      ribbonMeshInfo: function () {
        var out = {};
        Object.keys(ribbons.meshes).forEach(function (k) {
          var m = ribbons.meshes[k];
          out[k] = {
            name: m.name,
            triangles: m.geometry.attributes.position.count / 3,
            roughness: m.material.roughness,
            metalness: m.material.metalness,
            side: m.material.side === THREE.DoubleSide ? 'double' : 'single',
            color: '#' + m.material.color.getHexString(),
            castShadow: m.castShadow
          };
        });
        return out;
      },
      snowWarmAt: function (x, y, z, b) { return snow.warmAt(x, y, z, b); },      ornamentWorldBox: function () {
        var b = new THREE.Box3().setFromObject(ornaments.group);
        return { min: b.min.toArray(), max: b.max.toArray() };
      },
      canesWorldBox: function () {
        var b = new THREE.Box3().setFromObject(canes.group);
        return { min: b.min.toArray(), max: b.max.toArray() };
      },
      caneScreen: function (idx) {
        var it = canes.items[idx || 0];
        if (!it) return null;
        var v = new THREE.Vector3(it.center.x, it.center.y, it.center.z);
        var w = v.clone().project(camera);
        return { ndc: [w.x, w.y, w.z], pos: [v.x, v.y, v.z], scale: it.scale };
      },
      giftWorldBox: function () {
        var b = new THREE.Box3().setFromObject(gifts.group);
        return { min: b.min.toArray(), max: b.max.toArray() };
      },
      starWorldPos: function () {
        var v = new THREE.Vector3();
        star.star.getWorldPosition(v);
        return v.toArray();
      }
    }
  };
})();
