import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  COMPARE_PRESETS,
  MAX_COMPARE_SLOTS,
  computeCompareCameraFrame,
  computeLineupLayout,
  computeRulerHeights,
  parseCompareIds,
  type CompareCameraAngle,
  type LandmarkDimension,
  type LineupLayout,
} from "./compareLayout";
import { SkyEnvironmentManager, type SkyEnvPhase } from "./envReflection";
import { loadLandmarkBuilder } from "./landmarks";
import { isSharedSurfaceTexture, loadSurfaceKit, type SurfaceKit } from "./surfaces";
import { WONDERS, type Wonder, type WonderCategory } from "./wonders";
import {
  applyDomI18n,
  buildLocalizedHref,
  getCategoryFullLabel,
  getWonderDisplayName,
  initI18n,
  loadLocaleContent,
  mountLanguageSwitcher,
  onLocaleChange,
  t,
} from "./i18n";

const SLOT_COLORS = ["#6cb4ff", "#ffb366", "#7fe3a8", "#d79bff"];



const CATEGORY_ORDER: WonderCategory[] = ["skyline", "ancient", "megastructure", "infrastructure", "scifi"];

interface LoadedSlot {
  id: string;
  wonder: Wonder;
  group: THREE.Group;
  setNightMode?: (on: boolean) => void;
  updateAnimation?: (dt: number, isNight: boolean) => void;
  dimension: LandmarkDimension;
}

const stage = document.getElementById("stage") as HTMLElement;
const overlayLabels = document.getElementById("overlay-labels") as HTMLElement;
const presetBar = document.getElementById("preset-bar") as HTMLElement;
const drawerPresetBar = document.getElementById("drawer-preset-bar") as HTMLElement | null;
const sidebarEl = document.getElementById("compare-sidebar") as HTMLElement | null;
const btnToggleSidebar = document.getElementById("btn-toggle-sidebar") as HTMLButtonElement | null;
const slotListEl = document.getElementById("slot-list") as HTMLElement;
const btnAddSlot = document.getElementById("btn-add-slot") as HTMLButtonElement;
const lineupSummaryEl = document.getElementById("lineup-summary") as HTMLElement;
const statusPillEl = document.getElementById("status-pill") as HTMLElement;
const envGroup = document.getElementById("env-group") as HTMLElement;
const camGroup = document.getElementById("cam-group") as HTMLElement;
const btnRuler = document.getElementById("btn-ruler") as HTMLButtonElement;

const wonderById = new Map<string, Wonder>(WONDERS.map((w) => [w.id, w]));
const validIds = new Set<string>(WONDERS.map((w) => w.id));

const params = new URLSearchParams(window.location.search);
let selectedIds = parseCompareIds(params.get("ids"), validIds, COMPARE_PRESETS[0].ids);
const rawEnv = params.get("time");
let currentEnv: SkyEnvPhase =
  rawEnv === "dawn" || rawEnv === "dusk" || rawEnv === "night" ? rawEnv : "day";
let currentAngle: CompareCameraAngle = "perspective";
let showRuler = true;

const isTouchDevice =
  typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
const maxPixelRatio = isTouchDevice ? 1.5 : 2;
const statusDefaultKey = () => (isTouchDevice ? "compare.statusDefaultTouch" : "compare.statusDefault");
const statusReadyKey = () => (isTouchDevice ? "compare.statusReadyTouch" : "compare.statusReady");

// Three.js scene and renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
renderer.setSize(stage.clientWidth, stage.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
stage.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x162236);
scene.fog = new THREE.Fog(0x162236, 4200, 14000);

const camera = new THREE.PerspectiveCamera(40, stage.clientWidth / Math.max(1, stage.clientHeight), 1, 25000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 20;
controls.maxDistance = 12000;

// Lighting system + procedural sky PMREM environment reflections
const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.0);
sunLight.position.set(420, 760, 560);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x9fc4ff, 0.55);
fillLight.position.set(-480, 320, -420);
scene.add(fillLight);

const hemiLight = new THREE.HemisphereLight(0xb8d6ff, 0x363d4a, 0.8);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.22);
scene.add(ambientLight);

const skyEnv = new SkyEnvironmentManager(renderer, scene);

// Unified horizon baseplate and metric grid
const groundPlane = new THREE.Mesh(
  new THREE.CircleGeometry(7500, 72),
  new THREE.MeshStandardMaterial({
    color: 0x1b2332,
    roughness: 0.92,
    metalness: 0.06,
  }),
);
groundPlane.rotation.x = -Math.PI / 2;
groundPlane.position.y = -0.35;
scene.add(groundPlane);

const gridMajor = new THREE.GridHelper(4000, 40, 0x45628d, 0x26344a);
gridMajor.position.y = -0.15;
scene.add(gridMajor);

const lineupRoot = new THREE.Group();
scene.add(lineupRoot);

const rulerGroup = new THREE.Group();
scene.add(rulerGroup);

let surfaceKitPromise: Promise<SurfaceKit> | null = null;
let activeSurfaceKit: SurfaceKit | null = null;
let loadedSlots: LoadedSlot[] = [];
let currentLayout: LineupLayout = { placements: [], totalWidth: 0, maxHeight: 0, maxDepth: 0 };
let loadGeneration = 0;

interface GroundLabelBinding {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
}
interface RulerLabelBinding {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
}
let groundBindings: GroundLabelBinding[] = [];
let rulerBindings: RulerLabelBinding[] = [];

function getSurfaceKit(): Promise<SurfaceKit> {
  if (!surfaceKitPromise) {
    surfaceKitPromise = loadSurfaceKit().then((kit) => {
      activeSurfaceKit = kit;
      return kit;
    });
  }
  return surfaceKitPromise;
}

function syncUrl(): void {
  const next = new URL(window.location.href);
  next.searchParams.set("ids", selectedIds.join(","));
  next.searchParams.set("time", currentEnv);
  window.history.replaceState(null, "", next.toString());
}

function applyEnvironment(phase: SkyEnvPhase): void {
  currentEnv = phase;
  const isNight = phase === "night";

  const envConfig: Record<
    SkyEnvPhase,
    {
      bg: number;
      ground: number;
      sunColor: number;
      sunInt: number;
      sunPos: [number, number, number];
      fillColor: number;
      fillInt: number;
      hemiSky: number;
      hemiGround: number;
      hemiInt: number;
      ambInt: number;
      exposure: number;
    }
  > = {
    day: {
      bg: 0x1a2840,
      ground: 0x202a3b,
      sunColor: 0xfff5e4,
      sunInt: 2.05,
      sunPos: [420, 780, 540],
      fillColor: 0x9ec4ff,
      fillInt: 0.55,
      hemiSky: 0xbcd8ff,
      hemiGround: 0x3b4452,
      hemiInt: 0.82,
      ambInt: 0.24,
      exposure: 1.12,
    },
    dawn: {
      bg: 0x202c44,
      ground: 0x1d2534,
      sunColor: 0xffd5a6,
      sunInt: 1.75,
      sunPos: [820, 260, 480],
      fillColor: 0x7ea6df,
      fillInt: 0.48,
      hemiSky: 0xf4c29a,
      hemiGround: 0x293242,
      hemiInt: 0.72,
      ambInt: 0.2,
      exposure: 1.1,
    },
    dusk: {
      bg: 0x251f33,
      ground: 0x1f1c29,
      sunColor: 0xffad6b,
      sunInt: 1.8,
      sunPos: [-820, 240, 520],
      fillColor: 0x6f84c2,
      fillInt: 0.44,
      hemiSky: 0xf09f68,
      hemiGround: 0x2a2430,
      hemiInt: 0.68,
      ambInt: 0.18,
      exposure: 1.12,
    },
    night: {
      bg: 0x09101d,
      ground: 0x0f1624,
      sunColor: 0x8db5ec,
      sunInt: 0.52,
      sunPos: [460, 620, 480],
      fillColor: 0x325180,
      fillInt: 0.26,
      hemiSky: 0x2a4878,
      hemiGround: 0x090d16,
      hemiInt: 0.45,
      ambInt: 0.12,
      exposure: 1.04,
    },
  };

  const cfg = envConfig[phase];
  (scene.background as THREE.Color).setHex(cfg.bg);
  if (scene.fog instanceof THREE.Fog) {
    scene.fog.color.setHex(cfg.bg);
  }
  (groundPlane.material as THREE.MeshStandardMaterial).color.setHex(cfg.ground);
  sunLight.color.setHex(cfg.sunColor);
  sunLight.intensity = cfg.sunInt;
  sunLight.position.set(...cfg.sunPos);
  fillLight.color.setHex(cfg.fillColor);
  fillLight.intensity = cfg.fillInt;
  hemiLight.color.setHex(cfg.hemiSky);
  hemiLight.groundColor.setHex(cfg.hemiGround);
  hemiLight.intensity = cfg.hemiInt;
  ambientLight.intensity = cfg.ambInt;
  renderer.toneMappingExposure = cfg.exposure;

  skyEnv.setPhase(phase);

  for (const slot of loadedSlots) {
    slot.setNightMode?.(isNight);
  }

  for (const btn of envGroup.querySelectorAll<HTMLButtonElement>(".pill-btn")) {
    btn.classList.toggle("active", btn.dataset.env === phase);
  }
  syncUrl();
}

function rebuildRuler(layout: LineupLayout): void {
  while (rulerGroup.children.length > 0) {
    const child = rulerGroup.children[0];
    rulerGroup.remove(child);
    if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  }
  for (const b of rulerBindings) b.el.remove();
  rulerBindings = [];

  rulerGroup.visible = showRuler;
  if (!showRuler || layout.placements.length === 0) return;

  const halfW = Math.max(layout.totalWidth * 0.58, 90);
  const backZ = -(layout.maxDepth * 0.58 + 30);
  const ticks = computeRulerHeights(layout.maxHeight);

  const lineMat = new THREE.LineBasicMaterial({
    color: 0x7cb8ff,
    transparent: true,
    opacity: 0.34,
  });

  // Left and right vertical ruler posts
  const topY = ticks[ticks.length - 1] ?? Math.max(layout.maxHeight, 50);
  for (const sideX of [-halfW, halfW]) {
    const postGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sideX, 0, backZ),
      new THREE.Vector3(sideX, topY, backZ),
    ]);
    rulerGroup.add(new THREE.Line(postGeo, lineMat));
  }

  for (const h of ticks) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW, h, backZ),
      new THREE.Vector3(halfW, h, backZ),
    ]);
    rulerGroup.add(new THREE.Line(geo, lineMat));

    const tag = document.createElement("div");
    tag.className = "ruler-tag";
    tag.textContent = `${h} m`;
    overlayLabels.append(tag);
    rulerBindings.push({
      el: tag,
      worldPos: new THREE.Vector3(-halfW - 4, h, backZ),
    });
  }
}

function rebuildGroundLabels(slots: LoadedSlot[], layout: LineupLayout): void {
  for (const b of groundBindings) b.el.remove();
  groundBindings = [];

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const placement = layout.placements[i];
    if (!placement) continue;

    const tag = document.createElement("div");
    tag.className = "ground-tag";
    tag.style.borderColor = `${SLOT_COLORS[i % SLOT_COLORS.length]}66`;
    tag.innerHTML = `<strong>${getWonderDisplayName(slot.wonder)}</strong><span>${t("compare.heightBadge", { h: Math.round(placement.height) })}</span>`;
    overlayLabels.append(tag);

    groundBindings.push({
      el: tag,
      worldPos: new THREE.Vector3(placement.x, 0, placement.depth * 0.5 + 10),
    });
  }
}

function frameCamera(angle: CompareCameraAngle): void {
  currentAngle = angle;
  for (const btn of camGroup.querySelectorAll<HTMLButtonElement>("[data-angle]")) {
    btn.classList.toggle("active", btn.dataset.angle === angle);
  }
  const frame = computeCompareCameraFrame(
    currentLayout,
    angle,
    camera.fov,
    stage.clientWidth / Math.max(1, stage.clientHeight),
  );
  camera.position.set(...frame.position);
  controls.target.set(...frame.target);
  controls.update();
}

const OWNED_TEXTURE_KEYS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "emissiveMap",
  "aoMap",
  "bumpMap",
  "alphaMap",
  "displacementMap",
  "lightMap",
  "specularMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
] as const;

function disposeGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  group.traverse((obj) => {
    const renderable = obj as THREE.Mesh | THREE.Line | THREE.Points;
    if (renderable.geometry) {
      geometries.add(renderable.geometry);
    }
    const mat = (renderable as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m) materials.add(m);
      }
    } else if (mat) {
      materials.add(mat);
    }
  });

  for (const mat of materials) {
    const record = mat as unknown as Record<string, unknown>;
    for (const key of OWNED_TEXTURE_KEYS) {
      const val = record[key];
      if (val instanceof THREE.Texture && !isSharedSurfaceTexture(val, activeSurfaceKit)) {
        textures.add(val);
      }
    }
    mat.dispose();
  }

  for (const tex of textures) {
    tex.dispose();
  }

  for (const geo of geometries) {
    geo.dispose();
  }
}

function setSidebarOpen(open: boolean): void {
  sidebarEl?.classList.toggle("is-open", open);
  btnToggleSidebar?.setAttribute("aria-expanded", String(open));
}

function renderPresetsInto(container: HTMLElement | null): void {
  if (!container) return;
  container.innerHTML = "";
  const key = selectedIds.join(",");
  for (const preset of COMPARE_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill-btn";
    btn.textContent = t(preset.labelKey);
    btn.title = preset.ids.map((id) => { const w = wonderById.get(id); return w ? getWonderDisplayName(w) : id; }).join(" · ");
    if (preset.ids.join(",") === key) {
      btn.classList.add("active");
    }
    btn.addEventListener("click", () => {
      selectedIds = [...preset.ids];
      if (container === drawerPresetBar) setSidebarOpen(false);
      void rebuildLineup();
    });
    container.append(btn);
  }
}

function renderPresets(): void {
  renderPresetsInto(presetBar);
  renderPresetsInto(drawerPresetBar);
}

function buildGroupedSelect(currentId: string): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "slot-select";
  for (const cat of CATEGORY_ORDER) {
    const groupEl = document.createElement("optgroup");
    groupEl.label = getCategoryFullLabel(cat);
    for (const w of WONDERS) {
      if (w.category !== cat) continue;
      const opt = document.createElement("option");
      opt.value = w.id;
      opt.textContent = `${w.index} ${getWonderDisplayName(w)}`;
      if (w.id === currentId) opt.selected = true;
      groupEl.append(opt);
    }
    select.append(groupEl);
  }
  return select;
}

function renderSlotPanel(): void {
  slotListEl.innerHTML = "";
  const maxH = Math.max(1, currentLayout.maxHeight);

  selectedIds.forEach((id, idx) => {
    const slot = loadedSlots.find((s) => s.id === id);
    const card = document.createElement("div");
    card.className = "slot-card";

    const row = document.createElement("div");
    row.className = "slot-row";

    const dot = document.createElement("span");
    dot.className = "slot-dot";
    dot.style.background = SLOT_COLORS[idx % SLOT_COLORS.length];

    const select = buildGroupedSelect(id);
    select.addEventListener("change", () => {
      const nextId = select.value;
      const dupIdx = selectedIds.indexOf(nextId);
      if (dupIdx !== -1 && dupIdx !== idx) {
        // Swap positions to avoid duplicates
        selectedIds[dupIdx] = selectedIds[idx];
      }
      selectedIds[idx] = nextId;
      void rebuildLineup();
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "slot-remove";
    removeBtn.textContent = "×";
    removeBtn.title = t("compare.removeSlot");
    removeBtn.disabled = selectedIds.length <= 1;
    removeBtn.addEventListener("click", () => {
      if (selectedIds.length <= 1) return;
      selectedIds = selectedIds.filter((_, i) => i !== idx);
      void rebuildLineup();
    });

    row.append(dot, select, removeBtn);
    card.append(row);

    const metrics = document.createElement("div");
    metrics.className = "slot-metrics";
    if (slot) {
      const h = Math.round(slot.dimension.height);
      const w = Math.round(slot.dimension.width);
      const d = Math.round(slot.dimension.depth);
      metrics.innerHTML = `<span>${t("compare.metricHeight", { h })}</span><span>${t("compare.metricFootprint", { w, d })}</span>`;
    } else {
      metrics.textContent = t("compare.modelLoading");
    }
    card.append(metrics);

    const track = document.createElement("div");
    track.className = "slot-bar-track";
    const fill = document.createElement("div");
    fill.className = "slot-bar-fill";
    fill.style.background = SLOT_COLORS[idx % SLOT_COLORS.length];
    fill.style.width = slot ? `${Math.max(4, (slot.dimension.height / maxH) * 100)}%` : "0%";
    track.append(fill);
    card.append(track);

    slotListEl.append(card);
  });

  btnAddSlot.style.display = selectedIds.length >= MAX_COMPARE_SLOTS ? "none" : "";
  lineupSummaryEl.textContent =
    currentLayout.maxHeight > 0
      ? t("compare.summary", { h: Math.round(currentLayout.maxHeight), w: Math.round(currentLayout.totalWidth) })
      : t("compare.loading");
}

async function rebuildLineup(): Promise<void> {
  const gen = ++loadGeneration;
  renderPresets();
  renderSlotPanel();
  syncUrl();
  statusPillEl.textContent = t("compare.statusAssembling");

  const kit = await getSurfaceKit();
  if (gen !== loadGeneration) return;

  const builtEntries: LoadedSlot[] = [];
  for (const id of selectedIds) {
    const wonder = wonderById.get(id);
    if (!wonder) continue;
    const builder = await loadLandmarkBuilder(id);
    if (gen !== loadGeneration) return;
    if (!builder) continue;

    const group = builder(kit);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    builtEntries.push({
      id,
      wonder,
      group,
      setNightMode: group.userData?.setNightMode as ((on: boolean) => void) | undefined,
      updateAnimation: group.userData?.updateAnimation as ((dt: number, isNight: boolean) => void) | undefined,
      dimension: {
        id,
        width: size.x,
        height: size.y,
        depth: size.z,
        minY: box.min.y,
        centerX: center.x,
        centerZ: center.z,
      },
    });
  }

  // Clean up previous models
  for (const old of loadedSlots) {
    lineupRoot.remove(old.group);
    disposeGroup(old.group);
  }
  loadedSlots = builtEntries;

  const layout = computeLineupLayout(loadedSlots.map((s) => s.dimension));
  currentLayout = layout;

  for (let i = 0; i < loadedSlots.length; i++) {
    const slot = loadedSlots[i];
    const p = layout.placements[i];
    slot.group.position.set(p.x - slot.dimension.centerX, p.yOffset, p.zOffset);
    lineupRoot.add(slot.group);
  }

  applyEnvironment(currentEnv);
  rebuildRuler(layout);
  rebuildGroundLabels(loadedSlots, layout);
  renderSlotPanel();
  frameCamera(currentAngle);

  statusPillEl.textContent = t(statusReadyKey(), { count: loadedSlots.length });
  (window as any).__compare = {
    ready: true,
    ids: selectedIds,
    env: currentEnv,
    layout,
    camera,
    scene,
    skyEnv,
  };
}

// Bind interaction events
btnToggleSidebar?.addEventListener("click", () => {
  const isOpen = sidebarEl?.classList.contains("is-open") ?? false;
  setSidebarOpen(!isOpen);
});

stage.addEventListener("pointerdown", () => {
  if (sidebarEl?.classList.contains("is-open")) {
    setSidebarOpen(false);
  }
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && sidebarEl?.classList.contains("is-open")) {
    setSidebarOpen(false);
  }
});

btnAddSlot.addEventListener("click", () => {
  if (selectedIds.length >= MAX_COMPARE_SLOTS) return;
  const candidate = WONDERS.find((w) => !selectedIds.includes(w.id));
  if (!candidate) return;
  selectedIds = [...selectedIds, candidate.id];
  void rebuildLineup();
});

envGroup.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-env]");
  if (!btn?.dataset.env) return;
  applyEnvironment(btn.dataset.env as SkyEnvPhase);
});

camGroup.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-angle]");
  if (!btn?.dataset.angle) return;
  frameCamera(btn.dataset.angle as CompareCameraAngle);
});

btnRuler.addEventListener("click", () => {
  showRuler = !showRuler;
  btnRuler.classList.toggle("active", showRuler);
  rebuildRuler(currentLayout);
});

const projVec = new THREE.Vector3();
function updateProjectedLabels(): void {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  const project = (worldPos: THREE.Vector3, el: HTMLDivElement) => {
    projVec.copy(worldPos).project(camera);
    const visible = projVec.z >= -1 && projVec.z <= 1;
    if (!visible) {
      el.style.display = "none";
      return;
    }
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    el.style.display = "";
    el.style.left = `${sx.toFixed(1)}px`;
    el.style.top = `${sy.toFixed(1)}px`;
  };

  const projectedGround: Array<{ el: HTMLDivElement; sx: number; sy: number }> = [];
  for (const b of groundBindings) {
    projVec.copy(b.worldPos).project(camera);
    if (projVec.z < -1 || projVec.z > 1) {
      b.el.style.display = "none";
      continue;
    }
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    b.el.style.display = "";
    projectedGround.push({ el: b.el, sx, sy });
  }
  projectedGround.sort((a, b) => a.sx - b.sx);
  const placed: Array<{ left: number; right: number; top: number }> = [];
  for (const item of projectedGround) {
    const pillW = Math.max(108, item.el.offsetWidth || 120);
    const left = item.sx - pillW / 2;
    const right = item.sx + pillW / 2;
    let top = item.sy;
    for (let row = 0; row < 3; row++) {
      const collides = placed.some(
        (p) => Math.abs(p.top - top) < 24 && left < p.right + 8 && right > p.left - 8,
      );
      if (!collides) break;
      top += 28;
    }
    item.el.style.left = `${item.sx.toFixed(1)}px`;
    item.el.style.top = `${top.toFixed(1)}px`;
    placed.push({ left, right, top });
  }
  for (const b of rulerBindings) project(b.worldPos, b.el);
}

let lastTime = performance.now();
function animate(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  const isNight = currentEnv === "night";
  for (const slot of loadedSlots) {
    slot.updateAnimation?.(dt, isNight);
  }
  controls.update();
  renderer.render(scene, camera);
  updateProjectedLabels();
  requestAnimationFrame(animate);
}

function syncRendererSize(): void {
  const w = Math.max(1, stage.clientWidth);
  const h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

let wasPortraitBlocked =
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 768px) and (orientation: portrait)").matches;

function handleOrientationSettle(): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      syncRendererSize();
      if (loadedSlots.length > 0) {
        frameCamera(currentAngle);
      }
    });
  });
}

window.addEventListener("resize", syncRendererSize);
window.addEventListener("orientationchange", handleOrientationSettle);

if (typeof window.matchMedia === "function") {
  const portraitMq = window.matchMedia("(max-width: 768px) and (orientation: portrait)");
  portraitMq.addEventListener("change", (ev) => {
    if (wasPortraitBlocked && !ev.matches) {
      handleOrientationSettle();
    }
    wasPortraitBlocked = ev.matches;
  });
}

window.addEventListener("pagehide", () => {
  skyEnv.dispose();
  renderer.dispose();
});

initI18n("page.title.compare");
applyDomI18n(document);
void loadLocaleContent();
mountLanguageSwitcher(document.getElementById("lang-switcher"), "page.title.compare");
const backLinkEl = document.getElementById("back-link") as HTMLAnchorElement | null;
const rotateBackLinkEl = document.getElementById("rotate-back-link") as HTMLAnchorElement | null;
const syncBackLink = () => {
  const href = buildLocalizedHref("./index.html");
  if (backLinkEl) backLinkEl.href = href;
  if (rotateBackLinkEl) rotateBackLinkEl.href = href;
};
syncBackLink();
statusPillEl.textContent = t(statusDefaultKey());
onLocaleChange(() => {
  syncBackLink();
  renderPresets();
  renderSlotPanel();
  if (currentLayout && loadedSlots.length > 0) {
    for (let i = 0; i < groundBindings.length && i < loadedSlots.length; i++) {
      const slot = loadedSlots[i];
      const placement = currentLayout.placements[i];
      if (slot && placement) {
        groundBindings[i].el.innerHTML = `<strong>${getWonderDisplayName(slot.wonder)}</strong><span>${t("compare.heightBadge", { h: Math.round(placement.height) })}</span>`;
      }
    }
    statusPillEl.textContent = t(statusReadyKey(), { count: loadedSlots.length });
  } else {
    statusPillEl.textContent = t(statusDefaultKey());
  }
});

void rebuildLineup();
requestAnimationFrame(animate);
