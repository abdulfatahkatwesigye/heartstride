/* ==========================================================================
   Heartstride - runner.js
   Together Run: an original 3D endless runner built with Three.js.
   Two hand-holding characters run together down a lane based road,
   dodging, jumping and sliding past obstacles. No external 3D models or
   textures are used; everything is built from primitive geometry and
   procedurally generated canvas textures.
   ========================================================================== */

(function (global) {
  'use strict';

  var LANE_X = [-2.1, 0, 2.1];
  var GRAVITY = -26;
  var JUMP_VELOCITY = 9.6;
  var SLIDE_DURATION = 0.62;
  var LANE_LERP = 10;

  var renderer, scene, camera, clock;
  var groundMesh, groundTex;
  var sideGroundMesh, skyDome, skyGradCtx, skyGradTex;
  var pairGroup, leadFigure, followFigure, handLink;
  var decorPool = [];
  var obstaclePool = [];
  var collectiblePool = [];
  var powerupPool = [];
  var impactPool = [];
  var npcPool = [];
  var canvasEl, wrapEl;
  var rafId = null;
  var running = false;
  var paused = false;

  var R = null; // active run state

  // ------------------------------------------------------------------
  // Scene / renderer setup
  // ------------------------------------------------------------------
  function ensureScene() {
    if (renderer) return true;
    if (typeof THREE === 'undefined') {
      console.error('[Heartstride] Three.js failed to load (no network access to the CDN). Together Run cannot start.');
      return false;
    }
    canvasEl = document.getElementById('runnerCanvas');
    wrapEl = document.getElementById('runnerCanvasWrap');
    renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Support both the modern (r152+) and this project's pinned (r149) Three.js color management API.
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    else if ('outputEncoding' in renderer && THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(58, 1, 0.1, 220);
    camera.position.set(0, 4.4, 8.6);
    camera.lookAt(0, 1.6, -6);

    var hemi = new THREE.HemisphereLight(0xffffff, 0x22102f, 0.95);
    scene.add(hemi);
    var dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(-4, 9, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -7; dir.shadow.camera.right = 7;
    dir.shadow.camera.top = 10; dir.shadow.camera.bottom = -6;
    dir.shadow.camera.near = 1; dir.shadow.camera.far = 28;
    dir.shadow.bias = -0.0025;
    dir.target.position.set(0, 0, -2);
    scene.add(dir);
    scene.add(dir.target);
    // A soft, cool fill light from the opposite side so shadowed sides of
    // characters and obstacles never go fully black (keeps the toy-like,
    // warm art style even with real shadow mapping on).
    var fill = new THREE.DirectionalLight(0x8fbfff, 0.28);
    fill.position.set(5, 4, -6);
    scene.add(fill);
    R_lights = { hemi: hemi, dir: dir, fill: fill };

    buildGround();
    pairGroup = new THREE.Group();
    scene.add(pairGroup);
    // The two runners and ambient people/animals now use real rigged 3D
    // character models (loaded async, see loadModels() below) instead of
    // primitive geometry, so buildPair() happens once those models are in
    // - Runner.start() triggers and awaits that load.

    clock = new THREE.Clock();
    window.addEventListener('resize', resizeRenderer);
    bindInput();
    return true;
  }
  var R_lights = null;

  // ------------------------------------------------------------------
  // 3D character/animal models. Real rigged glTF models (not primitive
  // geometry) so the runners and ambient NPCs read as actual figures with
  // real joints and running biomechanics, instead of boxes and spheres.
  // Loaded once, cached, and reused (via SkeletonUtils.clone, which shares
  // geometry/skeleton data across clones and only duplicates what each
  // instance needs to animate independently).
  // ------------------------------------------------------------------
  var Models = { person: null, animal: null };
  var pairBuilt = false;
  var modelLoadPromise = null;

  function loadModels() {
    if (modelLoadPromise) return modelLoadPromise;
    if (typeof THREE === 'undefined' || !THREE.GLTFLoader) {
      modelLoadPromise = Promise.reject(new Error('GLTFLoader unavailable'));
      return modelLoadPromise;
    }
    var loader = new THREE.GLTFLoader();
    function loadOne(url) {
      return new Promise(function (resolve, reject) {
        loader.load(url, resolve, undefined, reject);
      });
    }
    modelLoadPromise = Promise.all([
      loadOne('assets/models/Xbot.glb'),
      loadOne('assets/models/Fox.glb')
    ]).then(function (results) {
      Models.person = results[0];
      Models.animal = results[1];
      return Models;
    });
    return modelLoadPromise;
  }

  function findClip(animations, name) {
    return THREE.AnimationClip.findByName(animations, name) || animations[0] || null;
  }

  // Clones a loaded template (person or animal), gives every mesh its own
  // (independently tintable) material so the same source file can produce
  // many visually distinct instances, and sets up an AnimationMixer with
  // the clip names actually present on that template.
  //
  // Both source models (Xbot.glb and Fox.glb) export with their own front
  // facing world +Z in bind pose - confirmed by rendering each one alone
  // through the real chase-camera setup and seeing its face/chest pointed
  // straight at the camera instead of away from it. Since this game treats
  // -Z as "forward" (the chase camera sits at +Z looking toward -Z, and
  // obstacles/decor scroll from -Z back toward the camera to simulate
  // forward motion), every clone needs a fixed 180 degree correction so its
  // visual front lines up with -Z. That correction is baked into an inner
  // wrapped copy here, one level below the returned group, specifically so
  // callers can go on freely setting rotation.y on the returned group itself
  // (to face a lane, a sidewalk direction, whatever) without ever having to
  // know about or re-derive this fix.
  function instantiateModel(template, tintHex, scale) {
    var inner = THREE.SkeletonUtils.clone(template.scene);
    inner.rotation.y = Math.PI;
    var group = new THREE.Group();
    group.add(inner);
    group.scale.setScalar(scale);
    var bones = {};
    inner.traverse(function (o) {
      if (o.isMesh) {
        o.material = o.material.clone();
        if (tintHex) o.material.color.set(tintHex);
        o.castShadow = true;
        o.receiveShadow = false;
      }
      if (o.isBone) bones[o.name] = o;
    });
    var mixer = new THREE.AnimationMixer(inner);
    return { group: group, mixer: mixer, animations: template.animations, bones: bones };
  }

  function playClip(instance, name, opts) {
    opts = opts || {};
    var clip = findClip(instance.animations, name);
    if (!clip) return null;
    var action = instance.mixer.clipAction(clip);
    if (opts.fade) {
      action.reset().fadeIn(opts.fade).play();
      if (instance.currentAction && instance.currentAction !== action) instance.currentAction.fadeOut(opts.fade);
    } else {
      action.reset().play();
    }
    instance.currentAction = action;
    return action;
  }

  // Disposes only the per-instance cloned materials, NOT the geometry -
  // clones created via SkeletonUtils.clone share their BufferGeometry with
  // the template (and with every other clone of it), so disposing it here
  // would corrupt every other still-visible instance built from the same
  // model. Only the materials are genuinely unique per clone (explicitly
  // cloned in instantiateModel for independent tinting), so those are what
  // actually need cleanup when an instance is removed.
  function disposeModelClone(obj) {
    obj.traverse(function (child) {
      if (child.isMesh && child.material) {
        if (Array.isArray(child.material)) child.material.forEach(function (m) { m.dispose(); });
        else child.material.dispose();
      }
    });
  }

  function resizeRenderer() {
    if (!renderer || !wrapEl) return;
    var w = wrapEl.clientWidth, h = wrapEl.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function makeGroundTexture() {
    var c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    var g = c.getContext('2d');
    g.fillStyle = '#241238';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 4;
    g.setLineDash([26, 30]);
    var laneXs = [c.width * 0.333, c.width * 0.667];
    laneXs.forEach(function (x) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke();
    });
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 30);
    return tex;
  }

  function buildGround() {
    groundTex = makeGroundTexture();
    var geo = new THREE.PlaneGeometry(7.2, 600, 1, 1);
    var mat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.9, metalness: 0.05 });
    groundMesh = new THREE.Mesh(geo, mat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(0, 0, -280);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Wide side terrain so the road reads as part of a real place instead
    // of a floating strip in empty space - it sits just below the road
    // surface and stretches far past the lanes on both sides.
    var sideGeo = new THREE.PlaneGeometry(90, 600, 1, 1);
    var sideMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    sideGroundMesh = new THREE.Mesh(sideGeo, sideMat);
    sideGroundMesh.rotation.x = -Math.PI / 2;
    sideGroundMesh.position.set(0, -0.04, -280);
    sideGroundMesh.receiveShadow = true;
    scene.add(sideGroundMesh);

    // Sky dome: a large inward-facing sphere with a vertical gradient so
    // the world has a real horizon instead of a single flat backdrop color.
    var skyCanvas = document.createElement('canvas');
    skyCanvas.width = 8; skyCanvas.height = 256;
    skyGradCtx = skyCanvas.getContext('2d');
    skyGradTex = new THREE.CanvasTexture(skyCanvas);
    var skyGeo = new THREE.SphereGeometry(160, 20, 14);
    var skyMat = new THREE.MeshBasicMaterial({ map: skyGradTex, side: THREE.BackSide, fog: false, depthWrite: false });
    skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);
  }

  function paintSkyGradient(topColor, horizonColor) {
    if (!skyGradCtx) return;
    var g = skyGradCtx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, topColor);
    g.addColorStop(0.62, horizonColor);
    g.addColorStop(1, horizonColor);
    skyGradCtx.fillStyle = g;
    skyGradCtx.fillRect(0, 0, 8, 256);
    skyGradTex.needsUpdate = true;
  }

  function applyWorldTheme(world) {
    scene.background = new THREE.Color(world.sky[1]);
    scene.fog = new THREE.Fog(new THREE.Color(world.fog).getHex(), 26, 105);
    paintSkyGradient(world.sky[0], world.sky[1]);
    var mat = groundMesh.material;
    mat.color = new THREE.Color(world.ground);
    if (sideGroundMesh) {
      var sideColor = new THREE.Color(world.ground);
      sideColor.multiplyScalar(0.72);
      sideGroundMesh.material.color = sideColor;
    }
    if (R_lights) {
      R_lights.hemi.color = new THREE.Color(world.sky[1]);
      R_lights.hemi.groundColor = new THREE.Color(world.fog);
      R_lights.dir.color = new THREE.Color(world.accent);
      R_lights.fill.color = new THREE.Color(world.sky[1]);
    }
  }

  // ------------------------------------------------------------------
  // Characters (real rigged glTF models - see loadModels()/instantiateModel()
  // above for how the source files are loaded and cloned)
  // ------------------------------------------------------------------
  var PERSON_SCALE = 1.05;
  var ANIMAL_SCALE = 0.01; // the Fox source model's own units are ~100x game scale

  function buildCharacterFigure(gender, tintHex) {
    var instance = instantiateModel(Models.person, tintHex, PERSON_SCALE);
    var group = instance.group;
    // instantiateModel() already bakes in the 180 degree correction so this
    // group's own "no rotation" pose faces -Z (away from the chase camera,
    // the game's forward direction) - no extra Y rotation needed here.
    group.userData = { instance: instance, gender: gender, baseScale: PERSON_SCALE };
    playClip(instance, 'run');
    return group;
  }

  function buildPair() {
    var malePal = global.Characters.palette('male');
    var femalePal = global.Characters.palette('female');
    leadFigure = buildCharacterFigure('male', malePal.top);
    followFigure = buildCharacterFigure('female', femalePal.top);
    pairGroup.add(leadFigure, followFigure);
    handLink = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0xff9e6d, emissive: 0x5c2418, roughness: 0.4 })
    );
    scene.add(handLink);
  }

  function orderFigures() {
    var lead = Storage.state.leadPartner || 'male';
    var maleIsLead = lead === 'male';
    R.leadIsMale = maleIsLead;
  }

  function updatePair(dt) {
    var lane = LANE_X[R.laneIndex];
    pairGroup.position.x += (lane - pairGroup.position.x) * Math.min(1, LANE_LERP * dt);

    var jumpY = R.jumpY;
    var sliding = R.slideTimer > 0;
    var leadOffsetZ = 0.22, followOffsetZ = -0.22;

    var leadIsMale = R.leadIsMale;
    var leadObj = leadIsMale ? leadFigure : followFigure;
    var followObj = leadIsMale ? followFigure : leadFigure;

    leadObj.position.set(leadIsMale ? -0.32 : 0.32, jumpY, leadOffsetZ);
    followObj.position.set(leadIsMale ? 0.32 : -0.32, jumpY, followOffsetZ);

    [leadFigure, followFigure].forEach(function (fig) {
      var inst = fig.userData.instance;
      // Real running biomechanics from the animation clip itself, sped up
      // or slowed down to track the actual game speed instead of a hand
      // tuned sine-wave leg cycle. Frozen (timeScale 0) while sliding since
      // there's no dedicated slide clip - the squash/tilt below carries
      // that pose instead, same trick the old primitive figures used.
      var animSpeed = R.speed * (R.speedMult || 1);
      inst.mixer.timeScale = sliding ? 0 : (1 + animSpeed * 0.055);
      inst.mixer.update(dt);

      fig.scale.y = fig.userData.baseScale * (sliding ? 0.5 : 1);
      fig.rotation.x = sliding ? 1.05 : -0.05 - Math.min(0.07, animSpeed * 0.004);
      fig.position.z += sliding ? 0.2 : 0;
    });

    // Hand link between whichever hand bones actually face each other -
    // whoever is on the left uses their right hand, whoever is on the
    // right uses their left hand, exactly like two people would.
    var pA = new THREE.Vector3(), pB = new THREE.Vector3();
    var leadBones = leadObj.userData.instance.bones;
    var followBones = followObj.userData.instance.bones;
    var leadOnLeft = leadObj.position.x <= followObj.position.x;
    var leadHandBone = leadOnLeft ? leadBones.mixamorigRightHand : leadBones.mixamorigLeftHand;
    var followHandBone = leadOnLeft ? followBones.mixamorigLeftHand : followBones.mixamorigRightHand;
    (leadHandBone || leadObj).getWorldPosition(pA);
    (followHandBone || followObj).getWorldPosition(pB);
    var mid = pA.clone().add(pB).multiplyScalar(0.5);
    var dist = pA.distanceTo(pB);
    handLink.position.copy(mid);
    handLink.scale.set(1, Math.max(0.05, dist), 1);
    handLink.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    handLink.visible = R.hitState !== 'separated';
  }

  // ------------------------------------------------------------------
  // Disposal helper (works for a single Mesh or a compound Group)
  // ------------------------------------------------------------------
  function disposeDeep(obj) {
    obj.traverse(function (child) {
      if (child.isMesh) {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach(function (m) { m.dispose(); });
          else child.material.dispose();
        }
      }
    });
  }

  // ------------------------------------------------------------------
  // Decorations (parallax scenery, purely visual, built as small compound
  // objects rather than single primitives so the world reads as designed
  // rather than placeholder shapes)
  // ------------------------------------------------------------------
  function buildDecor(world) {
    var group = new THREE.Group();
    var accent = world.accent;

    if (world.id === 'garden') {
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.9, 7), new THREE.MeshStandardMaterial({ color: '#6b4a30', roughness: 0.9 }));
      trunk.position.y = 0.45;
      var foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 0), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.65, emissive: accent, emissiveIntensity: 0.06 }));
      foliage.position.y = 1.35;
      var foliage2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.65, emissive: accent, emissiveIntensity: 0.06 }));
      foliage2.position.set(0.35, 1.05, 0.15);
      group.add(trunk, foliage, foliage2);
    } else if (world.id === 'city-lights' || world.id === 'night-city') {
      var h = 4 + Math.random() * 4.5;
      var body = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, 1.4), new THREE.MeshStandardMaterial({ color: '#241a3a', roughness: 0.55, metalness: 0.25 }));
      body.position.y = h / 2;
      group.add(body);
      var winMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.9, roughness: 0.4 });
      var rows = Math.floor(h / 0.55);
      for (var wr = 0; wr < rows; wr++) {
        if (Math.random() < 0.3) continue;
        [-0.4, 0.4].forEach(function (wx) {
          var win = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.05), winMat);
          win.position.set(wx, 0.4 + wr * 0.55, 0.73);
          group.add(win);
        });
      }
    } else if (world.id === 'dream-kingdom') {
      var core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.25, metalness: 0.3, emissive: accent, emissiveIntensity: 0.4 }));
      core.position.y = 0.95;
      var innerGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.1 }));
      innerGlow.position.y = 0.95;
      var base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.35, 6), new THREE.MeshStandardMaterial({ color: '#3a2050', roughness: 0.6 }));
      base.position.y = 0.18;
      group.add(base, core, innerGlow);
    } else {
      var trunk2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 6), new THREE.MeshStandardMaterial({ color: '#4a3325', roughness: 0.9 }));
      trunk2.position.y = 0.25;
      var top1 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 7), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, emissive: accent, emissiveIntensity: 0.08 }));
      top1.position.y = 0.95;
      var top2 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 7), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7, emissive: accent, emissiveIntensity: 0.08 }));
      top2.position.y = 1.45;
      group.add(trunk2, top1, top2);
    }

    group.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return group;
  }

  function spawnDecorRow(z) {
    [-1, 1].forEach(function (side) {
      var group = buildDecor(R.world);
      group.position.set(side * (4.4 + Math.random() * 2.5), 0, z);
      group.rotation.y = Math.random() * Math.PI * 2;
      var scale = 0.85 + Math.random() * 0.4;
      group.scale.set(scale, scale, scale);
      scene.add(group);
      decorPool.push(group);
    });
  }

  // ------------------------------------------------------------------
  // Ambient NPCs: real rigged models (the same person/animal templates as
  // the main pair, reused via cloning) standing and walking off in the
  // wide side terrain, just to make the world feel lived-in. Purely
  // decorative, no collision.
  // ------------------------------------------------------------------
  var NPC_OUTFIT = ['#5c6bc0', '#7a4fb0', '#4a7a5c', '#c96b4a', '#3a3a55', '#8a4a6a', '#2f7a6e', '#c9a7ff', '#7fd4ff'];

  function buildNPCPerson() {
    var tint = NPC_OUTFIT[Math.floor(Math.random() * NPC_OUTFIT.length)];
    var instance = instantiateModel(Models.person, tint, PERSON_SCALE);
    var group = instance.group;
    playClip(instance, Math.random() < 0.5 ? 'walk' : 'idle');
    instance.mixer.timeScale = 0.8 + Math.random() * 0.4;
    group.userData = { instance: instance, kind: 'person' };
    return group;
  }

  function buildNPCAnimal() {
    // No tint - the fox keeps its own natural coloring, it's the one NPC
    // that isn't meant to look like a recolored clone of the same person.
    var instance = instantiateModel(Models.animal, null, ANIMAL_SCALE);
    var group = instance.group;
    playClip(instance, Math.random() < 0.6 ? 'Walk' : 'Survey');
    instance.mixer.timeScale = 0.8 + Math.random() * 0.5;
    group.userData = { instance: instance, kind: 'animal' };
    return group;
  }

  function spawnNPC(z) {
    var isAnimal = Math.random() < 0.35;
    var npc = isAnimal ? buildNPCAnimal() : buildNPCPerson();
    var side = Math.random() < 0.5 ? -1 : 1;
    npc.position.set(side * (5.4 + Math.random() * 3.4), 0, z);
    npc.rotation.y = (side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (Math.random() - 0.5) * 0.7;
    // Multiply the base scale instantiateModel already applied (1.05 for
    // people, 0.01 for the fox) rather than replacing it - these two
    // templates need very different absolute scales, so this has to be
    // relative variance, not an absolute value.
    var variance = isAnimal ? 0.9 + Math.random() * 0.3 : 0.92 + Math.random() * 0.22;
    npc.scale.multiplyScalar(variance);
    scene.add(npc);
    npcPool.push(npc);
  }

  // ------------------------------------------------------------------
  // Obstacles - built as small themed prop assemblies (a handful of
  // primitives each) so every world reads as an actual place instead of
  // generic colored boxes. "low" obstacles sit on the ground and need a
  // jump to clear; "high" obstacles hang overhead and need a slide/duck;
  // "side"/"moving" need a lane change to dodge. Each world gets its own
  // builder set matched to its setting (cars/streetlights for the city
  // worlds, hedges/vines for the garden, and so on), all still procedural
  // - no external model files, just primitives assembled with intent.
  // ------------------------------------------------------------------
  var OBSTACLE_COLOR = { low: '#c96b4a', high: '#7a4fb0', side: '#3a3a55', moving: '#e8447a' };

  function addEdges(group, geo, mesh, opacity) {
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: opacity != null ? opacity : 0.28 }));
    mesh.add(edges);
  }

  function stdMat(color, opts) {
    opts = opts || {};
    return new THREE.MeshStandardMaterial(Object.assign({
      color: color, roughness: opts.roughness != null ? opts.roughness : 0.45, metalness: opts.metalness != null ? opts.metalness : 0.1,
      emissive: color, emissiveIntensity: opts.emissiveIntensity != null ? opts.emissiveIntensity : 0.12
    }, opts.overrides || {}));
  }

  // ---- generic fallback (unthemed worlds) ----
  function buildGenericObstacle(type, color) {
    // Ground-anchored like every themed builder: ('high' floats up near
    // duck-under height with its own support poles so it doesn't look like
    // it's hanging in empty space with nothing holding it up).
    var dims = type === 'low' ? [1.5, 0.7, 0.6] : type === 'high' ? [1.5, 0.5, 0.5] : [1.6, 2.1, 0.6];
    var baseY = type === 'high' ? 1.55 : dims[1] / 2;
    var group = new THREE.Group();
    var bodyGeo = new THREE.BoxGeometry(dims[0], dims[1], dims[2]);
    var body = new THREE.Mesh(bodyGeo, stdMat(color));
    body.position.y = baseY;
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    addEdges(group, bodyGeo, body);
    var cap = new THREE.Mesh(new THREE.BoxGeometry(dims[0] * 0.94, dims[1] * 0.16, dims[2] * 0.94), stdMat('#ffffff', { roughness: 0.25, emissiveIntensity: 0.3, overrides: { emissive: color, transparent: true, opacity: 0.55 } }));
    cap.position.y = baseY + dims[1] / 2 + dims[1] * 0.08;
    group.add(cap);
    if (type === 'high') {
      var poleGeo = new THREE.CylinderGeometry(0.05, 0.06, baseY, 7);
      var poleMat = stdMat('#4a3a55', { roughness: 0.6, emissiveIntensity: 0.02 });
      [-0.7, 0.7].forEach(function (x) {
        var pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(x, baseY / 2, 0);
        group.add(pole);
      });
    }
    return group;
  }

  // ---- a parked/rolling car, used across every road-and-street world ----
  function buildCarObstacle(bodyColor, glassColor) {
    var group = new THREE.Group();
    var bodyGeo = new THREE.BoxGeometry(1.7, 0.5, 0.9);
    var body = new THREE.Mesh(bodyGeo, stdMat(bodyColor, { roughness: 0.35, metalness: 0.35, emissiveIntensity: 0.08 }));
    body.position.y = 0.32; body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    addEdges(group, bodyGeo, body, 0.2);
    var cabinGeo = new THREE.BoxGeometry(0.95, 0.36, 0.82);
    var cabin = new THREE.Mesh(cabinGeo, stdMat(glassColor || '#bfe6ff', { roughness: 0.15, metalness: 0.5, emissiveIntensity: 0.25 }));
    cabin.position.set(-0.05, 0.68, 0);
    cabin.castShadow = true;
    group.add(cabin);
    var wheelGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.12, 10);
    var wheelMat = stdMat('#181820', { roughness: 0.8, emissiveIntensity: 0 });
    [[-0.55, -0.5], [-0.55, 0.5], [0.6, -0.5], [0.6, 0.5]].forEach(function (p) {
      var w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(p[0], 0.08, p[1]);
      group.add(w);
    });
    var lightMat = stdMat('#fff3c4', { emissiveIntensity: 0.9, roughness: 0.3 });
    [[0.86, -0.32], [0.86, 0.32]].forEach(function (p) {
      var l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lightMat);
      l.position.set(p[0], 0.32, p[1]);
      group.add(l);
    });
    group.userData.impactColor = bodyColor;
    return group;
  }

  // ---- an overhead streetlight/banner arm reaching across the lane ----
  // Every "high" (duck-under) builder in this file uses the same absolute
  // convention: the group sits at world y=0 (ground, same as every other
  // obstacle type now), the duck-under band itself sits at HIGH_Y, and
  // support poles/posts run from the ground up to meet it so nothing looks
  // like it's floating with no visible support.
  var HIGH_Y = 1.55;
  function buildStreetlightObstacle(poleColor, lampColor) {
    var group = new THREE.Group();
    var poleGeo = new THREE.CylinderGeometry(0.06, 0.08, HIGH_Y, 8);
    var pole = new THREE.Mesh(poleGeo, stdMat(poleColor, { roughness: 0.45, metalness: 0.5, emissiveIntensity: 0.05 }));
    pole.position.set(-0.7, HIGH_Y / 2, 0);
    pole.castShadow = true;
    group.add(pole);
    var armGeo = new THREE.BoxGeometry(1.5, 0.08, 0.08);
    var arm = new THREE.Mesh(armGeo, stdMat(poleColor, { roughness: 0.45, metalness: 0.5, emissiveIntensity: 0.05 }));
    arm.position.set(0.05, HIGH_Y, 0);
    group.add(arm);
    var lampGeo = new THREE.SphereGeometry(0.22, 10, 8);
    var lamp = new THREE.Mesh(lampGeo, stdMat(lampColor, { emissiveIntensity: 0.85, roughness: 0.25 }));
    lamp.position.set(0.72, HIGH_Y - 0.1, 0);
    lamp.castShadow = true;
    group.add(lamp);
    var glow = new THREE.PointLight(lampColor, 0.5, 3);
    glow.position.copy(lamp.position);
    group.add(glow);
    group.userData.impactColor = lampColor;
    return group;
  }

  // ---- roadside crate/barrel/hydrant clusters for lower-tier tier1 world ----
  function buildCrateObstacle(color) {
    var group = new THREE.Group();
    var geo = new THREE.BoxGeometry(0.62, 0.62, 0.62);
    [[-0.35, 0], [0.35, 0], [0, 0.62]].forEach(function (p) {
      var m = new THREE.Mesh(geo, stdMat(color, { roughness: 0.7 }));
      m.position.set(p[0], 0.31 + p[1], 0);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
      addEdges(group, geo, m, 0.25);
    });
    group.userData.impactColor = color;
    return group;
  }

  function buildCableObstacle(color) {
    var group = new THREE.Group();
    var poleGeo = new THREE.CylinderGeometry(0.05, 0.06, HIGH_Y, 7);
    [-0.75, 0.75].forEach(function (x) {
      var pole = new THREE.Mesh(poleGeo, stdMat('#4a3a55', { roughness: 0.6, emissiveIntensity: 0.02 }));
      pole.position.set(x, HIGH_Y / 2, 0);
      group.add(pole);
    });
    var cableGeo = new THREE.BoxGeometry(1.6, 0.06, 0.06);
    var cable = new THREE.Mesh(cableGeo, stdMat(color, { emissiveIntensity: 0.4, roughness: 0.4 }));
    cable.position.y = HIGH_Y;
    group.add(cable);
    for (var i = -1; i <= 1; i++) {
      var flag = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 4), stdMat(i === 0 ? '#ff9e6d' : color, { emissiveIntensity: 0.4 }));
      flag.rotation.x = Math.PI;
      flag.position.set(i * 0.5, HIGH_Y - 0.15, 0);
      group.add(flag);
    }
    group.userData.impactColor = color;
    return group;
  }

  function buildBarrelObstacle(color) {
    var group = new THREE.Group();
    var geo = new THREE.CylinderGeometry(0.42, 0.46, 1.05, 12);
    var m = new THREE.Mesh(geo, stdMat(color, { roughness: 0.55, metalness: 0.2 }));
    m.position.y = 0.52; m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    addEdges(group, geo, m, 0.2);
    var bandGeo = new THREE.TorusGeometry(0.44, 0.03, 6, 16);
    [0.3, 0.75].forEach(function (y) {
      var band = new THREE.Mesh(bandGeo, stdMat('#2a2035', { emissiveIntensity: 0, roughness: 0.6 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      group.add(band);
    });
    group.userData.impactColor = color;
    return group;
  }

  // ---- garden world: hedges, hanging vines, rolling wheelbarrow ----
  function buildHedgeObstacle(color) {
    var group = new THREE.Group();
    var geo = new THREE.IcosahedronGeometry(0.5, 1);
    [[-0.4, 0], [0.4, 0], [0, 0.42]].forEach(function (p) {
      var m = new THREE.Mesh(geo, stdMat(color, { roughness: 0.75, emissiveIntensity: 0.06 }));
      m.scale.set(1, 0.78, 0.85);
      m.position.set(p[0], 0.4 + p[1], 0);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
    });
    group.userData.impactColor = color;
    return group;
  }

  function buildVineObstacle(color) {
    var group = new THREE.Group();
    var poleGeo = new THREE.CylinderGeometry(0.05, 0.06, HIGH_Y, 7);
    [-0.75, 0.75].forEach(function (x) {
      var pole = new THREE.Mesh(poleGeo, stdMat('#3a2a1a', { roughness: 0.8, emissiveIntensity: 0 }));
      pole.position.set(x, HIGH_Y / 2, 0);
      group.add(pole);
    });
    var vineGeo = new THREE.BoxGeometry(1.7, 0.09, 0.09);
    var vine = new THREE.Mesh(vineGeo, stdMat('#3f6b3a', { roughness: 0.7, emissiveIntensity: 0.05 }));
    vine.position.y = HIGH_Y;
    group.add(vine);
    for (var i = -1; i <= 1; i++) {
      var leaf = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), stdMat(color, { roughness: 0.6, emissiveIntensity: 0.1 }));
      leaf.scale.set(1, 1.5, 0.7);
      leaf.position.set(i * 0.55, HIGH_Y - 0.25 - Math.abs(i) * 0.08, 0);
      group.add(leaf);
    }
    group.userData.impactColor = color;
    return group;
  }

  function buildWheelbarrowObstacle(color) {
    var group = new THREE.Group();
    var tubGeo = new THREE.BoxGeometry(0.9, 0.4, 0.7);
    var tub = new THREE.Mesh(tubGeo, stdMat(color, { roughness: 0.5, metalness: 0.15 }));
    tub.position.y = 0.5; tub.castShadow = true;
    group.add(tub);
    addEdges(group, tubGeo, tub, 0.22);
    var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10), stdMat('#181820', { roughness: 0.8 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0.5, 0.22, 0);
    group.add(wheel);
    group.userData.impactColor = color;
    return group;
  }

  // ---- dream kingdom: fantastical glowing constructs, still original ----
  function buildCrystalPillarObstacle(color) {
    var group = new THREE.Group();
    var geo = new THREE.OctahedronGeometry(0.42, 0);
    var m = new THREE.Mesh(geo, stdMat(color, { roughness: 0.2, metalness: 0.3, emissiveIntensity: 0.5 }));
    m.position.y = 0.5; m.scale.set(0.9, 1.3, 0.9);
    m.castShadow = true;
    group.add(m);
    var glow = new THREE.PointLight(color, 0.6, 3);
    glow.position.y = 0.5;
    group.add(glow);
    group.userData.impactColor = color;
    return group;
  }

  function buildFloatingArchObstacle(color) {
    var group = new THREE.Group();
    var poleGeo = new THREE.CylinderGeometry(0.06, 0.06, HIGH_Y, 8);
    var poleMat = stdMat(color, { emissiveIntensity: 0.35, roughness: 0.3 });
    [-0.75, 0.75].forEach(function (x) {
      var pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, HIGH_Y / 2, 0);
      group.add(pole);
    });
    var arch = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 8, 16, Math.PI), poleMat);
    arch.position.y = HIGH_Y;
    group.add(arch);
    var glow = new THREE.PointLight(color, 0.5, 3);
    glow.position.y = HIGH_Y + 0.2;
    group.add(glow);
    group.userData.impactColor = color;
    return group;
  }

  function buildFloatingOrbObstacle(color) {
    var group = new THREE.Group();
    var m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), stdMat(color, { roughness: 0.15, metalness: 0.2, emissiveIntensity: 0.55 }));
    m.position.y = 1.05;
    m.castShadow = true;
    group.add(m);
    var glow = new THREE.PointLight(color, 0.6, 3.2);
    glow.position.copy(m.position);
    group.add(glow);
    group.userData.impactColor = color;
    return group;
  }

  // world id -> { low, high, side, moving } builder functions. Anything not
  // listed here falls back to buildGenericObstacle, so an unthemed world
  // still works, just without the bespoke look.
  var WORLD_OBSTACLE_THEMES = {
    'first-road': {
      low: function () { return buildCrateObstacle('#c9955f'); },
      high: function () { return buildCableObstacle('#ff9e6d'); },
      side: function () { return buildBarrelObstacle('#c96b4a'); },
      moving: function () { return buildBarrelObstacle('#e8916b'); }
    },
    'city-lights': {
      low: function () { return buildCarObstacle('#3a5a8a', '#bfe6ff'); },
      high: function () { return buildStreetlightObstacle('#5a5a70', '#7fd4ff'); },
      side: function () { return buildCarObstacle('#8a3a5a', '#ffe6f0'); },
      moving: function () { return buildCarObstacle('#e8447a', '#ffe6f0'); }
    },
    'garden': {
      low: function () { return buildHedgeObstacle('#4a8a4f'); },
      high: function () { return buildVineObstacle('#ffb199'); },
      side: function () { return buildWheelbarrowObstacle('#c96b4a'); },
      moving: function () { return buildWheelbarrowObstacle('#e8916b'); }
    },
    'sunset-road': {
      low: function () { return buildCarObstacle('#a8455f', '#ffd8b3'); },
      high: function () { return buildCableObstacle('#ff9a5a'); },
      side: function () { return buildCarObstacle('#8a3a3a', '#ffd8b3'); },
      moving: function () { return buildCarObstacle('#e8447a', '#ffd8b3'); }
    },
    'rainy-evening': {
      low: function () { return buildCarObstacle('#2f3a55', '#cfe0ff'); },
      high: function () { return buildStreetlightObstacle('#3a3a50', '#a7c8ff'); },
      side: function () { return buildBarrelObstacle('#3a4a68'); },
      moving: function () { return buildCarObstacle('#405070', '#cfe0ff'); }
    },
    'night-city': {
      low: function () { return buildCarObstacle('#241a3a', '#ff5d8f'); },
      high: function () { return buildStreetlightObstacle('#241a3a', '#ff5d8f'); },
      side: function () { return buildCarObstacle('#2a1550', '#7fd4ff'); },
      moving: function () { return buildCarObstacle('#3a1550', '#ff9e6d'); }
    },
    'dream-kingdom': {
      low: function () { return buildCrystalPillarObstacle('#c9a7ff'); },
      high: function () { return buildFloatingArchObstacle('#ff9e6d'); },
      side: function () { return buildFloatingOrbObstacle('#ff9ad4'); },
      moving: function () { return buildFloatingOrbObstacle('#7fd4ff'); }
    }
  };

  function makeObstacleMesh(type, world) {
    var theme = world && WORLD_OBSTACLE_THEMES[world.id];
    var group = theme && theme[type] ? theme[type]() : buildGenericObstacle(type, OBSTACLE_COLOR[type] || '#888');
    return group;
  }

  function spawnObstacle(type, laneIdx, z) {
    var mesh = makeObstacleMesh(type, R.world);
    // Every builder is ground-anchored (its own local y=0 sits on the road
    // surface) so obstacle groups always sit at world y=0 here, regardless
    // of type - each builder positions its own geometry up from there.
    mesh.position.set(LANE_X[laneIdx], 0, z);
    scene.add(mesh);
    obstaclePool.push({ mesh: mesh, type: type, lane: laneIdx, z: z, passed: false, baseX: LANE_X[laneIdx], impactColor: mesh.userData.impactColor });
  }

  function spawnPattern() {
    var tier = R.world.obstacleTier;
    var z = -58;
    var pick = Math.random();
    if (pick < 0.28) {
      spawnObstacle('low', Math.floor(Math.random() * 3), z);
    } else if (pick < 0.5) {
      spawnObstacle('high', Math.floor(Math.random() * 3), z);
    } else if (pick < 0.72) {
      var lane = Math.floor(Math.random() * 3);
      spawnObstacle('side', lane, z);
    } else if (pick < 0.88 && tier >= 2) {
      var lanes = [0, 1, 2];
      var block = lanes.splice(Math.floor(Math.random() * 3), 1);
      var other = lanes[Math.floor(Math.random() * lanes.length)];
      spawnObstacle('side', block[0], z);
      spawnObstacle('side', other, z);
    } else if (tier >= 3) {
      spawnMoving(z);
    } else {
      spawnObstacle(Math.random() > 0.5 ? 'low' : 'high', Math.floor(Math.random() * 3), z);
    }
    spawnCollectiblesNear(z + 6);
  }

  function spawnMoving(z) {
    var mesh = makeObstacleMesh('moving', R.world);
    mesh.position.set(0, 0, z);
    scene.add(mesh);
    obstaclePool.push({ mesh: mesh, type: 'moving', lane: 1, z: z, passed: false, baseX: 0, movePhase: Math.random() * Math.PI * 2, impactColor: mesh.userData.impactColor });
  }

  // ------------------------------------------------------------------
  // Collectibles
  // ------------------------------------------------------------------
  var COLLECT_TYPES = [
    { id: 'heart', color: '#ff5d8f', value: 2 },
    { id: 'rose', color: '#e8447a', value: 3 },
    { id: 'star', color: '#ff9e6d', value: 4 },
    { id: 'diamond', color: '#7fd4ff', value: 6 },
    { id: 'note', color: '#c9a7ff', value: 5 },
    { id: 'fragment', color: '#ffb199', value: 8 }
  ];

  function makeCollectibleMesh(def) {
    var mat = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.5, roughness: 0.3 });
    var geo = def.id === 'diamond' || def.id === 'fragment' ? new THREE.OctahedronGeometry(0.22)
      : def.id === 'star' ? new THREE.TetrahedronGeometry(0.22)
      : new THREE.SphereGeometry(0.2, 10, 8);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  // Weighted so common types (heart/rose/star) still dominate, but
  // "fragment" (the type that feeds the memory-unlock system) shows up
  // noticeably more often than diamond/note - it used to share an equal
  // 1-in-6 slice of a rare 30% bucket with them, which made unlocking a new
  // memory a very long, easy-to-miss grind. This keeps fragments uncommon
  // enough to still feel special, without making the payoff feel broken.
  var COLLECT_WEIGHTS = [30, 22, 20, 9, 7, 12]; // heart, rose, star, diamond, note, fragment
  var COLLECT_WEIGHT_TOTAL = COLLECT_WEIGHTS.reduce(function (a, b) { return a + b; }, 0);

  function pickCollectType() {
    var r = Math.random() * COLLECT_WEIGHT_TOTAL;
    for (var i = 0; i < COLLECT_TYPES.length; i++) {
      r -= COLLECT_WEIGHTS[i];
      if (r <= 0) return COLLECT_TYPES[i];
    }
    return COLLECT_TYPES[0];
  }

  function spawnCollectiblesNear(z) {
    var lane = Math.floor(Math.random() * 3);
    var count = 3 + Math.floor(Math.random() * 3);
    var typeDef = pickCollectType();
    for (var i = 0; i < count; i++) {
      var mesh = makeCollectibleMesh(typeDef);
      var zz = z - i * 1.6;
      mesh.position.set(LANE_X[lane], 1.1, zz);
      scene.add(mesh);
      collectiblePool.push({ mesh: mesh, def: typeDef, lane: lane, z: zz, taken: false });
    }
  }

  // ------------------------------------------------------------------
  // Power-ups. Each one is a rare, distinct pickup (rarer than a regular
  // collectible) that either applies an instant effect or a timed buff
  // tracked in R.powerups. "kind" drives what update()/collectItem()/
  // doJump() actually do with it - see applyPowerupEffects(), doJump(),
  // and the value-multiplier lookup in collectItem().
  // ------------------------------------------------------------------
  var POWERUPS = [
    { id: 'loveMagnet', icon: '❤️', label: 'Love Magnet', color: '#ff5d8f', duration: 8, kind: 'magnet', desc: 'Pulling nearby hearts in.' },
    { id: 'foreverShoes', icon: '👟', label: 'Forever Shoes', color: '#ff9e6d', duration: 10, kind: 'doubleJump', desc: 'A second jump, whenever you need it.' },
    { id: 'loveWings', icon: '🪽', label: 'Love Wings', color: '#c9a7ff', duration: 6, kind: 'glide', desc: 'Floating over everything for a while.' },
    { id: 'togetherShield', icon: '🛡️', label: 'Together Shield', color: '#7fd4ff', duration: 14, kind: 'shield', desc: 'One hit, absorbed together.' },
    { id: 'heartRush', icon: '⚡', label: 'Heart Rush', color: '#ffb199', duration: 7, kind: 'rush', desc: 'Faster, and every heart counts double.' },
    { id: 'heartAttraction', icon: '🧲', label: 'Heart Attraction', color: '#ff9ad4', duration: 0, kind: 'burst', desc: 'Everything nearby, all at once.' },
    { id: 'togetherBoost', icon: '💕', label: 'Together Boost', color: '#ff5d8f', duration: 9, kind: 'boost', desc: 'Running faster, together.' },
    { id: 'roseTrail', icon: '🌹', label: 'Rose Trail', color: '#e8447a', duration: 8, kind: 'trail', desc: 'Leaving a trail of bonus points behind.' }
  ];
  var POWERUP_BY_ID = {};
  POWERUPS.forEach(function (p) { POWERUP_BY_ID[p.id] = p; });

  function makePowerupMesh(def) {
    var group = new THREE.Group();
    var core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.3, 0),
      new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.15 })
    );
    core.castShadow = true;
    group.add(core);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 20), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: def.color, emissiveIntensity: 0.5, transparent: true, opacity: 0.7 }));
    ring.rotation.x = Math.PI / 2.3;
    group.add(ring);
    var glow = new THREE.PointLight(def.color, 0.55, 3.2);
    group.add(glow);
    // A tiny canvas-drawn emoji sprite floating just above the core, so the
    // pickup reads instantly (icon) rather than needing to be decoded from
    // an abstract shape/color alone.
    var c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    var g = c.getContext('2d');
    g.font = '46px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(def.icon, 32, 36);
    var tex = new THREE.CanvasTexture(c);
    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sprite.scale.set(0.5, 0.5, 1);
    sprite.position.y = 0.02;
    group.add(sprite);
    group.userData.core = core;
    group.userData.ring = ring;
    return group;
  }

  function spawnPowerupNear(z) {
    var def = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    var lane = Math.floor(Math.random() * 3);
    var mesh = makePowerupMesh(def);
    mesh.position.set(LANE_X[lane], 1.25, z);
    scene.add(mesh);
    powerupPool.push({ mesh: mesh, def: def, lane: lane, z: z, taken: false });
  }

  // Applies the ongoing per-frame effect of every currently active timed
  // power-up. Instant ones (burst) never enter R.powerups, they're handled
  // entirely inside activatePowerup().
  function applyPowerupEffects(dt) {
    if (!R || !R.powerups) return;
    Object.keys(R.powerups).forEach(function (id) {
      var active = R.powerups[id];
      active.timeLeft -= dt;
      if (active.timeLeft <= 0) {
        delete R.powerups[id];
        AudioSys.play('powerupExpire');
        updatePowerupHud();
        return;
      }
      var def = POWERUP_BY_ID[id];
      if (def.kind === 'magnet') {
        var magnetRadius = 5.5;
        for (var i = 0; i < collectiblePool.length; i++) {
          var col = collectiblePool[i];
          if (col.taken) continue;
          var dz = Math.abs(col.z);
          if (dz < magnetRadius) {
            // Only x gets pulled in, toward the player's current lane - z
            // stays purely scroll-driven so the magnet doesn't yank things
            // forward/backward in a way that looks like time is skipping.
            col.mesh.position.x += (LANE_X[R.laneIndex] - col.mesh.position.x) * Math.min(1, 4 * dt);
          }
        }
      }
    });
  }
  // Renders the active-power-up strip (icon + a conic-gradient countdown
  // ring per buff) into #runPowerupHud. This is called every frame so the
  // countdown ring animates smoothly, so it's important it does NOT tear
  // down and rebuild the chip DOM nodes on every call - doing that would
  // restart each chip's CSS pop-in animation every single frame (roughly
  // every 100ms in this engine's update loop), which makes the chip
  // flicker between "just appearing" states and never actually settle
  // into its resting size/opacity. Instead this keeps one persistent DOM
  // node per active power-up id (in powerupChipEls), only creating a node
  // the first time an id becomes active and only removing it once that
  // id is gone from R.powerups, updating just the countdown ring's
  // background on every call.
  var powerupHudEl = null;
  var powerupChipEls = {};
  function updatePowerupHud() {
    if (!powerupHudEl) powerupHudEl = document.getElementById('runPowerupHud');
    if (!powerupHudEl || !R || !R.powerups) return;
    var activeIds = R.powerups;
    // Remove chips for power-ups that are no longer active.
    Object.keys(powerupChipEls).forEach(function (id) {
      if (!activeIds[id]) {
        powerupChipEls[id].chip.remove();
        delete powerupChipEls[id];
      }
    });
    // Create/update a chip for every currently active power-up.
    Object.keys(activeIds).forEach(function (id) {
      var def = POWERUP_BY_ID[id];
      var active = activeIds[id];
      if (!def || !active) return;
      var pct = def.duration > 0 ? Math.max(0, Math.min(1, active.timeLeft / def.duration)) : 1;
      var deg = Math.round(pct * 360);
      var entry = powerupChipEls[id];
      if (!entry) {
        var chip = document.createElement('div');
        chip.className = 'powerup-chip';
        var ring = document.createElement('span');
        ring.className = 'powerup-chip-ring';
        ring.textContent = def.icon;
        var label = document.createElement('span');
        label.className = 'powerup-chip-label';
        label.textContent = def.label;
        chip.appendChild(ring);
        chip.appendChild(label);
        powerupHudEl.appendChild(chip);
        entry = powerupChipEls[id] = { chip: chip, ring: ring };
      }
      entry.ring.style.background = 'conic-gradient(' + def.color + ' ' + deg + 'deg, rgba(255,255,255,.16) 0deg)';
      entry.ring.style.setProperty('--pu-glow', def.color);
    });
  }

  function activatePowerup(def) {
    AudioSys.play('powerupPickup');
    if (def.kind === 'burst') {
      // Heart Attraction: an immediate, generous pull-and-collect of
      // everything currently on screen, across every lane - a satisfying
      // one-shot burst rather than a timed buff.
      for (var i = collectiblePool.length - 1; i >= 0; i--) {
        var col = collectiblePool[i];
        if (col.taken || col.z > 8 || col.z < -30) continue;
        col.taken = true;
        collectItem(col);
        spawnImpactShards(col.mesh.position, col.def.color, { shape: 'spark', count: 6 });
        scene.remove(col.mesh);
        disposeDeep(col.mesh);
        collectiblePool.splice(i, 1);
      }
    } else {
      R.powerups[def.id] = { timeLeft: def.duration };
      if (def.kind === 'doubleJump') R.doubleJumpUsed = false;
    }
    runToast((def.icon + ' ' + def.label + ' - ' + def.desc));
    updatePowerupHud();
  }
  // ------------------------------------------------------------------
  function setMultiplier(v) {
    R.multiplier = v;
    var el = document.getElementById('runMultiplier');
    el.textContent = 'x' + v.toFixed(1).replace('.0', '');
    Animations.pulse(el);
  }

  function bumpCombo() {
    R.loveCombo++;
    if (R.loveCombo > 0 && R.loveCombo % 5 === 0) {
      var el = document.getElementById('runLoveCombo');
      el.textContent = 'Love Combo x' + R.loveCombo + '!';
      el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
      AudioSys.playCombo(Math.min(4, Math.floor(R.loveCombo / 5)));
      setMultiplier(Math.min(4, 1 + R.loveCombo / 10));
    }
  }

  function runToast(text) {
    var el = document.getElementById('runToast');
    Animations.toast(el, text);
  }

  // ------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------
  var touch = { active: false, x: 0, y: 0 };

  function doLaneChange(dir) {
    if (!R || paused || R.hitState === 'separated') return;
    R.laneIndex = Math.max(0, Math.min(2, R.laneIndex + dir));
  }
  function doJump() {
    if (!R || paused || R.hitState === 'separated') return;
    if (R.jumpY <= 0.001 && R.slideTimer <= 0) {
      R.jumpVel = JUMP_VELOCITY;
      AudioSys.play('jump');
    } else if (R.powerups.foreverShoes && !R.doubleJumpUsed && R.jumpY > 0.001) {
      // Forever Shoes: one extra jump mid-air, once per time airborne.
      R.doubleJumpUsed = true;
      R.jumpVel = JUMP_VELOCITY * 0.92;
      AudioSys.play('jump');
      Animations.floatParticles(window.innerWidth / 2, window.innerHeight * 0.55, { count: 4, spread: 40, glyph: '👟' });
    }
  }
  function doSlide() {
    if (!R || paused || R.hitState === 'separated') return;
    if (R.jumpY <= 0.001) { R.slideTimer = SLIDE_DURATION; AudioSys.play('slide'); }
  }

  // ------------------------------------------------------------------
  // Pause / resume
  // ------------------------------------------------------------------
  function pauseRun() {
    if (!running || paused) return;
    paused = true;
    cancelAnimationFrame(rafId);
    document.getElementById('runPauseOverlay').classList.add('active');
    AudioSys.play('click');
  }
  function resumeRun() {
    if (!running || !paused) return;
    paused = false;
    document.getElementById('runPauseOverlay').classList.remove('active');
    AudioSys.play('click');
    clock.getDelta(); // discard the elapsed pause time so dt doesn't jump
    loop();
  }
  function restartRun() {
    if (!R) return;
    var worldKey = R.world.id;
    paused = false;
    running = false;
    cancelAnimationFrame(rafId);
    document.getElementById('runPauseOverlay').classList.remove('active');
    AudioSys.play('click');
    Runner.start(worldKey);
  }
  function quitRun() {
    paused = false;
    running = false;
    cancelAnimationFrame(rafId);
    document.getElementById('runPauseOverlay').classList.remove('active');
    AudioSys.play('back');
    global.HSBus.emit('nav', 'runner-select');
  }

  function bindInput() {
    var el = document.getElementById('runTouchControls');
    el.addEventListener('touchstart', function (e) {
      var t = e.changedTouches[0];
      touch.active = true; touch.x = t.clientX; touch.y = t.clientY;
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (!touch.active) return;
      touch.active = false;
      var t = e.changedTouches[0];
      var dx = t.clientX - touch.x, dy = t.clientY - touch.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 28) doLaneChange(dx > 0 ? 1 : -1);
      else if (dy < -28) doJump();
      else if (dy > 28) doSlide();
    }, { passive: true });

    window.addEventListener('keydown', function (e) {
      if (!running) return;
      if (e.key === 'Escape') { if (paused) resumeRun(); else pauseRun(); return; }
      if (paused) return;
      if (e.key === 'ArrowLeft' || e.key === 'a') doLaneChange(-1);
      else if (e.key === 'ArrowRight' || e.key === 'd') doLaneChange(1);
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ') doJump();
      else if (e.key === 'ArrowDown' || e.key === 's') doSlide();
    });
  }

  // ------------------------------------------------------------------
  // Obstacle absorption (breaks the obstacle apart on impact instead of
  // letting it persist / pass through the runners like a ghost).
  // ------------------------------------------------------------------
  function spawnImpactShards(position, color, opts) {
    opts = opts || {};
    var spark = opts.shape === 'spark';
    var shardMat = new THREE.MeshStandardMaterial({
      color: color || '#ffffff', roughness: 0.5, metalness: 0.1,
      emissive: spark ? (color || '#ffffff') : 0x000000, emissiveIntensity: spark ? 0.9 : 0
    });
    var count = opts.count || 6;
    for (var i = 0; i < count; i++) {
      var size = (spark ? 0.05 : 0.09) + Math.random() * (spark ? 0.05 : 0.1);
      var geo = spark ? new THREE.OctahedronGeometry(size) : new THREE.BoxGeometry(size, size, size);
      var shard = new THREE.Mesh(geo, shardMat.clone());
      shard.position.set(position.x, position.y, position.z);
      shard.castShadow = !spark;
      var ang = Math.random() * Math.PI * 2;
      // Sparkles from a collected heart/diamond drift gently up and outward
      // (a little celebration) rather than exploding violently like broken
      // obstacle debris, which uses stronger, more chaotic velocities.
      var speed = spark ? (0.7 + Math.random() * 1.1) : (1.5 + Math.random() * 2);
      var upSpeed = spark ? (2.2 + Math.random() * 1.6) : (3 + Math.random() * 3);
      shard.userData.vel = new THREE.Vector3(Math.cos(ang) * speed, upSpeed, Math.sin(ang) * speed);
      shard.userData.spin = (Math.random() - 0.5) * (spark ? 6 : 10);
      shard.userData.life = (spark ? 0.4 : 0.55) + Math.random() * 0.2;
      scene.add(shard);
      impactPool.push(shard);
    }
  }

  function absorbObstacle(ob, idx) {
    var color = ob.impactColor || OBSTACLE_COLOR[ob.type] || '#ffffff';
    spawnImpactShards(ob.mesh.position, color);
    scene.remove(ob.mesh);
    disposeDeep(ob.mesh);
    obstaclePool.splice(idx, 1);
    Animations.floatParticles(window.innerWidth / 2 + (LANE_X[ob.lane] * 26), window.innerHeight * 0.52, { count: 5, spread: 70, glyph: '💥' });
  }

  // ------------------------------------------------------------------
  // Collision + hit handling
  // ------------------------------------------------------------------
  function handleHit() {
    if (R.invuln > 0) return;
    AudioSys.play('hit');
    if (R.missChances > 0) {
      R.missChances--;
      R.hitState = 'stumble';
      R.invuln = 1.1;
      setMultiplier(1);
      R.loveCombo = 0;
      Animations.shake(canvasEl);
      runToast(Messages.get('reunite', { fallback: true }) || "We stumbled. Let's keep going.");
      setTimeout(function () { if (R && R.hitState === 'stumble') R.hitState = 'running'; }, 500);
    } else {
      triggerSeparation();
    }
  }

  function triggerSeparation() {
    R.hitState = 'separated';
    R.invuln = 999;
    document.getElementById('runReunionOverlay').classList.add('active');
    document.getElementById('reunionProgressFill').style.width = '0%';
    R.reunionProgress = 0;
    R.reunionDeadline = performance.now() + 4200;
  }

  function reunionTap() {
    if (!R || R.hitState !== 'separated') return;
    R.reunionProgress = Math.min(100, R.reunionProgress + 16);
    document.getElementById('reunionProgressFill').style.width = R.reunionProgress + '%';
    AudioSys.play('heart');
    Animations.floatParticles(window.innerWidth / 2, window.innerHeight / 2, { count: 3, spread: 80 });
    if (R.reunionProgress >= 100) {
      R.hitState = 'running';
      R.missChances = 1;
      R.invuln = 1.4;
      document.getElementById('runReunionOverlay').classList.remove('active');
      AudioSys.play('reunite');
      runToast(Messages.get('reunite') || 'We found our way back to each other.');
    }
  }

  function checkReunionTimeout() {
    if (R.hitState === 'separated' && performance.now() > R.reunionDeadline) {
      document.getElementById('runReunionOverlay').classList.remove('active');
      endRun(false);
    }
  }

  // ------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------
  function currentSpeedMultiplier() {
    var m = 1;
    if (R.powerups.heartRush) m *= 1.4;
    if (R.powerups.togetherBoost) m *= 1.25;
    return m;
  }

  function currentGravity() {
    // Love Wings drastically softens gravity so the pair genuinely glides
    // instead of just jumping a bit higher.
    return R.powerups.loveWings ? GRAVITY * 0.22 : GRAVITY;
  }

  function update(dt) {
    var t = clock.elapsedTime;
    applyPowerupEffects(dt);
    if (R.hitState !== 'separated') updatePowerupHud();
    R.speedMult = currentSpeedMultiplier();
    var boostedSpeed = 0;
    if (R.hitState !== 'separated') {
      R.speed = Math.min(R.maxSpeed, R.speed + R.accel * dt);
      boostedSpeed = R.speed * R.speedMult;
      R.distance += boostedSpeed * dt;
      R.elapsed += dt;
    }
    if (R.invuln > 0) R.invuln -= dt;

    if (R.slideTimer > 0) R.slideTimer -= dt;

    R.jumpVel += currentGravity() * dt;
    R.jumpY = Math.max(0, R.jumpY + R.jumpVel * dt);
    if (R.jumpY <= 0) { R.jumpY = 0; R.jumpVel = 0; R.doubleJumpUsed = false; }

    // move ground texture
    groundTex.offset.y -= (boostedSpeed * dt) / 6;

    // spawn logic
    if (R.hitState !== 'separated') {
      R.spawnCounter += boostedSpeed * dt;
      if (R.spawnCounter > R.spawnGap) { R.spawnCounter = 0; R.spawnGap = 13 + Math.random() * 6; spawnPattern(); }
      R.decorCounter += boostedSpeed * dt;
      if (R.decorCounter > 9) { R.decorCounter = 0; spawnDecorRow(-70); }
      R.npcCounter += boostedSpeed * dt;
      if (R.npcCounter > 15) { R.npcCounter = 0; if (Math.random() < 0.65) spawnNPC(-72); }
      R.powerupCounter += boostedSpeed * dt;
      if (R.powerupCounter > R.powerupGap) { R.powerupCounter = 0; R.powerupGap = 34 + Math.random() * 24; if (Math.random() < 0.6) spawnPowerupNear(-64); }
    }

    var moveZ = R.hitState === 'separated' ? 0 : boostedSpeed * dt;

    // obstacles
    for (var i = obstaclePool.length - 1; i >= 0; i--) {
      var ob = obstaclePool[i];
      ob.z += moveZ;
      if (ob.type === 'moving') {
        ob.baseX = Math.sin(t * 1.4 + ob.movePhase) * LANE_X[2];
        ob.mesh.position.x = ob.baseX;
        ob.lane = ob.baseX < -0.7 ? 0 : (ob.baseX > 0.7 ? 2 : 1);
      }
      ob.mesh.position.z = ob.z;
      if (!ob.passed && ob.z > -1.4 && ob.z < 1.4) {
        var laneMatch = Math.abs(ob.mesh.position.x - LANE_X[R.laneIndex]) < 0.85;
        if (laneMatch) {
          var safe = false;
          // Love Wings makes ground-level obstacles a non-issue - the pair
          // is gliding over them the whole time it's active, not just when
          // mid-jump.
          if (ob.type === 'low') safe = R.jumpY > 0.42 || !!R.powerups.loveWings;
          else if (ob.type === 'high') safe = R.slideTimer > 0;
          else if (ob.type === 'side' || ob.type === 'moving') safe = false; // must be dodged by lane
          if (safe) bumpCombo();
          else if (R.powerups.togetherShield) {
            // Together Shield: absorbs exactly one hit, then breaks - no
            // stumble/separation this time, just a satisfying shield-pop.
            delete R.powerups.togetherShield;
            updatePowerupHud();
            absorbObstacle(ob, i);
            AudioSys.play('shieldBreak');
            runToast('🛡️ The shield took that one for us.');
            spawnImpactShards(pairGroup.position, '#7fd4ff', { shape: 'spark', count: 12 });
            continue;
          }
          else if (R.invuln <= 0) { absorbObstacle(ob, i); handleHit(); continue; }
        } else {
          bumpCombo();
        }
        ob.passed = true;
      }
      if (ob.z > 10) { scene.remove(ob.mesh); disposeDeep(ob.mesh); obstaclePool.splice(i, 1); }
    }

    // collectibles
    for (var j = collectiblePool.length - 1; j >= 0; j--) {
      var col = collectiblePool[j];
      col.z += moveZ;
      col.mesh.position.z = col.z;
      col.mesh.rotation.y += dt * 3;
      if (!col.taken && Math.abs(col.z) < 1.1 && Math.abs(col.mesh.position.x - LANE_X[R.laneIndex]) < 0.7) {
        col.taken = true;
        collectItem(col);
        // Remove it from the scene the instant it's collected instead of
        // leaving it visibly sitting/scrolling there - a quick sparkle burst
        // in its place sells the "collected" moment.
        spawnImpactShards(col.mesh.position, col.def.color, { shape: 'spark', count: 7 });
        scene.remove(col.mesh);
        disposeDeep(col.mesh);
        collectiblePool.splice(j, 1);
        continue;
      }
      if (col.z > 10) { scene.remove(col.mesh); disposeDeep(col.mesh); collectiblePool.splice(j, 1); }
    }

    // power-ups
    for (var pu = powerupPool.length - 1; pu >= 0; pu--) {
      var p = powerupPool[pu];
      p.z += moveZ;
      p.mesh.position.z = p.z;
      p.mesh.userData.ring.rotation.z += dt * 2.2;
      p.mesh.position.y = 1.25 + Math.sin(t * 2.4 + p.z) * 0.08;
      if (!p.taken && Math.abs(p.z) < 1.2 && Math.abs(p.mesh.position.x - LANE_X[R.laneIndex]) < 0.75) {
        p.taken = true;
        activatePowerup(p.def);
        spawnImpactShards(p.mesh.position, p.def.color, { shape: 'spark', count: 10 });
        scene.remove(p.mesh);
        disposeDeep(p.mesh);
        powerupPool.splice(pu, 1);
        continue;
      }
      if (p.z > 10) { scene.remove(p.mesh); disposeDeep(p.mesh); powerupPool.splice(pu, 1); }
    }

    // decor
    for (var k = decorPool.length - 1; k >= 0; k--) {
      var d = decorPool[k];
      d.position.z += moveZ;
      if (d.position.z > 12) { scene.remove(d); disposeDeep(d); decorPool.splice(k, 1); }
    }

    // ambient NPCs (decorative only, no collision) - real walk/idle/survey
    // animation via each instance's own mixer, not a manual bob
    for (var n = npcPool.length - 1; n >= 0; n--) {
      var npc = npcPool[n];
      npc.position.z += moveZ;
      npc.userData.instance.mixer.update(dt);
      if (npc.position.z > 12) { scene.remove(npc); disposeModelClone(npc); npcPool.splice(n, 1); }
    }

    // impact shards from absorbed obstacles
    for (var m = impactPool.length - 1; m >= 0; m--) {
      var sh = impactPool[m];
      sh.userData.vel.y += GRAVITY * dt;
      sh.position.x += sh.userData.vel.x * dt;
      sh.position.y += sh.userData.vel.y * dt;
      sh.position.z += sh.userData.vel.z * dt + moveZ;
      sh.rotation.x += sh.userData.spin * dt;
      sh.rotation.y += sh.userData.spin * dt * 0.7;
      sh.userData.life -= dt;
      if (sh.userData.life <= 0 || sh.position.y < -1) {
        scene.remove(sh); sh.geometry.dispose(); sh.material.dispose(); impactPool.splice(m, 1);
      } else {
        var s = Math.max(0.001, sh.userData.life / 0.7);
        sh.scale.setScalar(s);
      }
    }

    updatePair(dt, t);
    updateCamera(dt);
    checkReunionTimeout();
    updateHUD();
    checkMilestones();
    checkAmbientRomance(dt);
  }

  function updateCamera(dt) {
    var targetX = pairGroup.position.x * 0.5;
    camera.position.x += (targetX - camera.position.x) * Math.min(1, 6 * dt);
    var bobY = R.jumpY * 0.18;
    camera.position.y += (4.4 + bobY - camera.position.y) * Math.min(1, 6 * dt);
    camera.lookAt(camera.position.x * 0.6, 1.6, -6);
  }

  function collectItem(col) {
    var value = col.def.value;
    // Heart Rush doubles every Love Point earned while it's active, and
    // Rose Trail turns each pickup into a bonus-point conversion - both
    // read from R.powerups directly so they naturally stack if a player
    // somehow has both active at once.
    if (R.powerups.heartRush) value *= 2;
    if (R.powerups.roseTrail) value = Math.round(value * 1.6);
    R.heartsCollected += value;
    AudioSys.play('collect');
    Animations.floatParticles(window.innerWidth / 2 + (LANE_X[col.lane] * 30), window.innerHeight * 0.6, { count: 3, glyph: col.def.id === 'diamond' ? '💎' : '❤' });
    if (col.def.id === 'fragment') {
      R.fragments = (R.fragments || 0) + 1;
      // Every 3rd fragment (used to be every 4th, on top of fragments
      // already being the rarest collectible type) so a memory unlock is a
      // reachable, noticeable payoff within a normal run instead of a rare
      // event that's easy to rack up dozens of fragments without ever
      // triggering.
      if (R.fragments % 3 === 0) global.HSBus.emit('memories:unlockRandom');
    }
    bumpCombo();
  }

  function updateHUD() {
    document.getElementById('runDistance').textContent = Math.floor(R.distance) + 'm';
    document.getElementById('runHearts').textContent = R.heartsCollected;
  }

  // A gentle, time-based romantic beat independent of distance milestones,
  // so affectionate lines show up regularly through a run rather than only
  // at the three milestone points.
  function checkAmbientRomance(dt) {
    if (R.hitState === 'separated') return;
    R.ambientTimer = (R.ambientTimer || 0) + dt;
    if (R.ambientTimer > 16 + Math.random() * 6) {
      R.ambientTimer = 0;
      if (Messages.shouldShow(0.8)) {
        var msg = Messages.get('runAmbient');
        if (msg) runToast(msg);
      }
    }
  }

  var milestoneMarks = [0.25, 0.5, 0.75];
  function checkMilestones() {
    var goal = R.milestoneGoal;
    milestoneMarks.forEach(function (m, i) {
      var key = 'm' + i;
      if (!R.hitMilestones[key] && R.distance >= goal * m) {
        R.hitMilestones[key] = true;
        if (Messages.shouldShow(0.8)) {
          var msg = Messages.get('runMilestone');
          if (msg) runToast(msg);
        }
      }
    });
  }

  function loop() {
    if (!running) return;
    var dt = Math.min(0.05, clock.getDelta());
    update(dt);
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------
  // Run lifecycle
  // ------------------------------------------------------------------
  function clearPools() {
    obstaclePool.forEach(function (o) { scene.remove(o.mesh); disposeDeep(o.mesh); });
    collectiblePool.forEach(function (o) { scene.remove(o.mesh); disposeDeep(o.mesh); });
    powerupPool.forEach(function (o) { scene.remove(o.mesh); disposeDeep(o.mesh); });
    decorPool.forEach(function (d) { scene.remove(d); disposeDeep(d); });
    impactPool.forEach(function (s) { scene.remove(s); s.geometry.dispose(); s.material.dispose(); });
    npcPool.forEach(function (n) { scene.remove(n); disposeModelClone(n); });
    obstaclePool = []; collectiblePool = []; powerupPool = []; decorPool = []; impactPool = []; npcPool = [];
  }

  function endRun(survived) {
    running = false;
    cancelAnimationFrame(rafId);
    AudioSys.stopMusic();

    var worldKey = R.world.id;
    var best = Storage.state.runner.bestByWorld[worldKey] || { bestDistance: 0, bestHearts: 0 };
    var isBest = R.distance > best.bestDistance;
    Storage.state.runner.bestByWorld[worldKey] = {
      bestDistance: Math.max(best.bestDistance, Math.floor(R.distance)),
      bestHearts: Math.max(best.bestHearts, R.heartsCollected)
    };
    Storage.state.runner.totalDistance += Math.floor(R.distance);
    Storage.state.runner.totalRuns++;
    Storage.state.stats.runsCompleted++;
    Storage.state.lovePoints += R.heartsCollected;

    var idx = Levels.WORLDS.findIndex(function (w) { return w.id === worldKey; });
    var nextWorld = Levels.WORLDS[idx + 1];
    var unlockDist = Levels.worldUnlockDistance(idx + 1);
    var unlockedNew = false;
    if (nextWorld && R.distance >= unlockDist && Storage.state.runner.unlockedWorlds.indexOf(nextWorld.id) === -1) {
      Storage.state.runner.unlockedWorlds.push(nextWorld.id);
      unlockedNew = true;
    }
    Storage.save();
    if (window.NadiaLove) window.NadiaLove.moment(unlockedNew ? 'worldUnlocked' : survived === false ? 'levelFail' : 'levelComplete', { stars: isBest ? 3 : 2, firstClear: isBest });

    var msg = Messages.shouldShow(0.85) ? Messages.get('runComplete') : null;
    var card = document.getElementById('runResultCard');
    card.innerHTML =
      '<div class="run-result-icon">' + (survived === false ? '💫' : '🏁') + '</div>' +
      '<h3>' + (survived === false ? 'We got separated too far' : 'Run Complete') + '</h3>' +
      '<div class="result-stat-row"><span>Distance</span><span>' + Math.floor(R.distance) + 'm' + (isBest ? ' (new best!)' : '') + '</span></div>' +
      '<div class="result-stat-row"><span>Hearts collected</span><span>' + R.heartsCollected + '</span></div>' +
      '<div class="result-stat-row"><span>Love combo</span><span>' + R.loveCombo + '</span></div>' +
      (msg ? '<p class="result-message">' + msg + '</p>' : '') +
      (unlockedNew ? '<p class="result-message">New world unlocked: ' + nextWorld.name + '</p>' : '') +
      '<button class="btn btn-primary" id="runAgainBtn" type="button">Run Again</button>' +
      '<button class="btn btn-ghost" id="runMapBtn" type="button">Back to Worlds</button>';
    document.getElementById('runResultOverlay').classList.add('active');
    document.getElementById('runAgainBtn').onclick = function () {
      document.getElementById('runResultOverlay').classList.remove('active');
      Runner.start(worldKey);
    };
    document.getElementById('runMapBtn').onclick = function () {
      document.getElementById('runResultOverlay').classList.remove('active');
      global.HSBus.emit('nav', 'runner-select');
    };
    global.HSBus.emit('progress:changed');
  }

  var Runner = {
    init: function () {
      document.getElementById('runExitBtn').onclick = function () {
        running = false;
        paused = false;
        cancelAnimationFrame(rafId);
        document.getElementById('runPauseOverlay').classList.remove('active');
        AudioSys.stopMusic();
        AudioSys.play('back');
        global.HSBus.emit('nav', 'runner-select');
      };
      document.getElementById('runReunionBtn').onclick = reunionTap;
      document.getElementById('runStartBtn').onclick = function () {
        document.getElementById('runStartOverlay').classList.remove('active');
        beginMotion();
      };
      document.getElementById('runPauseBtn').onclick = pauseRun;
      document.getElementById('runResumeBtn').onclick = resumeRun;
      document.getElementById('runRestartBtn').onclick = restartRun;
      document.getElementById('runQuitBtn').onclick = quitRun;
    },

    start: function (worldId) {
      var ready = ensureScene();
      paused = false;
      document.getElementById('runPauseOverlay').classList.remove('active');
      if (!ready) {
        document.getElementById('runWorldTitle').textContent = 'Together Run is unavailable right now';
        document.getElementById('runWorldDesc').textContent = "This device or connection could not load the 3D engine. Love Match still works perfectly.";
        document.getElementById('runStartBtn').style.display = 'none';
        document.getElementById('runStartOverlay').classList.add('active');
        return;
      }
      var world = Levels.world(worldId) || Levels.WORLDS[0];
      applyWorldTheme(world);
      clearPools();
      resizeRenderer();

      R = {
        world: world, speed: 5.5, maxSpeed: 15 + world.obstacleTier * 1.4, accel: 0.12,
        laneIndex: 1, jumpY: 0, jumpVel: 0, slideTimer: 0, distance: 0, elapsed: 0,
        heartsCollected: 0, missChances: 2, invuln: 1.5, hitState: 'running',
        multiplier: 1, loveCombo: 0, spawnCounter: 0, spawnGap: 8, decorCounter: 0, npcCounter: 0,
        fragments: 0, hitMilestones: {}, milestoneGoal: 600, reunionProgress: 0,
        powerups: {}, powerupCounter: 0, powerupGap: 30, doubleJumpUsed: false, speedMult: 1
      };
      orderFigures();

      document.getElementById('runWorldTitle').textContent = world.name;
      document.getElementById('runDistance').textContent = '0m';
      document.getElementById('runHearts').textContent = '0';
      var puHud = document.getElementById('runPowerupHud');
      if (puHud) puHud.innerHTML = '';
      powerupChipEls = {};
      setMultiplier(1);
      document.getElementById('runResultOverlay').classList.remove('active');
      document.getElementById('runReunionOverlay').classList.remove('active');
      document.getElementById('runStartOverlay').classList.add('active');

      var startBtn = document.getElementById('runStartBtn');
      var descEl = document.getElementById('runWorldDesc');

      function showReadyToRun() {
        if (!pairBuilt) { buildPair(); pairBuilt = true; }
        descEl.textContent = world.desc;
        startBtn.style.display = '';
        pairGroup.position.set(LANE_X[1], 0, 0);
        updatePair(0);
        renderer.render(scene, camera);
      }

      if (Models.person && Models.animal) {
        showReadyToRun();
        setTimeout(function () { resizeRenderer(); renderer.render(scene, camera); }, 60);
      } else {
        // First time entering Together Run this session: the character
        // models are still downloading. Show a loading state instead of
        // an empty road, and reveal Start once they're actually in.
        startBtn.style.display = 'none';
        descEl.textContent = 'Getting our characters ready...';
        loadModels().then(function () {
          // Only touch the UI if the player is still looking at this
          // world's start card (they may have already navigated away).
          if (document.getElementById('runStartOverlay').classList.contains('active')) {
            showReadyToRun();
          }
        }).catch(function (err) {
          console.error('[Heartstride] Failed to load character models', err);
          descEl.textContent = "Couldn't load our characters this time. Check your connection and try reopening this world.";
        });
      }
    },

    stop: function () {
      running = false;
      paused = false;
      cancelAnimationFrame(rafId);
    },

    // Read-only debug accessor, harmless to ship, used to verify control
    // directions empirically (world position + input state) rather than
    // by assumption.
    debugState: function () {
      if (!R) return null;
      return {
        laneIndex: R.laneIndex, jumpY: R.jumpY, jumpVel: R.jumpVel, slideTimer: R.slideTimer,
        pairX: pairGroup.position.x, laneX: LANE_X.slice(), speed: R.speed, hitState: R.hitState,
        distance: R.distance, heartsCollected: R.heartsCollected,
        collectiblesOnScreen: collectiblePool.length, fragments: R.fragments,
        powerups: R.powerups ? Object.assign({}, R.powerups) : {},
        powerupsOnScreen: powerupPool.length, doubleJumpUsed: R.doubleJumpUsed, speedMult: R.speedMult
      };
    },

    // Harmless standalone debug hook used only by qa_obstacle_showcase.html
    // to render a single themed obstacle in isolation for visual QA,
    // without needing a full running game session.
    __debugBuildObstacle: function (type, worldId) {
      var world = global.Levels.world(worldId);
      if (!world) return null;
      return makeObstacleMesh(type, world);
    },

    // Harmless debug hook used only by automated QA to force-activate a
    // named power-up immediately, instead of waiting on its random spawn
    // timer - lets tests exercise each of the 8 effects deterministically.
    __debugActivatePowerup: function (id) {
      if (!R) return false;
      var def = POWERUP_BY_ID[id];
      if (!def) return false;
      activatePowerup(def);
      return true;
    },

    // Harmless debug hook used only by automated QA to force one immediate
    // collectItem() call (spawning a throwaway heart collectible right at
    // the player if none is on screen) so tests can verify point-value
    // effects like Heart Rush / Rose Trail without waiting on real spawns.
    // Harmless debug hook used only by automated QA to force an obstacle
    // collision on the very next frame (spawned already inside the hit
    // window, in the player's current lane) so tests can exercise the
    // shield/hit-handling branch without waiting for a natural spawn to
    // scroll all the way down the road.
    __debugForceObstacleHit: function (type) {
      if (!R) return false;
      var mesh = makeObstacleMesh(type || 'low', R.world);
      mesh.position.set(LANE_X[R.laneIndex], 0, 0);
      scene.add(mesh);
      obstaclePool.push({ mesh: mesh, type: type || 'low', z: 0, lane: R.laneIndex, passed: false, impactColor: mesh.userData.impactColor });
      return true;
    },

    __debugForceCollect: function () {
      if (!R) return null;
      var col = collectiblePool.find(function (c) { return !c.taken; });
      if (!col) {
        var typeDef = COLLECT_TYPES[0];
        var mesh = makeCollectibleMesh(typeDef);
        col = { mesh: mesh, def: typeDef, lane: R.laneIndex, z: 0, taken: false };
        collectiblePool.push(col);
      }
      col.taken = true;
      var before = R.heartsCollected;
      collectItem(col);
      return { value: R.heartsCollected - before, def: col.def.id };
    }
  };

  function beginMotion() {
    running = true;
    clock.start();
    loop();
    var hint = document.getElementById('runTouchHint');
    hint.style.opacity = '1';
    setTimeout(function () { hint.style.opacity = '0'; }, 3200);
  }

  global.Runner = Runner;
})(window);
