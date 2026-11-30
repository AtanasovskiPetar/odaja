// Foliage: the crowns of trees, shrubs and hedges. A lumpy core in the
// shade, covered in small cards of drawn leaves (cut out by their alpha, so
// the outline is ragged and the shadows are dappled). The cards are lit as if
// they were the surface of the crown (their normals point out from its
// centre), so a crown shades as one round mass with leaves at its edge,
// darker underneath. Spheres named crown…, bush…, leaves…, foliage… or
// canopy… or plant… in a template are drawn this way; so are hedges.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Part } from "../model/schema";

export const isFoliage = (part: Part) => part.shape === "sphere" && /^(crown|bush|leaves|foliage|canopy|plant)/i.test(part.name ?? "");

// A small deterministic generator, so a tree looks the same every time.
function random(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const seedOf = (...values: number[]) => values.reduce((h, v) => Math.imul(h ^ Math.round(v * 10), 2654435761) >>> 0, 2166136261);

// Smooth bumps on a sphere: a few waves in random directions.
function lumps(rand: () => number, count = 7) {
  const waves = Array.from({ length: count }, () => {
    const d = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return { d, k: 2 + rand() * 3, phase: rand() * Math.PI * 2 };
  });
  return (dir: THREE.Vector3) => waves.reduce((s, w) => s + Math.sin(dir.dot(w.d) * w.k + w.phase), 0) / count;
}

let leafTexture: THREE.CanvasTexture | null = null;

// One card's worth of leaves, light grey (the material's colour tints it).
function leaves(): THREE.CanvasTexture {
  if (leafTexture) return leafTexture;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rand = random(7);
  for (let i = 0; i < 90; i++) {
    // Denser in the middle, so the card's edge is ragged rather than square.
    const r = Math.sqrt(rand()) * size * 0.42;
    const a = rand() * Math.PI * 2;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const len = 18 + rand() * 20;
    const shade = Math.round(150 + rand() * 105);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, len / 2, len / 5 + rand() * 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // The midrib, a little darker.
    ctx.strokeStyle = `rgba(0,0,0,0.18)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.lineTo(len / 2, 0);
    ctx.stroke();
    ctx.restore();
  }
  leafTexture = new THREE.CanvasTexture(canvas);
  leafTexture.colorSpace = THREE.SRGBColorSpace;
  leafTexture.anisotropy = 4;
  return leafTexture;
}

const leafMaterials = new Map<string, THREE.MeshStandardMaterial>();
const coreMaterials = new Map<string, THREE.MeshStandardMaterial>();

export function leafMaterial(color: string): THREE.MeshStandardMaterial {
  let m = leafMaterials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      map: leaves(),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.8,
    });
    m.name = "foliage-leaves";
    leafMaterials.set(color, m);
  }
  return m;
}

export function coreMaterial(color: string): THREE.MeshStandardMaterial {
  let m = coreMaterials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), vertexColors: true, roughness: 1 });
    m.name = "foliage-core";
    coreMaterials.set(color, m);
  }
  return m;
}

export interface FoliageGeometry {
  core: THREE.BufferGeometry;
  cards: THREE.BufferGeometry;
}

// Cards around a surface. `place` gives, for a random draw, a point on the
// surface, its outward direction and how much light reaches it (0–1).
function cardGeometry(
  count: number,
  size: number,
  rand: () => number,
  place: () => { at: THREE.Vector3; out: THREE.Vector3; light: number },
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const { at, out, light } = place();
    // Facing out, tipped at random, turned at random.
    n.set(out.x + (rand() - 0.5) * 1.2, out.y + (rand() - 0.5) * 1.2, out.z + (rand() - 0.5) * 1.2).normalize();
    t.crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up, n).normalize();
    b.crossVectors(n, t);
    const turn = rand() * Math.PI * 2;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const tt = t.clone().multiplyScalar(c).addScaledVector(b, s);
    const bb = b.clone().multiplyScalar(c).addScaledVector(t, -s);
    const half = (size * (0.7 + rand() * 0.6)) / 2;
    // Lit as the crown's surface, a little towards the sky.
    const shade = out.clone().addScaledVector(up, 0.35).normalize();
    const tone = (0.78 + rand() * 0.35) * (0.45 + 0.55 * light);
    const base = positions.length / 3;
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(at.x + (tt.x * du + bb.x * dv) * half, at.y + (tt.y * du + bb.y * dv) * half, at.z + (tt.z * du + bb.z * dv) * half);
      normals.push(shade.x, shade.y, shade.z);
      colors.push(tone, tone * (0.97 + rand() * 0.06), tone);
      uvs.push((du + 1) / 2, (dv + 1) / 2);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

function withColor(g: THREE.BufferGeometry, light: (p: THREE.Vector3, n: THREE.Vector3) => number): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    colors.fill(light(p, n), i * 3, i * 3 + 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

// A round crown of `radius` metres, its bottom at y = 0.
export function crownGeometry(radius: number, seed: number): FoliageGeometry {
  const rand = random(seed);
  const bump = lumps(rand);
  const dir = new THREE.Vector3();
  const surface = (d: THREE.Vector3) => radius * (1 + 0.16 * bump(d));

  let core: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 4);
  core.deleteAttribute("uv");
  core.deleteAttribute("normal");
  core = mergeVertices(core);
  const pos = core.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    const r = surface(dir) * 0.86;
    pos.setXYZ(i, dir.x * r, dir.y * r + radius, dir.z * r);
  }
  core.computeVertexNormals();
  withColor(core, (p) => 0.55 + 0.45 * THREE.MathUtils.clamp((p.y - radius * 0.2) / (radius * 1.6), 0, 1));

  const count = Math.round(THREE.MathUtils.clamp(4 * Math.PI * radius * radius * 16, 30, 520));
  const size = THREE.MathUtils.clamp(radius * 0.55, 0.18, 0.7);
  const cards = cardGeometry(count, size, rand, () => {
    // Even over the sphere, a few sunk into the crown for depth.
    const y = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    const out = new THREE.Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
    const depth = 0.84 + rand() * 0.2;
    const at = out.clone().multiplyScalar(surface(out) * depth);
    at.y += radius;
    return { at, out, light: 0.5 + 0.5 * (y * 0.5 + 0.5) };
  });
  return { core, cards };
}

// A clipped hedge `length` × `height` × `thickness` metres along x, its
// bottom at y = 0, centred on x and z.
export function hedgeGeometry(length: number, height: number, thickness: number, seed: number): FoliageGeometry {
  const rand = random(seed);
  const segments = (n: number) => Math.max(2, Math.round(n / 0.15));
  let core: THREE.BufferGeometry = new THREE.BoxGeometry(length, height, thickness, segments(length), segments(height), segments(thickness));
  core.deleteAttribute("uv");
  core.deleteAttribute("normal");
  core = mergeVertices(core);
  const pos = core.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    // Rounded top edges and a soft, uneven surface.
    const wobble = 0.03 * Math.sin(p.x * 7.1 + p.y * 3.3) + 0.025 * Math.sin(p.x * 2.3 - p.z * 9 + p.y * 5.7);
    const top = Math.max(0, p.y - (height / 2 - thickness * 0.35)) / (thickness * 0.35);
    const shrink = 1 - 0.25 * top * top;
    pos.setXYZ(i, p.x, p.y + height / 2 + wobble * 0.5, p.z * shrink + Math.sign(p.z) * wobble);
  }
  core.computeVertexNormals();
  withColor(core, (q) => 0.5 + 0.5 * THREE.MathUtils.clamp(q.y / height, 0, 1));

  const faces = [
    { area: length * height, out: new THREE.Vector3(0, 0, 1) },
    { area: length * height, out: new THREE.Vector3(0, 0, -1) },
    { area: length * thickness, out: new THREE.Vector3(0, 1, 0) },
    { area: thickness * height, out: new THREE.Vector3(1, 0, 0) },
    { area: thickness * height, out: new THREE.Vector3(-1, 0, 0) },
  ];
  const total = faces.reduce((s, f) => s + f.area, 0);
  const count = Math.round(THREE.MathUtils.clamp(total * 22, 40, 2400));
  const cards = cardGeometry(count, 0.32, rand, () => {
    let pick = rand() * total;
    const face = faces.find((f) => (pick -= f.area) <= 0) ?? faces[0];
    const o = face.out;
    const at = new THREE.Vector3(
      o.x ? (o.x * length) / 2 : (rand() - 0.5) * length,
      o.y ? height : rand() * height,
      o.z ? (o.z * thickness) / 2 : (rand() - 0.5) * thickness,
    );
    at.addScaledVector(o, (rand() - 0.6) * 0.08);
    return { at, out: o, light: o.y ? 1 : 0.45 + 0.55 * (at.y / height) };
  });
  return { core, cards };
}

// Several hedge stretches as one geometry each for the core and the cards.
export function mergeFoliage(parts: FoliageGeometry[]): FoliageGeometry | null {
  if (!parts.length) return null;
  const merged = { core: mergeGeometries(parts.map((p) => p.core)), cards: mergeGeometries(parts.map((p) => p.cards)) };
  parts.forEach((p) => [p.core, p.cards].forEach((g) => g.dispose()));
  return merged;
}
