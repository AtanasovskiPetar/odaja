// Roof tiles: the colour and a relief from the tile pattern. Each course's
// lower edge lies on the course below, so the relief steps down at every
// course and the tiles are slightly rounded across; in sunlight that draws a
// shadow line under every course, which is what makes a tiled roof read as
// one from a distance. Roof surfaces have UVs in metres, u along the eaves
// and v up the slope.
import * as THREE from "three";
import type { Material, Tile } from "../../model/schema";
import { patternUnit, tileTexture } from "../textures";

const PX_PER_CM = 4;

// Tiles for a roof with only a colour: clay tiles, 30 × 40 cm, overlapping,
// the joints in a darker shade of the roof's colour.
const clayTiles = (color: string): Tile => ({
  size: [30, 40],
  grout: 0.6,
  groutColor: `#${new THREE.Color(color).multiplyScalar(0.55).getHexString()}`,
  pattern: "brick",
  variation: 0.18,
});

const reliefCache = new Map<string, THREE.CanvasTexture>();

function relief(tile: Tile): THREE.CanvasTexture {
  const key = JSON.stringify(tile);
  const cached = reliefCache.get(key);
  if (cached) return cached;
  const unit = patternUnit(tile);
  const w = Math.max(8, Math.round(unit.width * PX_PER_CM));
  const h = Math.max(8, Math.round(unit.height * PX_PER_CM));
  // Height per pixel (canvas y runs down the slope, towards the eaves).
  const heights = new Float32Array(w * h);
  const gap = Math.max(1, tile.grout * PX_PER_CM);
  for (const t of unit.tiles) {
    for (const dx of [-unit.width, 0, unit.width]) {
      for (const dy of [-unit.height, 0, unit.height]) {
        const x0 = Math.round((t.x + dx) * PX_PER_CM);
        const y0 = Math.round((t.y + dy) * PX_PER_CM);
        const tw = t.w * PX_PER_CM;
        const th = t.h * PX_PER_CM;
        for (let y = Math.max(0, y0); y < Math.min(h, y0 + th); y++) {
          for (let x = Math.max(0, x0); x < Math.min(w, x0 + tw); x++) {
            const across = (x - x0) / tw;
            const down = (y - y0) / th;
            const edge = Math.min(x - x0, x0 + tw - 1 - x) < gap;
            // Thickest at its lower edge, rounded across.
            heights[y * w + x] = edge ? 0.05 : 0.25 + 0.6 * down + 0.25 * Math.sin(Math.PI * across);
          }
        }
      }
    }
  }
  const pixels = new Uint8ClampedArray(w * h * 4);
  const at = (x: number, y: number) => heights[((y + h) % h) * w + ((x + w) % w)];
  const k = 6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Canvas y runs down the slope, texture v up it (the texture is flipped).
      const nx = -(at(x + 1, y) - at(x - 1, y)) * k;
      const ny = (at(x, y + 1) - at(x, y - 1)) * k;
      const len = Math.hypot(nx, ny, 1);
      pixels.set([127.5 * (nx / len + 1), 127.5 * (ny / len + 1), 127.5 * (1 / len + 1), 255], (y * w + x) * 4);
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  image.data.set(pixels);
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.repeat.set(100 / unit.width, 100 / unit.height);
  reliefCache.set(key, texture);
  return texture;
}

// The material for a roof's top surface. A roof named by a material with
// tiles gets its tiles in relief; one with only a colour gets clay tiles in
// that colour; a flat roof stays plain.
export function roofSurfaceMaterial(base: THREE.MeshStandardMaterial, material: Material | undefined, color: string, flat: boolean): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.side = THREE.FrontSide;
  m.shadowSide = THREE.BackSide;
  if (flat && !material?.tile) return m;
  const tile = material?.tile ?? clayTiles(material?.color ?? color);
  const source: Material = material ?? { color, roughness: 0.75, metalness: 0, opacity: 1, tile };
  // The clone keeps a plaster detail map but not the code that scales it.
  m.roughnessMap = null;
  m.roughness = source.roughness;
  const map = tileTexture({ ...source, tile });
  if (map) {
    m.map = map;
    m.color.set("#ffffff");
  }
  if (!tile.image) {
    m.normalMap = relief(tile);
    m.normalScale = new THREE.Vector2(1, 1);
  }
  return m;
}
