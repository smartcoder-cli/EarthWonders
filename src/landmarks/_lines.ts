import * as THREE from "three";

interface LandmarkLinePalette {
  color: number;
  opacity: number;
  thresholdAngle: number;
  minDiagonal?: number;
}

const LANDMARK_LINE_PALETTES: Record<string, LandmarkLinePalette> = {
  giza: {
    color: 0x3d2b1a, // Warm Egyptian ochre deep-shadow crevice tone
    opacity: 0.88,
    thresholdAngle: 24,
    minDiagonal: 0.8,
  },
  wall: {
    color: 0x221e1a, // Ming Great Wall gray brick and mossy mortar dark line
    opacity: 0.84,
    thresholdAngle: 22,
    minDiagonal: 0.7,
  },
  petra: {
    color: 0x381812, // Petra Nabataean red sandstone canyon dark crimson shadow
    opacity: 0.86,
    thresholdAngle: 22,
    minDiagonal: 0.6,
  },
  colosseum: {
    color: 0x34291c, // Roman travertine weathered shadow line
    opacity: 0.82,
    thresholdAngle: 24,
    minDiagonal: 0.8,
  },
  chichen: {
    color: 0x2c271e, // Mayan rainforest limestone aged carved line
    opacity: 0.86,
    thresholdAngle: 22,
    minDiagonal: 0.7,
  },
  machu: {
    color: 0x222629, // Andean granite and basalt cool deep line
    opacity: 0.84,
    thresholdAngle: 22,
    minDiagonal: 0.6,
  },
  taj: {
    color: 0x3e4950, // Mughal white marble carved cool gray-blue shadow line
    opacity: 0.72,
    thresholdAngle: 24,
    minDiagonal: 0.8,
  },
  christ: {
    color: 0x30383d, // Rio Christ the Redeemer soapstone mosaic origami-style drapery fold line
    opacity: 0.78,
    thresholdAngle: 24,
    minDiagonal: 0.6,
  },
  pentagon: {
    color: 0x243248, // Pentagon concrete panel joint line
    opacity: 0.8,
    thresholdAngle: 25,
    minDiagonal: 1.0,
  },
  fast: {
    color: 0x1f3c55, // China FAST steel ring beam and truss line
    opacity: 0.75,
    thresholdAngle: 20,
    minDiagonal: 1.0,
  },
  burj: {
    color: 0x334155, // Burj Khalifa vertical curtain-wall fin line
    opacity: 0.8,
    thresholdAngle: 22,
    minDiagonal: 1.5,
  },
  apple: {
    color: 0x1e293b, // Apple Park minimalist dark curtain wall and pure-white horizontal canopy line
    opacity: 0.75,
    thresholdAngle: 24,
    minDiagonal: 1.0,
  },
  sydney: {
    color: 0x334155, // Sydney Opera House architectural sketch dark-slate outline
    opacity: 0.72,
    thresholdAngle: 25,
    minDiagonal: 0.8,
  },
  globalcenter: {
    color: 0x0369a1, // Chengdu Global Center gull-wing wave canopy and crisp dark-blue curtain-wall grid line
    opacity: 0.85,
    thresholdAngle: 22,
    minDiagonal: 1.0,
  },
  hzmb: {
    color: 0x1e293b, // Hong Kong-Zhuhai-Macao Bridge cable-stayed towers and artificial island revetment outline
    opacity: 0.85,
    thresholdAngle: 20,
    minDiagonal: 1.0,
  },
  goldengate: {
    color: 0x7c2d12, // Golden Gate Bridge International Orange steel truss and main cable shadow outline
    opacity: 0.88,
    thresholdAngle: 22,
    minDiagonal: 1.0,
  },
  svalbard: {
    color: 0x0f172a, // Svalbard Global Seed Vault concrete wedge monolith entrance and polar rock strata line
    opacity: 0.92,
    thresholdAngle: 18,
    minDiagonal: 0.4,
  },
  liberty: {
    color: 0x164e3f, // Statue of Liberty patinated copper folds and star-fortress shadow outline
    opacity: 0.86,
    thresholdAngle: 22,
    minDiagonal: 0.5,
  },
  defense: {
    color: 0x1e293b, // Grande Arche de la Defense hypercube white marble edge and crisp curtain-wall grid line
    opacity: 0.88,
    thresholdAngle: 20,
    minDiagonal: 0.8,
  },
  eiffel: {
    color: 0x5c4218, // Eiffel Tower wrought-iron lattice and three-tier observation deck shadow outline
    opacity: 0.88,
    thresholdAngle: 20,
    minDiagonal: 0.6,
  },
  parthenon: {
    color: 0x573b18, // Athens Parthenon Doric column fluting and marble pediment outline
    opacity: 0.86,
    thresholdAngle: 22,
    minDiagonal: 0.5,
  },
  futuremuseum: {
    color: 0x0f172a, // Dubai Museum of the Future stainless-steel curved panels and diagrid truss line
    opacity: 0.90,
    thresholdAngle: 18,
    minDiagonal: 0.6,
  },
  sagrada: {
    color: 0x452306, // Sagrada Familia honeycomb bell towers, naturalistic facades, and branching tree-column shadow lines
    opacity: 0.88,
    thresholdAngle: 20,
    minDiagonal: 0.5,
  },
  himeji: {
    color: 0x1e242d, // Himeji Castle black roof tiles and pure-white plaster curved eaves shadow outline
    opacity: 0.86,
    thresholdAngle: 22,
    minDiagonal: 0.5,
  },
  triomphe: {
    color: 0x3b3126, // Paris Arc de Triomphe warm-gray Lutetian limestone moldings and cornice shadow line
    opacity: 0.78,
    thresholdAngle: 24,
    minDiagonal: 0.65,
  },
};


const _lineMaterialCache = new Map<string, THREE.LineBasicMaterial>();

export function isSharedLineMaterial(material: THREE.Material): boolean {
  for (const cached of _lineMaterialCache.values()) {
    if (cached === material) return true;
  }
  return false;
}

function getLineMaterial(color: number, opacity: number): THREE.LineBasicMaterial {
  const key = `${color}_${opacity}`;
  let mat = _lineMaterialCache.get(key);
  if (!mat) {
    mat = new THREE.LineBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthTest: true,
      depthWrite: false,
    });
    _lineMaterialCache.set(key, mat);
  }
  return mat;
}

const _calcBox = new THREE.Box3();
const _calcSize = new THREE.Vector3();

export function attachLandmarkLines(root: THREE.Group, wonderId: string) {
  const palette = LANDMARK_LINE_PALETTES[wonderId];
  if (!palette) return root;

  // With parent mesh polygonOffset enabled, outlines are no longer half-occluded; soften by 0.34x into natural architectural seams instead of heavy cartoon strokes
  const effectiveOpacity = Math.min(0.32, Number((palette.opacity * 0.34).toFixed(2)));
  const lineMat = getLineMaterial(palette.color, effectiveOpacity);
  const minDiag = palette.minDiagonal ?? 0.6;
  const threshold = palette.thresholdAngle;

  const candidates: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    if (mesh.userData?.skipLines) return;
    candidates.push(mesh);
  });

  for (const mesh of candidates) {
    const geo = mesh.geometry;
    if (!geo || !geo.getAttribute("position")) continue;

    _calcBox.setFromBufferAttribute(geo.getAttribute("position") as THREE.BufferAttribute);
    _calcBox.getSize(_calcSize);
    if (_calcSize.length() < minDiag) continue;

    if (!geo.userData) geo.userData = {};
    let edgesGeo = geo.userData._edgesGeo as THREE.EdgesGeometry | undefined;
    if (!edgesGeo) {
      edgesGeo = new THREE.EdgesGeometry(geo, threshold);
      geo.userData._edgesGeo = edgesGeo;
    }

    if (edgesGeo.getAttribute("position") && edgesGeo.getAttribute("position").count > 0) {
      // Per WebGL spec, gl.polygonOffset only affects filled triangles, not GL_LINES;
      // push parent mesh filled faces slightly back in depth (+1) to eliminate outline flickering on all landmarks.
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !m.polygonOffset) {
          m.polygonOffset = true;
          m.polygonOffsetFactor = 1;
          m.polygonOffsetUnits = 1;
        }
      }
      const line = new THREE.LineSegments(edgesGeo, lineMat);
      line.renderOrder = 1;
      mesh.add(line);
    }
  }

  return root;
}
