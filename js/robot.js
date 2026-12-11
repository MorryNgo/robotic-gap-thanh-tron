import * as THREE from 'three';

function createGearMesh(radius, teeth, thickness, color) {
  const shape = new THREE.Shape();
  const outerR = radius + 0.28;
  const innerR = radius - 0.22;
  const step = (Math.PI * 2) / (teeth * 2);

  for (let i = 0; i < teeth * 2; i++) {
    const a1 = i * step;
    const a2 = a1 + step * 0.55;
    const r = i % 2 === 0 ? outerR : innerR;
    const x1 = Math.cos(a1) * r;
    const y1 = Math.sin(a1) * r;
    const x2 = Math.cos(a2) * r;
    const y2 = Math.sin(a2) * r;
    if (i === 0) shape.moveTo(x1, y1);
    else shape.lineTo(x1, y1);
    shape.lineTo(x2, y2);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.35, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}

function createScoopBlade(sideSign) {
  // sideSign: -1 for Left (-Z), +1 for Right (+Z)
  const bladeGroup = new THREE.Group();

  const aluminumMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.3,
    metalness: 0.72,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.35,
    metalness: 0.3,
  });

  // Pivot arm connecting gear hub to scoop pocket
  const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.38, 0.8), aluminumMat);
  arm.position.set(2.2, 1.55, 0);
  arm.castShadow = true;
  bladeGroup.add(arm);

  // Vertical drop bracket
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.45), aluminumMat);
  bracket.position.set(4.1, 0.85, 0);
  bracket.castShadow = true;
  bladeGroup.add(bracket);

  // Vertical curved/angled cheek wall to cradle 56mm disc
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.35, 0.25), aluminumMat);
  wallBack.position.set(6.0, 0.72, 0);
  wallBack.castShadow = true;
  bladeGroup.add(wallBack);

  // Angled front funnel wing (self-centering V-entry)
  const funnel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 0.25), tipMat);
  funnel.position.set(8.8, 0.72, sideSign * 0.52);
  funnel.rotation.y = -sideSign * 0.48;
  funnel.castShadow = true;
  bladeGroup.add(funnel);

  // Rear containment stop tab (prevents disc sliding backward)
  const rearStop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.35, 1.35), aluminumMat);
  rearStop.position.set(3.9, 0.72, -sideSign * 0.62);
  rearStop.castShadow = true;
  bladeGroup.add(rearStop);

  // Thin bottom scoop lip that slides underneath the 56mm disc
  const bottomLip = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 1.45), tipMat);
  bottomLip.position.set(6.1, 0.08, -sideSign * 0.65);
  bottomLip.castShadow = true;
  bladeGroup.add(bottomLip);

  return bladeGroup;
}

export function buildRobot(scene) {
  const root = new THREE.Group();

  // Materials
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.25,
  });
  const topDeckMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.35,
    transparent: true,
    opacity: 0.94,
  });
  const standOffMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.75,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
  const servoMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 });
  const linkMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.65 });

  // 1. Lower Deck (18.5 x 17 cm)
  const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.45, 16.5), chassisMat);
  lowerDeck.position.set(-1.8, 2.2, 0);
  lowerDeck.castShadow = true;
  lowerDeck.receiveShadow = true;
  root.add(lowerDeck);

  // 2. Upper Deck (removable/transparent in X-Ray mode)
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.4, 15.8), topDeckMat);
  upperDeck.position.set(-2.0, 7.6, 0);
  upperDeck.castShadow = true;
  root.add(upperDeck);

  // 4 brass standoffs
  for (const [sx, sz] of [[-9.5, -6.8], [-9.5, 6.8], [5.2, -6.8], [5.2, 6.8]]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 5.1, 12), standOffMat);
    pillar.position.set(sx, 4.9, sz);
    pillar.castShadow = true;
    root.add(pillar);
  }

  // 3. Drive Wheels (Left & Right) + Rear Caster
  const wheels = [];
  for (const zSign of [-1, 1]) {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 2.1, 28), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 2.16, 18), rimMat);
    rim.rotation.x = Math.PI / 2;
    wheelGroup.add(rim);

    // Spokes to visualize wheel rotation
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.35, 2.22), chassisMat);
    wheelGroup.add(spoke);

    // DC Motor JGA25-370 body inside chassis
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, 5.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.3 })
    );
    motor.rotation.x = Math.PI / 2;
    motor.position.set(-2.6, 3.0, zSign * 5.0);
    root.add(motor);

    wheelGroup.position.set(-2.6, 3.0, zSign * 9.3);
    root.add(wheelGroup);
    wheels.push(wheelGroup);
  }

  // Rear ball caster
  const casterHousing = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.2, 16), linkMat);
  casterHousing.position.set(-9.4, 1.5, 0);
  root.add(casterHousing);
  const casterBall = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 16), linkMat);
  casterBall.position.set(-9.4, 0.95, 0);
  root.add(casterBall);

  // 4. Electronics Inside: ESP32 DevKit, TB6612FNG, MPU6050, LiPo 2S Battery
  const espGroup = new THREE.Group();
  const espPcb = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 0.25, 2.9),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })
  );
  espGroup.add(espPcb);
  const espShield = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.32, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.85, roughness: 0.2 })
  );
  espShield.position.set(1.3, 0.28, 0);
  espGroup.add(espShield);
  const espLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.15, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  espLed.position.set(-1.8, 0.2, 0.8);
  espGroup.add(espLed);
  espGroup.position.set(-0.5, 2.65, 0);
  root.add(espGroup);

  // TB6612FNG Driver (Blue PCB)
  const driverBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.25, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 })
  );
  driverBoard.position.set(-3.8, 2.65, -3.5);
  root.add(driverBoard);

  // MPU6050 (Purple/Blue small PCB)
  const imuBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.2, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.4 })
  );
  imuBoard.position.set(2.5, 2.65, 3.2);
  root.add(imuBoard);

  // LiPo Battery Pack (rear)
  const battery = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.2, 8.2),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 })
  );
  battery.position.set(-7.5, 3.55, 0);
  battery.castShadow = true;
  root.add(battery);

  // 5. 5-Channel TCRT5000 Line Sensor Bar under front deck
  const lineBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.4, 8.8),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 })
  );
  lineBar.position.set(5.4, 1.05, 0);
  root.add(lineBar);

  const lineLedMeshes = [];
  const lineOffsetsZ = [-3.2, -1.6, 0, 1.6, 3.2];
  for (const lz of lineOffsetsZ) {
    const ledMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x334155 })
    );
    ledMesh.position.set(5.4, 1.32, lz);
    root.add(ledMesh);
    lineLedMeshes.push(ledMesh);
  }

  // 6. Front VL53L0X ToF Sensor + Visual Laser Ray
  const tofSensor = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.2, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.4 })
  );
  tofSensor.position.set(6.9, 8.2, 0);
  root.add(tofSensor);

  const tofRayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(7.2, 8.2, 0),
    new THREE.Vector3(37.2, 8.2, 0),
  ]);
  const tofRay = new THREE.Line(
    tofRayGeo,
    new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.65 })
  );
  root.add(tofRay);

  // 7. Four-Bar Parallel Lift Towers + Servo + Linkages
  const towerPositions = [-3.8, 3.8];
  for (const tz of towerPositions) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.2, 0.6), chassisMat);
    tower.position.set(5.8, 4.8, tz);
    tower.castShadow = true;
    root.add(tower);
  }

  // Lift Servo (DS3218)
  const liftServo = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.0, 4.0), servoMat);
  liftServo.position.set(4.5, 3.2, 0);
  liftServo.castShadow = true;
  root.add(liftServo);

  // 4-Bar Link Pivot Groups
  const LINK_LEN = 6.5;
  const PIVOT_X = 5.8;
  const LOW_Y = 3.2;
  const HIGH_Y = 6.2;

  const lowerLinkGroup = new THREE.Group();
  lowerLinkGroup.position.set(PIVOT_X, LOW_Y, 0);
  const upperLinkGroup = new THREE.Group();
  upperLinkGroup.position.set(PIVOT_X, HIGH_Y, 0);

  for (const tz of [-3.4, 3.4]) {
    const lowBar = new THREE.Mesh(new THREE.BoxGeometry(LINK_LEN, 0.55, 0.4), linkMat);
    lowBar.position.set(LINK_LEN / 2, 0, tz);
    lowBar.castShadow = true;
    lowerLinkGroup.add(lowBar);

    const highBar = new THREE.Mesh(new THREE.BoxGeometry(LINK_LEN, 0.55, 0.4), linkMat);
    highBar.position.set(LINK_LEN / 2, 0, tz);
    highBar.castShadow = true;
    upperLinkGroup.add(highBar);
  }
  root.add(lowerLinkGroup);
  root.add(upperLinkGroup);

  // 8. Moving Scoop Carriage (stays horizontal via 4-bar parallel linkage)
  const carriageGroup = new THREE.Group();
  const carriagePlate = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 7.6), chassisMat);
  carriagePlate.position.set(0.8, 1.2, 0);
  carriagePlate.castShadow = true;
  carriageGroup.add(carriagePlate);

  // Clamp Servo on carriage
  const clampServo = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.0), servoMat);
  clampServo.position.set(0.6, 3.2, 0);
  clampServo.castShadow = true;
  carriageGroup.add(clampServo);

  // Two meshing counter-rotating spur gears
  const GEAR_X = 1.6;
  const GEAR_Z = 2.05;
  const leftGear = createGearMesh(1.85, 14, 0.5, 0xfbbf24);
  leftGear.position.set(GEAR_X, 2.35, -GEAR_Z);
  carriageGroup.add(leftGear);

  const rightGear = createGearMesh(1.85, 14, 0.5, 0xfbbf24);
  rightGear.position.set(GEAR_X, 2.35, GEAR_Z);
  carriageGroup.add(rightGear);

  // Left & Right Scoop Blades attached to Gear Pivots
  const leftPivot = new THREE.Group();
  leftPivot.position.set(GEAR_X, 0.0, -GEAR_Z);
  const leftBlade = createScoopBlade(-1);
  leftPivot.add(leftBlade);
  carriageGroup.add(leftPivot);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(GEAR_X, 0.0, GEAR_Z);
  const rightBlade = createScoopBlade(1);
  rightPivot.add(rightBlade);
  carriageGroup.add(rightPivot);

  // Subtle target crosshair on floor when carriage is lowered (helps alignment)
  const pocketMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.4, 0.65, 20),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
  );
  pocketMarker.rotation.x = -Math.PI / 2;
  pocketMarker.position.set(GEAR_X + 6.1, 0.16, 0);
  carriageGroup.add(pocketMarker);

  root.add(carriageGroup);
  scene.add(root);

  // State & kinematics update method
  const state = {
    x: 34,
    z: 36,
    yaw: Math.PI / 2,
    liftDeg: 0,      // 0 (ground) .. 90 (top)
    clampMm: 96,     // 55 .. 105 mm opening width between blade inner faces
    wheelDist: 0,
  };

  function updateKinematics() {
    root.position.set(state.x, 0, state.z);
    root.rotation.y = state.yaw;

    // Map liftDeg (0..90) to 4-bar arm angle (-0.49 rad to +0.22 rad)
    const t = Math.max(0, Math.min(1, state.liftDeg / 90));
    const alpha = -0.49 + t * 0.71;

    lowerLinkGroup.rotation.z = alpha;
    upperLinkGroup.rotation.z = alpha;

    const fx = PIVOT_X + LINK_LEN * Math.cos(alpha);
    const fy = LOW_Y + LINK_LEN * Math.sin(alpha);
    carriageGroup.position.set(fx, fy - 0.1, 0);

    // Map clampMm (55..105 mm) to symmetric gear rotation angle
    // Pocket gap at x=6.0 from pivots (z=±2.05): gap_cm = 4.1 + 12.0 * sin(jawAngle)
    const sinA = Math.max(0, Math.min(0.65, (state.clampMm - 41) / 120));
    const jawAngle = Math.asin(sinA);
    leftPivot.rotation.y = jawAngle;
    rightPivot.rotation.y = -jawAngle;
    leftGear.rotation.y = jawAngle;
    rightGear.rotation.y = -jawAngle;
  }

  // World-space center of the scoop pocket (where the 56mm disc sits)
  function getScoopPocketWorld() {
    const localPocketX = carriageGroup.position.x + GEAR_X + 6.1;
    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    return {
      x: state.x + cosY * localPocketX,
      y: carriageGroup.position.y + 0.15,
      z: state.z - sinY * localPocketX,
    };
  }

  // World-space coordinates of the 5 TCRT5000 line sensors
  function getLineSensorsWorld() {
    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    const lx = 5.4;
    return lineOffsetsZ.map((lz) => ({
      x: state.x + cosY * lx + sinY * lz,
      z: state.z - sinY * lx + cosY * lz,
    }));
  }

  function setWheelSpin(deltaDist) {
    state.wheelDist += deltaDist;
    const angle = -deltaDist / 3.0;
    for (const w of wheels) w.rotation.z = angle;
  }

  function setXRay(enabled) {
    upperDeck.visible = !enabled;
  }

  function setGuidesVisible(visible) {
    tofRay.visible = visible;
    pocketMarker.visible = visible;
  }

  updateKinematics();

  return {
    root,
    state,
    updateKinematics,
    getScoopPocketWorld,
    getLineSensorsWorld,
    lineLedMeshes,
    tofRay,
    setWheelSpin,
    setXRay,
    setGuidesVisible,
  };
}
