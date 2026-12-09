import * as THREE from "three";
import { box, cyl, stone } from "../../_shared";
import type { SurfaceKit } from "../../../surfaces";

/**
 * Procedural model of the Elizabeth Tower (Big Ben) and the river front of
 * the Palace of Westminster, London.
 * - 1:1 meter scale, Y-up, ground at y = 0
 * - Tower at origin; palace wing extends south (+Z), river front faces +X
 * - Clock hands turn in updateAnimation; dials, windows and the Ayrton
 *   Light glow in setNightMode
 */

function facadeTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 256;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  const ev = document.createElement("canvas");
  ev.width = w;
  ev.height = h;
  const ectx = ev.getContext("2d");
  if (ctx && ectx) {
    ctx.fillStyle = "#d9c69c";
    ctx.fillRect(0, 0, w, h);
    // subtle stone coursing
    ctx.fillStyle = "rgba(120,96,58,0.18)";
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 2);
    ectx.fillStyle = "#000000";
    ectx.fillRect(0, 0, w, h);
    // three storeys of tall Gothic windows
    const cols = 10;
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 14 + c * ((w - 28) / cols);
        const y = 18 + r * ((h - 36) / rows);
        const ww = 26;
        const wh = 52;
        ctx.fillStyle = "#3d3a33";
        ctx.beginPath();
        ctx.moveTo(x, y + wh);
        ctx.lineTo(x, y + 10);
        ctx.quadraticCurveTo(x + ww / 2, y - 6, x + ww, y + 10);
        ctx.lineTo(x + ww, y + wh);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,244,214,0.25)";
        ctx.fillRect(x + ww / 2 - 1, y + 8, 2, wh - 8);
        ectx.fillStyle = "#ffb84d";
        ectx.beginPath();
        ectx.moveTo(x, y + wh);
        ectx.lineTo(x, y + 10);
        ectx.quadraticCurveTo(x + ww / 2, y - 6, x + ww, y + 10);
        ectx.lineTo(x + ww, y + wh);
        ectx.closePath();
        ectx.fill();
      }
    }
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  const emissiveMap = new THREE.CanvasTexture(ev);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.needsUpdate = true;
  return { map, emissiveMap };
}

export default function createLandmark(_kit: SurfaceKit): THREE.Group {
  const root = new THREE.Group();

  const limestone = stone(0xcbb489, 0.87);
  const limestoneDark = stone(0xa9906a, 0.9);
  const slate = stone(0x39414d, 0.7, 0.1);
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xc9a227, roughness: 0.35, metalness: 0.75,
    emissive: 0x000000, emissiveIntensity: 0,
  });
  const dialMat = new THREE.MeshStandardMaterial({
    color: 0xf5efdd, roughness: 0.4, metalness: 0.05,
    emissive: 0x000000, emissiveIntensity: 0,
  });
  const darkInset = stone(0x2c2c30, 0.9);
  const ayrtonMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4, roughness: 0.3,
    emissive: 0x000000, emissiveIntensity: 0,
  });
  const { map, emissiveMap } = facadeTextures();
  map.repeat.set(3, 1);
  emissiveMap.repeat.set(3, 1);
  const palaceMat = new THREE.MeshStandardMaterial({
    map, roughness: 0.85, metalness: 0.03,
    emissive: 0x000000, emissiveMap, emissiveIntensity: 0,
  });

  // ---------- Elizabeth Tower (96 m) ----------
  const tower = new THREE.Group();
  tower.position.z = -112; // origin at complex centre, tower at NW end
  root.add(tower);

  // stepped base and shaft (12 m square)
  box(tower, limestoneDark, 16, 3, 16, 0, 0, 0);
  box(tower, limestone, 13.5, 4, 13.5, 0, 3, 0);
  box(tower, limestone, 12, 42, 12, 0, 7, 0);
  // corner buttresses with setbacks
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(tower, limestoneDark, 2.2, 30, 2.2, sx * 6.1, 7, sz * 6.1);
      box(tower, limestoneDark, 1.7, 19, 1.7, sx * 6.0, 37, sz * 6.0);
    }
  }
  // string courses
  for (const y of [20, 33, 46]) box(tower, limestoneDark, 12.7, 0.9, 12.7, 0, y, 0);
  // narrow window slits up the shaft, all four faces
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      box(tower, darkInset, 0.25, 2.6, 1.1, sx * 6.05, 11 + i * 6, 0);
      box(tower, darkInset, 1.1, 2.6, 0.25, 0, 11 + i * 6, sx * 6.05);
    }
  }
  // paired lancet windows just below the clock stage
  for (const sx of [-1, 1]) {
    box(tower, darkInset, 0.25, 4.2, 1.5, sx * 6.05, 43.5, -1.6);
    box(tower, darkInset, 0.25, 4.2, 1.5, sx * 6.05, 43.5, 1.6);
  }

  // clock stage (49–61 m), dials 6.9 m across centred at 55 m
  box(tower, limestone, 13.4, 12, 13.4, 0, 49, 0);
  box(tower, goldTrim, 13.8, 0.7, 13.8, 0, 49, 0);
  box(tower, goldTrim, 13.8, 0.7, 13.8, 0, 60.3, 0);

  const minuteHands: THREE.Group[] = [];
  const dialDirs: Array<[number, number, number]> = [
    [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2],
    [0, 1, 0], [0, -1, Math.PI],
  ];
  for (const [dx, dz, ry] of dialDirs) {
    const dial = new THREE.Group();
    dial.position.set(dx * 6.75, 55, dz * 6.75);
    dial.rotation.y = ry;
    tower.add(dial);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.45, 0.35, 40), dialMat);
    face.rotation.x = Math.PI / 2;
    dial.add(face);
    box(dial, goldTrim, 8.6, 8.6, 0.22, 0, -4.3, -0.12);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.32, 10, 40), goldTrim);
    ring.position.z = 0.1;
    dial.add(ring);
    // hour markers
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.8, 0.15), darkInset);
      tick.position.set(Math.sin(a) * 2.85, Math.cos(a) * 2.85, 0.24);
      tick.rotation.z = -a;
      dial.add(tick);
    }
    // hands at twelve; minute hand turns in updateAnimation
    const hour = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.1, 0.16), darkInset);
    hour.position.set(0, 0.85, 0.3);
    dial.add(hour);
    const minutePivot = new THREE.Group();
    minutePivot.position.z = 0.38;
    dial.add(minutePivot);
    const minute = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.1, 0.14), darkInset);
    minute.position.y = 1.25;
    minutePivot.add(minute);
    minuteHands.push(minutePivot);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), goldTrim);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 0.4;
    dial.add(boss);
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(tower, limestone, 0.4, 0.65, 4.5, sx * 6.5, 61, sz * 6.5, 8);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.72, 3.4, 8), slate);
      pin.position.set(sx * 6.5, 67.2, sz * 6.5);
      tower.add(pin);
    }
  }

  // belfry (61–72 m): arched openings with paired columns
  box(tower, limestone, 12.4, 11, 12.4, 0, 61, 0);
  for (const [dx, dz, ry] of dialDirs) {
    const arch = new THREE.Group();
    arch.position.set(dx * 6.25, 62.2, dz * 6.25);
    arch.rotation.y = ry;
    tower.add(arch);
    box(arch, darkInset, 5.6, 8.2, 0.3, 0, 0, 0);
    for (const cx of [-1.9, 0, 1.9]) box(arch, limestone, 0.55, 8.2, 0.45, cx, 0, 0.08);
    box(arch, limestoneDark, 6.2, 0.8, 0.5, 0, 8.2, 0.05);
  }
  box(tower, goldTrim, 12.9, 0.55, 12.9, 0, 71.2, 0);
  box(tower, limestoneDark, 13.2, 1.0, 13.2, 0, 72, 0);

  // corner pinnacles and octagonal spire to 96 m
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(tower, limestone, 0.55, 0.85, 5.5, sx * 5.9, 73, sz * 5.9, 8);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.2, 8), slate);
      pin.position.set(sx * 5.9, 80.6, sz * 5.9);
      tower.add(pin);
    }
  }
  const spireBase = cyl(tower, limestone, 5.6, 6.4, 3.5, 0, 73, 0, 8);
  spireBase.rotation.y = Math.PI / 8;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(5.4, 17.5, 8), slate);
  spire.rotation.y = Math.PI / 8;
  spire.position.y = 76.5 + 17.5 / 2;
  tower.add(spire);
  // spire dormer windows on four faces
  for (const [dx, dz, ry] of dialDirs) {
    const dormer = new THREE.Group();
    dormer.position.set(dx * 3.1, 79.5, dz * 3.1);
    dormer.rotation.y = ry;
    tower.add(dormer);
    box(dormer, limestone, 1.3, 2.6, 0.9, 0, 0, 0);
    box(dormer, darkInset, 0.8, 1.7, 0.2, 0, 0.35, 0.42);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.5, 4), slate);
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 3.3;
    dormer.add(cap);
  }
  // Ayrton Light lantern above the spire
  cyl(tower, goldTrim, 0.16, 0.16, 2.6, 0, 93.6, 0, 8);
  const ayrton = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), ayrtonMat);
  ayrton.position.y = 95.6;
  tower.add(ayrton);

  // ---------- Palace of Westminster: courtyard complex ----------
  // River range along +X, a parallel west range, and cross ranges between
  // them forming two courtyards (as seen from above), Victoria Tower south.
  const palace = new THREE.Group();
  // Elizabeth Tower stands at the complex's northwest corner; the palace
  // ranges extend south and east of it toward the river front.
  palace.position.x = 21;
  palace.position.z = -112;
  root.add(palace);
  const wingLen = 218;
  const wingZ = 10 + wingLen / 2;

  function range(cx: number, cz: number, w: number, len: number, h: number, alongZ: boolean) {
    const g = new THREE.Group();
    palace.add(g);
    box(g, limestoneDark, alongZ ? w + 2.5 : len + 2.5, 2.2, alongZ ? len + 3 : w + 2.5, cx, 0, cz);
    const body = box(g, palaceMat, alongZ ? w : len, h, alongZ ? len : w, cx, 2.2, cz);
    body.userData.keepUv = true;
    for (const fy of [0.36, 0.68]) {
      box(g, limestoneDark, alongZ ? w + 0.7 : len + 0.7, 0.8, alongZ ? len + 0.7 : w + 0.7, cx, 2.2 + h * fy, cz);
    }
    box(g, limestoneDark, alongZ ? w + 1.6 : len + 1.2, 1.2, alongZ ? len + 1.2 : w + 1.6, cx, 2.2 + h, cz);
    // pitched slate roof
    const rise = Math.min(8.5, w * 0.38);
    const half = w / 2 + 0.4;
    const slopeLen = Math.hypot(half, rise) + 0.6;
    const ang = Math.atan2(rise, half);
    for (const sd of [-1, 1]) {
      const slope = alongZ
        ? box(g, slate, slopeLen, 0.45, len, cx + sd * half / 2, 3.4 + h + rise / 2 - 0.2, cz)
        : box(g, slate, len, 0.45, slopeLen, cx, 3.4 + h + rise / 2 - 0.2, cz + sd * half / 2);
      if (alongZ) slope.rotation.z = -sd * ang; else slope.rotation.x = sd * ang;
    }
    box(g, limestoneDark, alongZ ? 1.4 : len, 0.9, alongZ ? len : 1.4, cx, 3.4 + h + rise, cz);
    return g;
  }

  function pinnacleRow(x0: number, z0: number, x1: number, z1: number, n: number, y: number) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      cyl(palace, limestone, 0.34, 0.58, 3.8, x, y, z, 6);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.68, 3.0, 6), slate);
      tip.position.set(x, y + 5.3, z);
      palace.add(tip);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), goldTrim);
      finial.position.set(x, y + 6.9, z);
      palace.add(finial);
    }
  }

  // river range (tallest, facing the Thames) + west range + cross ranges
  range(0, wingZ, 22, wingLen, 24, true);
  range(-54, wingZ + 6, 20, wingLen - 20, 21, true);
  range(-27, 34, 16, 56, 20, false);
  range(-27, wingZ, 18, 58, 23, false);
  range(-27, 178, 15, 56, 20, false);
  range(-27, 226, 16, 56, 20, false);
  // bay buttresses + pinnacles on the river front
  const bays = 26;
  for (let i = 0; i <= bays; i++) {
    const z = 10 + (i * wingLen) / bays;
    box(palace, limestoneDark, 1.2, 24, 1.7, 11.25, 2.2, z);
    if (z >= 28) box(palace, limestoneDark, 1.0, 21, 1.5, -64.2, 2.2, z);
  }
  pinnacleRow(11.25, 10, 11.25, 10 + wingLen, bays, 27.4);
  pinnacleRow(-64.2, 32, -64.2, 10 + wingLen - 4, bays - 2, 24.4);
  // Westminster Hall: great hammerbeam roof west of the north courtyard
  box(palace, limestoneDark, 22, 2, 72, -58, 0, 58);
  box(palace, palaceMat, 20, 15, 70, -58, 2, 58);
  for (const sd of [-1, 1]) {
    const slope = box(palace, slate, 13.5, 0.5, 71, -58 + sd * 5.2, 20.6, 58);
    slope.rotation.z = -sd * 0.62;
  }
  box(palace, limestoneDark, 1.2, 0.8, 71, -58, 24.6, 58);
  for (let i = 0; i <= 10; i++) {
    box(palace, limestoneDark, 1.0, 15, 1.5, -68.2, 2, 26 + i * 6.7);
  }
  // central block and spire over the middle cross range
  const octagon = cyl(palace, limestone, 11.5, 12.5, 9, -27, 24.2, wingZ, 8);
  octagon.rotation.y = Math.PI / 8;
  const octRoof = new THREE.Mesh(new THREE.ConeGeometry(11.8, 4.5, 8), slate);
  octRoof.rotation.y = Math.PI / 8;
  octRoof.position.set(-27, 35.4, wingZ);
  palace.add(octRoof);
  cyl(palace, limestone, 2.7, 3.6, 16, -27, 33.2, wingZ, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    cyl(palace, limestone, 0.3, 0.5, 3.4, -27 + Math.cos(a) * 3.6, 33.6, wingZ + Math.sin(a) * 3.6, 6);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 6), slate);
    tip.position.set(-27 + Math.cos(a) * 3.6, 38.2, wingZ + Math.sin(a) * 3.6);
    palace.add(tip);
  }
  const centralSpire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 40, 8), slate);
  centralSpire.position.set(-27, 69, wingZ);
  palace.add(centralSpire);
  cyl(palace, goldTrim, 0.1, 0.1, 3.2, -27, 88.5, wingZ, 6);

  // Victoria Tower at the south end: tall, turreted, flag flying
  const vicZ = 10 + wingLen + 11;
  const vicX = -16; // southwest corner, west of the river front
  box(palace, limestoneDark, 21, 3, 21, vicX, 0, vicZ);
  box(palace, limestone, 16, 66, 16, vicX, 3, vicZ);
  for (const y of [24, 45]) box(palace, limestoneDark, 16.9, 0.9, 16.9, vicX, y, vicZ);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(palace, limestoneDark, 2.8, 50, 2.8, vicX + sx * 8.2, 3, vicZ + sz * 8.2);
      box(palace, limestoneDark, 2.1, 16, 2.1, vicX + sx * 8.0, 53, vicZ + sz * 8.0);
      cyl(palace, limestone, 0.66, 1.05, 7.5, vicX + sx * 8.0, 69, vicZ + sz * 8.0, 8);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(1.18, 5.6, 8), slate);
      pin.position.set(vicX + sx * 8.0, 79.3, vicZ + sz * 8.0);
      palace.add(pin);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), goldTrim);
      finial.position.set(vicX + sx * 8.0, 82.4, vicZ + sz * 8.0);
      palace.add(finial);
    }
  }
  // great traceried window tiers on river (+X) and south (+Z) faces
  for (const y of [13, 33, 52]) {
    box(palace, darkInset, 0.3, 15, 6.2, vicX + 8.1, y, vicZ);
    box(palace, limestone, 0.4, 15, 0.7, vicX + 8.1, y, vicZ);
    box(palace, limestone, 0.4, 0.7, 6.2, vicX + 8.1, y + 7.5, vicZ);
    box(palace, darkInset, 6.2, 15, 0.3, vicX, y, vicZ + 8.1);
    box(palace, limestone, 0.7, 15, 0.4, vicX, y, vicZ + 8.1);
    box(palace, limestone, 6.2, 0.7, 0.4, vicX, y + 7.5, vicZ + 8.1);
  }
  box(palace, limestone, 17.6, 2.8, 17.6, vicX, 69, vicZ);
  box(palace, limestoneDark, 16.4, 1.1, 16.4, vicX, 71.8, vicZ);
  // small central turret cluster under the flagpole
  cyl(palace, limestone, 2.2, 3.0, 5, vicX, 72.9, vicZ, 8);
  const vicCap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.5, 8), slate);
  vicCap.position.set(vicX, 80.6, vicZ);
  palace.add(vicCap);
  cyl(palace, goldTrim, 0.15, 0.15, 19, vicX, 72.9, vicZ, 8);
  // Union flag flying from the Victoria Tower
  const flagCv = document.createElement("canvas");
  flagCv.width = 128; flagCv.height = 64;
  const fctx = flagCv.getContext("2d");
  if (fctx) {
    fctx.fillStyle = "#012169"; fctx.fillRect(0, 0, 128, 64);
    fctx.strokeStyle = "#ffffff"; fctx.lineWidth = 13;
    fctx.beginPath(); fctx.moveTo(0, 0); fctx.lineTo(128, 64);
    fctx.moveTo(128, 0); fctx.lineTo(0, 64); fctx.stroke();
    fctx.strokeStyle = "#C8102E"; fctx.lineWidth = 4.5;
    fctx.beginPath(); fctx.moveTo(0, 0); fctx.lineTo(128, 64);
    fctx.moveTo(128, 0); fctx.lineTo(0, 64); fctx.stroke();
    fctx.fillStyle = "#ffffff"; fctx.fillRect(49, 0, 30, 64); fctx.fillRect(0, 17, 128, 30);
    fctx.fillStyle = "#C8102E"; fctx.fillRect(54, 0, 20, 64); fctx.fillRect(0, 22, 128, 20);
  }
  const flagTex = new THREE.CanvasTexture(flagCv);
  flagTex.colorSpace = THREE.SRGBColorSpace;
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 4.25, 12, 1),
    new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  flag.position.set(vicX + 4.35, 89.2, vicZ);
  palace.add(flag);
  const flagBase = flag.geometry.attributes.position.array.slice();

  // ---------- hooks ----------
  root.userData.setNightMode = (isNight: boolean) => {
    dialMat.emissive.setHex(isNight ? 0xffdf9e : 0x000000);
    dialMat.emissiveIntensity = isNight ? 1.15 : 0;
    palaceMat.emissive.setHex(isNight ? 0xffffff : 0x000000);
    palaceMat.emissiveIntensity = isNight ? 0.85 : 0;
    ayrtonMat.emissive.setHex(isNight ? 0xffd76a : 0x000000);
    ayrtonMat.emissiveIntensity = isNight ? 2.4 : 0;
    goldTrim.emissive.setHex(isNight ? 0x8a5a00 : 0x000000);
    goldTrim.emissiveIntensity = isNight ? 0.35 : 0;
    limestone.emissive.setHex(isNight ? 0x4a3a1e : 0x000000);
    limestone.emissiveIntensity = isNight ? 0.32 : 0;
  };

  let elapsed = 0;
  root.userData.updateAnimation = (dt: number, _isNight: boolean) => {
    elapsed += Math.min(dt, 0.1);
    // one full minute-hand revolution every 60 seconds of viewing
    const angle = -(elapsed / 60) * Math.PI * 2;
    for (const hand of minuteHands) hand.rotation.z = angle;
    const pos = flag.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = flagBase[i * 3];
      const wave = Math.sin(elapsed * 3.2 + x * 0.9) * 0.32 * ((x + 4.25) / 8.5);
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
  };

  return root;
}
