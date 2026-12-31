import * as THREE from "three";
import type tellux from "tellux";
import { loadLandmarkBuilder } from "./landmarks";
import { LandmarkResources } from "./landmarkResources";
import type { SurfaceKit } from "./surfaces";
import { WONDERS, type Wonder } from "./wonders";

export class LandmarkManager {
  private viewer: InstanceType<typeof tellux.Viewer>;
  private surfaceKit: SurfaceKit;
  public landmarksRoot: THREE.Group;
  public landmarkGroups: Map<string, THREE.Group> = new Map();
  private loadingLandmarks: Map<string, Promise<THREE.Group | undefined>> = new Map();
  private proximityRefPos: THREE.Vector3 | null = null;
  private destroyed = false;
  lastLoad: { id: string; ms: number } | undefined;
  private proximityDistance = 50_000;
  private readonly resources = new WeakMap<THREE.Group, LandmarkResources>();
  private desiredNightMode = false;
  private wireframeWonderIds: Set<string> = new Set();
  private _tempWorldPos = new THREE.Vector3();

  constructor(viewer: InstanceType<typeof tellux.Viewer>, surfaceKit: SurfaceKit, private readonly cacheLimit = 8) {
    this.viewer = viewer;
    this.surfaceKit = surfaceKit;

    const root = new THREE.Group();
    root.name = "earth-wonders-landmarks";
    viewer.scene.raw.add(root);
    this.landmarksRoot = root;
  }

  public async loadLandmark(wonder: Wonder): Promise<THREE.Group | undefined> {
    if (this.destroyed) return undefined;
    const existing = this.landmarkGroups.get(wonder.id);
    if (existing) {
      this.touch(wonder.id, existing);
      return existing;
    }

    const inFlight = this.loadingLandmarks.get(wonder.id);
    if (inFlight) return inFlight;

    const started = performance.now();
    const promise = (async () => {
      let group: THREE.Group | undefined;
      try {
        const build = await loadLandmarkBuilder(wonder.id);
        if (!build || this.destroyed) return undefined;
        group = build(this.surfaceKit);
        this.resources.set(group, new LandmarkResources(group, this.surfaceKit));
        group.name = wonder.id;
        group.userData.wonderId = wonder.id;
        group.matrixAutoUpdate = false;
        this.viewer.cartographicToMatrix4(
          [wonder.longitude, wonder.latitude, wonder.modelHeight ?? 0],
          { heading: wonder.modelHeading ?? 0 },
          group.matrix,
        );
        group.updateMatrixWorld(true);
        group.traverse((object) => {
          object.frustumCulled = false;
          object.raycast = () => {};
        });
        this.landmarksRoot.add(group);
        this.landmarkGroups.set(wonder.id, group);
        this.applyGroupProximity(group);
        if (this.desiredNightMode) {
          this.setNightMode(wonder.id, true);
        }
        if (this.wireframeWonderIds.has(wonder.id)) {
          this.setWireframe(wonder.id, true);
        }
        this.trimCache(wonder.id);
        this.lastLoad = { id: wonder.id, ms: Math.round(performance.now() - started) };
        return group;
      } catch (err) {
        if (group) this.release(wonder.id, group);
        console.error(`加载地标 ${wonder.nameZh} 失败:`, err);
        return undefined;
      } finally {
        this.loadingLandmarks.delete(wonder.id);
      }
    })();

    this.loadingLandmarks.set(wonder.id, promise);
    return promise;
  }

  public getLandmarkGroup(id: string): THREE.Group | undefined {
    return this.landmarkGroups.get(id);
  }

  /**
   * Update scene model visibility based on the focused landmark:
   * Keep only the active landmark and nearby structures within 50 km (e.g. Eiffel Tower and La Defense) to cut distant draw calls.
   */
  public updateProximityVisibility(referencePos: THREE.Vector3 | null, maxDistanceMeters = 50_000): void {
    this.proximityRefPos = referencePos ? referencePos.clone() : null;
    this.proximityDistance = maxDistanceMeters;
    for (const [id, group] of [...this.landmarkGroups]) {
      this.applyGroupProximity(group, maxDistanceMeters);
      if (group.visible) this.touch(id, group);
    }
    this.trimCache();
  }

  private applyGroupProximity(group: THREE.Group, maxDistanceMeters = this.proximityDistance): void {
    // Hide all high-detail 3D landmarks and night lights in space view (no focused landmark) to avoid WebGL shader overload or context loss from 39 models and dozens of PointLights
    if (!this.proximityRefPos) {
      group.visible = false;
      return;
    }
    this._tempWorldPos.setFromMatrixPosition(group.matrix);
    group.visible = this._tempWorldPos.distanceTo(this.proximityRefPos) <= maxDistanceMeters;
  }

  public setWireframe(wonderId: string, enabled: boolean): void {
    if (enabled) {
      this.wireframeWonderIds.add(wonderId);
    } else {
      this.wireframeWonderIds.delete(wonderId);
    }
    const grp = this.landmarkGroups.get(wonderId);
    if (!grp) return;
    grp.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = (c as THREE.Mesh).material;
        if (Array.isArray(m)) {
          m.forEach((mat) => {
            if ("wireframe" in mat) (mat as THREE.MeshStandardMaterial).wireframe = enabled;
          });
        } else if (m && "wireframe" in m) {
          (m as THREE.MeshStandardMaterial).wireframe = enabled;
        }
      }
    });
  }

  public setNightMode(wonderId: string, enabled: boolean): void {
    const grp = this.landmarkGroups.get(wonderId);
    if (!grp) return;
    if (grp.userData?.__nightModeState === enabled) return;
    if (typeof grp.userData?.setNightMode === "function") {
      grp.userData.setNightMode(enabled);
      grp.userData.__nightModeState = enabled;
      this.resources.get(grp)?.capture();
    }
  }

  /**
   * Sync global day/night state to all loaded landmarks (including same-city neighbors) and any models loaded asynchronously later.
   */
  public setAllNightMode(enabled: boolean): void {
    this.desiredNightMode = enabled;
    for (const id of this.landmarkGroups.keys()) {
      this.setNightMode(id, enabled);
    }
  }

  /**
   * Drive per-frame dynamic lighting effects for visible landmarks (e.g. Skytree color gradients, Eiffel searchlights, Akashi pearl lights).
   */
  public updateAnimations(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    for (const group of this.landmarkGroups.values()) {
      if (!group.visible) continue;
      if (typeof group.userData?.updateAnimation === "function") {
        group.userData.updateAnimation(safeDt, this.desiredNightMode);
      }
    }
  }

  public loadNearby(pivot: THREE.Vector3): void {
    if (this.destroyed) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (const w of WONDERS) {
      if (this.landmarkGroups.has(w.id) || this.loadingLandmarks.has(w.id)) continue;
      this.viewer.cartographicToMatrix4([w.longitude, w.latitude, w.modelHeight ?? 0], {}, matrix);
      if (pos.setFromMatrixPosition(matrix).distanceTo(pivot) <= 50_000) void this.loadLandmark(w);
    }
  }

  private touch(id: string, group: THREE.Group): void {
    this.landmarkGroups.delete(id);
    this.landmarkGroups.set(id, group);
  }

  /** Soft total limit: visible nearby models are never evicted. */
  private trimCache(protectedId?: string): void {
    const limit = Math.max(1, this.cacheLimit);
    for (const [id, group] of this.landmarkGroups) {
      if (this.landmarkGroups.size <= limit) break;
      if (group.visible || id === protectedId) continue;
      this.release(id, group);
    }
  }

  private release(id: string, group: THREE.Group): void {
    this.landmarksRoot.remove(group);
    const owned = this.resources.get(group) ?? new LandmarkResources(group, this.surfaceKit);
    owned.dispose();
    this.resources.delete(group);
    this.landmarkGroups.delete(id);
  }

  public destroy(): void {
    this.destroyed = true;
    for (const [id, group] of this.landmarkGroups) this.release(id, group);
    this.landmarkGroups.clear();
    this.loadingLandmarks.clear();
    if (this.landmarksRoot.parent) {
      this.landmarksRoot.parent.remove(this.landmarksRoot);
    }
  }
}
