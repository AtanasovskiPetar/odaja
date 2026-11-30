// Roofs in 3D: each face a slab of the roof's thickness following its slope,
// tiled on top (render/roofTiles.ts), with a painted fascia along its edges,
// a soffit under the overhang, gutters along the eaves and downpipes to the
// ground; and the gable ends under it in the walls' material. Drawn by
// ShellView on top of their level's walls.
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec } from "../model/geometry";
import { onRoofEdge, roofFaces, roofFootprint, roofGables, roofMaterial, roofOver, roofThickness } from "../model/roofs";
import { useOdaja } from "../store";
import { roofSurfaceMaterial } from "./render/roofTiles";
import { intersect } from "../model/polygonClip";
import type { Roof, Wall } from "../model/schema";
import { M } from "../model/units";
import { isColour, useMaterials } from "./materials";

type P3 = [number, number, number];

// Newell's normal of a polygon (not normalised).
function normal(poly: P3[]): P3 {
  const n: P3 = [0, 0, 0];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return n;
}

// A polygon turned so it faces `out`.
const facing = (poly: P3[], out: P3): P3[] => {
  const n = normal(poly);
  return n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? [...poly].reverse() : poly;
};

// Triangles from a list of quads and convex polygons, in world metres.
function build(polys: P3[][]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const poly of polys) {
    for (let i = 1; i + 1 < poly.length; i++) positions.push(...poly[0], ...poly[i], ...poly[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

// A face's top with UVs in metres: u along the eaves, v up the slope (its
// true length), so tiles run in courses parallel to the eaves.
function topGeometry(polys: { poly: P3[]; plan: Vec[]; height: (p: Vec) => number }[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const { poly, plan, height } of polys) {
    const o = plan[0];
    const gx = height([o[0] + 1, o[1]]) - height(o);
    const gy = height([o[0], o[1] + 1]) - height(o);
    const g = Math.hypot(gx, gy);
    // Up the slope on the plan, and along the eaves.
    const up: Vec = g > 1e-6 ? [gx / g, gy / g] : [0, -1];
    const along: Vec = [-up[1], up[0]];
    const stretch = Math.sqrt(1 + g * g);
    const uv = (p: Vec) => [M(p[0] * along[0] + p[1] * along[1]), M((p[0] * up[0] + p[1] * up[1]) * stretch)];
    for (let i = 1; i + 1 < poly.length; i++) {
      positions.push(...poly[0], ...poly[i], ...poly[i + 1]);
      uvs.push(...uv(plan[0]), ...uv(plan[i]), ...uv(plan[i + 1]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

// A pipe (cylinder) between two points, in metres.
function pipe(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const length = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(radius, radius, length, 12, 1);
  g.translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}

const GUTTER_RADIUS = 6;
const DOWNPIPE_RADIUS = 4.5;

// Gutters along the eaves (the low, level edges of sloping faces) and
// downpipes from their ends down the corners of the walls to `ground` (cm
// from the level's floor).
function drainage(roof: Roof, base: number, ground: number): THREE.BufferGeometry | null {
  if (roof.type === "flat") return null;
  const footprint = roofFootprint(roof);
  const v = (p: Vec, h: number) => new THREE.Vector3(M(p[0]), M(base + h), M(p[1]));
  const pieces: THREE.BufferGeometry[] = [];
  for (const face of roofFaces(roof)) {
    const heights = face.poly.map((p) => face.height(p));
    const low = Math.min(...heights);
    if (Math.max(...heights) - low < 1) continue;
    const c = face.poly.reduce<Vec>((s, p) => [s[0] + p[0] / face.poly.length, s[1] + p[1] / face.poly.length], [0, 0]);
    face.poly.forEach((p, i) => {
      const q = face.poly[(i + 1) % face.poly.length];
      if (Math.abs(face.height(p) - low) > 0.5 || Math.abs(face.height(q) - low) > 0.5) return;
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 50) return;
      const t: Vec = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      let n: Vec = [-t[1], t[0]];
      const mid: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if ((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
      // The gutter hangs just outside and below the eave.
      const out = (s: Vec, k: number): Vec => [s[0] + n[0] * k, s[1] + n[1] * k];
      const h = low - GUTTER_RADIUS + 2;
      pieces.push(pipe(v(out(p, GUTTER_RADIUS), h), v(out(q, GUTTER_RADIUS), h), M(GUTTER_RADIUS)));
      // A downpipe near each end (one on a short eave), against the wall.
      const ends = len > 800 ? [p, q] : [q];
      for (const end of ends) {
        const corner = footprint.reduce((best, f) => (Math.hypot(f[0] - end[0], f[1] - end[1]) < Math.hypot(best[0] - end[0], best[1] - end[1]) ? f : best), footprint[0]);
        const inward = end === p ? 1 : -1;
        const foot: Vec = [corner[0] + t[0] * inward * 25 + n[0] * (DOWNPIPE_RADIUS + 2), corner[1] + t[1] * inward * 25 + n[1] * (DOWNPIPE_RADIUS + 2)];
        // Where the downpipe meets the gutter's line, out under the eave.
        const reach = (foot[0] - end[0]) * n[0] + (foot[1] - end[1]) * n[1];
        const under: Vec = [foot[0] - n[0] * reach + n[0] * GUTTER_RADIUS, foot[1] - n[1] * reach + n[1] * GUTTER_RADIUS];
        const top = h - GUTTER_RADIUS - 15;
        // `ground` is from the level's floor, not from the walls' top.
        pieces.push(pipe(v(foot, ground - base), v(foot, top), M(DOWNPIPE_RADIUS)));
        pieces.push(pipe(v(foot, top), v(under, h), M(DOWNPIPE_RADIUS)));
      }
    });
  }
  if (!pieces.length) return null;
  const merged = mergeGeometries(pieces);
  pieces.forEach((g) => g.dispose());
  return merged;
}

function roofGeometry(roof: Roof, base: number) {
  const t = roofThickness(roof);
  const at = ([x, y]: Vec, h: number): P3 => [M(x), M(base + h), M(y)];
  // Every face turned outwards (up, down, or away from the face's middle),
  // so the roof can be drawn one-sided and doesn't shadow itself.
  const top: { poly: P3[]; plan: Vec[]; height: (p: Vec) => number }[] = [];
  const under: P3[][] = [];
  const edges: P3[][] = [];
  for (const face of roofFaces(roof)) {
    const upper = face.poly.map((p) => at(p, face.height(p) + t));
    const flip = normal(upper)[1] < 0;
    top.push({ poly: flip ? [...upper].reverse() : upper, plan: flip ? [...face.poly].reverse() : face.poly, height: face.height });
    under.push(facing(face.poly.map((p) => at(p, face.height(p))), [0, -1, 0]));
    const c = face.poly.reduce((s, p) => [s[0] + p[0] / face.poly.length, s[1] + p[1] / face.poly.length], [0, 0]);
    // The edges: fascias at the eaves and verges.
    face.poly.forEach((p, i) => {
      const q = face.poly[(i + 1) % face.poly.length];
      const out: P3 = [(p[0] + q[0]) / 2 - c[0], 0, (p[1] + q[1]) / 2 - c[1]];
      edges.push(facing([at(p, face.height(p)), at(q, face.height(q)), at(q, face.height(q) + t), at(p, face.height(p) + t)], out));
    });
  }
  return { top: topGeometry(top), under: build(under), edges: build(edges) };
}

// The wall a gable end stands on: the level's wall running along it, whose
// outer face the gable continues upwards.
function wallUnder(a: Vec, b: Vec, walls: Wall[]): Wall | undefined {
  const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let best: Wall | undefined;
  let bestDistance = Infinity;
  for (const w of walls) {
    const wx = w.to[0] - w.from[0];
    const wy = w.to[1] - w.from[1];
    const wl = Math.hypot(wx, wy) || 1;
    // Parallel to the gable…
    if (Math.abs(((b[0] - a[0]) * wy - (b[1] - a[1]) * wx) / (len * wl)) > 0.05) continue;
    // …and along it, within half its thickness and a little.
    const t = Math.max(0, Math.min(1, ((mid[0] - w.from[0]) * wx + (mid[1] - w.from[1]) * wy) / (wl * wl)));
    const d = Math.hypot(mid[0] - (w.from[0] + wx * t), mid[1] - (w.from[1] + wy * t));
    if (d <= w.thickness / 2 + 5 && d < bestDistance) {
      best = w;
      bestDistance = d;
    }
  }
  return best;
}

// The gable ends, grouped by the material of the wall each stands on, facing
// away from the roof's middle, with UVs in metres (u along the wall, v up) so
// boards and textures carry on from the wall below.
function gableGeometries(roof: Roof, base: number, walls: Wall[]): Map<string, THREE.BufferGeometry> {
  const footprint = roofFootprint(roof);
  const c = footprint.reduce<Vec>((s, p) => [s[0] + p[0] / footprint.length, s[1] + p[1] / footprint.length], [0, 0]);
  const groups = new Map<string, { positions: number[]; uvs: number[] }>();
  for (const { a, b, ha, hb } of roofGables(roof)) {
    const name = wallUnder(a, b, walls)?.material ?? "wall";
    const group = groups.get(name) ?? { positions: [], uvs: [] };
    groups.set(name, group);
    const out: Vec = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    // Seen from outside, a → b runs left to right when (b - a) × up points out.
    const [p, q, hp, hq] = dx * out[1] - dy * out[0] > 0 ? [a, b, ha, hb] : [b, a, hb, ha];
    const len = Math.hypot(dx, dy);
    const corners: [Vec, number, number][] = [
      [p, 0, 0],
      [q, 0, len],
      [q, hq, len],
      [p, hp, 0],
    ];
    const tri = [0, 1, 2, 0, 2, 3];
    for (const i of tri) {
      const [pt, h, u] = corners[i];
      group.positions.push(M(pt[0]), M(base + h), M(pt[1]));
      group.uvs.push(M(u), M(base + h));
    }
  }
  const result = new Map<string, THREE.BufferGeometry>();
  for (const [name, { positions, uvs }] of groups) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    result.set(name, g);
  }
  return result;
}

const LINING = new THREE.MeshStandardMaterial({ color: "#f6f4f0", roughness: 0.95 });

// The plastered underside of a roof with sloped ceilings, a hair under the
// roof, over the rooms (the footprint), facing down.
function liningGeometry(roof: Roof, base: number): THREE.BufferGeometry | null {
  const footprint = roofFootprint(roof);
  const polys = roofFaces(roof).flatMap((face) =>
    intersect(face.poly, footprint).map((poly) => facing(poly.map(([x, y]) => [M(x), M(base + face.height([x, y]) - 0.5), M(y)] as P3), [0, -1, 0])),
  );
  return polys.length ? build(polys) : null;
}

// Under a roof with sloped ceilings, inside walls rise from their top to the
// roof's underside: solid pieces of the wall's thickness.
function infillGeometry(roof: Roof, walls: Wall[], base: number): THREE.BufferGeometry | null {
  const polys: P3[][] = [];
  for (const w of walls) {
    if (w.height !== undefined && w.height < base - 1) continue; // low walls stay low
    if (onRoofEdge(roof, w.from, w.to, w.thickness)) continue;
    const len = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
    const [dx, dy] = [(w.to[0] - w.from[0]) / len, (w.to[1] - w.from[1]) / len];
    const half = w.thickness / 2;
    const at = (s: number, side: number, h: number): P3 => [M(w.from[0] + dx * s - dy * side), M(base + h), M(w.from[1] + dy * s + dx * side)];
    for (const { s0, s1, h0, h1 } of roofOver(roof, w.from, w.to)) {
      if (Math.max(h0, h1) < 0.5) continue;
      const mid = (s0 + s1) / 2;
      const c: P3 = at(mid, 0, 0);
      for (const side of [-half, half]) {
        polys.push(facing([at(s0, side, 0), at(s1, side, 0), at(s1, side, h1), at(s0, side, h0)], [at(mid, side * 2, 0)[0] - c[0], 0, at(mid, side * 2, 0)[2] - c[2]]));
      }
      polys.push(facing([at(s0, -half, h0), at(s1, -half, h1), at(s1, half, h1), at(s0, half, h0)], [0, 1, 0]));
      polys.push(facing([at(s0, -half, 0), at(s0, half, 0), at(s0, half, h0), at(s0, -half, h0)], [-dx, 0, -dy]));
      polys.push(facing([at(s1, -half, 0), at(s1, half, 0), at(s1, half, h1), at(s1, -half, h1)], [dx, 0, dy]));
    }
  }
  return polys.length ? build(polys) : null;
}

// Painted boards along the roof's edges, the soffit under the overhang, and
// zinc-grey gutters and downpipes.
const FASCIA = new THREE.MeshStandardMaterial({ color: "#eeeae3", roughness: 0.7 });
const SOFFIT = new THREE.MeshStandardMaterial({ color: "#e6e0d5", roughness: 0.9 });
const ZINC = new THREE.MeshStandardMaterial({ color: "#7d8083", roughness: 0.45, metalness: 0.55 });

// `base`: the top of the walls it stands on, cm above the level's floor.
// `walls`: the level's, for sloped ceilings. `ground`: where the garden is,
// cm from the level's floor (below it on upper levels), for the downpipes.
export function RoofView({ roof, base, walls, ground = 0 }: { roof: Roof; base: number; walls: Wall[]; ground?: number }) {
  const material = useMaterials();
  const materials = useOdaja((s) => s.project?.materials);
  const { top, under, edges } = useMemo(() => roofGeometry(roof, base), [roof, base]);
  const gables = useMemo(() => gableGeometries(roof, base, walls), [roof, base, walls]);
  const drains = useMemo(() => drainage(roof, base, ground), [roof, base, ground]);
  const sloped = roof.ceiling === "sloped";
  const infill = useMemo(() => (sloped ? infillGeometry(roof, walls, base) : null), [sloped, roof, walls, base]);
  const lining = useMemo(() => (sloped ? liningGeometry(roof, base) : null), [sloped, roof, base]);
  useEffect(() => () => [top, under, edges, drains, infill, lining, ...gables.values()].forEach((g) => g?.dispose()), [top, under, edges, gables, drains, infill, lining]);
  const name = roofMaterial(roof);
  const roofMat = useMemo(
    () => roofSurfaceMaterial(material(name), isColour(name) ? undefined : materials?.[name], name, roof.type === "flat"),
    [material, materials, name, roof.type],
  );
  const wallMat = useMemo(() => {
    const m = material("wall").clone();
    m.side = THREE.DoubleSide;
    return m;
  }, [material]);
  // A dark roof gets fascias in its own colour; a light or clay one keeps
  // painted white boards.
  const fascia = useMemo(() => {
    const color = material(name).color;
    return color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722 < 0.15 ? new THREE.MeshStandardMaterial({ color, roughness: 0.6 }) : null;
  }, [material, name]);
  useEffect(() => () => [roofMat, wallMat, fascia].forEach((m) => m?.dispose()), [roofMat, wallMat, fascia]);
  return (
    <group userData={{ kind: "roof", id: roof.id }}>
      <mesh geometry={top} castShadow receiveShadow material={roofMat} />
      <mesh geometry={under} castShadow receiveShadow material={SOFFIT} />
      <mesh geometry={edges} castShadow receiveShadow material={fascia ?? FASCIA} />
      {drains && <mesh geometry={drains} castShadow receiveShadow material={ZINC} />}
      {[...gables].map(([name, geometry]) => (
        <mesh key={name} geometry={geometry} castShadow receiveShadow material={material(name)} />
      ))}
      {infill && <mesh geometry={infill} castShadow receiveShadow material={wallMat} />}
      {lining && <mesh geometry={lining} receiveShadow material={LINING} />}
    </group>
  );
}
