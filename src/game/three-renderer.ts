import * as THREE from "three";
import {
  createBossModel,
  createEnemyModel,
  createHardpointModel,
  createOrbModel,
  createPlayerModel,
  createPowerupModel,
  createTextModel,
  disposeSharedGeometry,
  Entity,
  ModelGroup,
  updateHealthBar,
} from "./models";

type Game = Record<string, any>;

const WEAPON_COLORS: Record<string, string> = {
  flak: "#ffae53",
  pulse_laser: "#67f8ff",
  swarm: "#ffd985",
  crescent: "#ccb2ff",
  gatling: "#fbbf24",
  large_beam: "#f59e0b",
  shotgun: "#fb923c",
  missile_barrage: "#f43f5e",
  railgun: "#38bdf8",
  cherub: "#ffabd9",
  multi_stream: "#fde047",
  micro_spread: "#fdba74",
  mini_homing: "#f472b6",
  cryo_laser: "#67e8f9",
  chain_lightning: "#a78bfa",
};

const MAX_LINE_SEGMENTS = 4096;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class IcarusThreeRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-200, 200, 320, -320, 1, 1800);
  private readonly game: Game;
  private readonly backgroundCanvas = document.createElement("canvas");
  private readonly backgroundContext: CanvasRenderingContext2D;
  private readonly backgroundTexture: THREE.CanvasTexture;
  private readonly backgroundPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly stars: THREE.Points;
  private readonly starPositions = new Float32Array(95 * 3);
  private readonly starColors = new Float32Array(95 * 3);
  private readonly models: ModelGroup[] = [];
  private readonly associations = new WeakMap<object, ModelGroup>();
  private readonly modelPools = new Map<string, ModelGroup[]>();
  private frame = 0;
  private width = 0;
  private height = 0;
  private playerKey = "";
  private playerModel: ModelGroup | null = null;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly direction = new THREE.Vector3();
  private readonly playerBullets: THREE.InstancedMesh;
  private readonly enemyBullets: THREE.InstancedMesh;
  private readonly missiles: THREE.InstancedMesh;
  private readonly beams: THREE.InstancedMesh;
  private readonly particles: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private playerBulletCount = 0;
  private enemyBulletCount = 0;
  private missileCount = 0;
  private beamCount = 0;
  private particleCount = 0;
  private ringCount = 0;

  private readonly linePositions = new Float32Array(MAX_LINE_SEGMENTS * 6);
  private readonly lineColors = new Float32Array(MAX_LINE_SEGMENTS * 6);
  private readonly lineGeometry = new THREE.BufferGeometry();
  private lineCount = 0;
  private readonly lineSegments: THREE.LineSegments;

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.game = game;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent),
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, matchMedia("(max-width: 700px)").matches ? 1.35 : 1.8));
    this.scene.background = new THREE.Color(0x02040c);
    this.scene.fog = new THREE.FogExp2(0x030612, 0.00032);

    this.camera.position.set(0, 800, 0);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight(0x9bbcff, 0x160d25, 1.65));
    const key = new THREE.DirectionalLight(0xffe1a1, 3.0);
    key.position.set(-180, 340, -120);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x61d9ff, 2.0);
    rim.position.set(210, 180, 180);
    this.scene.add(rim);
    const coreLight = new THREE.PointLight(0xf8b44c, 9000, 500, 2);
    coreLight.position.set(0, 100, 60);
    this.scene.add(coreLight);

    this.backgroundCanvas.width = 400;
    this.backgroundCanvas.height = 640;
    this.backgroundContext = this.backgroundCanvas.getContext("2d", { alpha: false })!;
    this.backgroundTexture = new THREE.CanvasTexture(this.backgroundCanvas);
    this.backgroundTexture.colorSpace = THREE.SRGBColorSpace;
    this.backgroundTexture.minFilter = THREE.LinearFilter;
    this.backgroundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.backgroundTexture, depthWrite: false }),
    );
    this.backgroundPlane.rotation.x = -Math.PI / 2;
    this.backgroundPlane.position.y = -24;
    this.backgroundPlane.renderOrder = -10;
    this.scene.add(this.backgroundPlane);

    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(this.starPositions, 3));
    starGeometry.setAttribute("color", new THREE.BufferAttribute(this.starColors, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
      size: 1.65,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.72,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.stars.renderOrder = -2;
    this.scene.add(this.stars);

    this.playerBullets = this.createInstances(new THREE.SphereGeometry(1, 7, 5), 512, true);
    this.enemyBullets = this.createInstances(new THREE.OctahedronGeometry(1, 0), 512, true);
    this.missiles = this.createInstances(new THREE.ConeGeometry(1, 3.5, 6), 256, true);
    this.beams = this.createInstances(new THREE.BoxGeometry(1, 1, 1), 256, true);
    this.particles = this.createInstances(new THREE.TetrahedronGeometry(1, 0), 640, true);
    this.rings = this.createInstances(new THREE.RingGeometry(0.86, 1, 40), 256, true);

    this.lineGeometry.setAttribute("position", new THREE.BufferAttribute(this.linePositions, 3));
    this.lineGeometry.setAttribute("color", new THREE.BufferAttribute(this.lineColors, 3));
    this.lineGeometry.setDrawRange(0, 0);
    this.lineSegments = new THREE.LineSegments(this.lineGeometry, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.lineSegments.renderOrder = 10;
    this.scene.add(this.lineSegments);

    (window as any).__icarus3DStats = () => ({
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      models: this.models.length,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      fps: this.game.fps,
      renderer: this.getRendererString(),
    });
  }

  private getRendererString(): string {
    const gl = this.renderer.getContext();
    const extension = gl.getExtension("WEBGL_debug_renderer_info");
    return extension ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  }

  private createInstances(geo: THREE.BufferGeometry, count: number, additive: boolean): THREE.InstancedMesh {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      // Instanced colors are enabled by setColorAt(). Enabling vertexColors without
      // a geometry color attribute multiplies every effect by black in WebGL.
      transparent: additive,
      opacity: additive ? 0.9 : 1,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    this.scene.add(mesh);
    return mesh;
  }

  private resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix();
    this.backgroundPlane.scale.set(width, height, 1);
    this.backgroundCanvas.width = Math.max(1, Math.round(width));
    this.backgroundCanvas.height = Math.max(1, Math.round(height));
  }

  private worldPosition(object: THREE.Object3D, x: number, y: number, height = 5): void {
    object.position.set(x - this.width / 2, height, y - this.height / 2);
  }

  private acquire(entity: Entity, key: string, kind: string, look?: Entity): ModelGroup {
    let model = this.associations.get(entity);
    if (!model || model.userData.poolKey !== key) {
      const pool = this.modelPools.get(key) || [];
      this.modelPools.set(key, pool);
      model = pool.find(item => item.userData.frame !== this.frame);
      if (!model) {
        if (kind === "player") model = createPlayerModel(entity, look || {});
        else if (kind === "enemy") model = createEnemyModel(entity);
        else if (kind === "boss") model = createBossModel(entity);
        else if (kind === "hardpoint") model = createHardpointModel(entity);
        else if (kind === "orb") model = createOrbModel(WEAPON_COLORS[entity.weaponId] || "#e879f9");
        else if (kind === "powerup") model = createPowerupModel(entity);
        else model = createTextModel(entity.text || "", entity.color || "#ffffff");
        model.userData.poolKey = key;
        this.models.push(model);
        pool.push(model);
        this.scene.add(model);
      }
      this.associations.set(entity, model);
    }
    model.userData.frame = this.frame;
    model.visible = true;
    return model;
  }

  private addLine(x1: number, y1: number, x2: number, y2: number, color: string, height = 3): void {
    if (this.lineCount >= MAX_LINE_SEGMENTS) return;
    const offset = this.lineCount * 6;
    this.linePositions[offset] = x1 - this.width / 2;
    this.linePositions[offset + 1] = height;
    this.linePositions[offset + 2] = y1 - this.height / 2;
    this.linePositions[offset + 3] = x2 - this.width / 2;
    this.linePositions[offset + 4] = height;
    this.linePositions[offset + 5] = y2 - this.height / 2;
    this.color.set(color);
    for (let point = 0; point < 2; point++) {
      const c = offset + point * 3;
      this.lineColors[c] = this.color.r;
      this.lineColors[c + 1] = this.color.g;
      this.lineColors[c + 2] = this.color.b;
    }
    this.lineCount++;
  }

  private writeInstance(mesh: THREE.InstancedMesh, index: number, x: number, y: number, height: number, sx: number, sy: number, sz: number, color: string, ry = 0, rx = 0, rz = 0): void {
    if (index >= mesh.instanceMatrix.count) return;
    this.dummy.position.set(x - this.width / 2, height, y - this.height / 2);
    this.dummy.scale.set(sx, sy, sz);
    this.dummy.rotation.set(rx, ry, rz);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
    this.color.set(color);
    mesh.setColorAt(index, this.color);
  }

  private writeRing(x: number, y: number, radius: number, color: string, height = 2): void {
    this.writeInstance(this.rings, this.ringCount++, x, y, height, radius, radius, radius, color, 0, -Math.PI / 2);
  }

  private writeBeam(x1: number, y1: number, x2: number, y2: number, width: number, color: string, height = 4): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    if (length < 0.01) return;
    this.writeInstance(this.beams, this.beamCount++, (x1 + x2) / 2, (y1 + y2) / 2, height, width, 1.4, length, color, Math.atan2(dx, dy));
  }

  private writeMissile(b: Entity): void {
    const speed = Math.hypot(b.vx || 0, b.vy || -1);
    this.direction.set((b.vx || 0) / Math.max(1, speed), 0, (b.vy || -1) / Math.max(1, speed));
    this.dummy.position.set(b.x - this.width / 2, 7, b.y - this.height / 2);
    this.dummy.quaternion.setFromUnitVectors(Y_AXIS, this.direction);
    const scale = Math.max(1.1, b.radius || 2.4);
    this.dummy.scale.set(scale, scale, scale);
    this.dummy.updateMatrix();
    if (this.missileCount < this.missiles.instanceMatrix.count) {
      this.missiles.setMatrixAt(this.missileCount, this.dummy.matrix);
      this.color.set(b.color || "#f43f5e");
      this.missiles.setColorAt(this.missileCount, this.color);
      this.missileCount++;
    }
  }

  private updateBackground(): void {
    const ctx = this.backgroundContext;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.game.state === "gameover") {
      ctx.fillStyle = "#01030a";
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (this.game.sky?.theme !== undefined) {
      this.game.sky.draw(ctx, this.width, this.height, this.game.stars, this.game.warpMult);
    } else {
      const gradient = ctx.createRadialGradient(this.width / 2, this.height * 0.2, 0, this.width / 2, this.height * 0.4, this.height);
      gradient.addColorStop(0, "#182040");
      gradient.addColorStop(1, "#02040c");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    this.backgroundTexture.needsUpdate = true;

    const list = this.game.stars || [];
    const colors = ["#64748b", "#bae6fd", "#fde68a"];
    for (let i = 0; i < 95; i++) {
      const star = list[i];
      const p = i * 3;
      this.starPositions[p] = (star?.x || 0) - this.width / 2;
      this.starPositions[p + 1] = -12 + (star?.layer || 0) * 3;
      this.starPositions[p + 2] = (star?.y || 0) - this.height / 2;
      this.color.set(colors[star?.layer || 0]);
      this.starColors[p] = this.color.r;
      this.starColors[p + 1] = this.color.g;
      this.starColors[p + 2] = this.color.b;
    }
    (this.stars.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.stars.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }

  private syncPlayer(): void {
    const p = this.game.player;
    if (!p) {
      if (this.playerModel) this.playerModel.visible = false;
      return;
    }
    const look = this.game.getShipLook(p);
    const key = [
      ...Object.values(p.modules),
      ...Object.values(p.livery || {}),
      p.computed.coreColor,
      p.computed.shieldColor,
      look.hull,
      look.wing,
      look.flame,
    ].join("|");
    if (!this.playerModel || this.playerKey !== key) {
      this.playerKey = key;
      this.playerModel = this.acquire(p, `player|${key}`, "player", look);
    }
    const model = this.acquire(p, `player|${key}`, "player", look);
    model.visible = !this.game.playerDeath && this.game.state !== "gameover";
    this.worldPosition(model, p.x, p.y, 6 + Math.sin(this.game.elapsed * 5.2) * 1.1);
    model.rotation.set(0, -(p.bank || 0) * 0.22, -(p.bank || 0) * 0.25);
    const data = model.userData;
    const flash = p.invulnTimer > 0 && Math.floor(this.game.elapsed * 18) % 2 === 0;
    for (const material of data.hullMaterials || []) {
      material.emissive.set(flash ? "#ffffff" : "#000000");
      material.emissiveIntensity = flash ? 1.5 : 0;
    }
    for (let i = 0; i < (data.wingGroups?.length || 0); i++) {
      const side = i === 0 ? -1 : 1;
      data.wingGroups[i].rotation.z = side * (p.bank || 0) * 0.13;
    }
    for (let i = 0; i < (data.flames?.length || 0); i++) {
      const flame = data.flames[i];
      flame.scale.y = 10 + Math.sin(this.game.elapsed * 32 + i) * 2 + Math.min(18, Math.max(0, this.game.warpMult - 1) * 4.2);
      flame.material.emissiveIntensity = p.overpowerTimer > 0 ? 5 : 3.2;
    }
    if (data.coreRing) data.coreRing.rotation.y = this.game.elapsed * 0.32;
    const shieldRatio = Math.max(0, Math.min(1, p.shield / Math.max(1, p.maxShield)));
    const shieldVisible = this.game.shieldOnline() && p.shield > 0;
    data.shield.visible = shieldVisible;
    data.wardRing.visible = shieldVisible;
    data.shieldMaterial.opacity = 0.025 + shieldRatio * 0.045;
    data.wardRing.material.opacity = 0.18 + shieldRatio * 0.24;
    data.shield.rotation.y = this.game.elapsed * 0.25;
    data.wardRing.rotation.z = this.game.elapsed * 0.18;

    for (let i = 0; i < p.orbs.length; i++) {
      const orb = p.orbs[i];
      const color = WEAPON_COLORS[orb.weaponId] || "#e879f9";
      const orbModel = this.acquire(orb, `orb|${orb.weaponId}`, "orb");
      const angle = p.orbAngle + i * Math.PI * 2 / p.orbs.length;
      this.worldPosition(orbModel, p.x + Math.cos(angle) * 36, p.y + Math.sin(angle) * 20, 10);
      orbModel.rotation.y = angle;
      orbModel.userData.rotor.rotation.z = this.game.elapsed * 1.8;
      (orbModel.userData.materials[1] as THREE.MeshStandardMaterial).emissiveIntensity = 2.5 + Math.sin(this.game.elapsed * 7 + i) * 0.5;
      orbModel.userData.materials[1].color.set(color);
    }
  }

  private syncEnemies(): void {
    for (const enemy of this.game.enemies || []) {
      if (enemy.dead) continue;
      const type = enemy.diver ? "darkDiver" : enemy.type || "drone";
      const model = this.acquire(enemy, `enemy|${type}|${enemy.radius}`, "enemy");
      this.worldPosition(model, enemy.x, enemy.y, enemy.diver || enemy.guard ? 12 : 7);
      const angle = Number.isFinite(enemy.angle) ? enemy.angle - Math.PI / 2 : Math.atan2(enemy.vx || 0, enemy.vy || 1);
      model.rotation.set(0, angle, 0);
      const eliteScale = enemy.elite ? 1.12 : 1;
      model.scale.setScalar(eliteScale * (enemy.guard ? 1.08 : 1));
      const chilled = enemy.chillTimer > 0;
      for (const material of model.userData.hullMaterials || []) {
        material.emissive.set(enemy.hitFlash > 0 ? "#ffffff" : chilled ? "#67e8f9" : "#000000");
        material.emissiveIntensity = enemy.hitFlash > 0 ? 1.6 : chilled ? 0.65 : 0;
      }
      for (const rotor of model.userData.rotors || []) rotor.rotation.z += 0.018;
      updateHealthBar(model, enemy);
      if (enemy.dive && !enemy.dive.fired) this.addLine(enemy.x, enemy.y, enemy.dive.x, enemy.dive.y, enemy.color, 1);
      if (enemy.charging && !enemy.retreating) this.addLine(enemy.x, enemy.y + 13, enemy.x, this.height, enemy.color, 1);
      if (enemy.genes) {
        this.writeRing(enemy.x, enemy.y, enemy.radius + 6 + Math.sin(this.game.elapsed * 4 + enemy.phase) * 2, enemy.genes.accent, 1);
      }
    }
  }

  private syncBoss(boss: Entity): void {
    if (!boss || boss.dead || boss.deathHidden) return;
    const id = boss.archetype.id;
    const model = this.acquire(boss, `boss|${id}|${boss.radius}`, "boss");
    const pulse = 1 + Math.sin(this.game.elapsed * (boss.phase >= 3 ? 8 : 4)) * 0.025 + boss.corePulse * 0.08;
    let scale = (boss.visualScale || 1) * pulse;
    if (this.game.bossDeath && (this.game.boss === boss || this.game.bossDeath.archetype.id === id)) {
      const death = this.game.bossDeath;
      if (death.timer > death.collapseStart) scale *= Math.max(0.72, 1 - (death.timer - death.collapseStart) * 0.42);
      model.rotation.z = Math.sin(death.timer * 11) * Math.min(0.1, death.timer * 0.035);
    } else model.rotation.z = 0;
    model.scale.setScalar(scale);
    this.worldPosition(model, boss.x, boss.y, 9);
    model.rotation.y = Math.sin(boss.phaseTimer * 0.25) * 0.04;
    for (const material of model.userData.hullMaterials || []) {
      material.emissive.set(boss.hitFlash > 0 ? "#ffffff" : boss.chillTimer > 0 ? "#67e8f9" : "#000000");
      material.emissiveIntensity = boss.hitFlash > 0 ? 1.5 : boss.chillTimer > 0 ? 0.55 : 0;
    }
    model.userData.core.emissiveIntensity = 1.8 + boss.corePulse * 4 + (boss.phase >= 3 ? 1.2 : 0);
    for (let i = 0; i < model.userData.phaseRings.length; i++) {
      const ring = model.userData.phaseRings[i];
      ring.visible = boss.phase >= i + 2;
      ring.rotation.z = this.game.elapsed * (i % 2 ? -0.25 : 0.2);
    }
    model.userData.ward.visible = !!boss.wardActive;
    model.userData.ward.rotation.y = -this.game.elapsed * 0.4;
    for (const rotor of model.userData.rotors || []) rotor.rotation.z += boss.phase >= 3 ? 0.025 : 0.01;
    if (boss.genes) this.writeRing(boss.x, boss.y, (boss.radius + 14) * scale, boss.genes.accent, 1);

    for (const hardpoint of boss.hardpoints || []) {
      if (hardpoint.dead || hardpoint.capital) continue;
      const turret = this.acquire(hardpoint, `hardpoint|${id}|${hardpoint.radius}`, "hardpoint");
      this.worldPosition(turret, hardpoint.x, hardpoint.y, 12);
      const target = hardpoint.charge && hardpoint.mark ? hardpoint.mark : this.game.player || { x: boss.x, y: boss.y + 100 };
      turret.rotation.y = Math.atan2(target.x - hardpoint.x, target.y - hardpoint.y);
      turret.userData.glow.emissive.set(hardpoint.charge ? "#ff557c" : boss.archetype.accent);
      turret.userData.glow.emissiveIntensity = hardpoint.charge ? 4.5 : 2.2;
      updateHealthBar(turret, hardpoint);
      this.addLine(boss.x, boss.y, hardpoint.x, hardpoint.y, hardpoint.charge ? "#ff557c" : "#9a875c", 4);
      if (hardpoint.charge && hardpoint.mark) this.addLine(hardpoint.x, hardpoint.y, hardpoint.mark.x, hardpoint.mark.y, boss.archetype.accent, 2);
      if (hardpoint.charge) this.writeRing(hardpoint.x, hardpoint.y, hardpoint.radius + 5, "#ffcf66", 2);
    }
  }

  private syncBosses(): void {
    const boss = this.game.boss;
    if (!boss) return;
    if (boss.group) {
      for (const ship of boss.hardpoints) {
        if (ship.dead) continue;
        this.syncBoss(ship);
        if (ship.warning > 0 && ship.intent) {
          this.addLine(ship.x, ship.y, ship.intent.targetX, ship.intent.targetY, ship.genes?.accent || ship.archetype.accent, 2);
          this.writeRing(ship.x, ship.y, ship.radius + ship.warning * 23, ship.archetype.accent, 2);
        }
      }
    } else this.syncBoss(boss);
  }

  private syncPowerups(): void {
    for (const powerup of this.game.powerups || []) {
      const model = this.acquire(powerup, `powerup|${powerup.type}`, "powerup");
      this.worldPosition(model, powerup.x, powerup.y, 9 + Math.sin(powerup.pulse) * 2);
      const scale = 1 + Math.sin(powerup.pulse) * 0.08;
      model.scale.setScalar(scale);
      model.rotation.y = powerup.pulse * 0.45;
      model.userData.ring.rotation.z = powerup.pulse;
    }
  }

  private syncProjectiles(): void {
    for (const b of this.game.playerBullets || []) {
      const radius = Math.max(1.1, b.radius || 2.4);
      if (b.isMissile) this.writeMissile(b);
      else if (b.isBeam) {
        const angle = Math.atan2(b.vy, b.vx);
        const length = b.art === "railgun" ? 30 : 22;
        this.writeBeam(b.x - Math.cos(angle) * length / 2, b.y - Math.sin(angle) * length / 2, b.x + Math.cos(angle) * length / 2, b.y + Math.sin(angle) * length / 2, radius * 1.3, b.color || "#67e8f9", 7);
      } else {
        const stretch = b.art === "crescent" ? 1.8 : 1;
        this.writeInstance(this.playerBullets, this.playerBulletCount++, b.x, b.y, 7, radius * stretch, radius * 0.65, radius, b.color || "#fbbf24", b.age || 0);
      }
    }
    for (const b of this.game.enemyBullets || []) {
      const radius = Math.max(1.3, b.radius || 3);
      const angle = b.kind === "dart" || b.kind === "diamond" ? Math.atan2(b.vx || 0, b.vy || 1) : (b.age || 0) * 1.8;
      const stretch = b.kind === "dart" ? 2.2 : b.kind === "diamond" ? 1.5 : 1;
      this.writeInstance(this.enemyBullets, this.enemyBulletCount++, b.x, b.y, 6, radius * 0.8, radius * 0.65, radius * stretch, b.color || "#fb7185", angle);
      if (b.kind === "heavy" || b.kind === "ring" || b.kind === "gate") this.writeRing(b.x, b.y, radius + 3 + Math.sin((b.age || 0) * 9) * 1.2, b.color || "#fb7185", 3);
    }
    for (const beam of this.game.beamFlashes || []) {
      const ratio = Math.max(0, beam.life / beam.maxLife);
      this.writeBeam(beam.x1, beam.y1, beam.x2, beam.y2, beam.width * (0.65 + ratio * 0.35), beam.color, 8);
    }
    for (const arc of this.game.lightningArcs || []) {
      const mx = (arc.x1 + arc.x2) / 2 + Math.sin(this.game.elapsed * 91 + arc.x1) * 9;
      const my = (arc.y1 + arc.y2) / 2 + Math.cos(this.game.elapsed * 83 + arc.y1) * 9;
      this.addLine(arc.x1, arc.y1, mx, my, arc.color, 8);
      this.addLine(mx, my, arc.x2, arc.y2, arc.color, 8);
    }
  }

  private syncEffects(): void {
    for (const particle of this.game.particles || []) {
      const ratio = Math.max(0.05, particle.life / (particle.maxLife || 0.6));
      const size = Math.max(0.3, particle.size * Math.min(1, ratio * 1.5));
      this.writeInstance(this.particles, this.particleCount++, particle.x, particle.y, 8, size * (particle.shape === 1 ? 2.4 : 1), size * 0.6, size, particle.color || "#ffffff", particle.rotation || 0, 0, particle.rotation || 0);
    }
    for (const wave of this.game.shockwaves || []) this.writeRing(wave.x, wave.y, wave.radius, wave.color, 4);
    for (const ripple of this.game.tapRipples || []) this.writeRing(ripple.x, ripple.y, ripple.radius, ripple.color, 3);
    for (const text of this.game.floatingTexts || []) {
      const model = this.acquire(text, `text|${text.text}|${text.color}`, "text");
      this.worldPosition(model, text.x, text.y, 28);
      model.scale.setScalar(Math.max(0.25, Math.min(1, text.life)));
      model.userData.material.opacity = Math.max(0, Math.min(1, text.life));
    }
    const trails = this.game.wingTrails || [];
    for (let i = 1; i < trails.length; i++) {
      const a = trails[i - 1];
      const b = trails[i];
      this.addLine(a.lx, a.y, b.lx, b.y, "#bae6fd", 2);
      this.addLine(a.rx, a.y, b.rx, b.y, "#bae6fd", 2);
    }
    for (const line of this.game.speedLines || []) {
      const stretch = line.len * Math.min(4.8, 0.65 + this.game.warpMult * 0.36);
      this.addLine(line.x, line.y, line.x, line.y - stretch, this.game.boss ? "#fbbf24" : "#64748b", 0);
    }
  }

  private syncHazards(): void {
    for (const hazard of this.game.hazards || []) {
      if (hazard.type === "beam" || hazard.type === "light") {
        const width = Math.max(2, (hazard.width || 20) * (hazard.active ? 1.5 : 0.65));
        this.writeBeam(hazard.x, 0, hazard.x, this.height, width, hazard.color || "#fb7185", 1);
        this.addLine(hazard.x, 0, hazard.x, this.height, hazard.active ? "#ffffff" : hazard.color || "#fb7185", 3);
      } else {
        const radius = hazard.active ? hazard.radius * (1 + (0.38 - hazard.life) * 1.8) : hazard.radius;
        this.writeRing(hazard.x, hazard.y, radius, hazard.active ? "#ffffff" : hazard.color || "#fb7185", 2);
        if (hazard.active) this.writeRing(hazard.x, hazard.y, radius * 0.78, hazard.color || "#fb7185", 2);
      }
    }

    const player = this.game.player;
    if (player?.predictedAim && this.game.state === "playing") {
      const aim = player.predictedAim;
      this.addLine(player.x, player.y - 18, aim.x, aim.y, "#22d3ee", 1);
      this.addLine(aim.x, aim.y - 7, aim.x + 7, aim.y, "#22d3ee", 2);
      this.addLine(aim.x + 7, aim.y, aim.x, aim.y + 7, "#22d3ee", 2);
      this.addLine(aim.x, aim.y + 7, aim.x - 7, aim.y, "#22d3ee", 2);
      this.addLine(aim.x - 7, aim.y, aim.x, aim.y - 7, "#22d3ee", 2);
    }

    if (!this.game.boss && this.game.wavePending && !this.game.formationBreakPending && this.game.attackFormation?.point) {
      let previous = this.game.attackFormation.point(0);
      for (let i = 1; i <= 48; i++) {
        const point = this.game.attackFormation.point(i / 48);
        this.addLine(previous.x, previous.y, point.x, point.y, "#8b5cf6", 0);
        previous = point;
      }
    }

    const boss = this.game.boss;
    const attack = boss?.pendingAttack;
    if (!boss || !attack) return;
    const progress = Math.max(0, Math.min(1, 1 - attack.timer / attack.duration));
    const accent = progress > 0.72 ? "#ffffff" : boss.archetype.accent;
    if (attack.kind === "lanes") {
      for (const x of attack.lanes) {
        this.writeBeam(x, 0, x, this.height, 34, boss.archetype.accent, 0);
        this.addLine(x - 17, 0, x - 17, this.height, accent, 2);
        this.addLine(x + 17, 0, x + 17, this.height, accent, 2);
      }
    } else if (attack.kind === "blast") {
      for (const mark of attack.marks) {
        this.writeRing(mark.x, mark.y, mark.radius, accent, 2);
        this.writeRing(mark.x, mark.y, mark.radius * (1 - progress * 0.78), accent, 2);
        this.addLine(mark.x - 8, mark.y, mark.x + 8, mark.y, accent, 2);
        this.addLine(mark.x, mark.y - 8, mark.x, mark.y + 8, accent, 2);
      }
    } else if (attack.kind === "wall") {
      const gapHalf = attack.gapHalf || 48;
      this.addLine(0, 48, this.width, 48, accent, 2);
      this.addLine(attack.gapX - gapHalf, 4, attack.gapX - gapHalf, 90, "#4ade80", 2);
      this.addLine(attack.gapX + gapHalf, 4, attack.gapX + gapHalf, 90, "#4ade80", 2);
      this.addLine(attack.gapX - gapHalf, 90, attack.gapX + gapHalf, 90, "#4ade80", 2);
    } else {
      this.writeRing(boss.x, boss.y, 56 - progress * 18, accent, 2);
      if (["fan", "salvo", "twin", "cross"].includes(attack.kind)) {
        this.addLine(boss.x, boss.y, attack.targetX, attack.targetY, accent, 2);
      }
      if (attack.kind === "ring" || attack.kind === "spiral") this.writeRing(boss.x, boss.y, 36 + progress * 40, accent, 2);
    }
  }

  private updateCamera(): void {
    let centerX = 0;
    let centerY = 0;
    let zoom = 1;
    const death = this.game.bossDeath;
    if (death && !this.game.war) {
      const panT = Math.min(1, death.timer / Math.min(1.4, death.collapseStart));
      const pan = panT * panT * (3 - 2 * panT);
      const zoomT = Math.min(1, death.timer / death.collapseStart);
      const eased = zoomT * zoomT * (3 - 2 * zoomT);
      zoom = 1 + eased * (death.archetype.id === "mothership" ? 0.20 : 0.16);
      centerX = (death.x - this.width / 2) * pan;
      centerY = (death.y - this.height * 0.43) * pan;
    }
    const shake = Math.min(10, this.game.shake || 0);
    const shakeX = Math.sin(this.game.elapsed * 91) * shake * 0.4;
    const shakeY = Math.cos(this.game.elapsed * 77) * shake * 0.32;
    this.camera.zoom = zoom;
    this.camera.position.set(centerX + shakeX, 800, centerY + shakeY);
    this.camera.lookAt(centerX + shakeX, 0, centerY + shakeY);
    this.camera.updateProjectionMatrix();
  }

  render = (): void => {
    const game = this.game;
    this.resize(game.width, game.height);
    this.frame++;
    for (const model of this.models) model.visible = false;
    this.playerBulletCount = 0;
    this.enemyBulletCount = 0;
    this.missileCount = 0;
    this.beamCount = 0;
    this.particleCount = 0;
    this.ringCount = 0;
    this.lineCount = 0;

    this.updateBackground();
    if (game.state !== "gameover") {
      this.syncHazards();
      this.syncEnemies();
      this.syncBosses();
      this.syncPowerups();
      this.syncProjectiles();
      this.syncEffects();
      this.syncPlayer();
    }
    this.updateCamera();

    this.finishInstances(this.playerBullets, this.playerBulletCount);
    this.finishInstances(this.enemyBullets, this.enemyBulletCount);
    this.finishInstances(this.missiles, this.missileCount);
    this.finishInstances(this.beams, this.beamCount);
    this.finishInstances(this.particles, this.particleCount);
    this.finishInstances(this.rings, this.ringCount);
    this.lineGeometry.setDrawRange(0, this.lineCount * 2);
    (this.lineGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
    game.paintHangarPreview();
  };

  private finishInstances(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = Math.min(count, mesh.instanceMatrix.count);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.associations; // WeakMap releases entities with the game session.
    for (const model of this.models) {
      const materials = new Set<THREE.Material>();
      model.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (mesh.material) {
          for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
        }
      });
      for (const material of materials) material.dispose();
    }
    for (const mesh of [this.playerBullets, this.enemyBullets, this.missiles, this.beams, this.particles, this.rings]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.backgroundPlane.geometry.dispose();
    this.backgroundPlane.material.dispose();
    this.backgroundTexture.dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    this.lineGeometry.dispose();
    (this.lineSegments.material as THREE.Material).dispose();
    disposeSharedGeometry();
    this.renderer.dispose();
    delete (window as any).__icarus3DStats;
  }
}
