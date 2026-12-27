import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { LandmarkResources } from "../src/landmarkResources";
import { attachLandmarkLines } from "../src/landmarks/_lines";
import type { SurfaceKit } from "../src/surfaces";

describe("Landmark-owned resources", () => {
  it("disposes unique geometry, instance buffers and swapped materials once, preserving shared and external resources", () => {
    const group = new THREE.Group();
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const shared = new THREE.Texture();
    const owned = new THREE.Texture();
    const day = new THREE.MeshStandardMaterial({ map: shared, bumpMap: owned });
    const night = new THREE.MeshStandardMaterial({ map: shared, bumpMap: owned });
    const spy = (r: { dispose: () => void }) => vi.spyOn(r, "dispose");
    const geometryDispose = spy(geo);
    const dayDispose = spy(day);
    const nightDispose = spy(night);
    const sharedDispose = spy(shared);
    const ownedDispose = spy(owned);
    const mesh = new THREE.Mesh(geo, day);
    const instance = new THREE.InstancedMesh(geo, day, 2);
    const instanceDispose = spy(instance);
    group.add(mesh, instance);
    attachLandmarkLines(group, "eiffel");
    const line = mesh.children[0] as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    expect(line).toBeDefined();
    const lineGeoDispose = spy(line.geometry);
    const lineMatDispose = spy(line.material);
    const tracker = new LandmarkResources(group, { marble: shared } as SurfaceKit);
    mesh.material = night;
    instance.material = night;
    tracker.capture();
    const external = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const externalDispose = spy(external.geometry);
    group.add(external);
    tracker.dispose();
    tracker.dispose();
    for (const fn of [geometryDispose, dayDispose, nightDispose, ownedDispose, instanceDispose, lineGeoDispose]) {
      expect(fn).toHaveBeenCalledTimes(1);
    }
    for (const fn of [sharedDispose, lineMatDispose, externalDispose]) expect(fn).not.toHaveBeenCalled();
  });
});
