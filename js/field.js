import * as THREE from 'three';

// Scale: 1 Three.js unit = 1 cm (10 mm)
export const FIELD_SPEC = {
  width: 236.2,     // 2362 mm
  depth: 114.3,     // 1143 mm
  wallHeight: 7.0,  // 70 mm perimeter wall
  wallThick: 1.8,
  discDiameter: 5.6,   // 56 mm
  discRadius: 2.8,     // 28 mm
  discHeight: 0.85,    // 8.5 mm flat wooden disc
  slotDiameter: 6.0,   // 60 mm
  slotRadius: 3.0,     // 30 mm
  labHeight: 1.05,     // 10.5 mm raised grey lab platform
  startZone: { x: -73, z: 38, w: 48, d: 28 }, // Bottom-left Starting Zone (beside bars & cubes)
};

// Fixed laboratory slot world coordinates (middle-left grey platform)
export const LAB_SLOTS = [
  { id: 0, label: 'Lỗ #1 (Trên)', x: -107.5, z: -11.0, occupiedBy: null },
  { id: 1, label: 'Lỗ #2 (Giữa)', x: -107.5, z: 0.0, occupiedBy: null },
  { id: 2, label: 'Lỗ #3 (Dưới)', x: -107.5, z: 11.0, occupiedBy: null },
];

// Junior fixed positions inside Quarantine zone (top-left)
export const JUNIOR_DISC_POSITIONS = [
  { x: -102.0, z: -45.5 },
  { x: -89.5, z: -38.0 },
  { x: -101.5, z: -30.5 },
];

// Black tape line segments for both rendering and TCRT5000 sensor sampling
const BLACK_LINE_SEGMENTS = [
  // Quarantine border (bottom & right)
  { x1: -116.5, z1: -21.5, x2: -76.0, z2: -21.5, w: 2.0 },
  { x1: -76.0, z1: -56.0, x2: -76.0, z2: -21.5, w: 2.0 },
  // Bottom-left Starting Zone border (contains 2 biohazard bars, 10 red-cross cubes & robot)
  { x1: -116.5, z1: 21.5, x2: -62.0, z2: 21.5, w: 2.0 },
  { x1: -62.0, z1: 21.5, x2: -62.0, z2: 56.0, w: 2.0 },
  // Center H-shape network
  { x1: -56.0, z1: -25.0, x2: -56.0, z2: 25.0, w: 2.2 },
  { x1: -4.0, z1: -25.0, x2: -4.0, z2: 25.0, w: 2.2 },
  { x1: -56.0, z1: 0.0, x2: -4.0, z2: 0.0, w: 2.2 },
];

function createBiohazardTexture(bgColor = '#14161a', fgColor = '#f1f5f9') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.save();
  ctx.translate(128, 128);
  ctx.strokeStyle = fgColor;
  ctx.fillStyle = fgColor;

  // Stylized biohazard emblem (3 outer crescents + center ring)
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * 2 * Math.PI) / 3 - Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, -34, 34, 0, Math.PI * 2);
    ctx.lineWidth = 11;
    ctx.stroke();

    // Carve outer notch using background color
    ctx.beginPath();
    ctx.arc(0, -48, 17, 0, Math.PI * 2);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.restore();
  }

  // Inner circle cutout + ring
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fillStyle = bgColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = fgColor;
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRedCrossTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(50, 24, 28, 80);
  ctx.fillRect(24, 50, 80, 28);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function sampleBlackLine(x, z) {
  for (const s of BLACK_LINE_SEGMENTS) {
    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const lenSq = dx * dx + dz * dz;
    let t = ((x - s.x1) * dx + (z - s.z1) * dz) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const px = s.x1 + t * dx;
    const pz = s.z1 + t * dz;
    const dist = Math.hypot(x - px, z - pz);
    if (dist <= s.w * 0.55) return true;
  }
  return false;
}

export function buildField(scene) {
  const fieldGroup = new THREE.Group();
  const halfW = FIELD_SPEC.width / 2;
  const halfD = FIELD_SPEC.depth / 2;

  // 1. White competition mat base
  const matGeo = new THREE.BoxGeometry(FIELD_SPEC.width, 1.0, FIELD_SPEC.depth);
  const matMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.72,
    metalness: 0.02,
  });
  const baseMesh = new THREE.Mesh(matGeo, matMat);
  baseMesh.position.set(0, -0.5, 0);
  baseMesh.receiveShadow = true;
  fieldGroup.add(baseMesh);

  // 2. Perimeter white walls
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.55,
  });
  const wallConfigs = [
    [FIELD_SPEC.width + FIELD_SPEC.wallThick * 2, FIELD_SPEC.wallHeight, FIELD_SPEC.wallThick, 0, FIELD_SPEC.wallHeight / 2, -halfD - FIELD_SPEC.wallThick / 2],
    [FIELD_SPEC.width + FIELD_SPEC.wallThick * 2, FIELD_SPEC.wallHeight, FIELD_SPEC.wallThick, 0, FIELD_SPEC.wallHeight / 2, halfD + FIELD_SPEC.wallThick / 2],
    [FIELD_SPEC.wallThick, FIELD_SPEC.wallHeight, FIELD_SPEC.depth, -halfW - FIELD_SPEC.wallThick / 2, FIELD_SPEC.wallHeight / 2, 0],
    [FIELD_SPEC.wallThick, FIELD_SPEC.wallHeight, FIELD_SPEC.depth, halfW + FIELD_SPEC.wallThick / 2, FIELD_SPEC.wallHeight / 2, 0],
  ];
  for (const [w, h, d, x, y, z] of wallConfigs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    wall.position.set(x, y, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    fieldGroup.add(wall);
  }

  // 3. Black adhesive tape lines
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.55,
  });
  for (const seg of BLACK_LINE_SEGMENTS) {
    const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
    const angle = Math.atan2(seg.z2 - seg.z1, seg.x2 - seg.x1);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(len + seg.w * 0.4, 0.04, seg.w), tapeMat);
    tape.position.set((seg.x1 + seg.x2) / 2, 0.02, (seg.z1 + seg.z2) / 2);
    tape.rotation.y = -angle;
    tape.receiveShadow = true;
    fieldGroup.add(tape);
  }

  // Red hospital boundary tape on the right half (matching map visual)
  const redTapeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
  const redTape = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 64.0), redTapeMat);
  redTape.position.set(66.0, 0.02, 0.0);
  fieldGroup.add(redTape);

  // 4. Grey Laboratory structure with 3 real circular holes (60 mm diameter)
  const labShape = new THREE.Shape();
  const lxMin = -116.5;
  const lxMax = -98.5;
  const lzMin = -20.5;
  const lzMax = 20.5;
  // In Shape coordinates: sx = worldX, sy = -worldZ (after rotateX(-PI/2))
  labShape.moveTo(lxMin, -lzMax);
  labShape.lineTo(lxMax, -lzMax);
  labShape.lineTo(lxMax, -lzMin);
  labShape.lineTo(lxMin, -lzMin);
  labShape.closePath();

  for (const slot of LAB_SLOTS) {
    const hole = new THREE.Path();
    hole.absarc(slot.x, -slot.z, FIELD_SPEC.slotRadius, 0, Math.PI * 2, true);
    labShape.holes.push(hole);
  }

  const labGeo = new THREE.ExtrudeGeometry(labShape, {
    depth: FIELD_SPEC.labHeight,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 36,
  });
  const labMat = new THREE.MeshStandardMaterial({
    color: 0x7c8685,
    roughness: 0.52,
    metalness: 0.08,
  });
  const labMesh = new THREE.Mesh(labGeo, labMat);
  labMesh.rotation.x = -Math.PI / 2;
  labMesh.position.y = 0.0;
  labMesh.castShadow = true;
  labMesh.receiveShadow = true;
  fieldGroup.add(labMesh);

  // Subtle target rings on floor inside each lab slot (visual highlight when empty)
  const slotRings = [];
  for (const slot of LAB_SLOTS) {
    const ringGeo = new THREE.RingGeometry(2.7, 2.98, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(slot.x, 0.03, slot.z);
    fieldGroup.add(ring);
    slotRings.push(ring);
  }

  // 5. Decorative map props from Image 1: colored pins, 2 biohazard bars, 10 medical cubes
  const pinColors = [
    { z: -42, color: 0xfacc15 }, // Yellow
    { z: -33, color: 0x15803d }, // Green
    { z: -24, color: 0xdc2626 }, // Red
    { z: 24, color: 0xdc2626 },  // Red
    { z: 33, color: 0x15803d },  // Green
    { z: 42, color: 0xfacc15 },  // Yellow
  ];
  for (const px of [-42, -16]) {
    for (const p of pinColors) {
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.3, 2.6, 16),
        new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.35 })
      );
      pin.position.set(px, 1.3, p.z);
      pin.castShadow = true;
      fieldGroup.add(pin);
    }
  }

  // 2 black quarantine bars in bottom-left
  const bioTex = createBiohazardTexture('#111827', '#e2e8f0');
  for (const bx of [-110.5, -102.0]) {
    const barMat = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.45 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 27.0), barMat);
    bar.position.set(bx, 1.1, 39.0);
    bar.castShadow = true;
    fieldGroup.add(bar);

    const emblem = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 4.0),
      new THREE.MeshBasicMaterial({ map: bioTex })
    );
    emblem.rotation.x = -Math.PI / 2;
    emblem.position.set(bx, 2.22, 39.0);
    fieldGroup.add(emblem);
  }

  // 10 red-cross medical cubes in bottom-left
  const crossTex = createRedCrossTexture();
  const cubeTopMat = new THREE.MeshStandardMaterial({ map: crossTex, roughness: 0.4 });
  const cubeSideMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const cubeMats = [cubeSideMat, cubeSideMat, cubeTopMat, cubeSideMat, cubeSideMat, cubeSideMat];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 2; col++) {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), cubeMats);
      cube.position.set(-93.0 + col * 5.2, 1.3, 27.0 + row * 6.0);
      cube.castShadow = true;
      fieldGroup.add(cube);
    }
  }

  // 6. 3 Sample Discs (56 mm diameter, black wood + Biohazard icon)
  const discBioTex = createBiohazardTexture('#15171c', '#f8fafc');
  const discSideMat = new THREE.MeshStandardMaterial({
    color: 0x17191f,
    roughness: 0.55,
    metalness: 0.05,
  });
  const discTopMat = new THREE.MeshStandardMaterial({
    map: discBioTex,
    roughness: 0.45,
  });

  const discs = JUNIOR_DISC_POSITIONS.map((pos, idx) => {
    const discGroup = new THREE.Group();
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(FIELD_SPEC.discRadius, FIELD_SPEC.discRadius, FIELD_SPEC.discHeight, 32),
      [discSideMat, discTopMat, discSideMat]
    );
    cyl.position.y = FIELD_SPEC.discHeight / 2;
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    discGroup.add(cyl);

    discGroup.position.set(pos.x, 0, pos.z);
    fieldGroup.add(discGroup);

    return {
      id: idx,
      mesh: discGroup,
      x: pos.x,
      y: 0,
      z: pos.z,
      vy: 0,
      state: 'ON_FIELD', // ON_FIELD | HELD | FALLING | IN_SLOT
      slotId: null,
    };
  });

  scene.add(fieldGroup);
  return { fieldGroup, discs, slotRings };
}
