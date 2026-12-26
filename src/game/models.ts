import * as THREE from "three";

export type Entity = Record<string, any>;
export type ModelGroup = THREE.Group & {
  userData: Record<string, any>;
};

const geometryCache = new Map<string, THREE.BufferGeometry>();
function geometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geometryCache.has(key)) geometryCache.set(key, create());
  return geometryCache.get(key)!;
}

function standard(color: string | number, metalness = 0.78, roughness = 0.3): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function luminous(color: string | number, intensity = 2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    metalness: 0.25,
    roughness: 0.25,
  });
}

function addMesh(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const item = new THREE.Mesh(geo, material);
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  item.rotation.set(rx, ry, rz);
  parent.add(item);
  return item;
}

function box(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rz = 0): THREE.Mesh {
  return addMesh(parent, geometry("box", () => new THREE.BoxGeometry(1, 1, 1)), mat, x, y, z, sx, sy, sz, 0, ry, rz);
}

function sphere(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx): THREE.Mesh {
  return addMesh(parent, geometry("sphere", () => new THREE.SphereGeometry(1, 20, 12)), mat, x, y, z, sx, sy, sz);
}

function cylinder(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, radius: number, length: number, rx = 0, ry = 0): THREE.Mesh {
  return addMesh(parent, geometry("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 12)), mat, x, y, z, radius, length, radius, rx, ry, 0);
}

function cone(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, radius: number, length: number, rx = 0, ry = 0): THREE.Mesh {
  return addMesh(parent, geometry("cone", () => new THREE.ConeGeometry(1, 1, 6)), mat, x, y, z, radius, length, radius, rx, ry, 0);
}

function torus(parent: THREE.Group, mat: THREE.Material, x: number, y: number, z: number, radius: number, tube = 0.5, rx = Math.PI / 2): THREE.Mesh {
  return addMesh(parent, geometry(`torus-${tube}`, () => new THREE.TorusGeometry(1, tube / 20, 6, 40)), mat, x, y, z, radius, radius, radius, rx);
}

function healthBar(group: ModelGroup, radius: number, color: string): void {
  const back = box(group, new THREE.MeshBasicMaterial({ color: 0x050817 }), 0, 3, -radius - 10, radius * 1.6, 1.5, 2.2);
  const fill = box(group, new THREE.MeshBasicMaterial({ color }), 0, 4, -radius - 10, radius * 1.55, 1.2, 1.2);
  back.renderOrder = 8;
  fill.renderOrder = 9;
  group.userData.hpFill = fill;
  group.userData.hpWidth = radius * 1.55;
}

export function createPlayerModel(player: Entity, look: Entity): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const hull = standard(look.hull || player.computed.hullColor || "#f59e0b", 0.9, 0.22);
  const wing = standard(look.wing || player.computed.wingColor || "#fbbf24", 0.82, 0.28);
  const trim = standard(look.trim || "#fff0c2", 0.95, 0.18);
  const dark = standard("#11172a", 0.72, 0.32);
  const core = luminous(player.computed.coreColor || "#fbbf24", 2.6);
  const flame = luminous(player.overpowerTimer > 0 ? "#fff2a8" : look.flame || player.computed.thrusterColor || "#f97316", 3.2);
  const cockpit = luminous(look.cockpit || "#7dd3fc", 1.25);

  const hullId = player.modules.hull;
  const heavy = hullId === "aegis_bulwark" || hullId === "basilica";
  const dart = hullId === "zephyr_dart";
  const gunship = hullId === "valkyrie_gunship";
  const length = dart ? 30 : hullId === "basilica" ? 29 : 26;
  const width = heavy ? 8.5 : gunship ? 8 : dart ? 4.5 : 6.4;

  cone(group, hull, 0, 4, -length * 0.32, width * 0.72, length * 0.72, -Math.PI / 2);
  cylinder(group, hull, 0, 3.5, 3, width * 0.72, length * 0.62, Math.PI / 2);
  cone(group, dark, 0, 4.2, -length * 0.42, width * 0.38, length * 0.62, -Math.PI / 2);
  box(group, trim, 0, 7.2, 2, 1.1, 1.1, length * 0.74);
  sphere(group, cockpit, 0, 7.6, -5, dart ? 2.2 : 2.8, 1.7, dart ? 6.4 : 5.2);
  sphere(group, core, 0, 7.4, 6, 2.5, 1.4, 2.5);

  if (gunship || hullId === "basilica") {
    for (const side of [-1, 1]) {
      cylinder(group, hull, side * 6.4, 3, 1.5, 2.1, 18, Math.PI / 2);
      cone(group, trim, side * 6.4, 3, -9, 2.1, 7, -Math.PI / 2);
    }
  }

  const wingCounts: Record<string, number> = {
    solar_feathers: 4,
    swept_blades: 3,
    broad_gliders: 5,
    hardpoint_pylons: 3,
    solar_sails: 5,
    sixfold: 6,
  };
  const wingId = player.modules.wings;
  const count = wingCounts[wingId] || 4;
  const wingGroups: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const wingRoot = new THREE.Group();
    group.add(wingRoot);
    wingGroups.push(wingRoot);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1);
      const span = (wingId === "broad_gliders" ? 30 : wingId === "sixfold" ? 28 : 24) * (1 - t * 0.26);
      const rootX = side * (4.5 + i * 2.5);
      const z = -1 + i * 4.2;
      const feather = box(wingRoot, wing, rootX + side * span * 0.36, 2 + i * 0.16, z + 4, span * 0.78, 1.15, 4.1, side * (0.64 + t * 0.23));
      feather.rotation.z = side * -0.035 * i;
      box(wingRoot, trim, rootX + side * span * 0.38, 2.8 + i * 0.16, z + 3.7, span * 0.65, 0.35, 0.65, side * (0.64 + t * 0.23));
    }
    const podX = side * (wingId === "hardpoint_pylons" ? 16 : 11);
    cylinder(wingRoot, dark, podX, 3, 2, 1.8, 17, Math.PI / 2);
    cone(wingRoot, core, podX, 3, -8.5, 1.4, 5, -Math.PI / 2);
  }

  const driveCounts = [1, 2, 3, 2, 3];
  const driveIndex = player.computed.driveIndex || 0;
  const engines = driveCounts[driveIndex] || 1;
  const flames: THREE.Mesh[] = [];
  for (let i = 0; i < engines; i++) {
    const x = (i - (engines - 1) / 2) * 5;
    cylinder(group, dark, x, 3, 12, 1.7, 5, Math.PI / 2);
    const plume = cone(group, flame, x, 3, 19, 1.65, 12, Math.PI / 2);
    flames.push(plume);
  }

  const coreRing = new THREE.Group();
  coreRing.position.set(0, 4.5, -8);
  group.add(coreRing);
  torus(coreRing, trim, 0, 0, 0, 10, 0.55);
  const points = 5 + (player.computed.coreIndex || 0);
  for (let i = 0; i < points; i++) {
    const angle = i * Math.PI * 2 / points;
    const spike = box(coreRing, core, Math.sin(angle) * 11.5, 0, Math.cos(angle) * 11.5, 1.1, 1, 4, angle);
    spike.rotation.y = angle;
  }

  const shieldMaterial = new THREE.MeshBasicMaterial({
    color: player.computed.shieldColor || "#22d3ee",
    transparent: true,
    opacity: 0.07,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shield = addMesh(group, geometry("shield-ico", () => new THREE.IcosahedronGeometry(1, 1)), shieldMaterial, 0, 4, 0, 30, 12, 34);
  shield.renderOrder = 4;
  const wardRing = torus(group, new THREE.MeshBasicMaterial({
    color: player.computed.shieldColor || "#22d3ee",
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }), 0, 2, 0, 30, 0.42);

  group.userData = {
    kind: "player",
    materials: [hull, wing, trim, dark, core, flame, cockpit],
    hullMaterials: [hull, wing],
    wingGroups,
    flames,
    coreRing,
    shield,
    shieldMaterial,
    wardRing,
  };
  return group;
}

export function createEnemyModel(enemy: Entity): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const color = enemy.chillTimer > 0 ? "#67e8f9" : enemy.color || "#38bdf8";
  const hull = standard(color, 0.78, 0.3);
  const dark = standard("#111325", 0.85, 0.34);
  const glow = luminous(color, 2.1);
  const trim = standard("#d6bb82", 0.9, 0.24);
  const r = enemy.radius || 13;
  const type = enemy.diver ? "darkDiver" : enemy.type || "drone";

  if (type === "oracle" || type === "warden") {
    sphere(group, hull, 0, 4, 0, r * 0.58, r * 0.35, r * 0.58);
    const ring = torus(group, trim, 0, 4, 0, r * 0.92, 0.65);
    const ring2 = torus(group, glow, 0, 4, 0, r * 0.65, 0.45);
    ring2.rotation.x = Math.PI / 2.7;
    group.userData.rotors = [ring, ring2];
    for (let i = 0; i < (type === "warden" ? 8 : 5); i++) {
      const a = i * Math.PI * 2 / (type === "warden" ? 8 : 5);
      box(group, hull, Math.sin(a) * r * 0.82, 4, Math.cos(a) * r * 0.82, 2.2, 2, 5, a);
    }
  } else {
    cone(group, hull, 0, 4, r * 0.35, r * 0.48, r * 1.55, Math.PI / 2);
    sphere(group, dark, 0, 5.5, 0, r * 0.35, r * 0.24, r * 0.55);
    sphere(group, glow, 0, 7, r * 0.15, r * 0.18, r * 0.12, r * 0.25);
    const wingScale = type === "raider" || type === "heavy" ? 1.2 : type === "lancer" ? 0.65 : 0.9;
    for (const side of [-1, 1]) {
      box(group, hull, side * r * 0.63, 3, 0, r * wingScale, 2.2, r * 0.42, side * 0.45);
      cone(group, trim, side * r * 0.85, 3, r * 0.34, 1.5, r * 0.62, Math.PI / 2);
      cone(group, glow, side * r * 0.28, 3, -r * 0.85, 1.4, r * 0.7, -Math.PI / 2);
    }
    if (type === "heavy") {
      box(group, dark, 0, 7, 0, r * 1.35, 2.6, r * 0.65);
      for (const side of [-1, 1]) cylinder(group, trim, side * r * 0.54, 7, r * 0.44, 1.4, r * 0.9, Math.PI / 2);
    }
    if (type === "lancer") cone(group, glow, 0, 4, r * 1.3, 1.6, r * 1.5, Math.PI / 2);
    if (type === "reaper") {
      const blade = torus(group, trim, 0, 3, 0, r * 0.92, 0.65);
      blade.geometry = geometry("arc", () => new THREE.TorusGeometry(1, 0.055, 6, 32, Math.PI * 1.3));
      blade.rotation.z = -Math.PI * 0.65;
    }
    if (type === "weaver") {
      const rotor = torus(group, glow, 0, 5, 0, r * 0.8, 0.4);
      group.userData.rotors = [rotor];
    }
    if (type === "darkDiver") {
      group.rotation.y = Math.PI;
      for (const side of [-1, 1]) cone(group, glow, side * r * 0.75, 3, 0, 2.4, r * 1.2, Math.PI / 2, side * 0.35);
    }
  }
  healthBar(group, r, color);
  group.userData.kind = "enemy";
  group.userData.materials = [hull, dark, glow, trim];
  group.userData.hullMaterials = [hull];
  group.userData.baseColor = color;
  return group;
}

export function createBossModel(boss: Entity): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const id = boss.archetype.id;
  const color = boss.archetype.color;
  const accent = boss.archetype.accent;
  const hull = standard(color, 0.88, 0.26);
  const accentMat = luminous(accent, 1.7);
  const dark = standard("#0d1020", 0.88, 0.34);
  const trim = standard("#d7b875", 0.94, 0.2);
  const r = boss.radius || 43;

  sphere(group, dark, 0, 7, 0, r * 0.68, r * 0.23, r * 0.74);
  cylinder(group, hull, 0, 8, 0, r * 0.52, r * 0.9, Math.PI / 2);
  cone(group, hull, 0, 8, r * 0.68, r * 0.44, r * 0.8, Math.PI / 2);
  sphere(group, accentMat, 0, 13, 0, r * 0.18, r * 0.10, r * 0.22);
  torus(group, trim, 0, 9, 0, r * 0.55, 0.65);

  const wingPairs = id === "seraph" ? 6 : id === "mothership" ? 6 : id === "cathedral" ? 4 : 3;
  for (const side of [-1, 1]) {
    for (let i = 0; i < wingPairs; i++) {
      const spread = r * (0.72 + i * 0.12);
      box(group, i % 2 ? dark : hull, side * spread, 6 + i * 0.3, (i - wingPairs / 2) * r * 0.22, r * 0.85, 3.2, r * 0.20, side * (0.38 + i * 0.08));
      box(group, trim, side * spread, 8 + i * 0.3, (i - wingPairs / 2) * r * 0.22, r * 0.65, 0.65, 1.0, side * (0.38 + i * 0.08));
    }
  }

  if (id === "aurelius" || id === "helios") {
    const solar = torus(group, accentMat, 0, 7, -r * 0.12, r * 0.9, 0.7);
    group.userData.rotors = [solar];
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      box(group, accentMat, Math.sin(a) * r * 0.92, 7, Math.cos(a) * r * 0.92, 2.2, 2.2, 8, a);
    }
  }
  if (id === "daedalus") {
    for (let i = 0; i < 3; i++) {
      const ring = torus(group, i === 1 ? accentMat : trim, 0, 8 + i * 2, 0, r * (0.68 + i * 0.16), 0.55);
      ring.rotation.x = Math.PI / 2 + (i - 1) * 0.24;
      (group.userData.rotors ||= []).push(ring);
    }
    for (const side of [-1, 1]) box(group, accentMat, side * r * 0.44, 13, 0, 3, 3, r * 0.8);
  }
  if (id === "talos") {
    box(group, dark, 0, 10, 0, r * 1.25, 6, r * 0.55);
    for (const side of [-1, 1]) {
      cylinder(group, trim, side * r * 0.43, 13, r * 0.35, 3, r * 0.75, Math.PI / 2);
      cone(group, hull, side * r * 0.8, 9, -r * 0.45, 5, r * 0.7, -Math.PI / 2);
    }
  }
  if (id === "chimera") {
    for (const side of [-1, 0, 1]) {
      cone(group, side === 0 ? accentMat : hull, side * r * 0.43, 9, r * 0.62, r * 0.19, r * 0.9, Math.PI / 2);
    }
  }
  if (id === "maw" || id === "mothership") {
    sphere(group, new THREE.MeshBasicMaterial({ color: 0x010107 }), 0, 15, 0, r * 0.29, r * 0.16, r * 0.29);
    for (const side of [-1, 1]) {
      for (let i = 0; i < (id === "mothership" ? 6 : 4); i++) {
        cone(group, trim, side * r * (0.32 + i * 0.12), 10, r * (0.3 + i * 0.10), 3.2, r * 0.44, Math.PI / 2, side * 0.42);
      }
    }
  }
  if (id === "cathedral" || id === "seraph") {
    for (let i = -2; i <= 2; i++) {
      const height = r * (0.65 - Math.abs(i) * 0.08);
      cylinder(group, trim, i * r * 0.19, 10 + height * 0.25, -r * 0.15, 2.5, height * 0.5);
      cone(group, accentMat, i * r * 0.19, 12 + height * 0.52, -r * 0.15, 3.2, height * 0.35);
    }
  }

  const phaseRings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = torus(group, new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 4 - i, 0, r * (1.12 + i * 0.12), 0.4);
    ring.visible = false;
    phaseRings.push(ring);
  }
  const ward = sphere(group, new THREE.MeshBasicMaterial({ color: 0xc084fc, wireframe: true, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 7, 0, r * 1.16, r * 0.42, r * 1.16);
  ward.visible = false;

  group.userData = {
    kind: "boss",
    materials: [hull, accentMat, dark, trim],
    hullMaterials: [hull],
    core: accentMat,
    phaseRings,
    ward,
  };
  return group;
}

export function createHardpointModel(hardpoint: Entity): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const color = hardpoint.parent?.archetype?.accent || "#67e8f9";
  const hull = standard("#272a3c", 0.9, 0.25);
  const trim = standard("#d6b574", 0.92, 0.22);
  const glow = luminous(color, 2.2);
  const r = hardpoint.radius || 12;
  cylinder(group, hull, 0, 4, 0, r, 5);
  torus(group, trim, 0, 6, 0, r * 0.88, 0.65);
  sphere(group, glow, 0, 7, 0, r * 0.36, r * 0.22, r * 0.36);
  for (const side of [-1, 1]) {
    box(group, hull, side * r * 0.62, 5, 1, r * 0.55, 3, r * 1.25, side * 0.18);
    cylinder(group, trim, side * r * 0.4, 6, r * 0.72, 1.25, r * 1.1, Math.PI / 2);
  }
  healthBar(group, r, color);
  group.userData = { kind: "hardpoint", materials: [hull, trim, glow], glow };
  return group;
}

export function createOrbModel(color: string): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const metal = standard("#d8b96d", 0.9, 0.2);
  const glow = luminous(color, 2.8);
  addMesh(group, geometry("orb-ico", () => new THREE.IcosahedronGeometry(1, 1)), glow, 0, 5, 0, 4.6, 4.6, 4.6);
  const ring = torus(group, metal, 0, 5, 0, 7, 0.55);
  ring.rotation.x = Math.PI / 2.6;
  sphere(group, new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 7, 0, 1.3);
  group.userData = { kind: "orb", materials: [metal, glow], rotor: ring };
  return group;
}

const labelTextures = new Map<string, THREE.CanvasTexture>();
export function labelTexture(text: string, color: string): THREE.CanvasTexture {
  const key = `${text}|${color}`;
  const cached = labelTextures.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 96);
  ctx.font = "800 30px Orbitron, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 48, 240);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  labelTextures.set(key, texture);
  return texture;
}

export function createPowerupModel(powerup: Entity): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const color = powerup.color || "#fbbf24";
  const glow = luminous(color, 2.4);
  const dark = standard("#10162a", 0.8, 0.26);
  addMesh(group, geometry("powerup", () => new THREE.DodecahedronGeometry(1, 0)), dark, 0, 7, 0, 12, 7, 12);
  const ring = torus(group, glow, 0, 7, 0, 16, 0.7);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(powerup.label || "PTS", color), transparent: true, depthTest: false }));
  sprite.position.set(0, 16, 0);
  sprite.scale.set(23, 8.6, 1);
  sprite.renderOrder = 12;
  group.add(sprite);
  group.userData = { kind: "powerup", materials: [glow, dark], ring, sprite };
  return group;
}

export function createTextModel(text: string, color: string): ModelGroup {
  const group = new THREE.Group() as ModelGroup;
  const material = new THREE.SpriteMaterial({ map: labelTexture(text, color), transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(42, 15.75, 1);
  sprite.renderOrder = 15;
  group.add(sprite);
  group.userData = { kind: "text", sprite, material };
  return group;
}

export function updateHealthBar(group: ModelGroup, entity: Entity): void {
  const fill = group.userData.hpFill as THREE.Mesh | undefined;
  if (!fill) return;
  const ratio = Math.max(0, Math.min(1, entity.hp / entity.maxHp));
  const visible = ratio < 0.999 && !entity.dead;
  fill.visible = visible;
  const width = group.userData.hpWidth || 20;
  fill.scale.x = width * ratio;
  fill.position.x = -width * (1 - ratio) * 0.5;
}

export function disposeSharedGeometry(): void {
  for (const item of geometryCache.values()) item.dispose();
  geometryCache.clear();
  for (const texture of labelTextures.values()) texture.dispose();
  labelTextures.clear();
}
