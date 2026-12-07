/**
 * v0.7 sketch — landing / share 3D cover scene (three.js, bundled locally; NEVER imported by API/Action).
 * Uses the SAME `buildCoverMesh` + `COVER_CAMERA` as the README still, so the README frame is one
 * camera of this scene. Drag to orbit (limited). Reduced motion or no WebGL → static still.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { buildCoverMesh, COVER_CAMERA, COVER_LIGHT, CANONICAL_BOX, cameraBasis, centroid, projectPoint, shadeFactor, wallDepthShade, type CoverMesh, type MeshFace, type Vec3 } from "../core/cover-mesh.js";
import { coverSceneLabels, faceFill, hexToRgb, palette3d, tickStyle } from "../core/cover-3d-render.js";
import { chooseCoverSceneMode, easeOutCubic } from "../core/cover-scene-mode.js";
import type { CoverArc } from "../core/cover.js";
import { resolveTheme } from "../core/themes.js";

export interface SceneInput {
  arc: CoverArc;
  now: string;
  /** Static still (README SVG) used for reduced-motion / no-WebGL fallback. */
  stillUrl: string;
  fullName: string;
}

function triangulate(f: MeshFace): number[] {
  const pts = f.pts;
  if (pts.length === 3) return [0, 1, 2];
  if (pts.length === 4) return [0, 1, 2, 0, 2, 3];
  // Planar non-convex profile: drop the dominant normal axis and use three's earcut.
  const n = f.normal.map(Math.abs);
  const drop = n[0]! >= n[1]! && n[0]! >= n[2]! ? 0 : n[1]! >= n[2]! ? 1 : 2;
  const keep = [0, 1, 2].filter((i) => i !== drop) as [number, number];
  const contour = pts.map((p) => new THREE.Vector2(p[keep[0]], p[keep[1]]));
  return THREE.ShapeUtils.triangulateShape(contour, []).flat();
}

function bakedColor(f: MeshFace, pal: ReturnType<typeof palette3d>): [number, number, number] {
  const c = centroid(f.pts);
  const isColumn = f.role === "column" || f.role === "column-lit" || f.role === "chasm";
  const shade = isColumn ? shadeFactor(f.normal) : wallDepthShade(c, f.normal);
  const [r, g, b] = hexToRgb(faceFill(f, pal, shade));
  return [r / 255, g / 255, b / 255];
}

function geometryFor(faces: MeshFace[], pal: ReturnType<typeof palette3d>, origin: Vec3 = [0, 0, 0]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const f of faces) {
    const rgb = bakedColor(f, pal);
    const idx = triangulate(f);
    // Keep winding consistent with the outward normal.
    for (let i = 0; i < idx.length; i += 3) {
      const tri = [idx[i]!, idx[i + 1]!, idx[i + 2]!].map((k) => f.pts[k]!);
      const e1 = [tri[1]![0] - tri[0]![0], tri[1]![1] - tri[0]![1], tri[1]![2] - tri[0]![2]];
      const e2 = [tri[2]![0] - tri[0]![0], tri[2]![1] - tri[0]![1], tri[2]![2] - tri[0]![2]];
      const cn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      if (cn[0]! * f.normal[0] + cn[1]! * f.normal[1] + cn[2]! * f.normal[2] < 0) tri.reverse();
      for (const p of tri) {
        pos.push(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
        nor.push(...f.normal);
        col.push(...rgb);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function showStill(host: HTMLElement, input: SceneInput, reason: string): void {
  host.innerHTML = "";
  const img = document.createElement("img");
  img.src = input.stillUrl;
  img.alt = `${input.fullName} project cover`;
  img.style.width = "100%";
  img.dataset.rbcStill = reason;
  host.appendChild(img);
  host.dataset.rbcMode = "static";
}

/** Mount a cover scene into `host`. Options `t` (fixed progress) and `az` (azimuth deg) are for headless frames. */
export function mountCoverScene(host: HTMLElement, input: SceneInput, opts: { t?: number; az?: number; forceStatic?: boolean } = {}): void {
  const reducedMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const choice = chooseCoverSceneMode({ reducedMotion, webgl: hasWebGL(), forceStatic: opts.forceStatic });
  if (choice.mode === "static") return showStill(host, input, choice.reason);

  const mesh: CoverMesh = buildCoverMesh(input.arc, new Date(input.now));
  const pal = palette3d(input.arc.structure, resolveTheme("dark"));
  const width = host.clientWidth || 840;
  const height = host.clientHeight || Math.round(width * 0.52);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch {
    return showStill(host, input, "no-webgl");
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(width, height);
  renderer.setClearColor(pal.bg);
  host.innerHTML = "";
  host.style.position = host.style.position || "relative";
  host.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.setSize(width, height);
  labels.domElement.style.position = "absolute";
  labels.domElement.style.left = "0";
  labels.domElement.style.top = "0";
  labels.domElement.style.pointerEvents = "none";
  host.appendChild(labels.domElement);
  host.dataset.rbcMode = "scene";

  const scene = new THREE.Scene();
  // Lighting is baked into vertex colours with the same faceFill / wallDepthShade
  // as the README still, so the rest pose is the still. A dummy light keeps
  // three.js happy without relighting the mesh.
  scene.add(new THREE.AmbientLight(0xffffff, 1));
  const baked = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide });

  type Anim = { obj: THREE.Object3D; kind: "riseY" | "growY" | "sink" | "splitX" | "emergeX" | "fade"; from: number; delay: number };
  const anims: Anim[] = [];
  const root = new THREE.Group();
  scene.add(root);

  for (const lab of coverSceneLabels(input.arc, mesh, pal)) {
    const el = document.createElement("div");
    el.textContent = lab.text;
    el.dataset.rbcLabel = lab.role;
    if (lab.lookAt) el.dataset.rbcLookat = "1";
    el.style.cssText = [
      "font: 12px ui-monospace, Menlo, monospace",
      "color: " + lab.color,
      "white-space: nowrap",
      "text-shadow: 0 0 6px rgba(0,0,0,0.85)",
      lab.letterSpacing ? "letter-spacing: " + lab.letterSpacing + "px" : "",
      lab.role === "axis" || lab.role === "gap-from" || lab.role === "gap-to" ? "transform: translate(-50%, 14px)" : "transform: translate(-50%, -120%)",
      lab.role === "look-at" || lab.role === "turning-point" || lab.role === "last-release" ? "font-size: 13px" : "",
      lab.role === "cut" || lab.role === "quiet-field" ? "font-size: 14px" : "",
    ].filter(Boolean).join(";");
    const obj = new CSS2DObject(el);
    // CSS2DRenderer overwrites element.transform, so year labels drop in world space
    // (below the slab) rather than by a CSS offset that would not stick.
    const lift = lab.lookAt ? 2.4 : lab.role === "axis" ? -5.5 : 0;
    obj.position.set(lab.at[0], lab.at[1] + lift, lab.at[2]);
    scene.add(obj);
  }

  // Group faces: columns per solid (each grows from its own base), terrain per part+role.
  const bySolid = new Map<number, MeshFace[]>();
  const byPartRole = new Map<string, MeshFace[]>();
  for (const f of mesh.faces) {
    if (f.solid !== undefined) bySolid.set(f.solid, [...(bySolid.get(f.solid) ?? []), f]);
    else byPartRole.set(`${f.part}|${f.role}`, [...(byPartRole.get(`${f.part}|${f.role}`) ?? []), f]);
  }
  const partGroups = new Map<string, THREE.Group>();
  const groupFor = (part: string) => {
    let g = partGroups.get(part);
    if (!g) {
      g = new THREE.Group();
      g.name = part;
      partGroups.set(part, g);
      root.add(g);
    }
    return g;
  };
  for (const [key, faces] of byPartRole) {
    const [part, role] = key.split("|") as [string, keyof typeof pal.roles];
    const m = new THREE.Mesh(geometryFor(faces, pal), baked);
    groupFor(part).add(m);
  }
  let k = 0;
  for (const faces of bySolid.values()) {
    const base: Vec3 = [Math.min(...faces.flatMap((f) => f.pts.map((p) => p[0]))), Math.min(...faces.flatMap((f) => f.pts.map((p) => p[1]))), 0];
    const m = new THREE.Mesh(geometryFor(faces, pal, base), baked.clone());
    m.position.set(base[0], base[1], base[2]);
    groupFor(faces[0]!.part).add(m);
    anims.push({ obj: m, kind: "growY", from: 0.02, delay: 0.35 + 0.4 * (k++ / Math.max(1, bySolid.size)) });
  }

  // Structure-specific motion (the still = progress 1).
  const plateau = partGroups.get("plateau");
  if (plateau) {
    plateau.position.y = mesh.floorY;
    plateau.children.forEach((c) => (c.position.y -= mesh.floorY));
    anims.push({ obj: plateau, kind: "riseY", from: 0.05, delay: 0 });
  }
  const field = partGroups.get("field");
  if (field) anims.push({ obj: field, kind: "sink", from: 9, delay: 0.55 });
  const right = partGroups.get("right");
  if (right && mesh.turning.gapLeftX !== undefined && mesh.turning.gapRightX !== undefined)
    anims.push({ obj: right, kind: "splitX", from: -(mesh.turning.gapRightX - mesh.turning.gapLeftX), delay: 0.3 });
  const ridge = partGroups.get("ridge");
  if (ridge) anims.push({ obj: ridge, kind: "emergeX", from: 0.15, delay: 0 });

  if (mesh.ticks.length) {
    const pos: number[] = [];
    const col: number[] = [];
    for (const t of mesh.ticks) {
      const { color, opacity } = tickStyle(t, pal);
      const [r, g, b] = hexToRgb(color);
      const rgb: [number, number, number] = [(r / 255) * opacity + 0 * (1 - opacity), (g / 255) * opacity, (b / 255) * opacity];
      // premultiply-ish into the dark background so opacity is baked (LineBasic has limited alpha)
      const [br, bg, bb] = hexToRgb(pal.bg);
      const mix = (c: number, k: number) => c * opacity + (k / 255) * (1 - opacity);
      const out: [number, number, number] = [mix(r / 255, br), mix(g / 255, bg), mix(b / 255, bb)];
      pos.push(...t.a, ...t.b);
      col.push(...out, ...out);
      void rgb;
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true })));
  }

  const camera = new THREE.PerspectiveCamera(COVER_CAMERA.fovDeg, width / height, 1, 1000);
  camera.position.set(...COVER_CAMERA.eye);
  camera.up.set(...COVER_CAMERA.up);
  const target = new THREE.Vector3(...COVER_CAMERA.target);
  camera.lookAt(target);
  // Frame like the still: canonical box width fills ~92% of the view.
  const b = cameraBasis(COVER_CAMERA);
  const xs: number[] = [];
  for (const x of [CANONICAL_BOX.min[0], CANONICAL_BOX.max[0]])
    for (const y of [CANONICAL_BOX.min[1], CANONICAL_BOX.max[1]])
      for (const z of [CANONICAL_BOX.min[2], CANONICAL_BOX.max[2]]) xs.push(projectPoint([x, y, z], b).x);
  camera.zoom = (1.84 * camera.aspect) / (Math.max(...xs) - Math.min(...xs));
  camera.updateProjectionMatrix();

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
  controls.minAzimuthAngle = sph.theta - 0.45;
  controls.maxAzimuthAngle = sph.theta + 0.45;
  controls.minPolarAngle = Math.max(0.2, sph.phi - 0.35);
  controls.maxPolarAngle = Math.min(Math.PI / 2 - 0.05, sph.phi + 0.25);
  if (opts.az !== undefined) {
    sph.theta += (opts.az * Math.PI) / 180;
    camera.position.copy(new THREE.Vector3().setFromSpherical(sph).add(target));
    camera.lookAt(target);
  }
  controls.update();

  const apply = (p: number) => {
    for (const a of anims) {
      const e = easeOutCubic((p - a.delay) / 0.55);
      if (a.kind === "riseY" || a.kind === "growY") a.obj.scale.y = a.from + (1 - a.from) * e;
      if (a.kind === "sink") a.obj.position.y = a.from * (1 - e);
      if (a.kind === "splitX") a.obj.position.x = a.from * (1 - e);
      if (a.kind === "emergeX") a.obj.scale.x = a.from + (1 - a.from) * e;
    }
  };
  const start = performance.now();
  const tick = () => {
    const p = opts.t !== undefined ? opts.t : Math.min(1, (performance.now() - start) / 2200);
    apply(p);
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    requestAnimationFrame(tick);
  };
  tick();
  host.dataset.rbcReady = "1";
}

(globalThis as unknown as { RBCCoverScene: unknown }).RBCCoverScene = { mountCoverScene };
