import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, OrbitControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { boundsOf, shellBounds } from "../model/geometry";
import { levelById, levelsOf } from "../model/levels";
import { roofRise, roofThickness } from "../model/roofs";
import { fenceHeight, siteBounds } from "../model/site";
import type { Shell, Underlay } from "../model/schema";
import { pixelToPlan } from "../model/underlay";

const underlayBounds = (u: Underlay) =>
  boundsOf(([[0, 0], [u.width, 0], [u.width, u.height], [0, u.height]] as [number, number][]).map((p) => pixelToPlan(u, p)));
import { M } from "../model/units";
import { useOdaja } from "../store";
import { useLamps } from "../ui/lampState";
import { useSun } from "../ui/sunState";
import { usePhoto } from "../ui/photoState";
import { gizmo, ObjectsView } from "./ObjectsView";
import { viewport } from "./capture";
import { planCamera } from "./planCamera";
import { applyPlanTheme, useSceneTheme } from "./theme";
import { ShapeEditorView } from "./ShapeEditorView";
import { ShellView } from "./ShellView";
import { Lights } from "./SunLight";
import { Environment } from "./render/Environment";
import { AoEffect } from "./render/AoEffect";
import { ShaderGate } from "./render/ShaderGate";
import { setProceduralAnisotropy } from "./render/proceduralMaps";
import { Measure3D } from "./Measure3D";
import { UnderlayView } from "./UnderlayView";
import { WalkControls } from "./WalkControls";

// Room around the flat in plan view for the dimension lines, in metres.
const PLAN_MARGIN = 2.2;

// The ground under the viewed level and the top of the house (roofs
// included), in metres in the 3D view, for framing it.
function heights(shell: Shell | null, level: string): { ground: number; top: number } {
  if (!shell) return { ground: 0, top: 3 };
  const ground = -M(levelById(shell, level).elevation);
  const wallTop = (levelId: string | undefined) => {
    const l = levelById(shell, levelId);
    return l.elevation + (l.height ?? shell.wallHeight);
  };
  const top = Math.max(
    ...levelsOf(shell).map((l) => wallTop(l.id)),
    ...shell.roofs.map((r) => wallTop(r.level) + roofRise(r) + roofThickness(r)),
  );
  return { ground, top: ground + M(top) };
}

// Eye height of the photo camera above the garden, metres (raised to see
// over fences).
const PHOTO_EYE = 1.7;

// The photo camera (ui/photoState.ts): at eye level, looking level, the
// picture shifted up or down (a view offset, like a shift lens) to take in the
// house from the ground to the roof's ridge. Orbiting keeps it level.
function PhotoCamera({ on }: { on: boolean }) {
  const presenting = useOdaja((s) => s.presenting);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const invalidate = useThree((s) => s.invalidate);
  const frame = useRef<{ ground: number; top: number; eye: number } | null>(null);

  useEffect(() => {
    if (!presenting) usePhoto.getState().setPhoto(false);
  }, [presenting]);

  useEffect(() => {
    if (!on || !controls || !(camera instanceof THREE.PerspectiveCamera)) return;
    const state = useOdaja.getState();
    const shell = state.wholeShell ?? state.shell;
    const b = shell ? shellBounds(shell) : null;
    if (!b) return;
    const { ground, top } = heights(shell, state.level);
    // A little above the garden's fences and hedges, so one close by
    // doesn't hide the house.
    const fences = shell?.fences.map((f) => M(fenceHeight(f))) ?? [];
    const eye = ground + Math.min(2.6, Math.max(PHOTO_EYE, ...fences.map((h) => h + 0.5)));
    frame.current = { ground, top, eye };
    const target = new THREE.Vector3(M((b.minX + b.maxX) / 2), eye, M((b.minY + b.maxY) / 2));
    // Keep the direction it's looked at from.
    const dir = camera.position.clone().sub(controls.target).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0.65, 0, 1);
    dir.normalize();
    const radius = Math.hypot(M(b.maxX - b.minX), M(b.maxY - b.minY)) / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tanH = tanV * camera.aspect;
    const distance = Math.max(radius / (tanH * 0.85) + radius, (top - ground) / (2 * tanV * 0.8) + radius);
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(dir, distance);
    controls.update();
    invalidate();
    return () => {
      frame.current = null;
      camera.clearViewOffset();
      // Back to the usual view of the whole house.
      useOdaja.setState((s) => ({ frameRequest: s.frameRequest + 1 }));
      invalidate();
    };
  }, [on, controls, camera, invalidate]);

  // The shift follows the distance (zooming in or out).
  useFrame(({ size }) => {
    const f = frame.current;
    if (!on || !f || !controls || !(camera instanceof THREE.PerspectiveCamera)) return;
    const distance = Math.hypot(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const centre = ((f.ground + f.top) / 2 - f.eye) / (distance * tanV);
    const offsetY = Math.round((-centre * size.height) / 2);
    const view = camera.view;
    if (!view || view.offsetY !== offsetY || view.fullWidth !== size.width || view.fullHeight !== size.height) {
      camera.setViewOffset(size.width, size.height, 0, offsetY, size.width, size.height);
    }
  });
  return null;
}

function CameraRig() {
  const viewMode = useOdaja((s) => s.viewMode);
  const presenting = useOdaja((s) => s.presenting);
  const frameRequest = useOdaja((s) => s.frameRequest);
  const shell = useOdaja((s) => s.shell);
  // Scenes with their own walls can be anywhere on the plan.
  const shellPath = useOdaja((s) => s.shellPath);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const underlay = useOdaja((s) => s.project?.underlay);
  const hasShell = shell !== null;
  const hasUnderlay = Boolean(underlay);

  // Frame something on request (the shape editor focusing on an object).
  const focus = useOdaja((s) => s.focus);
  useEffect(() => {
    if (!focus || !controls || viewMode !== "3d" || presenting) return;
    const [x, y, z] = focus.center;
    controls.target.set(x, y, z);
    const d = focus.radius * 1.5;
    camera.position.set(x + d * 0.5, y + d * 0.95, z + d * 0.75);
    controls.update();
    invalidate();
  }, [focus, controls, camera, viewMode, presenting, invalidate]);

  useEffect(() => {
    planCamera.camera = camera;
    planCamera.controls = controls;
  }, [camera, controls]);

  // Frame the whole flat when the view or the walls' file changes (not on
  // every resize or edit).
  useEffect(() => {
    if (!controls || viewMode === "walk") return;
    // Plan frames the whole site; 3D frames the house so it does not shrink
    // inside a large garden. With neither, fall back to the plan background.
    const state = useOdaja.getState();
    const framingShell = presenting ? state.wholeShell ?? shell : shell;
    const b = framingShell
      ? (viewMode === "plan" ? siteBounds(framingShell) : shellBounds(framingShell))
      : (underlay ? underlayBounds(underlay) : null);
    const [cx, cz] = b ? [M((b.minX + b.maxX) / 2), M((b.minY + b.maxY) / 2)] : [0, 0];
    const [w, d] = b ? [M(b.maxX - b.minX), M(b.maxY - b.minY)] : [10, 10];
    controls.target.set(cx, 0, cz);
    if (camera instanceof THREE.OrthographicCamera) {
      // A tiny offset keeps "north" (-z) pointing up the screen.
      camera.position.set(cx, 50, cz + 0.0001);
      camera.zoom = Math.min(size.width / (w + 2 * PLAN_MARGIN), size.height / (d + 2 * PLAN_MARGIN));
      camera.updateProjectionMatrix();
    } else if (presenting && viewMode === "3d" && camera instanceof THREE.PerspectiveCamera) {
      // Fit all building corners, including upper storeys and the roof, with
      // a little landscape. This runs on entry, not during orbit or resizing.
      const { ground, top } = heights(framingShell, state.level);
      const target = new THREE.Vector3(cx, ground + 1.2, cz);
      const direction = new THREE.Vector3(0.65, 0.38, 1).normalize();
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
      const up = new THREE.Vector3().crossVectors(direction, right);
      camera.fov = 40;
      // The layout has already changed, before R3F's resize observer fires.
      const host = gl.domElement.parentElement;
      const aspect = host ? host.clientWidth / Math.max(1, host.clientHeight) : size.width / size.height;
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const tanH = tanV * aspect;
      let distance = 5;
      for (const x of [-w / 2 - 0.6, w / 2 + 0.6]) {
        for (const z of [-d / 2 - 0.6, d / 2 + 0.6]) {
          for (const y of [ground, top]) {
            const corner = new THREE.Vector3(x, y - target.y, z);
            distance = Math.max(distance, corner.dot(direction) + 1.15 * Math.max(Math.abs(corner.dot(right)) / tanH, Math.abs(corner.dot(up)) / tanV));
          }
        }
      }
      controls.target.copy(target);
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.updateProjectionMatrix();
    } else {
      const reach = Math.max(w, d) * 1.05 * 1.15;
      // A lower architectural 3/4 angle: the house reads as a building instead
      // of a plan viewed from directly above.
      camera.position.set(cx + reach * 0.45, reach * 0.55, cz + reach * 1.15);
    }
    controls.update();
    invalidate();
  }, [viewMode, frameRequest, shellPath, controls, camera, hasShell, hasUnderlay, presenting, invalidate]);

  return null;
}

// Gives screenshot code access to the renderer, scene and camera.
function RegisterViewport() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    Object.assign(viewport, { gl, scene, camera });
  }, [gl, scene, camera]);
  return null;
}

// Publishes the plan camera so the SVG dimension overlay can follow pan/zoom.
function PlanViewSync() {
  const setPlanView = useOdaja((s) => s.setPlanView);
  useFrame(({ camera, size }) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const current = useOdaja.getState().planView;
    const next = { centerX: camera.position.x, centerZ: camera.position.z, zoom: camera.zoom, width: size.width, height: size.height };
    if (
      !current ||
      current.centerX !== next.centerX ||
      current.centerZ !== next.centerZ ||
      current.zoom !== next.zoom ||
      current.width !== next.width ||
      current.height !== next.height
    ) {
      setPlanView(next);
    }
  });
  return null;
}

// Shadow maps only depend on geometry and lights, never camera orbit. Disable
// per-frame autoUpdate and refresh only when scene/light state changes.
function ShadowUpdater() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const shell = useOdaja((s) => s.shell);
  const wholeShell = useOdaja((s) => s.wholeShell);
  const scene = useOdaja((s) => s.scene);
  const level = useOdaja((s) => s.level);
  const viewMode = useOdaja((s) => s.viewMode);
  const wallsCut = useOdaja((s) => s.wallsCut);
  const showRoofs = useOdaja((s) => s.showRoofs);
  const editingObjectId = useOdaja((s) => s.editingObjectId);
  const dragPreview = useOdaja((s) => s.dragPreview);
  const lampsOn = useLamps((s) => s.on);
  const sunOn = useSun((s) => s.on);
  const sunDay = useSun((s) => s.day);
  const sunMinutes = useSun((s) => s.minutes);

  useEffect(() => {
    setProceduralAnisotropy(gl.capabilities.getMaxAnisotropy());
    // Skip synchronous getProgramInfoLog / getShaderInfoLog stalls in production
    // builds so shader compilation doesn't block the main thread on the GPU.
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    gl.shadowMap.autoUpdate = false;
    gl.transmissionResolutionScale = 0.5;
    gl.shadowMap.needsUpdate = true;
    invalidate();
    return () => {
      gl.shadowMap.autoUpdate = true;
      gl.transmissionResolutionScale = 1;
    };
  }, [gl, invalidate]);

  const lastDragShadow = useRef(0);

  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, shell, wholeShell, scene, level, viewMode, wallsCut, showRoofs, editingObjectId, lampsOn, sunOn, sunDay, sunMinutes]);

  // Throttle shadow-map re-renders while dragging furniture (100 Hz mousemove
  // would otherwise rebuild all point-light cube maps + sun shadows every frame);
  // always flush immediately when the drag ends.
  useEffect(() => {
    const now = performance.now();
    if (!dragPreview || now - lastDragShadow.current >= 50) {
      lastDragShadow.current = now;
      gl.shadowMap.needsUpdate = true;
      invalidate();
    }
  }, [gl, invalidate, dragPreview]);

  return null;
}

export function Viewport() {
  const presenting = useOdaja((s) => s.presenting);
  const select = useOdaja((s) => s.select);
  const plan = useOdaja((s) => s.viewMode === "plan");
  const structure = useOdaja((s) => s.mode === "structure");
  const walk = useOdaja((s) => s.viewMode === "walk");
  const sunPlaying = useSun((s) => s.playing);
  const theme = useSceneTheme();
  useEffect(() => applyPlanTheme(theme), [theme]);
  // The grid is the ground: under the viewed level when it's an upper one.
  // A plot is the ground instead (the grid would show through a pool).
  const ground = useOdaja((s) => (s.wholeShell ? -M(levelById(s.wholeShell, s.level).elevation) : 0));
  const hasPlot = useOdaja((s) => Boolean(s.wholeShell?.plot));
  const photo = usePhoto((s) => s.photo) && presenting && !plan && !walk;
  return (
    <Canvas frameloop={walk || sunPlaying ? "always" : "demand"} shadows="percentage" dpr={[1, 1.5]} onPointerMissed={() => {
        if (performance.now() - gizmo.lastUsed < 300) return;
        if (useOdaja.getState().measuring) return;
        // In the shape editor a click on empty space clears the part selection.
        if (useOdaja.getState().editingObjectId) useOdaja.getState().selectParts([]);
        else select(null);
      }}>
      <ShadowUpdater />
      <ShaderGate />
      <PerspectiveCamera makeDefault={!plan} fov={presenting ? 40 : 45} near={0.05} far={2000} />
      <OrthographicCamera makeDefault={plan} near={0.1} far={200} />
      <Lights theme={theme} plan={plan} walk={walk} />
      <Environment />
      <AoEffect />
      {!presenting && !plan && !walk && !hasPlot && (
        <Grid args={[60, 60]} cellSize={0.1} sectionSize={1} cellColor={theme.gridCell} sectionColor={theme.gridSection} fadeDistance={40} position={[0, ground - 0.02, 0]} infiniteGrid />
      )}
      <ShellView />
      {!presenting && <UnderlayView />}
      <ObjectsView />
      {!presenting && <ShapeEditorView />}
      {!presenting && <Measure3D ground={ground} />}
      {walk && <WalkControls />}
      <OrbitControls
        makeDefault
        enabled={presenting || (!structure && !walk)}
        enableRotate={!plan}
        enablePan={!photo}
        zoomSpeed={plan ? 2 : 1}
        minPolarAngle={photo ? Math.PI / 2 : 0}
        maxPolarAngle={photo ? Math.PI / 2 : Math.PI / 2 - 0.05}
        mouseButtons={
          plan
            ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
            : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
        }
      />
      <CameraRig />
      <PhotoCamera on={photo} />
      <RegisterViewport />
      {plan && <PlanViewSync />}
    </Canvas>
  );
}
