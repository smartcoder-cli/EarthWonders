import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { LandmarkManager } from "../src/landmarkManager";
import { WONDERS } from "../src/wonders";

describe("LandmarkManager Proximity Visibility & Night Sync", () => {
  it("keeps active and neighboring landmarks (<50km) visible while hiding distant ones", () => {
    const scene = new THREE.Scene();
    const mockViewer = {
      scene: { raw: scene },
      cartographicToMatrix4: () => {},
    } as any;
    const manager = new LandmarkManager(mockViewer, {} as any);

    const eiffel = new THREE.Group();
    eiffel.matrix.makeTranslation(0, 0, 0);
    const defense = new THREE.Group();
    defense.matrix.makeTranslation(8_000, 0, 0); // 8km away (same metro area)
    const giza = new THREE.Group();
    giza.matrix.makeTranslation(3_000_000, 0, 0); // 3,000km away

    manager.landmarkGroups.set("eiffel", eiffel);
    manager.landmarkGroups.set("defense", defense);
    manager.landmarkGroups.set("giza", giza);

    manager.updateProximityVisibility(new THREE.Vector3(0, 0, 0));
    expect(eiffel.visible).toBe(true);
    expect(defense.visible).toBe(true);
    expect(giza.visible).toBe(false);

    // Space view hides 3D landmark meshes & lights to keep WebGL stable
    manager.updateProximityVisibility(null);
    expect(eiffel.visible).toBe(false);
    expect(defense.visible).toBe(false);
    expect(giza.visible).toBe(false);

    manager.destroy();
  });

  it("synchronizes night mode across all neighboring landmarks and deduplicates repeat calls", async () => {
    const scene = new THREE.Scene();
    const mockViewer = {
      scene: { raw: scene },
      cartographicToMatrix4: () => {},
    } as any;
    const tex = new THREE.Texture();
    (tex as any).image = { width: 4, height: 4 };
    const stubKit = new Proxy({}, { get: () => tex }) as any;
    const manager = new LandmarkManager(mockViewer, stubKit);

    const eiffel = new THREE.Group();
    const eiffelSpy = vi.fn();
    eiffel.userData.setNightMode = eiffelSpy;

    const triomphe = new THREE.Group();
    const triompheSpy = vi.fn();
    triomphe.userData.setNightMode = triompheSpy;

    manager.landmarkGroups.set("eiffel", eiffel);
    manager.landmarkGroups.set("triomphe", triomphe);

    // Enable global night mode -> adjacent landmarks light up in sync; duplicate calls are debounced without re-traversing
    manager.setAllNightMode(true);
    manager.setAllNightMode(true);
    expect(eiffelSpy).toHaveBeenCalledTimes(1);
    expect(eiffelSpy).toHaveBeenCalledWith(true);
    expect(triompheSpy).toHaveBeenCalledTimes(1);
    expect(triompheSpy).toHaveBeenCalledWith(true);

    // If a new landmark loads asynchronously while night mode is active, auto-sync night lighting upon load
    const fastWonder = WONDERS.find((w) => w.id === "fast")!;
    const loadedFast = await manager.loadLandmark(fastWonder);
    expect(loadedFast).toBeDefined();
    expect(loadedFast?.userData.__nightModeState).toBe(true);

    // Switch back to daytime -> all loaded landmarks (including same-city neighbors) restore daytime materials
    manager.setAllNightMode(false);
    expect(eiffelSpy).toHaveBeenLastCalledWith(false);
    expect(triompheSpy).toHaveBeenLastCalledWith(false);
    expect(loadedFast?.userData.__nightModeState).toBe(false);

    manager.destroy();
  });
});

it("loads only neighbors inside 50 km and stops after destruction", () => {
  const viewer = {
    scene: { raw: new THREE.Scene() },
    cartographicToMatrix4([lon, lat]: number[], _: unknown, matrix: THREE.Matrix4) {
      const near = lon === WONDERS[0].longitude && lat === WONDERS[0].latitude;
      matrix.makeTranslation(near ? 50000 : 50001, 0, 0);
    },
  };
  const manager = new LandmarkManager(viewer as any, {} as any);
  const load = vi.spyOn(manager, "loadLandmark").mockResolvedValue(undefined);
  manager.loadNearby(new THREE.Vector3());
  expect(load).toHaveBeenCalledWith(WONDERS[0]);
  manager.destroy();
  manager.loadNearby(new THREE.Vector3());
  expect(load).toHaveBeenCalledTimes(1);
});

it("evicts least-recently-used hidden models, never evicting visible neighbors", async () => {
  const viewer = { scene: { raw: new THREE.Scene() } } as any;
  const manager = new LandmarkManager(viewer, {} as any, 2);
  const add = (id: string, distance: number) => {
    const group = new THREE.Group();
    group.matrix.makeTranslation(distance, 0, 0);
    const geo = new THREE.BoxGeometry();
    const dispose = vi.spyOn(geo, "dispose");
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
    manager.landmarksRoot.add(group);
    manager.landmarkGroups.set(id, group);
    return {group, dispose};
  };
  const old = add("giza", 999_999);
  const recent = add("wall", 999_999);
  const visible = add("eiffel", 0);
  // Touch the old entry to make the other distant model the eviction candidate.
  expect(await manager.loadLandmark(WONDERS.find(w => w.id === "giza")!)).toBe(old.group);
  manager.updateProximityVisibility(new THREE.Vector3());
  expect(manager.landmarkGroups.has("wall")).toBe(false);
  expect(recent.dispose).toHaveBeenCalledTimes(1);
  expect(recent.group.parent).toBeNull();
  expect(old.dispose).not.toHaveBeenCalled();
  expect(visible.dispose).not.toHaveBeenCalled();
  const neighbor = add("defense", 8_000);
  const third = add("triomphe", 12_000);
  manager.updateProximityVisibility(new THREE.Vector3());
  expect(manager.landmarkGroups.size).toBe(3);
  expect(neighbor.dispose).not.toHaveBeenCalled();
  expect(third.dispose).not.toHaveBeenCalled();
  expect(old.dispose).toHaveBeenCalledTimes(1);
  manager.destroy();
  expect(visible.dispose).toHaveBeenCalledTimes(1);
});
