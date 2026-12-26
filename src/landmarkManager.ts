import * as THREE from "three";
import type tellux from "tellux";
import { loadLandmarkBuilder } from "./landmarks";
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
  private desiredNightMode = false;
  private wireframeWonderIds: Set<string> = new Set();
  private _tempWorldPos = new THREE.Vector3();

  constructor(viewer: InstanceType<typeof tellux.Viewer>, surfaceKit: SurfaceKit) {
    this.viewer = viewer;
    this.surfaceKit = surfaceKit;

    const root = new THREE.Group();
    root.name = "earth-wonders-landmarks";
    viewer.scene.raw.add(root);
    this.landmarksRoot = root;
  }

  public async loadLandmark(wonder: Wonder): Promise<THREE.Group | undefined> {
    const existing = this.landmarkGroups.get(wonder.id);
    if (existing) return existing;

    const inFlight = this.loadingLandmarks.get(wonder.id);
    if (inFlight) return inFlight;

    const promise = (async () => {
      try {
        const build = await loadLandmarkBuilder(wonder.id);
        if (!build || this.destroyed) return undefined;
        const group = build(this.surfaceKit);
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
        return group;
      } catch (err) {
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
    for (const [, group] of this.landmarkGroups) {
      this.applyGroupProximity(group, maxDistanceMeters);
    }
  }

  private applyGroupProximity(group: THREE.Group, maxDistanceMeters = 50_000): void {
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

  public destroy(): void {
    this.destroyed = true;
    for (const [, group] of this.landmarkGroups) {
      this.landmarksRoot.remove(group);
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    }
    this.landmarkGroups.clear();
    this.loadingLandmarks.clear();
    if (this.landmarksRoot.parent) {
      this.landmarksRoot.parent.remove(this.landmarksRoot);
    }
  }
}
