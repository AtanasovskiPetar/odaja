# Odaja project

This folder is an **Odaja** project: a 3D model of a home, stored as plain JSON
files. Odaja watches these files, so any edit you save appears in the app
immediately. To change the design, edit the files directly.

> This file is maintained by Odaja and overwritten when the project is opened.
> Don't edit it. Put your own notes in `NOTES.md`.

## Files

| Path | Contents |
|---|---|
| `project.json` | Project name and the named **materials** (colours) |
| `shell.json` | The home as it is: its **levels** (storeys), **walls**, **openings** (doors, windows), **rooms** (floors), **stairs**, **roofs**, and the garden: the **plot**, outdoor **areas** and **fences** |
| `shells/*.json` | Other versions of the walls, for renovation options that move or remove walls |
| `assets/models/*.glb` | 3D models used by objects (imported files are converted to GLB) |
| `assets/textures/*` | Photo textures used by tile materials |
| `assets/plans/*` | Floor plan images shown under the plan view (PDFs are saved as their first page) |
| `.odaja/` | App data such as saved chat conversations. Leave it alone. |
| `scenes/*.json` | One file per layout or variant. Each scene holds the **objects** (furniture, fixtures) and says which shell it uses. |

Scenes use `shell.json` unless they set `"shell": "shells/<name>.json"`. Scenes
that share a shell all change when it changes. To try a furniture variant, copy a
scene file to a new name (for example `scenes/option-island-kitchen.json`) and
change its `name`. To try a **wall** change, also copy the shell to
`shells/<name>.json` and point the new scene's `shell` at it. Never edit
`shell.json` for an option: it records the flat as it is today, and the app
compares options against it.
Scene file names follow the scene's name in lowercase with dashes, the same way
the app names them. Every project keeps at least one scene.

### Saved as one file: `.odaja`

A home can also travel as a single **`.odaja` file** (Save to file in Odaja).
It's a zip of this folder: `project.json`, `shell.json`, `shells/`, `scenes/`,
`assets/`, plus `odaja.json` (`{ "format": "odaja-home", "version": 1, "savedAt": … }`).
`AGENTS.md`, `CLAUDE.md` and hidden files are left out; chats (`.odaja/chats/`)
only when the person saving chose "Include chat history". Opening the file
gives back the same folder, so an agent can unzip it, edit the files as
described here, and zip them again (keep `project.json` at the top level).

## Coordinates and units

- **Centimetres** everywhere.
- Positions are on a **top-down floor plan**: `x` grows to the right (east),
  `y` grows **down the page** (south). `[0, 0]` is the top-left (north-west) of the plan.
- Heights (`elevation`, `sill`, part `z`) are measured **up from the floor** of
  the level the thing is on.
- `rotation` is in **degrees, clockwise when seen from above**. At rotation `0`
  an object's **front faces north** (towards smaller `y`) and its back faces south.
  `90` = front faces east, `180` = front faces south, `270` = front faces west.

## project.json

```json
{
  "version": 1,
  "name": "My flat",
  "units": "cm",
  "materials": {
    "oak": { "color": "#c49a6c", "roughness": 0.7 },
    "glass": { "color": "#bfe3f2", "roughness": 0.05, "opacity": 0.35 }
  }
}
```

Material fields: `color` (`#rrggbb`, required), `roughness` 0–1 (default 0.8),
`metalness` 0–1 (default 0), `opacity` 0–1 (default 1). Walls use the material
`wall` unless they name another. Windows use `glass`. Anywhere a material name
is expected, `#rrggbb` also works.

**Tiles, planks and panels** add `tile`:

```json
"bath-tile": { "color": "#dfe6ea", "roughness": 0.3,
  "tile": { "size": [30, 60], "grout": 0.3, "groutColor": "#f2f2f0", "pattern": "brick", "variation": 0 } }
```

`size` is one tile in cm, `grout` the joint width in cm (default 0.2),
`pattern` one of `grid`, `brick` (½ offset), `third` (⅓ offset), `vertical`
(tiles standing), `herringbone` (planks; length a multiple of the width) or
`diagonal` (square tiles at 45°), `variation` 0–1 shade differences between
tiles. `color` is the tile colour. A **photo texture** uses
`"tile": { "size": [w, h], "image": "assets/textures/<file>.jpg" }`, where
`size` is how much real surface the image shows; it repeats as is.

### Floor plan background

`underlay` puts a floor plan image under the plan view, for tracing and
checking walls. It never changes the design.

```json
"underlay": { "image": "assets/plans/flat-m1x2.png", "width": 2400, "height": 1700,
  "scale": 0.52, "center": [620, 440], "rotation": 0, "opacity": 0.5, "visible": true }
```

`width` and `height` are the image's size in pixels, `scale` is centimetres per
pixel, `center` is where the image's centre sits on the plan (cm) and
`rotation` turns it clockwise in degrees. A plan point is
`center + rotate(rotation, (pixel - [width, height] / 2) * scale)`. Set the
scale from one known length: measure it in pixels on the image and divide the
real length by it.

### Location and north

`site` is optional and only used for sunlight: where the flat is, and which way
north points on the plan.

```json
"site": { "latitude": 41.9981, "longitude": 21.4254, "north": 20 }
```

`latitude` and `longitude` are in degrees (north and east positive). `north` is
the direction of true north on the plan, in degrees clockwise from the plan's
up (−y): 0 means up is north, 90 means north is to the right (+x). The app
works out where the sun and moon are for any date and time from these;
nothing is looked up online.

## shell.json

```json
{
  "version": 1,
  "wallHeight": 260,
  "walls": [
    { "id": "wall-north", "from": [0, 0], "to": [900, 0], "thickness": 25 }
  ],
  "openings": [
    { "id": "window-living", "wall": "wall-north", "type": "window", "offset": 100, "width": 180, "height": 150, "sill": 90 }
  ],
  "rooms": [
    { "id": "living", "name": "Living room", "polygon": [[0, 0], [500, 0], [500, 700], [0, 700]], "floor": "oak" }
  ]
}
```

- **Wall**: `from` and `to` are the wall's **centreline** end points. `thickness`
  (default 12) is split evenly on both sides of it, so the inner face of a 25 cm
  outer wall at `y = 0` is at `y = 12.5`. Optional `height` (defaults to
  `wallHeight`) and `material`. Where two walls meet at a square corner, the
  one listed first runs on to the outside corner and the other stops against
  it, so list a wall first when its material (wood boards, say) should wrap
  the corner.
- **Opening**: sits in the wall named by `wall`. `offset` is the distance along
  the wall from its `from` point to the opening's near edge. `type` is `door`,
  `window` or `opening`. `sill` is the height of the bottom edge (default 0).
  Joinery (optional): `style`: doors `single` (default), `double`, `sliding`
  (on the wall face), `pocket` (slides into the wall), `folding`, `glass`;
  windows `casement` (default), `double-casement`, `tilt-turn`, `sliding`,
  `fixed`. `frame` width in cm, `frameMaterial` (material name or `#rrggbb`),
  `panes` glazing bars as `[columns, rows]`, `open` how far a hinged door is
  drawn open in degrees.
  An opening must fit between the wall's corners (and walls meeting it) without
  overlapping another opening. Doors also have `hinge` (`start` or `end`: which
  end of the opening, counted from the wall's `from` point) and `swing` (`left`
  or `right`: the side of the wall the door opens into, as seen walking along
  the wall from `from` to `to` on the plan with north up). Defaults are `start`
  and `left`.
- **Room**: a floor polygon (plan points) with a `name` and a `floor` material.

### Levels (storeys)

A flat is one level and needs no `levels`. A house with several storeys lists
them, and walls, rooms and objects say which level they are on with `level`:

```json
"levels": [
  { "id": "ground", "name": "Ground floor", "elevation": 0 },
  { "id": "first-floor", "name": "First floor", "elevation": 280, "height": 250 }
],
"walls": [
  { "id": "wall-north", "from": [0, 0], "to": [900, 0], "thickness": 25 },
  { "id": "wall-north-up", "level": "first-floor", "from": [0, 0], "to": [900, 0], "thickness": 25 }
]
```

- `elevation`: the level's floor height above the ground floor's, in cm
  (negative for a basement). `height`: its wall height (default `wallHeight`).
  `slab`: the floor thickness under it (default 20), drawn under its rooms;
  usually `elevation` = the level below's elevation + its wall height + `slab`.
- Anything **without `level` is on the first level listed**, so keep the
  existing ground floor first and add new levels after it. Doors and windows
  are on their wall's level, and finishes follow their wall or room.
- Every level draws its own walls: an upper floor's outer walls stand on the
  ones below at the same plan positions (copy them, with new ids).
- In the app you view and edit one level at a time; the 3D view shows it with
  the levels below it. Checks (overlaps, clearances) are per level.

### Stairs

```json
"stairs": [
  { "id": "stairs-1", "type": "straight", "position": [300, 380], "size": [100, 420] },
  { "id": "stairs-2", "level": "first-floor", "type": "u", "position": [620, 500], "rotation": 90, "size": [210, 300], "turn": "right" }
]
```

A staircase stands on its `level` and climbs to the next level up. That
level's floor gets an opening over the stairs' footprint, with a balustrade
around it except where the stairs arrive. Walking in the app follows the
treads from one level to the other.

- `position` is the centre of the footprint. At `rotation` 0 you walk up
  towards north (−y), starting at the south end; `rotation` turns the stairs
  clockwise like an object.
- `type`: `straight` (`size` = `[width, length]`); `l`, a quarter turn with a
  landing in the far corner (up one side, then across the far end); `u`, a
  half turn (up one side, across a landing, back down the other side; `size`
  is the whole footprint); `spiral` (`size[0]` is the diameter).
- `turn` (`left`, default, or `right`): which way `l`, `u` and spiral stairs
  turn going up. `left` goes up the right-hand side first.
- `width`: the flight width of `l` and `u` stairs (default: `l` half the
  footprint, at most 100; `u` half the width less a 10 cm gap). `steps`: the number of risers (default: the height
  divided into risers of about 18 cm). `rise`: the height climbed, only for
  stairs that don't reach the next level (default: up to its floor).
  `open: true`: tread plates on stringers with nothing underneath, instead of
  solid steps down to the floor (spiral stairs always are), leaving room for
  storage or a desk under the high end. `material` (default `oak`).
- Sides of flights and landings that aren't against a wall get handrails,
  90 cm above the treads.
- Comfortable stairs have 16–19 cm risers and 25–30 cm treads: a straight
  flight up 280 cm needs about 100 × 420 cm. The app warns about steeper ones,
  furniture in their way (under open stairs, furniture fits where the treads
  are above it), and furniture standing over the opening above.

### Roofs

```json
"roofs": [
  { "id": "roof-1", "level": "first-floor", "type": "gable", "polygon": [[-12.5, -12.5], [937.5, -12.5], [937.5, 737.5], [-12.5, 737.5]], "pitch": 35 }
]
```

A roof stands on its `level`'s walls (on top of the level's wall height)
and covers `polygon`, usually the outer faces of the walls. It covers the
polygon's **convex hull**, so an L-shaped house takes two roofs, one per
wing.

- `type`: `gable` (two slopes meeting at a ridge; the ends are gable walls
  in the walls' material), `hip` (slopes on every side), `shed` (one slope)
  or `flat`.
- `pitch`: the slope in degrees (default gable 35, hip 30, shed 15).
  `overhang`: how far the roof reaches past the outline, cm (default 40,
  flat 10). `thickness` (default 20, flat 30). `material` (default a tile
  red; flat and shed roofs grey). A sloping roof in a plain colour is drawn
  as clay tiles in that colour; a material with `tile` sets the tiles'
  size and pattern. The 3D view adds fascias (dark on a dark roof, white on a light one), gutters and downpipes. Gable ends continue the wall below them, so a wall clad in boards carries the boards up into the gable.
- `ridge` (gable): `x` or `y`, the direction the ridge runs (default: along
  the longer side). `downTo` (shed): `north`, `east`, `south` or `west`, the
  side it slopes down to (default `south`).
- The ridge of a gable over a building `d` cm deep rises `d / 2 × tan(pitch)`
  above the walls. The app's 3D view can hide roofs to look inside.
- `ceiling`: `"sloped"` makes the roof's underside the ceiling of the rooms
  under it, as in a loft: the level's walls are knee walls (set the level's
  `height`, e.g. 100) and inside walls rise to meet the roof. By default
  (`"flat"`) rooms have flat ceilings at the walls' height. Walking in the
  app keeps you where there's room to stand.

### The garden

The land around the house is part of the shell too, on the first level
(drawn at its floor height):

```json
"plot": { "polygon": [[-300, -500], [1500, -500], [1500, 1400], [-300, 1400]] },
"areas": [
  { "id": "terrace", "name": "Terrace", "kind": "paving", "polygon": [[0, 700], [600, 700], [600, 1000], [0, 1000]] },
  { "id": "lawn", "name": "Lawn", "kind": "lawn", "polygon": [[600, 700], [1400, 700], [1400, 1300], [600, 1300]] },
  { "id": "pool", "name": "Pool", "kind": "water", "polygon": [[900, 900], [1300, 900], [1300, 1100], [900, 1100]] }
],
"fences": [
  { "id": "fence-1", "from": [-300, 1400], "to": [1500, 1400], "style": "slats", "gates": [{ "offset": 800, "width": 100 }] }
]
```

- **Plot**: the boundary of the land, a polygon. Its ground is grass
  unless it has a `material`. The house should stand inside it. The 3D view
  draws fields around it out to the horizon, and a plinth along the foot of
  the outside walls.
- **Areas** are outdoor surfaces: `kind` is `lawn`, `paving` (terraces,
  paths, driveways), `gravel`, `deck`, `bed` (planting beds) or `water` (a
  pool or pond, drawn as water in a basin). `height` raises an area by that
  many cm (a deck or terrace). With no `material`, each kind has its own
  surface (grass, paving slabs, gravel, deck boards, soil); a material name
  or `#rrggbb` replaces it. Areas later in the list lie on top of earlier
  ones, so a path can cross a lawn. Keep them out of the house's rooms.
- **Fences** run straight from `from` to `to` (a fence around a garden is
  several fences). `style`: `slats` (180 cm), `panel` (boards, 180), `rail`
  (post and rail, 110), `hedge` (150 high, 60 thick) or `wall` (a garden
  wall, 180 × 20); `height`, `thickness` and `material` override the style.
  `gates` are gaps: `offset` cm from `from`, and `width`. Walking in the app
  stops at fences, except at gates.
- **Plants** are objects in the scene, standing on the ground like
  furniture: the `tree`, `conifer`, `shrub` and `planter` templates, or
  model files. Objects in the garden (on the plot or an area) don't count
  as outside every room.

## scenes/*.json

```json
{
  "version": 1,
  "name": "Current state",
  "description": "Optional longer description",
  "shell": "shell.json",
  "objects": [
    {
      "id": "dining-table",
      "name": "Dining table",
      "room": "living",
      "position": [180, 470],
      "rotation": 0,
      "parts": [
        { "name": "top", "shape": "box", "size": [160, 90, 4], "at": [0, 0, 71], "material": "oak", "radius": 1 },
        { "shape": "cylinder", "radius": 2.5, "height": 71, "at": [-72, -37, 0], "material": "black" }
      ]
    }
  ]
}
```

### Finishes

Tiles, paint and floors chosen for a scene live in its `finishes` list (so
options can differ):

```json
"finishes": [
  { "id": "finish-1", "surface": "wall", "wall": "wall-east", "side": "right", "material": "bath-tile", "from": 426, "to": 687.5, "top": 200 },
  { "id": "floor-1", "surface": "floor", "room": "living", "material": "oak-herringbone" }
]
```

A wall finish covers one side of a wall: `side` is `left` or `right` as seen
walking along the wall from its `from` to its `to` point on the plan. `from`
and `to` (cm along the wall) and `bottom` and `top` (cm above the floor) limit
it; leave them out for the whole face. Doors and windows are cut out
automatically. A floor finish replaces the room's own `floor` in this scene.

### Objects

| Field | Meaning |
|---|---|
| `id` | Unique, lowercase kebab-case (`chair-3`). Required. |
| `name` | Human name. Required. |
| `position` | `[x, y]` on the plan: where the object's origin sits. Required. |
| `elevation` | Height of the origin above the floor (default 0). Use it for wall cabinets, shelves, mirrors. |
| `rotation` | Degrees clockwise from above (default 0, front facing north). |
| `level` | The level it stands on, in a home with several levels (default: the first level). |
| `room` | Optional id of the room it belongs to (on the same level). |
| `attachedTo` | Optional id of the wall the object's back stands against. When that wall moves, the object moves with it. Set it for kitchen runs, wardrobes, toilets and anything else fixed to a wall, with the object's back (+y side) touching the wall face. |
| `locked` | `true` stops it being dragged in the app (default false). |
| `notes` | Free text, such as a product link, price or reminder. |
| `parts` | The shapes that make up the object (at least one), unless it uses a `template` or `model`. |
| `template`, `params` | Build the object from a built-in template instead of `parts` (see below). |
| `model` | Use a 3D model instead of `parts`: `{ "src": "assets/models/chair-3a2f.glb", "size": [w, d, h] }`. The model is stretched to exactly `size` (cm), centred on the object's origin and standing on its elevation, with its front towards -y like every object. |
| `light` | Makes the object a lamp that lights the room when the app's lamps are on (see [Lights](#lights)). |
| `libraryItem` | Set by the app when the object was placed from the furniture library: `{ "id": "oak-table", "category": "Living" }`. When someone opens a saved home, Odaja offers to add the items it uses to their library. Keep it when editing; leave it out for objects you create. |

### Template objects

Instead of `parts`, an object can use a built-in **template** and set its sizes
with `params`. This is the quickest way to add common furniture:

```json
{ "id": "base-cabinet-1", "name": "Sink cabinet", "template": "base-cabinet", "params": { "width": 80 }, "position": [120, 657.5] }
```

Params you leave out use the defaults below. An object has **either**
`template` + `params` **or** `parts`, never both. To customise a template object
beyond its params, replace `template`/`params` with your own `parts`. The app's
"Edit as parts" button does exactly that.

<!-- templates:start -->
| Template | What | Params (defaults, cm) | Notes |
|---|---|---|---|
| `base-cabinet` | Base cabinet with worktop | `width` 60, `depth` 60, `height` 90 |  |
| `wall-cabinet` | Wall cabinet | `width` 60, `depth` 35, `height` 70 | Set `elevation` (usually 145) |
| `tall-cabinet` | Tall cabinet | `width` 60, `depth` 60, `height` 220 |  |
| `fridge` | Fridge | `width` 60, `depth` 65, `height` 200 |  |
| `table` | Table | `width` 160, `depth` 90, `height` 75 |  |
| `chair` | Chair | `width` 45, `depth` 48, `seat` 45 |  |
| `sofa` | Sofa | `width` 220, `depth` 95, `height` 85 |  |
| `coffee-table` | Coffee table | `width` 110, `depth` 60, `height` 40 |  |
| `bookcase` | Bookcase | `width` 80, `depth` 30, `height` 200, `shelves` 5 |  |
| `bed` | Bed | `width` 160, `length` 200 |  |
| `nightstand` | Nightstand | `width` 40, `depth` 40, `height` 50 |  |
| `wardrobe` | Wardrobe | `width` 200, `depth` 60, `height` 220 |  |
| `toilet` | Toilet | `width` 38, `depth` 65 |  |
| `vanity` | Vanity with basin | `width` 60, `depth` 45 |  |
| `shower` | Shower tray with glass | `width` 90, `depth` 90 |  |
| `bathtub` | Bathtub | `width` 170, `depth` 75 |  |
| `washing-machine` | Washing machine | `width` 60, `depth` 60, `height` 85 |  |
| `ceiling-light` | Ceiling light | `diameter` 35, `height` 10 | At the ceiling: `elevation` = wall height − 10 (with the default params). Gives light |
| `pendant` | Pendant light | `diameter` 35, `drop` 80 | At the ceiling: `elevation` = wall height − 98 (with the default params). Gives light |
| `downlight` | Recessed spot | `diameter` 9 | At the ceiling: `elevation` = wall height − 1 (with the default params). Gives light |
| `floor-lamp` | Floor lamp | `height` 160, `diameter` 40 | Gives light |
| `table-lamp` | Table lamp | `height` 50, `diameter` 30 | Gives light |
| `wall-light` | Wall light | `width` 15 | Set `elevation` (usually 180). Gives light |
| `box` | Box | `width` 60, `depth` 60, `height` 60 |  |
| `cylinder` | Cylinder | `diameter` 50, `height` 75 |  |
| `tree` | Tree | `height` 500, `spread` 300 |  |
| `conifer` | Conifer | `height` 400, `spread` 160 |  |
| `shrub` | Shrub | `width` 90 |  |
| `planter` | Planter with shrub | `width` 60, `depth` 60, `height` 60 |  |
<!-- templates:end -->

### Model objects

Use a model for things that can't be built well from boxes and cylinders
(chairs, lamps, taps, real products). The user imports models in the app, which
converts them to GLB under `assets/models/`. An agent can also put a GLB there
and reference it; set `size` to the real product dimensions. Measurements and
checks use the box of `size`.

### Parts

An object is built from simple shapes positioned relative to the object's
origin, before the object's rotation is applied. **Build objects so the origin
is the centre of their footprint, the front faces north (-y) and the back
faces south (+y).** Then `rotation` behaves predictably.

| Field | Meaning |
|---|---|
| `shape` | `box`, `cylinder`, `sphere`, `wedge` or `extrusion` |
| `at` | `[x, y, z]`: `x, y` is the centre of the part's footprint relative to the object origin. `z` is the height of the part's **bottom** above the object's elevation. Default `[0, 0, 0]`. |
| `size` | box, wedge: `[width (x), depth (y), height]`. A wedge is full height at the back (+y) and zero at the front. |
| `radius` | box: corner rounding (default 0). cylinder, sphere: radius (required). |
| `height` | cylinder: its height, or its length when lying down |
| `axis` | cylinder: `z` upright (default), `x` lying left–right, `y` lying front–back (centred on `at`, resting on its z) |
| `profile`, `depth`, `axis` | extrusion: an outline (points in cm, relative to `at`) pushed out by `depth`. Axis `z` (default): an outline on the plan `[x, y]` raised by `depth` (L-shaped worktops, round tables). Axis `y`: a front-view outline `[x, up]` pushed back by `depth` (headboards, arches). Axis `x`: a side-view outline `[y, up]` pushed across by `depth`. |
| `holes` | box, extrusion: cut-outs all the way through, in the outline's plane relative to the part's centre: `{ "at": [x, y], "size": [w, d] }` or `{ "at": [x, y], "radius": r }` (sinks, hobs, cable holes) |
| `repeat` | `{ "count": 5, "step": [0, 0, 40] }`: that many copies in total, each moved by `step` (shelves, legs, slats) |
| `rotation` | Extra rotation of this part, degrees clockwise (default 0) |
| `material` | A name from `project.json` materials |
| `color` | `#rrggbb`, overrides the material's colour |
| `name` | Optional label such as `top` or `leg-1`. A sphere named `crown…`, `bush…`, `leaves…`, `foliage…`, `canopy…` or `plant…` is drawn as foliage (leaves around a lumpy core) in its colour, for trees and plants |
| `glow` | `true`: the part shines in the light's colour while the object's light is on (a lamp's shade or bulb) |

### Lights

Any object can give off light: a lamp. The lighting templates (`ceiling-light`,
`pendant`, `downlight`, `floor-lamp`, `table-lamp`, `wall-light`) already have
one; a `light` on them changes only the fields it gives, e.g.
`"light": { "on": false }` or `"light": { "lumens": 1200 }`. A model or parts
object becomes a lamp with its own `light` (`{}` uses every default).

```json
{ "id": "reading-lamp", "name": "Reading lamp", "model": { "src": "assets/models/arc-lamp-91c2.glb", "size": [40, 120, 180] }, "position": [310, 420], "light": { "at": [0, -80, 170], "lumens": 900 } }
```

| Field | Meaning |
|---|---|
| `type` | `point` shines all round (default); `spot` shines in a cone towards `target`; `area` is a soft rectangular emitter (`RectAreaLight`) facing `target` |
| `at` | `[x, y, z]` where the light sits, relative to the object's origin like a part's `at` (default: the middle, 80% of the way up) |
| `target` | `spot` and `area`: `[x, y, z]` where the light aims, in local cm relative to the object's origin (default: 100 cm straight below `at`) |
| `size` | `area` only: `[width, depth]` of the emitting rectangle in cm (default `[60, 60]`) |
| `lumens` | Brightness as on the bulb's box (default 800; a 60 W bulb is about 800) |
| `kelvin` | Colour temperature (default 2700): 2700 warm white, 3000 soft white, 4000 neutral, 6500 daylight |
| `angle` | `spot` only: the beam's width in degrees (default 60) |
| `penumbra` | `spot` only: beam edge softness `0..1` (default scales from `0.6` at `60°` to `0.92` for wide ceiling spots) |
| `on` | `false` turns the lamp off (default true) |

For multi-head fixtures (track lights, multi-spot ceiling bars, multi-bulb chandeliers), use `lights: [...]` (an array of light objects with the same fields) instead of `light`.

Ceiling lights stand on their `elevation` like everything else: put a ceiling
light's top at the ceiling with `elevation` = wall height − its height.

## Checking measurements

The app's **Plan** view shows a to-scale floor plan. Dimensions along the outer
walls measure inside wall faces, broken at openings and at interior walls. Each
room shows its clear width × depth and area. Selecting an object shows its
footprint and its distance to the nearest wall or object on each side. Ask the
user to check there, or compute the same numbers from the files.

## Photos

Photos shared in Odaja's chat are named `photo-1`, `photo-2`, … in that
conversation. Agents use them through tools (edit_photo, save_texture) and
keep only finished results (texture images under `assets/textures/`), never
the raw photos.

## Checks the app runs

The app lists **issues** for the open scene. They never block saving, but fix
them unless the user wants them:

- **Errors**: furniture inside a wall; an opening running into a corner,
  another wall or another opening; an opening in a missing wall; a wall shorter
  than 10 cm.
- **Warnings**: furniture overlapping furniture; a door whose swing is blocked;
  an outdoor area over a room; a house reaching outside its plot;
  too little space in front of a toilet (60 cm), basin (70), shower (70),
  kitchen units (90), tall cabinet or fridge (90), wardrobe (70) or washing
  machine (70); furniture outside every room; `attachedTo` naming a missing wall.

## Rules for editing

- Keep the JSON valid and keep `"version": 1`. If a file is invalid, the app
  shows the error and keeps the last good version on screen.
- Keep ids stable. Refer to and change existing objects by `id`.
- Use realistic dimensions. Common heights: dining table 75, kitchen worktop 90,
  chair seat 45, bed 45–55, toilet seat 40–42, basin 85, door 210.
- Keep objects inside rooms and clear of walls: subtract half the wall
  thickness from the wall's centreline to find its face.
- Leave walking space: about 60 cm in front of toilets and basins, 90 cm for
  main paths, 100–120 cm between a kitchen run and an island.
- Prefer adding a material to `project.json` over repeating `color` on many parts.
- To compare layouts, create a new scene file instead of overwriting the user's scene.

## The furniture library

Reusable furniture lives in the user's library, shared by all projects, at
`~/Documents/Odaja/Library/` (or `$ODAJA_HOME/Library/`). Each item is a folder:

```
Library/ikea-metod-sink-80/
  item.json      { "version": 1, "name": "IKEA METOD sink 80", "category": "Kitchen", "notes": "…",
                   "object": { "template": "base-cabinet", "params": { "width": 80 } } }
  model.glb      only for model items; then "object": { "model": { "src": "model.glb", "size": [w, d, h] } }
  preview.png    optional thumbnail
```

`object` holds the same fields as a scene object without `id`, `name` and
position: `template`+`params`, `parts` or `model`, plus an optional
`elevation`. Categories are Kitchen, Living, Bedroom, Bathroom, Garden, Lighting, Decor
and Other. To add something the user asked to keep (for example a piece you
built from a photo), write a new folder with an `item.json`; it shows up in the
app under **+ Add → My library**. To use a library item in a scene, copy its
`object` fields into a new scene object; for model items also copy `model.glb`
into the project's `assets/models/` and point `src` at the copy, and set the
object's `libraryItem` to `{ "id": "<folder name>", "category": "<category>" }`.
Materials added from the library carry the same `libraryItem` in `project.json`.

Library items travel as files too, both zips with an `odaja.json` that says
what they are:
- **`.odaja-item`**: one item (its `item.json`, `model.glb`, `preview.png`,
  `texture.*` at the top).
- **`.odaja-library`**: many items, each in a folder named by its id.

Opening either in Odaja adds the items to the library, skipping ones already
there (same id and same `item.json`).
