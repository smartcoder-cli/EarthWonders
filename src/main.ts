import { mountPerformancePanel } from "./performancePanel";
import { RenderBudget } from "./renderBudget";
import * as THREE from "three";
import tellux from "tellux";
import { AtmosphereManager } from "./atmosphereEffects";
import { keepCameraTuned, suppressBlackscreenEffects } from "./controlsCompat";
import { FlightController } from "./flight";
import { HotspotManager } from "./hotspotManager";
import {
  applyDomI18n,
  getLocale,
  getLocalizedWonder,
  getWonderDisplayName,
  initI18n,
  loadLocaleContent,
  mountLanguageSwitcher,
  onLocaleChange,
  t,
} from "./i18n";
import { LandmarkManager } from "./landmarkManager";
import { LandmarkOrbitManager } from "./landmarkOrbit";
import { hitTestVisibleMarker, initLandmarkMarkers, updateMarkerOcclusion, type LandmarkMarkerInfo } from "./markerOcclusion";
import { closePostcardModal, generatePostcard, showPostcardModal } from "./postcard";
import {
  DroneOrbitController,
  formatSolarHour,
  SolarController,
  type SolarPreset,
  type SolarState,
} from "./solarAndOrbit";
import { ExplorationState } from "./state/explorationState";
import { loadSurfaceKit } from "./surfaces";
import { configureTilesetOptimization, getSurfaceTileset, triggerTilesetRecovery } from "./tileOptimization";
import { installTileProvider } from "./tileProvider";
import { TourManager } from "./tour";
import { DetailPanelController } from "./ui/detailPanel";
import { setupKeyboardShortcuts } from "./ui/keyboard";
import { setupMobileInteractions } from "./ui/mobile";
import { SPACE_VIEW, WONDERS, type Wonder } from "./wonders";

// Install the smart tile provider interceptor at startup so all map tile requests have fallback and resampling protection
installTileProvider();

const ARCGIS_WORLD_IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

// DOM element references
const listEl = document.getElementById("wonder-list");
const panelEl = document.getElementById("panel");
const btnMobileList = document.getElementById("btn-mobile-list");
const btnPanelClose = document.getElementById("btn-panel-close");
const panelGrabber = document.getElementById("panel-grabber");
const detailEl = document.getElementById("detail");
const detailClose = document.getElementById("detail-close");
const detailGrabber = document.getElementById("detail-grabber");
const sheetExpandHint = document.getElementById("sheet-expand-hint");
const detailKicker = document.getElementById("detail-kicker");
const detailTitle = document.getElementById("detail-title");
const detailEn = document.getElementById("detail-en");
const detailBlurb = document.getElementById("detail-blurb");
const comparisonEl = document.getElementById("photo-comparison");
const comparisonImage = document.getElementById("comparison-image") as HTMLImageElement | null;
const comparisonSource = document.getElementById("comparison-source") as HTMLAnchorElement | null;
const comparisonCredit = document.getElementById("comparison-credit");
const statusEl = document.getElementById("status");
const btnTour = document.getElementById("btn-tour") as HTMLButtonElement | null;
const btnSpace = document.getElementById("btn-space") as HTMLButtonElement | null;
const btnCompare = document.getElementById("btn-compare") as HTMLButtonElement | null;
const errorBox = document.getElementById("error-box");
const errorMsg = document.getElementById("error-msg");

const btnSolarRealtime = document.getElementById("btn-solar-realtime") as HTMLButtonElement | null;
const btnSolarDawn = document.getElementById("btn-solar-dawn") as HTMLButtonElement | null;
const btnSolarNoon = document.getElementById("btn-solar-noon") as HTMLButtonElement | null;
const btnSolarGolden = document.getElementById("btn-solar-golden") as HTMLButtonElement | null;
const btnSolarNight = document.getElementById("btn-solar-night") as HTMLButtonElement | null;
const solarDock = document.getElementById("solar-dock");
const solarTimeLabel = document.getElementById("solar-time-label");
const solarSlider = document.getElementById("solar-slider") as HTMLInputElement | null;
const btnTimelapse = document.getElementById("btn-timelapse") as HTMLButtonElement | null;
const btnSolarMobileTime = document.getElementById("btn-solar-mobile-time") as HTMLButtonElement | null;
const btnDroneOrbit = document.getElementById("btn-drone-orbit") as HTMLButtonElement | null;
const btnPostcard = document.getElementById("btn-postcard") as HTMLButtonElement | null;
const hotspotLayer = document.getElementById("hotspot-layer") as HTMLElement | null;
const hotspotCard = document.getElementById("hotspot-card") as HTMLElement | null;

const detailPanel = new DetailPanelController({
  detailEl,
  detailKicker,
  detailTitle,
  detailEn,
  detailBlurb,
  specsEl: document.getElementById("detail-specs"),
  inspectBar: document.getElementById("inspection-bar"),
  comparisonEl,
  comparisonImage,
  comparisonSource,
  comparisonCredit,
  panelEl,
  btnWireframe: document.getElementById("btn-wireframe"),
  btnNightmode: document.getElementById("btn-nightmode"),
  btnMinimize: document.getElementById("detail-minimize"),
  headingRow: document.getElementById("detail-heading-row"),
});

function showError(err: unknown) {
  console.error("EarthWonders initialization failed:", err);
  if (errorBox) errorBox.classList.remove("hidden");
  if (errorMsg) {
    errorMsg.textContent = t("error.loadFailedBody");
  }
}

function setStatus(text: string) {
  if (statusEl) statusEl.textContent = text;
}

// Core application state
let viewer: InstanceType<typeof tellux.Viewer> | null = null;
let isWebGLContextLost = false;
const renderBudget = new RenderBudget();
const renderParams = new URLSearchParams(location.search);
const adaptive = renderParams.get("adaptive") === "1";
const diagnostics = renderParams.get("perf") === "1";
let perfPanel: ReturnType<typeof mountPerformancePanel> | undefined;
let losses = 0;
let restores = 0;
let savedRatio = 1;
const ratioLimit = () => Math.min(window.devicePixelRatio || 1,
  adaptive && window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
const appState = new ExplorationState();
let zenToastTimeout: number | undefined;

function collapsePanel() {
  panelEl?.classList.add("collapsed");
  panelEl?.classList.add("mobile-hidden");
  panelEl?.classList.remove("mobile-open");
  document.body.classList.add("panel-collapsed");
}

function expandPanel() {
  panelEl?.classList.remove("collapsed");
  panelEl?.classList.remove("mobile-hidden");
  panelEl?.classList.add("mobile-open");
  document.body.classList.remove("panel-collapsed");
}

function togglePanel() {
  if (panelEl?.classList.contains("collapsed") || panelEl?.classList.contains("mobile-hidden")) {
    expandPanel();
  } else {
    collapsePanel();
  }
}

function toggleZenMode(forceState?: boolean) {
  appState.zenModeActive = typeof forceState === "boolean" ? forceState : !appState.zenModeActive;
  document.body.classList.toggle("zen-mode", appState.zenModeActive);

  const zenToast = document.getElementById("zen-toast");
  const btnZen = document.getElementById("btn-zen");
  if (btnZen) {
    btnZen.classList.toggle("active", appState.zenModeActive);
  }

  if (appState.zenModeActive) {
    if (zenToast) {
      zenToast.textContent = t("toast.zenEntered");
      zenToast.classList.remove("hidden");
      if (zenToastTimeout) window.clearTimeout(zenToastTimeout);
      zenToastTimeout = window.setTimeout(() => {
        zenToast.classList.add("hidden");
        zenToast.textContent = "";
      }, 2600);
    }
  } else {
    if (zenToast) {
      zenToast.classList.add("hidden");
      zenToast.textContent = "";
    }
  }
}

let flightController: FlightController | null = null;
let tourManager: TourManager | null = null;
let landmarkManager: LandmarkManager | null = null;
let hotspotManager: HotspotManager | null = null;
let solarController: SolarController | null = null;
let droneOrbitController: DroneOrbitController | null = null;
let atmosphereManager: AtmosphereManager | null = null;
let landmarkOrbitManager: LandmarkOrbitManager | null = null;
let landmarkMarkerList: LandmarkMarkerInfo[] = [];
let hoveredMarkerId: string | null = null;

let lastSyncedSearch: string | null = null;
let lastRenderedTimeLabel = "";
let lastSliderMinute = -1;

function updateUrl(wonderId?: string | null, preset?: string, wireframe?: boolean, orbit?: boolean) {
  try {
    const url = new URL(window.location.href);
    if (wonderId) {
      url.searchParams.set("id", wonderId);
      if (preset && preset !== "realtime") {
        url.searchParams.set("time", preset);
      } else {
        url.searchParams.delete("time");
      }
      if (wireframe) {
        url.searchParams.set("wireframe", "1");
      } else {
        url.searchParams.delete("wireframe");
      }
      if (orbit) {
        url.searchParams.set("orbit", "1");
      } else {
        url.searchParams.delete("orbit");
      }
    } else {
      url.searchParams.delete("id");
      url.searchParams.delete("time");
      url.searchParams.delete("wireframe");
      url.searchParams.delete("orbit");
    }
    if (url.search !== lastSyncedSearch) {
      lastSyncedSearch = url.search;
      window.history.replaceState({}, "", url.toString());
    }
  } catch {
    // ignore
  }
}

function applyNightModeState(isNight: boolean, activePreset?: SolarPreset) {
  appState.landmarkNightOn = isNight;
  atmosphereManager?.setNightMode(isNight);
  landmarkManager?.setAllNightMode(isNight);

  const btnNightEl = document.getElementById("btn-nightmode");
  if (btnNightEl) {
    btnNightEl.classList.toggle("active", isNight);
    btnNightEl.textContent = isNight ? t("detail.nightModeOn") : t("detail.nightMode");
  }

  if (appState.currentWonder) {
    updateUrl(
      appState.currentWonder.id,
      activePreset,
      appState.wireframeOn,
      droneOrbitController?.isOrbiting,
    );
  }
}

function syncSolarUI(state: SolarState) {
  const formatted = formatSolarHour(state.hour);
  const phaseSuffix =
    state.phase === "dusk" ? t("dock.phaseDusk") : state.phase === "dawn" ? t("dock.phaseDawn") : state.phase === "night" ? t("dock.phaseNight") : "";
  const labelText = state.isRealtime ? `${formatted} ${t("dock.timeLiveTag")}${phaseSuffix}` : formatted;
  if (labelText !== lastRenderedTimeLabel) {
    if (solarTimeLabel) solarTimeLabel.textContent = labelText;
    if (btnSolarMobileTime) btnSolarMobileTime.textContent = formatted;
    lastRenderedTimeLabel = labelText;
  }

  const curMin = Math.round(state.hour * 60) % 1440;
  if (solarSlider && document.activeElement !== solarSlider && curMin !== lastSliderMinute) {
    solarSlider.value = String(Number(state.hour.toFixed(2)));
    lastSliderMinute = curMin;
  }

  const buttons: Array<[HTMLButtonElement | null, SolarPreset]> = [
    [btnSolarRealtime, "realtime"],
    [btnSolarDawn, "dawn"],
    [btnSolarNoon, "noon"],
    [btnSolarGolden, "golden"],
    [btnSolarNight, "night"],
  ];
  for (const [btn, preset] of buttons) {
    if (btn) {
      btn.classList.toggle("active", preset === state.activePreset);
    }
  }

  if (btnTimelapse) {
    btnTimelapse.classList.toggle("active", state.isPlaying);
    btnTimelapse.textContent = state.isPlaying ? t("dock.timelapsePause") : t("dock.timelapsePlay");
  }
  if (btnSolarMobileTime) {
    btnSolarMobileTime.classList.toggle("playing", state.isPlaying);
  }

  applyNightModeState(state.isNight, state.activePreset);
}

function updateDroneBtn() {
  if (!btnDroneOrbit) return;
  const isOrbiting = !!droneOrbitController?.isOrbiting;
  btnDroneOrbit.classList.toggle("active", isOrbiting);
  const icon = btnDroneOrbit.querySelector(".orbit-icon");
  const text = btnDroneOrbit.querySelector(".orbit-text");
  if (icon) icon.textContent = isOrbiting ? "⏹" : "🛸";
  if (text) text.textContent = isOrbiting ? t("dock.orbitStop") : t("dock.orbitStart");
}

function renderList() {
  if (!listEl) return;
  listEl.replaceChildren();
  const filtered = appState.activeCategory === "all" ? WONDERS : WONDERS.filter((w) => w.category === appState.activeCategory);
  for (const wonder of filtered) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wonder-btn" + (wonder.id === appState.selectedId ? " active" : "");
    btn.dataset.id = wonder.id;
    const index = document.createElement("span");
    index.className = "idx";
    index.style.backgroundColor = wonder.color;
    index.textContent = String(wonder.index);

    const copy = document.createElement("span");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = getWonderDisplayName(wonder);

    const place = document.createElement("div");
    place.className = "meta";
    place.textContent = getLocalizedWonder(wonder).place;

    copy.append(name, place);
    btn.append(index, copy);
    btn.addEventListener("click", () => {
      void visit(wonder);
    });
    listEl.append(btn);
  }
}

async function visit(wonder: Wonder, initialPreset?: SolarPreset) {
  if (!viewer || !flightController) return;
  if (appState.selectedId === wonder.id && !tourManager?.isTouring) {
    if (flightController.isFlying) return;
    if (appState.hasArrivedCurrentWonder) {
      if (hotspotManager?.isCardOpen) {
        hotspotManager.closeCard();
      }
      return;
    }
  }

  const prevWonderId = appState.currentWonder?.id;
  if (prevWonderId && appState.wireframeOn) {
    landmarkManager?.setWireframe(prevWonderId, false);
  }

  tourManager?.stopTour();
  appState.beginVisit(wonder);
  landmarkOrbitManager?.deactivate();
  droneOrbitController?.stop();
  updateDroneBtn();
  hotspotManager?.setActiveWonder(null);

  if (btnTour) btnTour.classList.remove("active");
  detailPanel.showDetail(wonder, renderList);

  solarController?.setWonder(wonder, initialPreset);

  atmosphereManager?.setWonder(null);

  // Narrow neighbor visibility before flying so only the target and landmarks/lights within 50 km are active
  if (landmarkManager) {
    try {
      const targetMat = new THREE.Matrix4();
      viewer.cartographicToMatrix4([wonder.longitude, wonder.latitude, wonder.lookHeight ?? 24], {}, targetMat);
      landmarkManager.updateProximityVisibility(new THREE.Vector3().setFromMatrixPosition(targetMat));
    } catch {
      // ignore
    }
    void landmarkManager.loadLandmark(wonder);
  }
  atmosphereManager?.setWonder(wonder, landmarkManager?.getLandmarkGroup(wonder.id));
  atmosphereManager?.setNightMode(appState.landmarkNightOn);

  setStatus(t("status.flyingTo", { name: getWonderDisplayName(wonder) }));

  const arrivedPivot = await flightController.flyToWonder(wonder);
  if (appState.selectedId !== wonder.id || tourManager?.isTouring) return;

  if (arrivedPivot && appState.markArrived(wonder.id, arrivedPivot)) {
    landmarkManager?.updateProximityVisibility(arrivedPivot);
    landmarkOrbitManager?.activate(wonder, arrivedPivot);
    if (window.innerWidth <= 1080) {
      collapsePanel(); // Auto-collapse the list drawer on narrow screens and mobile
    }
  } else {
    setStatus(t("status.flightInterrupted", { name: getWonderDisplayName(wonder) }));
    return;
  }

  const loadedGroup = landmarkManager ? await landmarkManager.loadLandmark(wonder) : undefined;
  if (appState.selectedId === wonder.id && !tourManager?.isTouring) {
    atmosphereManager?.setWonder(wonder, loadedGroup);
    atmosphereManager?.setNightMode(appState.landmarkNightOn);
    landmarkManager?.setAllNightMode(appState.landmarkNightOn);
    if (appState.wireframeOn) {
      landmarkManager?.setWireframe(wonder.id, true);
    }
    setStatus(`${getWonderDisplayName(wonder)} · ${getLocalizedWonder(wonder).place}`);
  }
}

async function flyToSpace() {
  if (!flightController) return;
  const prevWonderId = appState.currentWonder?.id;
  if (prevWonderId && appState.wireframeOn) {
    landmarkManager?.setWireframe(prevWonderId, false);
  }
  appState.resetToSpace();
  atmosphereManager?.setWonder(null);
  landmarkManager?.updateProximityVisibility(null);
  landmarkManager?.setAllNightMode(false);
  landmarkOrbitManager?.deactivate();
  tourManager?.stopTour();
  droneOrbitController?.stop();
  updateDroneBtn();
  if (btnTour) {
    btnTour.disabled = false;
    btnTour.classList.remove("active");
  }
  if (btnSpace) {
    btnSpace.disabled = false;
  }
  atmosphereManager?.setNightMode(false);
  updateUrl(null);
  solarController?.setWonder(null);
  hotspotManager?.setActiveWonder(null);
  detailPanel.hideDetail();
  expandPanel(); // Auto-expand the landmark list when returning to space view
  renderList();
  setStatus(t("status.spaceView"));
  await flightController.flyToSpace();
}

function refreshGlobeMarkers() {
  if (!viewer) return;
  for (const wonder of WONDERS) {
    viewer.entities.remove(wonder.id);
    addMarker(viewer, wonder);
  }
}

function addMarker(current: InstanceType<typeof tellux.Viewer>, wonder: Wonder) {
  current.entities.add({
    id: wonder.id,
    position: [wonder.longitude, wonder.latitude, wonder.labelHeight],
    point: {
      pixelSize: 14,
      color: wonder.color,
      outline: { color: "#0b1220", width: 2 },
    },
    symbol: {
      text: {
        text: `${wonder.index}  ${getWonderDisplayName(wonder)}`,
        fontSize: 15,
        fontWeight: "bold",
        color: "#f8fbff",
        outline: { color: "#0b1220", width: 2 },
        backgroundColor: "rgba(8, 14, 28, 0.72)",
        backgroundCornerRadius: 6,
        padding: [8, 4],
      },
      anchor: "bottom",
      pixelOffset: [0, 8],
    },
    properties: { wonderId: wonder.id },
  });
}

function wonderIdFromObject(start: THREE.Object3D | null | undefined): string | undefined {
  let node: THREE.Object3D | null = start ?? null;
  while (node) {
    const id = node.userData.wonderId;
    if (typeof id === "string") return id;
    node = node.parent;
  }
  return undefined;
}

function bindViewerEvents(current: InstanceType<typeof tellux.Viewer>) {
  const canvasEl = current.renderer?.raw?.domElement;
  if (canvasEl && typeof canvasEl.addEventListener === "function") {
    canvasEl.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
        if (isWebGLContextLost) return;
        savedRatio = current.renderer.resolutionScale;
        isWebGLContextLost = true;
        losses++;
        perfPanel?.context(losses, restores);
        renderBudget.reset();
        droneOrbitController?.stop();
        solarController?.stopTimelapse();
        setStatus(t("status.contextLost"));
      },
      false,
    );
    canvasEl.addEventListener(
      "webglcontextrestored",
      () => {
        if (!isWebGLContextLost) return;
        isWebGLContextLost = false;
        restores++;
        perfPanel?.context(losses, restores);
        renderBudget.reset();
        try {
          current.renderer.resolutionScale = Math.min(savedRatio, ratioLimit());
        } catch (err) {
          console.warn("Viewer resize after WebGL restoration failed", err);
        }
        landmarkManager?.updateProximityVisibility(appState.activePivotPos);
        triggerTilesetRecovery(getSurfaceTileset(current));
        if (appState.currentWonder) {
          setStatus(`${getWonderDisplayName(appState.currentWonder)} · ${getLocalizedWonder(appState.currentWonder).place}`);
        } else {
          setStatus(t("status.contextRestored"));
        }
      },
      false,
    );
  }
  const hostEl = canvasEl?.parentElement ?? canvasEl;
  let dragStartPos: { x: number; y: number } | null = null;
  let maxDragDistSq = 0;
  let lastClickHandledAt = 0;

  const triggerWonderById = (wonderId: string | null | undefined): boolean => {
    if (!wonderId) return false;
    const wonder = WONDERS.find((item) => item.id === wonderId);
    if (!wonder) return false;
    lastClickHandledAt = performance.now();
    void visit(wonder);
    return true;
  };

  if (hostEl && typeof hostEl.addEventListener === "function") {
    hostEl.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) {
          dragStartPos = null;
          return;
        }
        dragStartPos = { x: e.clientX, y: e.clientY };
        maxDragDistSq = 0;
      },
      { capture: true },
    );
    window.addEventListener("pointermove", (e) => {
      if (dragStartPos) {
        const dx = e.clientX - dragStartPos.x;
        const dy = e.clientY - dragStartPos.y;
        maxDragDistSq = Math.max(maxDragDistSq, dx * dx + dy * dy);
        return;
      }
      if (!canvasEl || flightController?.isFlying) return;
      if (e.target !== canvasEl && e.target !== hostEl) {
        hoveredMarkerId = null;
        if (hostEl.style.cursor === "pointer") hostEl.style.cursor = "";
        return;
      }
      const rect = canvasEl.getBoundingClientRect();
      const hitId = hitTestVisibleMarker(e.clientX - rect.left, e.clientY - rect.top, appState.selectedId);
      hoveredMarkerId = hitId;
      const wantPointer = Boolean(hitId && hitId !== appState.selectedId);
      hostEl.style.cursor = wantPointer ? "pointer" : "";
    });
    window.addEventListener("pointerup", () => {
      dragStartPos = null;
    });
    window.addEventListener("pointercancel", () => {
      dragStartPos = null;
      maxDragDistSq = 0;
    });

    // Fallback: support tapping visible globe landmark labels while LandmarkOrbitManager holds setPointerCapture
    hostEl.addEventListener("click", (e) => {
      if (flightController?.isFlying) return;
      if (maxDragDistSq > 36) return;
      if (performance.now() - lastClickHandledAt < 120) return;
      if (e.target !== canvasEl && e.target !== hostEl) return;
      if (!canvasEl) return;
      const rect = canvasEl.getBoundingClientRect();
      const hitId = hitTestVisibleMarker(e.clientX - rect.left, e.clientY - rect.top, appState.selectedId);
      triggerWonderById(hitId);
    });
  }

  current.on("click", (event) => {
    if (flightController?.isFlying) return;
    if (maxDragDistSq > 36) return;
    if (performance.now() - lastClickHandledAt < 120) return;
    let wonderId: string | undefined;
    const hit = event.pick;
    if (hit?.type === "entity") {
      const entity = hit.entity.entity;
      wonderId = (entity.properties?.wonderId as string | undefined) ?? entity.id;
    }
    if (!wonderId && event.position) {
      wonderId = hitTestVisibleMarker(event.position.x, event.position.y, appState.selectedId) ?? undefined;
    }
    if (!wonderId && landmarkManager?.landmarksRoot) {
      const objectHit = current.pick(event.position, {
        layers: ["object"],
        root: landmarkManager.landmarksRoot,
      });
      if (objectHit?.type === "object") {
        wonderId = wonderIdFromObject(objectHit.object.object);
      }
    }
    triggerWonderById(wonderId);
  });
}

async function boot() {
  initI18n("page.title.main");
  await loadLocaleContent();
  applyDomI18n(document);
  mountLanguageSwitcher(document.getElementById("lang-switcher"), "page.title.main");
  onLocaleChange(() => {
    lastRenderedTimeLabel = "";
    renderList();
    refreshGlobeMarkers();
    if (appState.currentWonder) {
      detailPanel.showDetail(appState.currentWonder);
    }
    if (solarController) {
      syncSolarUI(solarController.getState());
    }
    const wfBtn = document.getElementById("btn-wireframe");
    if (wfBtn) {
      wfBtn.textContent = appState.wireframeOn ? t("detail.wireframeOn") : t("detail.wireframe");
    }
    const nmBtn = document.getElementById("btn-nightmode");
    if (nmBtn) {
      nmBtn.textContent = appState.landmarkNightOn ? t("detail.nightModeOn") : t("detail.nightMode");
    }
    setStatus(
      appState.currentWonder
        ? `${getWonderDisplayName(appState.currentWonder)} · ${getLocalizedWonder(appState.currentWonder).place}`
        : t("status.ready"),
    );
  });

  const container = document.getElementById("viewer");
  if (!(container instanceof HTMLElement)) {
    throw new Error("Missing #viewer container");
  }

  renderList();

  const current = new tellux.Viewer(container, {
    overlays: [
      {
        name: "ArcGIS World Imagery",
        source: {
          type: "xyz",
          url: ARCGIS_WORLD_IMAGERY,
          levels: 19,
        },
      },
    ],
    camera: {
      destination: {
        longitude: SPACE_VIEW.longitude,
        latitude: SPACE_VIEW.latitude,
        height: SPACE_VIEW.height,
      },
      orientation: {
        heading: SPACE_VIEW.heading,
        pitch: SPACE_VIEW.pitch,
        roll: SPACE_VIEW.roll,
      },
      projection: {
        far: 40_000_000,
        fov: 50,
      },
    },
    scene: {
      atmosphere: {
        show: false,
        lighting: {
          mode: "light-source",
          sunLight: true,
          skyLight: true,
          sunLightIntensity: 1.4,
          skyLightIntensity: 0.85,
        },
        fallbackAmbientLight: {
          enabled: true,
          intensity: 0.35,
        },
        sky: {
          stars: {
            show: true,
            intensity: 1.2,
          },
        },
      },
      clouds: {
        show: false,
      },
    },
    postProcess: {
      toneMapping: { enabled: false },
      lensFlare: { enabled: false },
      smaa: { enabled: false },
    },
  });

  viewer = current;
  window.__viewer = current;
  window.THREE = THREE;

  configureTilesetOptimization(current);
  suppressBlackscreenEffects(current);
  current.controls.minDistance = 40;

  for (const wonder of WONDERS) addMarker(current, wonder);
  landmarkMarkerList = initLandmarkMarkers(current, WONDERS);
  if (diagnostics) perfPanel = mountPerformancePanel();
  bindViewerEvents(current);

  // Initialize flight and tour subsystem
  flightController = new FlightController({
    viewer: current,
    btnTour,
    btnSpace,
    viewerContainer: container,
    onLandmarkArrived: (wonder, pivotPos) => {
      landmarkManager?.updateProximityVisibility(pivotPos);
      landmarkManager?.loadNearby(pivotPos);
      hotspotManager?.setActiveWonder(wonder);
    },
  });

  tourManager = new TourManager({
    viewer: current,
    flightController,
    btnTour,
    onBeforeTour: () => {
      solarController?.stopTimelapse();
    },
    onWonderStep: (w) => {
      appState.syncTourStep(w);
      hotspotManager?.setActiveWonder(null);
      landmarkOrbitManager?.deactivate();
      atmosphereManager?.setWonder(null);
      if (landmarkManager) {
        const target = new THREE.Matrix4();
        current.cartographicToMatrix4([w.longitude, w.latitude, w.lookHeight ?? 24], {}, target);
        landmarkManager.updateProximityVisibility(new THREE.Vector3().setFromMatrixPosition(target));
        void landmarkManager.loadLandmark(w);
      }
      detailPanel.showDetail(w, renderList);
      solarController?.setWonder(w);
    },
    onStatusChange: setStatus,
    onTourEnded: () => {
      updateDroneBtn();
    },
  });

  btnTour?.addEventListener("click", () => {
    landmarkOrbitManager?.deactivate();
    if (tourManager?.isTouring) {
      tourManager.stopTour();
      setStatus(t("status.tourStop"));
      return;
    }
    void tourManager?.runTour(appState.activeCategory);
  });

  btnSpace?.addEventListener("click", () => {
    void flyToSpace();
  });

  btnCompare?.addEventListener("click", () => {
    const currentId = appState.currentWonder?.id;
    const url = new URL("./compare.html", window.location.href);
    url.searchParams.set("lang", getLocale());
    if (currentId) {
      const defaults = ["burj", "giza", "eiffel", "liberty"].filter((id) => id !== currentId).slice(0, 3);
      url.searchParams.set("ids", [currentId, ...defaults].join(","));
      if (solarController?.getState().isNight) {
        url.searchParams.set("time", "night");
      }
    }
    window.open(url.toString(), "_blank", "noopener");
  });

  // Bind mobile/collapsible drawers and gesture interactions
  setupMobileInteractions({
    panelEl,
    detailEl,
    viewerEl: container,
    btnMobileList,
    btnPanelClose,
    panelGrabber,
    detailGrabber,
    detailClose,
    sheetExpandHint,
    onFlyToSpace: () => void flyToSpace(),
    onTogglePanel: () => togglePanel(),
    onCollapsePanel: () => collapsePanel(),
  });

  // Bind keyboard shortcuts
  setupKeyboardShortcuts({
    onVisitWonder: (w) => void visit(w),
    onEscape: () => {
      if (closePostcardModal()) {
        return;
      }
      if (appState.zenModeActive) {
        toggleZenMode(false);
        return;
      }
      void flyToSpace();
    },
    onToggleTour: () => {
      if (tourManager?.isTouring) tourManager.stopTour();
      else void tourManager?.runTour(appState.activeCategory);
    },
    onToggleOrbit: () => btnDroneOrbit?.click(),
    onPostcard: () => btnPostcard?.click(),
    onRealtimeSolar: () => btnSolarRealtime?.click(),
    onToggleTimelapse: () => btnTimelapse?.click(),
    onToggleZen: () => toggleZenMode(),
    onToggleMinimize: () => detailPanel.toggleMinimize(),
    onToggleList: () => togglePanel(),
  });

  // Bind global Zen / immersive mode events
  const btnZen = document.getElementById("btn-zen");
  const zenToast = document.getElementById("zen-toast");
  btnZen?.addEventListener("click", () => toggleZenMode());
  zenToast?.addEventListener("click", () => toggleZenMode(false));
  let zenDownX = 0;
  let zenDownY = 0;
  let zenDragged = false;
  container.addEventListener("pointerdown", (e) => {
    zenDownX = e.clientX;
    zenDownY = e.clientY;
    zenDragged = false;
  });
  container.addEventListener("pointermove", (e) => {
    if (appState.zenModeActive && Math.hypot(e.clientX - zenDownX, e.clientY - zenDownY) > 6) {
      zenDragged = true;
    }
  });
  container.addEventListener("click", () => {
    if (appState.zenModeActive && !zenDragged) {
      toggleZenMode(false);
    }
  });
  container.addEventListener("dblclick", () => {
    if (appState.zenModeActive) toggleZenMode(false);
  });

  // Bind theme category switching
  const categoryTabs = document.getElementById("category-tabs");
  categoryTabs?.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>(".cat-tab");
    if (!target) return;
    const cat = target.dataset.cat ?? "all";
    if (cat === appState.activeCategory) return;
    appState.activeCategory = cat;
    categoryTabs.querySelectorAll(".cat-tab").forEach((tab) => {
      tab.classList.toggle("active", tab === target);
    });
    renderList();
    for (const wonder of WONDERS) {
      const ent = current.entities.getById(wonder.id);
      if (ent) {
        ent.show = appState.activeCategory === "all" || wonder.category === appState.activeCategory;
      }
    }
    setStatus(t("status.categorySwitched", { category: target.textContent?.trim() ?? "" }));
  });

  // Bind deep engineering cutaway mode (Pentagon3D mode)
  const btnWireframe = document.getElementById("btn-wireframe");
  const btnNightmode = document.getElementById("btn-nightmode");

  btnWireframe?.addEventListener("click", () => {
    appState.wireframeOn = !appState.wireframeOn;
    btnWireframe.classList.toggle("active", appState.wireframeOn);
    btnWireframe.textContent = appState.wireframeOn ? t("detail.wireframeOn") : t("detail.wireframe");
    if (appState.currentWonder) {
      updateUrl(
        appState.currentWonder.id,
        solarController?.getState().activePreset,
        appState.wireframeOn,
        droneOrbitController?.isOrbiting,
      );
      landmarkManager?.setWireframe(appState.currentWonder.id, appState.wireframeOn);
    }
  });

  btnNightmode?.addEventListener("click", () => {
    const nextNight = !appState.landmarkNightOn;
    if (appState.currentWonder) {
      solarController?.setPreset(nextNight ? "night" : "noon");
    } else {
      applyNightModeState(nextNight, nextNight ? "night" : "noon");
    }
  });

  // Initialize solar lighting controller (single source of truth syncing presets, time readout, slider, timelapse, and night lights)
  solarController = new SolarController(
    current,
    undefined,
    (state) => syncSolarUI(state),
  );
  syncSolarUI(solarController.getState());

  // Initialize landmark close-up inspection controller (Landmark Orbit & Viewport Controls)
  landmarkOrbitManager = new LandmarkOrbitManager({
    viewer: current,
    container,
    onResetRequested: () => {
      const target = appState.currentWonder;
      if (!target || !flightController) return;
      hotspotManager?.closeCard(true);
      detailPanel.expand();
      landmarkOrbitManager?.deactivate();
      void flightController.flyToWonder(target).then((arrivedPivot) => {
        if (arrivedPivot && appState.selectedId === target.id && !tourManager?.isTouring) {
          appState.markArrived(target.id, arrivedPivot);
          landmarkOrbitManager?.activate(target, arrivedPivot);
        }
      });
    },
    onSpaceAlignNorth: () => {
      void flyToSpace();
    },
  });

  // Initialize aerial drone orbit controller
  droneOrbitController = new DroneOrbitController(current, (isOrbiting) => {
    updateDroneBtn();
    hotspotManager?.setOrbitMode(isOrbiting);
    if (isOrbiting) {
      landmarkOrbitManager?.deactivate();
      setStatus(t("status.orbitActive"));
    } else if (
      appState.currentWonder &&
      appState.activePivotPos &&
      !flightController?.isFlying &&
      !tourManager?.isTouring
    ) {
      landmarkOrbitManager?.activate(appState.currentWonder, appState.activePivotPos);
      setStatus(`${getWonderDisplayName(appState.currentWonder)} · ${getLocalizedWonder(appState.currentWonder).place}`);
    }
  });

  // Load landmark material system and initialize LandmarkManager
  setStatus(t("status.loadingMaterials"));
  const kit = await loadSurfaceKit();
  const cacheLimit = window.matchMedia('(pointer: coarse)').matches ? 4 : 8;
  landmarkManager = new LandmarkManager(current, kit, cacheLimit);


  // Initial tiles and materials ready; smoothly fade out cold-start loader
  const loaderEl = document.getElementById("earth-loader");
  if (loaderEl) {
    loaderEl.classList.add("hidden");
    setTimeout(() => loaderEl.remove(), 700);
  }

  // Initialize 3D hotspot manager
  if (hotspotLayer) {
    // Allow wheel zoom to pass through to the 3D scene container when hovering over hotspot pins
    hotspotLayer.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        container.dispatchEvent(new WheelEvent("wheel", { deltaY: e.deltaY, deltaMode: e.deltaMode, cancelable: true }));
      },
      { passive: false },
    );
    hotspotManager = new HotspotManager(
      current,
      landmarkManager.landmarkGroups,
      hotspotLayer,
      hotspotCard,
      () => {
        landmarkOrbitManager?.resetToOverview();
        detailPanel.expand();
      },
      (hotspot, worldPos) => {
        detailPanel.minimize();
        landmarkOrbitManager?.focusOnHotspot(
          worldPos,
          hotspot.focusDistance,
          hotspot.focusPitch,
          hotspot.focusHeading,
        );
      },
      () => {
        landmarkOrbitManager?.resetToOverview();
        detailPanel.expand();
      },
    );
  }

  // Bind solar presets, time slider, timelapse, and mobile dock collapse events
  btnSolarRealtime?.addEventListener("click", () => {
    solarController?.setRealtime();
    setStatus(t("status.realtimeRestored"));
  });
  btnSolarDawn?.addEventListener("click", () => {
    solarController?.setPreset("dawn");
  });
  btnSolarNoon?.addEventListener("click", () => {
    solarController?.setPreset("noon");
  });
  btnSolarGolden?.addEventListener("click", () => {
    solarController?.setPreset("golden");
  });
  btnSolarNight?.addEventListener("click", () => {
    solarController?.setPreset("night");
  });

  solarSlider?.addEventListener("input", () => {
    const hour = parseFloat(solarSlider.value);
    solarController?.setLocalSolarHour(hour);
  });

  btnTimelapse?.addEventListener("click", () => {
    solarController?.toggleTimelapse();
  });

  btnSolarMobileTime?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = solarDock?.classList.toggle("mobile-slider-open") ?? false;
    document.body.classList.toggle("mobile-slider-open", isOpen);
    btnSolarMobileTime.classList.toggle("active", isOpen);
    btnSolarMobileTime.setAttribute("aria-expanded", String(isOpen));
  });

  document.addEventListener("click", (e) => {
    if (!solarDock?.classList.contains("mobile-slider-open")) return;
    if (solarDock.contains(e.target as Node)) return;
    solarDock.classList.remove("mobile-slider-open");
    document.body.classList.remove("mobile-slider-open");
    btnSolarMobileTime?.classList.remove("active");
    btnSolarMobileTime?.setAttribute("aria-expanded", "false");
  });

  btnDroneOrbit?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (droneOrbitController?.isOrbiting) {
      droneOrbitController.stop();
    } else {
      if (flightController?.isFlying) {
        setStatus(t("status.orbitWaitFlight"));
        return;
      }
      if (!appState.currentWonder) {
        setStatus(t("status.orbitSelectFirst"));
        return;
      }
      if (!appState.activePivotPos) {
        try {
          const targetMat = new THREE.Matrix4();
          current.cartographicToMatrix4(
            [appState.currentWonder.longitude, appState.currentWonder.latitude, appState.currentWonder.lookHeight ?? 24],
            {},
            targetMat,
          );
          appState.activePivotPos = new THREE.Vector3().setFromMatrixPosition(targetMat);
        } catch {
          // ignore
        }
      }
      if (!appState.activePivotPos) {
        setStatus(t("status.orbitAligning"));
        return;
      }
      droneOrbitController?.start(appState.currentWonder, appState.activePivotPos);
      hotspotManager?.closeCard(true);
      setStatus(t("status.orbitStarted", { name: getWonderDisplayName(appState.currentWonder) }));
    }
    updateDroneBtn();
  });

  btnPostcard?.addEventListener("click", () => {
    if (!appState.currentWonder || !viewer) {
      setStatus(t("status.postcardSelectFirst"));
      return;
    }
    const currentViewer = viewer;
    const targetWonder = appState.currentWonder;
    const markersToRestore: Array<{ ent: any; show: boolean }> = [];
    for (const w of WONDERS) {
      const ent = currentViewer.entities.getById(w.id);
      if (ent) {
        markersToRestore.push({ ent, show: ent.show });
        ent.show = false;
      }
    }
    hotspotManager?.closeCard(true);

    requestAnimationFrame(() => {
      try {
        const glCanvas = currentViewer.renderer.raw.domElement;
        const cardCanvas = generatePostcard({
          wonder: targetWonder,
          glCanvas,
          solarTimeText: solarTimeLabel?.textContent ?? "12:00",
          isWireframe: appState.wireframeOn,
          isNight: appState.landmarkNightOn || btnSolarNight?.classList.contains("active"),
        });
        showPostcardModal(cardCanvas, targetWonder);
        setStatus(t("status.postcardGenerated", { name: getWonderDisplayName(targetWonder) }));
      } catch (err) {
        console.error("生成明信片失败:", err);
        setStatus(t("status.postcardFailed"));
      } finally {
        for (const item of markersToRestore) {
          item.ent.show = item.show;
        }
      }
    });
  });

  let frameId = 0;
  const resetBudget = () => renderBudget.reset();
  document.addEventListener("visibilitychange", resetBudget);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(frameId);
    perfPanel?.dispose();
    document.removeEventListener("visibilitychange", resetBudget);
    solarController?.dispose();
    atmosphereManager?.dispose();
    landmarkOrbitManager?.destroy();
    landmarkManager?.destroy();
    current.destroy();
  });

  // Initialize atmospheric and dynamic weather manager
  atmosphereManager = new AtmosphereManager();

  // Check URL deep-link parameters
  const urlParams = new URLSearchParams(window.location.search);
  const targetId = urlParams.get("id");
  const rawTime = urlParams.get("time");
  const targetTime =
    rawTime && ["realtime", "dawn", "noon", "golden", "night"].includes(rawTime)
      ? (rawTime as SolarPreset)
      : undefined;
  const targetWireframe = urlParams.get("wireframe") === "1";
  const targetOrbit = urlParams.get("orbit") === "1";

  if (targetId) {
    const targetWonder = WONDERS.find((w) => w.id === targetId);
    if (targetWonder) {
      void visit(targetWonder, targetTime).then(() => {
        if (targetWireframe && btnWireframe && !appState.wireframeOn) {
          btnWireframe.click();
        }
        if (targetOrbit && btnDroneOrbit && !droneOrbitController?.isOrbiting) {
          btnDroneOrbit.click();
        }
      });
    }
  }

  // Start high-frame-rate continuous render loop
  let lastFrameTime = performance.now();
  const renderLoop = (now: number) => {
    const dt = Math.max(0, Math.min(0.1, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (!isWebGLContextLost) {
      try {
        if (viewer) {
          keepCameraTuned(viewer);
        }

    let rightOcclusionWidth = 0;
    if (landmarkMarkerList.length > 0 && viewer) {
      const domCanvas = viewer.renderer.raw.domElement;
      const isPanelOpen = panelEl && !panelEl.classList.contains("collapsed") && !panelEl.classList.contains("mobile-hidden");
      rightOcclusionWidth = isPanelOpen && window.innerWidth > 768 ? Math.min(340, window.innerWidth * 0.35) : 0;
      updateMarkerOcclusion({
        camera: viewer.camera.raw,
        canvasWidth: domCanvas?.clientWidth ?? window.innerWidth,
        canvasHeight: domCanvas?.clientHeight ?? window.innerHeight,
        markers: landmarkMarkerList,
        selectedId: appState.selectedId,
        activeCategory: appState.activeCategory,
        setEntityVisibility: (id, visible) => {
          const ent = viewer?.entities.getById(id);
          if (ent && ent.show !== visible) {
            ent.show = visible;
          }
        },
        setEntityPixelOffset: (id, dx, dy) => {
          const ent = viewer?.entities.getById(id);
          const sym = ent?.symbol;
          if (sym) {
            const cur = sym.pixelOffset;
            if (!cur || cur[0] !== dx || cur[1] !== dy) {
              sym.pixelOffset = [dx, dy];
            }
          }
        },
        rightOcclusionWidth,
        nowMs: now,
        pauseClusterCycle: hoveredMarkerId !== null,
      });
    }

    if (landmarkOrbitManager?.isActive) {
      landmarkOrbitManager.update(dt);
    } else {
      if (viewer) landmarkOrbitManager?.updateSpaceCompass(viewer.camera.raw);
      if (droneOrbitController?.isOrbiting) {
        droneOrbitController.update(dt);
      }
    }

        hotspotManager?.update(rightOcclusionWidth);
        landmarkManager?.updateAnimations(dt);
        atmosphereManager?.update(dt);
        if ((adaptive || diagnostics) && !document.hidden) {
          const renderer = current.renderer;
          const next = renderBudget.sample(now, renderer.resolutionScale, ratioLimit());
          if (next !== undefined) {
            if (adaptive && next !== renderer.resolutionScale) renderer.resolutionScale = next;
            if (diagnostics) {
              const info = renderer.raw.info;
              const sample = {
                frameMs: renderBudget.frameMs, cacheLimit,
                fps: renderBudget.fps, ratio: renderer.resolutionScale, adaptive,
                geometries: info.memory.geometries, textures: info.memory.textures,
                models: landmarkManager?.landmarkGroups.size ?? 0, lastLoad: landmarkManager?.lastLoad,
                losses, restores, renderFrame: "frame" in info.render ? info.render.frame : undefined,
              };
              container.dataset.perf = JSON.stringify(sample);
              perfPanel?.update(sample);
            }
          }
        }
      } catch (err) {
        console.warn("renderLoop recovered from error:", err);
      }
    }

    frameId = requestAnimationFrame(renderLoop);
  };
  frameId = requestAnimationFrame(renderLoop);

  if (!flightController.isFlying && !tourManager.isTouring && appState.selectedId === null) {
    setStatus(t("status.ready"));
  }
}

void boot().catch(showError);
