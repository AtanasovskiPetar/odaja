// Built-in furniture templates. Each one builds an object's parts from a few
// size parameters, so "a 80 cm base cabinet" is just
// { "template": "base-cabinet", "params": { "width": 80 } } in a scene file.
// Conventions match hand-built objects: origin at the centre of the
// footprint, front facing north (-y), sizes in cm.
//
// Keep docs/project-format.md's template table in sync with this file.
import type { LightInput, PartInput } from "./schema";

export interface ParamSpec {
  key: string;
  label: string;
  default: number;
  min: number;
  max: number;
}

export interface Template {
  id: string;
  name: string;
  category: "Kitchen" | "Living" | "Bedroom" | "Bathroom" | "Lighting" | "Garden" | "Basic";
  params: ParamSpec[];
  // Height above the floor when placed (wall cabinets, mirrors…).
  elevation?: number;
  fromCeiling?(p: Record<string, number>): number;
  build(p: Record<string, number>): PartInput[];
  light?(p: Record<string, number>): LightInput;
}

const size = (key: string, label: string, def: number, min = 1, max = 1000): ParamSpec => ({ key, label, default: def, min, max });
const W = (def: number) => size("width", "Width", def);
const BARK = "#6b4f3a";
const LEAVES = "#5d8a3e";
const LEAVES_DARK = "#4a7433";
const NEEDLES = "#3d6638";
const NEEDLES_LIGHT = "#4a7542";
const LEAVES_LIGHT = "#6f9a48";
const D = (def: number) => size("depth", "Depth", def);
const H = (def: number) => size("height", "Height", def);
const SHADE = "#ece4d6";
const DIFFUSER = "#f6f3ec";
const FITTING = "#f2f0ec";
const DARK_METAL = "#2b2b2b";
const pendantShade = (diameter: number) => Math.round(diameter * 0.5);

// Door fronts across a cabinet face: one door up to 60 cm, then two or more.
function fronts(width: number, depth: number, bottom: number, height: number, material = "white"): PartInput[] {
  const count = Math.max(1, Math.round(width / 50));
  const w = width / count;
  return Array.from({ length: count }, (_, i) => ({
    name: `front-${i + 1}`,
    shape: "box" as const,
    size: [w - 0.4, 2, height] as [number, number, number],
    at: [-width / 2 + w * (i + 0.5), -depth / 2 - 1, bottom] as [number, number, number],
    material,
  }));
}

function legs(width: number, depth: number, height: number, inset: number, radius: number, material: string): PartInput[] {
  const x = width / 2 - inset;
  const y = depth / 2 - inset;
  return [
    [-x, -y],
    [x, -y],
    [-x, y],
    [x, y],
  ].map(([lx, ly]) => ({ shape: "cylinder" as const, radius, height, at: [lx, ly, 0] as [number, number, number], material }));
}

export const TEMPLATES: Template[] = [
  {
    id: "base-cabinet",
    name: "Base cabinet with worktop",
    category: "Kitchen",
    params: [W(60), D(60), H(90)],
    build: ({ width, depth, height }) => [
      { name: "plinth", shape: "box", size: [width, depth - 8, 10], at: [0, 4, 0], material: "black" },
      { name: "carcass", shape: "box", size: [width, depth - 4, height - 14], at: [0, 2, 10], material: "white" },
      ...fronts(width, depth - 4, 11, height - 16),
      { name: "worktop", shape: "box", size: [width, depth + 2, 4], at: [0, -1, height - 4], material: "oak" },
    ],
  },
  {
    id: "wall-cabinet",
    name: "Wall cabinet",
    category: "Kitchen",
    params: [W(60), D(35), H(70)],
    elevation: 145,
    build: ({ width, depth, height }) => [
      { name: "carcass", shape: "box", size: [width, depth - 2, height], at: [0, 1, 0], material: "white" },
      ...fronts(width, depth - 2, 0.5, height - 1),
    ],
  },
  {
    id: "tall-cabinet",
    name: "Tall cabinet",
    category: "Kitchen",
    params: [W(60), D(60), H(220)],
    build: ({ width, depth, height }) => [
      { name: "plinth", shape: "box", size: [width, depth - 8, 10], at: [0, 4, 0], material: "black" },
      { name: "carcass", shape: "box", size: [width, depth - 2, height - 10], at: [0, 1, 10], material: "white" },
      ...fronts(width, depth - 2, 11, height - 12),
    ],
  },
  {
    id: "fridge",
    name: "Fridge",
    category: "Kitchen",
    params: [W(60), D(65), H(200)],
    build: ({ width, depth, height }) => [
      { name: "body", shape: "box", size: [width, depth, height], material: "white", radius: 2 },
      { name: "handle", shape: "box", size: [2, 3, Math.min(60, height / 3)], at: [width / 2 - 6, -depth / 2 - 1.5, height / 2], material: "steel" },
    ],
  },
  {
    id: "table",
    name: "Table",
    category: "Living",
    params: [W(160), D(90), H(75)],
    build: ({ width, depth, height }) => [
      { name: "top", shape: "box", size: [width, depth, 4], at: [0, 0, height - 4], material: "oak", radius: 1 },
      ...legs(width, depth, height - 4, 8, 2.5, "black"),
    ],
  },
  {
    id: "chair",
    name: "Chair",
    category: "Living",
    params: [W(45), D(48), size("seat", "Seat height", 45, 20, 90)],
    build: ({ width, depth, seat }) => [
      { name: "seat", shape: "box", size: [width, depth, 4], at: [0, 0, seat - 2], material: "walnut", radius: 1 },
      { name: "back", shape: "box", size: [width, 3, 40], at: [0, depth / 2 - 1.5, seat + 2], material: "walnut", radius: 1 },
      ...legs(width, depth, seat - 2, 3, 1.5, "black"),
    ],
  },
  {
    id: "sofa",
    name: "Sofa",
    category: "Living",
    params: [W(220), D(95), H(85)],
    build: ({ width, depth, height }) => [
      { name: "base", shape: "box", size: [width, depth, 42], material: "fabric-blue", radius: 4 },
      { name: "back", shape: "box", size: [width, 22, height - 40], at: [0, depth / 2 - 11, 40], material: "fabric-blue", radius: 6 },
      { name: "arm-left", shape: "box", size: [22, depth, 25], at: [-width / 2 + 11, 0, 40], material: "fabric-blue", radius: 6 },
      { name: "arm-right", shape: "box", size: [22, depth, 25], at: [width / 2 - 11, 0, 40], material: "fabric-blue", radius: 6 },
    ],
  },
  {
    id: "coffee-table",
    name: "Coffee table",
    category: "Living",
    params: [W(110), D(60), H(40)],
    build: ({ width, depth, height }) => [
      { name: "top", shape: "box", size: [width, depth, 4], at: [0, 0, height - 4], material: "walnut", radius: 1 },
      { name: "base", shape: "box", size: [width * 0.8, depth * 0.66, height - 4], material: "black" },
    ],
  },
  {
    id: "bookcase",
    name: "Bookcase",
    category: "Living",
    params: [W(80), D(30), H(200), size("shelves", "Shelves", 5, 1, 20)],
    build: ({ width, depth, height, shelves }) => {
      const count = Math.round(shelves);
      const gap = (height - 4) / count;
      return [
        { name: "side-left", shape: "box", size: [2, depth, height], at: [-width / 2 + 1, 0, 0], material: "oak" },
        { name: "side-right", shape: "box", size: [2, depth, height], at: [width / 2 - 1, 0, 0], material: "oak" },
        { name: "back", shape: "box", size: [width - 4, 1, height], at: [0, depth / 2 - 0.5, 0], material: "oak" },
        ...Array.from({ length: count + 1 }, (_, i) => ({
          name: `shelf-${i}`,
          shape: "box" as const,
          size: [width - 4, depth - 1, 2] as [number, number, number],
          at: [0, -0.5, Math.min(i * gap, height - 2)] as [number, number, number],
          material: "oak",
        })),
      ];
    },
  },
  {
    id: "bed",
    name: "Bed",
    category: "Bedroom",
    params: [size("width", "Mattress width", 160), size("length", "Mattress length", 200)],
    build: ({ width, length }) => [
      { name: "frame", shape: "box", size: [width + 6, length + 6, 30], material: "oak", radius: 1 },
      { name: "mattress", shape: "box", size: [width, length, 22], at: [0, -2, 30], material: "white", radius: 5 },
      { name: "headboard", shape: "box", size: [width + 6, 6, 100], at: [0, length / 2, 0], material: "oak", radius: 1 },
      ...(width >= 120
        ? [
            { name: "pillow-left", shape: "box" as const, size: [width / 2 - 20, 35, 12] as [number, number, number], at: [-width / 4, length / 2 - 25, 52] as [number, number, number], material: "fabric-grey", radius: 5 },
            { name: "pillow-right", shape: "box" as const, size: [width / 2 - 20, 35, 12] as [number, number, number], at: [width / 4, length / 2 - 25, 52] as [number, number, number], material: "fabric-grey", radius: 5 },
          ]
        : [{ name: "pillow", shape: "box" as const, size: [width - 30, 35, 12] as [number, number, number], at: [0, length / 2 - 25, 52] as [number, number, number], material: "fabric-grey", radius: 5 }]),
    ],
  },
  {
    id: "nightstand",
    name: "Nightstand",
    category: "Bedroom",
    params: [W(40), D(40), H(50)],
    build: ({ width, depth, height }) => [{ shape: "box", size: [width, depth, height], material: "walnut", radius: 1 }],
  },
  {
    id: "wardrobe",
    name: "Wardrobe",
    category: "Bedroom",
    params: [W(200), D(60), H(220)],
    build: ({ width, depth, height }) => [
      { name: "body", shape: "box", size: [width, depth - 2, height], at: [0, 1, 0], material: "white", radius: 1 },
      ...fronts(width, depth - 2, 1, height - 2),
    ],
  },
  {
    id: "toilet",
    name: "Toilet",
    category: "Bathroom",
    params: [W(38), D(65)],
    build: ({ width, depth }) => [
      { name: "bowl", shape: "box", size: [width - 2, depth - 18, 40], at: [0, -9, 0], material: "porcelain", radius: Math.min(15, width / 2 - 2) },
      { name: "seat", shape: "box", size: [width, depth - 22, 2], at: [0, -11, 40], material: "porcelain", radius: Math.min(15, width / 2 - 1) },
      { name: "tank", shape: "box", size: [width, 18, 40], at: [0, depth / 2 - 9, 40], material: "porcelain", radius: 2 },
    ],
  },
  {
    id: "vanity",
    name: "Vanity with basin",
    category: "Bathroom",
    params: [W(60), D(45)],
    build: ({ width, depth }) => [
      { name: "cabinet", shape: "box", size: [width, depth, 50], at: [0, 0, 35], material: "oak", radius: 1 },
      // Overhangs at the front and sides, flush at the back against the wall.
      { name: "basin", shape: "box", size: [width + 2, depth + 1, 6], at: [0, -0.5, 85], material: "porcelain", radius: 2 },
      { name: "mirror", shape: "box", size: [width, 2, 80], at: [0, depth / 2 - 1, 110], material: "glass" },
    ],
  },
  {
    id: "shower",
    name: "Shower tray with glass",
    category: "Bathroom",
    params: [W(90), D(90)],
    build: ({ width, depth }) => [
      { name: "tray", shape: "box", size: [width, depth, 4], material: "porcelain", radius: 1 },
      { name: "glass-front", shape: "box", size: [width, 1, 196], at: [0, -depth / 2 + 0.5, 4], material: "glass" },
      { name: "glass-side", shape: "box", size: [1, depth, 196], at: [-width / 2 + 0.5, 0, 4], material: "glass" },
    ],
  },
  {
    id: "bathtub",
    name: "Bathtub",
    category: "Bathroom",
    params: [size("width", "Length", 170), size("depth", "Width", 75)],
    build: ({ width, depth }) => [{ shape: "box", size: [width, depth, 55], material: "porcelain", radius: 3 }],
  },
  {
    id: "washing-machine",
    name: "Washing machine",
    category: "Bathroom",
    params: [W(60), D(60), H(85)],
    build: ({ width, depth, height }) => [
      { name: "body", shape: "box", size: [width, depth, height], material: "white", radius: 2 },
      { name: "door", shape: "box", size: [width * 0.6, 2, width * 0.6], at: [0, -depth / 2 - 1, height * 0.2], material: "steel", radius: 0.9 },
    ],
  },
  {
    id: "ceiling-light",
    name: "Ceiling light",
    category: "Lighting",
    params: [size("diameter", "Diameter", 35, 10, 120), H(10)],
    fromCeiling: ({ height }) => height,
    build: ({ diameter, height }) => [
      { name: "base", shape: "cylinder", radius: diameter / 2, height: Math.min(2, height / 2), at: [0, 0, height - Math.min(2, height / 2)], color: FITTING },
      { name: "diffuser", shape: "cylinder", radius: Math.max(1, diameter / 2 - 1), height: height - Math.min(2, height / 2), color: DIFFUSER, glow: true },
    ],
    light: () => ({ type: "spot", at: [0, 0, 0], lumens: 1500, kelvin: 3000, angle: 135 }),
  },
  {
    id: "pendant",
    name: "Pendant light",
    category: "Lighting",
    params: [size("diameter", "Shade diameter", 35, 10, 150), size("drop", "Cord length", 80, 5, 300)],
    fromCeiling: ({ diameter, drop }) => pendantShade(diameter) + drop,
    build: ({ diameter, drop }) => {
      const shade = pendantShade(diameter);
      return [
        { name: "shade", shape: "cylinder", radius: diameter / 2, height: shade, color: SHADE, glow: true },
        { name: "bulb", shape: "sphere", radius: Math.min(4, diameter / 5), at: [0, 0, Math.round(shade * 0.3)], color: "#fff2cf", glow: true },
        { name: "cord", shape: "cylinder", radius: 0.4, height: Math.max(1, drop - 1.5), at: [0, 0, shade], color: DARK_METAL },
        { name: "canopy", shape: "cylinder", radius: 6, height: 1.5, at: [0, 0, shade + drop - 1.5], color: FITTING },
      ];
    },
    light: ({ diameter }) => ({ type: "spot", at: [0, 0, Math.round(pendantShade(diameter) * 0.3)], lumens: 800, kelvin: 2700, angle: 120 }),
  },
  {
    id: "downlight",
    name: "Recessed spot",
    category: "Lighting",
    params: [size("diameter", "Diameter", 9, 4, 30)],
    fromCeiling: () => 1,
    build: ({ diameter }) => [{ name: "trim", shape: "cylinder", radius: diameter / 2, height: 1, color: DIFFUSER, glow: true }],
    light: () => ({ type: "spot", at: [0, 0, 0], lumens: 500, kelvin: 3000, angle: 60 }),
  },
  {
    id: "floor-lamp",
    name: "Floor lamp",
    category: "Lighting",
    params: [size("height", "Height", 160, 60, 250), size("diameter", "Shade diameter", 40, 15, 80)],
    build: ({ height, diameter }) => [
      { name: "base", shape: "cylinder", radius: 14, height: 3, color: DARK_METAL },
      { name: "pole", shape: "cylinder", radius: 1.2, height: height - 33, at: [0, 0, 3], color: DARK_METAL },
      { name: "shade", shape: "cylinder", radius: diameter / 2, height: 30, at: [0, 0, height - 30], color: SHADE, glow: true },
      { name: "bulb", shape: "sphere", radius: Math.min(4.5, diameter / 5), at: [0, 0, height - 15], color: "#fff2cf", glow: true },
    ],
    light: ({ height }) => ({ at: [0, 0, height - 15], lumens: 1000, kelvin: 2700 }),
  },
  {
    id: "table-lamp",
    name: "Table lamp",
    category: "Lighting",
    params: [size("height", "Height", 50, 20, 120), size("diameter", "Shade diameter", 30, 10, 70)],
    build: ({ height, diameter }) => {
      const shade = Math.round(height * 0.45);
      return [
        { name: "body", shape: "cylinder", radius: Math.min(8, diameter / 3), height: height - shade, color: "#d8d2c8" },
        { name: "shade", shape: "cylinder", radius: diameter / 2, height: shade, at: [0, 0, height - shade], color: SHADE, glow: true },
        { name: "bulb", shape: "sphere", radius: Math.min(4, diameter / 5), at: [0, 0, Math.round(height * 0.75)], color: "#fff2cf", glow: true },
      ];
    },
    light: ({ height }) => ({ at: [0, 0, Math.round(height * 0.75)], lumens: 450, kelvin: 2700 }),
  },
  {
    id: "wall-light",
    name: "Wall light",
    category: "Lighting",
    params: [W(15)],
    elevation: 180,
    build: ({ width }) => [
      { name: "plate", shape: "box", size: [width, 2, width], at: [0, 5, 0], color: FITTING },
      { name: "shade", shape: "box", size: [width, 10, width], at: [0, -1, 0], color: SHADE, radius: 2, glow: true },
      { name: "bulb", shape: "sphere", radius: Math.min(4, width / 3), at: [0, -1, width / 2], color: "#fff2cf", glow: true },
    ],
    light: ({ width }) => ({ at: [0, -10, width / 2], lumens: 400, kelvin: 2700 }),
  },
  {
    id: "box",
    name: "Box",
    category: "Basic",
    params: [W(60), D(60), H(60)],
    build: ({ width, depth, height }) => [{ shape: "box", size: [width, depth, height], material: "white" }],
  },
  {
    id: "cylinder",
    name: "Cylinder",
    category: "Basic",
    params: [size("diameter", "Diameter", 50), H(75)],
    build: ({ diameter, height }) => [{ shape: "cylinder", radius: diameter / 2, height, material: "white" }],
  },
  // Plants are drawn in plain colours, so they need no project materials.
  {
    id: "tree",
    name: "Tree",
    category: "Garden",
    params: [H(500), size("spread", "Crown width", 300)],
    build: ({ height, spread }) => {
      // A trunk up into a crown of overlapping clumps (drawn as foliage).
      const r = Math.min(spread, height) / 2;
      const base = height - 2 * r;
      const trunk = Math.max(6, spread / 25);
      const clumps: [number, number, number, number][] = [
        // [x, y, bottom, radius]
        [0, 0, base + r * 0.2, r * 0.62],
        ...[0, 1, 2, 3, 4].map((i): [number, number, number, number] => {
          const a = (i * 72 + (i % 2 ? 20 : -10)) * (Math.PI / 180);
          const k = 0.46 + (i % 3) * 0.04;
          const rr = r * (0.46 + (i % 2) * 0.08);
          return [Math.cos(a) * r * k, Math.sin(a) * r * k, base + r * (0.3 + (i % 3) * 0.18), rr];
        }),
        [r * 0.1, -r * 0.05, height - 2 * r * 0.46, r * 0.46],
      ];
      const greens = [LEAVES, LEAVES_DARK, LEAVES_LIGHT];
      return [
        { name: "trunk", shape: "cylinder", radius: trunk, height: base + r, color: BARK },
        ...clumps.map(([x, y, z, radius], i) => ({ name: i ? `crown-${i + 1}` : "crown", shape: "sphere" as const, radius, at: [x, y, z] as [number, number, number], color: greens[i % 3] })),
      ];
    },
  },
  {
    id: "conifer",
    name: "Conifer",
    category: "Garden",
    params: [H(400), size("spread", "Width", 160)],
    build: ({ height, spread }) => {
      // A short trunk and a narrowing column of clumps (drawn as foliage),
      // enough of them to overlap however tall the tree is for its width.
      const trunk = Math.min(60, height / 5);
      const top = (spread / 2) * 0.28;
      const first = trunk + spread / 2;
      const last = height - top;
      const n = Math.min(16, Math.max(6, Math.ceil((last - first) / (0.8 * top)) + 1));
      const radius = (i: number) => (spread / 2) * (1 - (0.72 * i) / (n - 1));
      return [
        { name: "trunk", shape: "cylinder", radius: Math.max(5, spread / 20), height: trunk + radius(0), color: BARK },
        ...Array.from({ length: n }, (_, i) => {
          const r = radius(i);
          const centre = first + ((last - first) * i) / (n - 1);
          return { name: `crown-${i + 1}`, shape: "sphere" as const, radius: r, at: [0, 0, centre - r] as [number, number, number], color: i % 2 ? NEEDLES : NEEDLES_LIGHT };
        }),
      ];
    },
  },
  {
    id: "shrub",
    name: "Shrub",
    category: "Garden",
    params: [W(90)],
    build: ({ width }) => [
      { name: "bush", shape: "sphere", radius: width / 2, at: [0, 0, -width * 0.15], color: LEAVES },
      { name: "bush-2", shape: "sphere", radius: width * 0.35, at: [width * 0.2, -width * 0.1, width * 0.25], color: LEAVES_DARK },
    ],
  },
  {
    id: "planter",
    name: "Planter with shrub",
    category: "Garden",
    params: [W(60), D(60), H(60)],
    build: ({ width, depth, height }) => {
      const r = Math.min(width, depth) * 0.42;
      return [
        { name: "pot", shape: "box", size: [width, depth, height], color: "#8f8a84", radius: 2 },
        { name: "soil", shape: "box", size: [width - 6, depth - 6, 1], at: [0, 0, height - 3], color: "#5a4433" },
        { name: "plant", shape: "sphere", radius: r, at: [0, 0, height - r * 0.4], color: LEAVES },
      ];
    },
  },
];

export const TEMPLATES_BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));

export function templateParams(template: Template, given: Record<string, number> = {}): Record<string, number> {
  return Object.fromEntries(template.params.map((p) => [p.key, Math.min(p.max, Math.max(p.min, given[p.key] ?? p.default))]));
}

export function buildTemplate(id: string, given?: Record<string, number>): PartInput[] | null {
  const template = TEMPLATES_BY_ID.get(id);
  return template ? template.build(templateParams(template, given)) : null;
}

export function templateLight(id: string, given?: Record<string, number>): LightInput | undefined {
  const template = TEMPLATES_BY_ID.get(id);
  return template?.light?.(templateParams(template, given));
}

export function templateElevation(template: Template, given: Record<string, number> | undefined, wallHeight: number): number | undefined {
  return template.fromCeiling ? wallHeight - template.fromCeiling(templateParams(template, given)) : template.elevation;
}
