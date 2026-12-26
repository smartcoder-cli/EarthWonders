import * as THREE from "three";
import { isSharedLineMaterial } from "./landmarks/_lines";
import { isSharedSurfaceTexture, type SurfaceKit } from "./surfaces";

// Model builders own their geometry and procedural materials. The SurfaceKit,
// outline palette, and environment maps are shared outside the model.
const TEXTURE_KEYS = [
  "map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap",
  "aoMap", "bumpMap", "alphaMap", "displacementMap", "lightMap", "specularMap",
  "clearcoatMap", "clearcoatNormalMap", "clearcoatRoughnessMap", "transmissionMap",
  "thicknessMap", "sheenColorMap", "sheenRoughnessMap", "iridescenceMap",
  "iridescenceThicknessMap", "specularIntensityMap", "specularColorMap",
  "anisotropyMap", "gradientMap", "matcap",
] as const;

/** Capture the builder's objects before other systems attach weather, etc. */
export class LandmarkResources {
  private readonly objects = new Set<THREE.Object3D>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();
  private disposed = false;

  constructor(root: THREE.Group, private readonly kit: SurfaceKit | null) {
    root.traverse(object => this.objects.add(object));
    this.capture();
  }

  /** Include materials replaced by day/night hooks, retaining earlier ones. */
  capture(): void {
    if (this.disposed) return;
    for (const object of this.objects) {
      const renderable = object as THREE.Mesh | THREE.Line | THREE.Points;
      if (renderable.geometry) this.geometries.add(renderable.geometry);
      const material = renderable.material;
      for (const mat of Array.isArray(material) ? material : [material]) {
        if (!mat || isSharedLineMaterial(mat)) continue;
        this.materials.add(mat);
        const record = mat as unknown as Record<string, unknown>;
        for (const key of TEXTURE_KEYS) {
          const val = record[key];
          if (val instanceof THREE.Texture && !isSharedSurfaceTexture(val, this.kit)) {
            this.textures.add(val);
          }
        }
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.capture();
    this.disposed = true;
    for (const object of this.objects) {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object instanceof THREE.Light) object.dispose();
    }
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.objects.clear();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
  }
}
