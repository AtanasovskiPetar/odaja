// Outdoor surfaces drawn on a canvas: grass, a field, gravel, soil, paving
// slabs and deck boards, each a colour map and a normal map from the same
// height field. They repeat every few metres (surfaces outdoors have UVs in
// metres) and vary at several scales, so a lawn reads as grass from close up
// and as a lawn with lighter and darker patches from far away.
import * as THREE from "three";
import { noise } from "./proceduralMaps";

export type GroundKind = "grass" | "field" | "gravel" | "soil" | "paving" | "deck";

// How many metres one copy of each texture covers, and its size in pixels.
const SPAN: Record<GroundKind, number> = { grass: 6, field: 16, gravel: 2, soil: 3, paving: 2.4, deck: 2.4 };
const SIZE: Record<GroundKind, number> = { grass: 1024, field: 1024, gravel: 512, soil: 512, paving: 512, deck: 512 };
// How strongly the surface's relief shows.
const RELIEF: Record<GroundKind, number> = { grass: 0.9, field: 0.08, gravel: 1, soil: 0.7, paving: 0.8, deck: 0.7 };

const fbm = (u: number, v: number, cells: number, seed: number, octaves = 3) => {
  let sum = 0;
  let weight = 0;
  for (let i = 0, k = 1; i < octaves; i++, k *= 2) {
    sum += noise(u, v, cells * k, cells * k, seed + i * 7) / k;
    weight += 1 / k;
  }
  return sum / weight;
};

// Deterministic 0..1 for a tile or board, so the pattern doesn't change between loads.
const hash = (a: number, b: number) => {
  const r = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return r - Math.floor(r);
};

interface Sample {
  // Colour multipliers on the base colour (lightness, then a shift towards
  // yellow (+) or blue-green (-)) and the height for the normal map.
  light: number;
  warm: number;
  height: number;
}

function sample(kind: GroundKind, u: number, v: number): Sample {
  switch (kind) {
    case "grass": {
      const patches = fbm(u, v, 3, 1);
      const tufts = fbm(u, v, 18, 5, 2);
      const blades = noise(u, v, 384, 384, 9) * 0.6 + noise(u, v, 192, 192, 13) * 0.4;
      return {
        light: 0.78 + 0.32 * patches + 0.16 * (tufts - 0.5) + 0.22 * (blades - 0.5),
        warm: (patches - 0.5) * 0.55 + (tufts - 0.5) * 0.3,
        height: blades * 0.7 + tufts * 0.3,
      };
    }
    case "field": {
      // Seen from far away: calm, the larger patches come from the shader.
      const tufts = fbm(u, v, 12, 5, 2);
      const blades = noise(u, v, 256, 256, 9);
      return {
        light: 0.9 + 0.12 * (tufts - 0.5) + 0.1 * (blades - 0.5),
        warm: (tufts - 0.5) * 0.25,
        height: blades * 0.5 + tufts * 0.5,
      };
    }
    case "gravel": {
      const stones = noise(u, v, 96, 96, 3) * 0.55 + noise(u, v, 192, 192, 4) * 0.45;
      const tone = fbm(u, v, 6, 8);
      return { light: 0.72 + 0.5 * (stones - 0.5) * 1.6 + 0.2 * tone, warm: (noise(u, v, 96, 96, 21) - 0.5) * 0.4, height: stones };
    }
    case "soil": {
      const clumps = fbm(u, v, 24, 2);
      const grain = noise(u, v, 256, 256, 6);
      return { light: 0.75 + 0.35 * clumps + 0.15 * (grain - 0.5), warm: (clumps - 0.5) * 0.2, height: clumps * 0.7 + grain * 0.3 };
    }
    case "paving": {
      // Slabs 60 × 40 cm in rows staggered by half a slab, 8 mm joints.
      const x = u * 240;
      const y = v * 240;
      const row = Math.floor(y / 40);
      const shift = row % 2 ? 30 : 0;
      const col = Math.floor((x + shift) / 60);
      const dx = Math.min((x + shift) % 60, 60 - ((x + shift) % 60));
      const dy = Math.min(y % 40, 40 - (y % 40));
      const edge = Math.min(dx, dy);
      const joint = edge < 0.4;
      const bevel = Math.min(1, edge / 1.5);
      const tone = hash(col, row);
      const grain = noise(u, v, 128, 128, 2);
      return {
        light: joint ? 0.55 : 0.88 + 0.14 * (tone - 0.5) + 0.12 * (grain - 0.5) + 0.06 * fbm(u, v, 4, 3),
        warm: (tone - 0.5) * 0.25,
        height: joint ? 0 : bevel * (0.85 + 0.15 * grain),
      };
    }
    case "deck": {
      // Boards 15.4 cm wide with 6 mm gaps, ends staggered.
      const x = u * 240;
      const y = v * 240;
      const board = Math.floor(x / 16);
      const along = (y + hash(board, 1) * 240) % 240;
      const length = 120 + Math.floor(hash(board, 2) * 2) * 120;
      const piece = Math.floor(along / length);
      const inGap = x % 16 > 15.4 || along % length < 0.5;
      const grain = noise(u * 0.25 + board * 0.37, v, 4, 160, 11);
      const tone = hash(board, piece + 3);
      return {
        light: inGap ? 0.35 : 0.85 + 0.18 * (tone - 0.5) + 0.2 * (grain - 0.5),
        warm: (tone - 0.5) * 0.2,
        height: inGap ? 0 : 0.8 + 0.2 * grain,
      };
    }
  }
}

interface GroundMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const cache = new Map<string, GroundMaps>();

function texture(size: number, pixels: Uint8ClampedArray, kind: GroundKind, color: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  image.data.set(pixels);
  ctx.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.repeat.set(1 / SPAN[kind], 1 / SPAN[kind]);
  return t;
}

const WARM = new THREE.Color("#d8c46a");
const COOL = new THREE.Color("#2f5a3a");

// The colour and normal maps for a surface of `kind` in `base` colour.
function groundMaps(kind: GroundKind, base: string): GroundMaps {
  const key = `${kind}:${base}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const size = SIZE[kind];
  const heights = new Float32Array(size * size);
  const colours = new Uint8ClampedArray(size * size * 4);
  const baseColor = new THREE.Color(base);
  const c = new THREE.Color();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = sample(kind, x / size, y / size);
      heights[y * size + x] = s.height;
      c.copy(baseColor);
      if (s.warm > 0) c.lerp(WARM, Math.min(0.6, s.warm));
      else c.lerp(COOL, Math.min(0.5, -s.warm));
      c.multiplyScalar(Math.max(0, s.light));
      // The canvas holds sRGB values.
      const srgb = c.clone().convertLinearToSRGB();
      colours.set([srgb.r * 255, srgb.g * 255, srgb.b * 255, 255], (y * size + x) * 4);
    }
  }
  const normals = new Uint8ClampedArray(size * size * 4);
  const h = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  const k = RELIEF[kind] * 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * k;
      const ny = (h(x, y - 1) - h(x, y + 1)) * k;
      const len = Math.hypot(nx, ny, 1);
      normals.set([127.5 * (nx / len + 1), 127.5 * (ny / len + 1), 127.5 * (1 / len + 1), 255], (y * size + x) * 4);
    }
  }
  const maps = { map: texture(size, colours, kind, true), normalMap: texture(size, normals, kind, false) };
  cache.set(key, maps);
  return maps;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

// A shared material for an outdoor surface (UVs in metres).
export function groundMaterial(kind: GroundKind, base: string): THREE.MeshStandardMaterial {
  const key = `${kind}:${base}`;
  let m = materials.get(key);
  if (!m) {
    const { map, normalMap } = groundMaps(kind, base);
    m = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      // Far fields are seen at a glancing angle, where relief turns into dunes.
      normalScale: kind === "field" ? new THREE.Vector2(0.25, 0.25) : new THREE.Vector2(0.8, 0.8),
      roughness: kind === "paving" ? 0.8 : kind === "deck" ? 0.75 : 0.95,
      dithering: true,
    });
    m.name = `ground-${kind}`;
    if (kind === "field") {
      // Fields and meadows tens of metres across, lighter, darker and
      // yellower, so the repeating texture doesn't show from far away.
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          #ifdef USE_MAP
            vec2 metres = vMapUv * ${SPAN.field.toFixed(1)};
            float macro = sin(metres.x * 0.071 + sin(metres.y * 0.043) * 2.0) * 0.5
              + sin(metres.y * 0.067 + metres.x * 0.021) * 0.35
              + sin((metres.x + metres.y) * 0.019 + 1.3) * 0.5;
            diffuseColor.rgb *= 0.92 + 0.1 * macro;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.04, 0.78), clamp(0.5 + 0.6 * sin(metres.x * 0.013 - metres.y * 0.017), 0.0, 1.0) * 0.45);
          #endif`,
        );
      };
      m.customProgramCacheKey = () => "ground-field-v1";
    }
    materials.set(key, m);
  }
  return m;
}
