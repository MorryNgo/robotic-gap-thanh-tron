import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  FIELD_SPEC,
  LAB_SLOTS,
  JUNIOR_DISC_POSITIONS,
  buildField,
  sampleBlackLine,
} from './field.js';
import { buildRobot } from './robot.js';

// ---------- Scene Setup ----------
const container = document.getElementById('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.Fog(0x0b101b, 220, 440);

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.5,
  800
);
camera.position.set(-45, 95, 105);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(-55, 2, -10);
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.minDistance = 18;
controls.maxDistance = 260;

// Lighting
scene.add(new THREE.AmbientLight(0xffffff, 0.7));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
dirLight.position.set(50, 130, 75);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 20;
dirLight.shadow.camera.far = 320;
dirLight.shadow.camera.left = -140;
dirLight.shadow.camera.right = 140;
dirLight.shadow.camera.top = 100;
dirLight.shadow.camera.bottom = -100;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.4);
fillLight.position.set(-120, 60, -60);
scene.add(fillLight);

// Subtle grid floor under competition table
const tableFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(500, 500),
  new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
);
tableFloor.rotation.x = -Math.PI / 2;
tableFloor.position.y = -1.05;
scene.add(tableFloor);

// Build Field & Robot
const { discs, slotRings } = buildField(scene);
const robot = buildRobot(scene);

// ---------- UI Elements ----------
const ui = {
  score: document.getElementById('score-value'),
  fsmState: document.getElementById('fsm-state'),
  teleX: document.getElementById('tele-x'),
  teleY: document.getElementById('tele-y'),
  teleYaw: document.getElementById('tele-yaw'),
  teleTof: document.getElementById('tele-tof'),
  discSensor: document.getElementById('disc-sensor'),
  lineLeds: Array.from(document.querySelectorAll('#line-leds .led')),
  slotItems: [
    document.getElementById('slot-0'),
    document.getElementById('slot-1'),
    document.getElementById('slot-2'),
  ],
  eventLog: document.getElementById('event-log'),
  btnJunior: document.getElementById('btn-mode-junior'),
  btnSenior: document.getElementById('btn-mode-senior'),
  btnAutoRun: document.getElementById('btn-auto-run'),
  btnPause: document.getElementById('btn-pause'),
  btnReset: document.getElementById('btn-reset'),
  sliderSpeed: document.getElementById('slider-speed'),
  speedVal: document.getElementById('speed-val'),
  sliderLift: document.getElementById('slider-lift'),
  liftVal: document.getElementById('lift-val'),
  sliderClamp: document.getElementById('slider-clamp'),
  clampVal: document.getElementById('clamp-val'),
  btnManualGrab: document.getElementById('btn-manual-grab'),
  btnManualDrop: document.getElementById('btn-manual-drop'),
  chkXray: document.getElementById('chk-xray'),
  chkGuides: document.getElementById('chk-guides'),
  camButtons: {
    overview: document.getElementById('cam-overview'),
    lab: document.getElementById('cam-lab'),
    follow: document.getElementById('cam-follow'),
    top: document.getElementById('cam-top'),
  },
};

// ---------- Simulation State ----------
let competitionMode = 'junior'; // 'junior' | 'senior'
let simSpeed = 1.0;
let autoRunning = false;
let autoPaused = false;
let cameraMode = 'overview';
let heldDisc = null;
let fsmQueue = [];
let currentStep = null;

const keys = new Set();
const driveButtons = { fwd: false, back: false, left: false, right: false };

function logEvent(msg) {
  const div = document.createElement('div');
  const now = new Date();
  const ts = now.toTimeString().slice(0, 8);
  div.textContent = `[${ts}] ${msg}`;
  ui.eventLog.prepend(div);
  while (ui.eventLog.children.length > 30) {
    ui.eventLog.removeChild(ui.eventLog.lastChild);
  }
}

function setFsmLabel(text) {
  ui.fsmState.textContent = text;
}

// Normalize angle to [-PI, PI]
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function computeToFDistance() {
  const cosY = Math.cos(robot.state.yaw);
  const sinY = Math.sin(robot.state.yaw);
  const sx = robot.state.x + cosY * 7.2;
  const sz = robot.state.z - sinY * 7.2;
  const dx = cosY;
  const dz = -sinY;

  const halfW = FIELD_SPEC.width / 2;
  const halfD = FIELD_SPEC.depth / 2;
  let minT = 120;

  if (Math.abs(dx) > 1e-4) {
    const tx = ((dx > 0 ? halfW : -halfW) - sx) / dx;
    if (tx > 0 && tx < minT) minT = tx;
  }
  if (Math.abs(dz) > 1e-4) {
    const tz = ((dz > 0 ? halfD : -halfD) - sz) / dz;
    if (tz > 0 && tz < minT) minT = tz;
  }

  // Update 3D ray geometry in robot local space
  const rayPts = [
    new THREE.Vector3(7.2, 8.2, 0),
    new THREE.Vector3(7.2 + minT, 8.2, 0),
  ];
  robot.tofRay.geometry.setFromPoints(rayPts);
  return minT;
}

// ---------- Disc Placement & Reset ----------
function randomizeSeniorDiscs() {
  // Valid random spots inside Quarantine zone [-106..-83] x [-49..-29], minimum 10 cm apart
  const chosen = [];
  let attempts = 0;
  while (chosen.length < 3 && attempts < 400) {
    attempts++;
    const x = -105.5 + Math.random() * 21.0;
    const z = -48.5 + Math.random() * 19.0;
    if (chosen.every((p) => Math.hypot(p.x - x, p.z - z) > 9.5)) {
      chosen.push({ x, z });
    }
  }
  return chosen.length === 3 ? chosen : JUNIOR_DISC_POSITIONS;
}

function resetField() {
  autoRunning = false;
  autoPaused = false;
  fsmQueue = [];
  currentStep = null;
  heldDisc = null;

  ui.btnAutoRun.disabled = false;
  ui.btnPause.disabled = true;
  ui.btnPause.textContent = 'Tạm dừng';

  // Reset robot to Bottom-Left Starting Zone (beside red-cross cubes & biohazard bars)
  robot.state.x = -73;
  robot.state.z = 38;
  robot.state.yaw = Math.PI / 2;
  robot.state.liftDeg = 0;
  robot.state.clampMm = 96;
  robot.updateKinematics();
  syncSliders();

  // Reset slots
  for (const s of LAB_SLOTS) {
    s.occupiedBy = null;
  }

  // Place discs
  const positions =
    competitionMode === 'junior' ? JUNIOR_DISC_POSITIONS : randomizeSeniorDiscs();
  discs.forEach((d, idx) => {
    d.x = positions[idx].x;
    d.y = 0;
    d.z = positions[idx].z;
    d.vy = 0;
    d.state = 'ON_FIELD';
    d.slotId = null;
    d.mesh.position.set(d.x, 0, d.z);
  });

  updateScoreUI();
  setFsmLabel('IDLE — Sẵn sàng tại Starting Zone');
  logEvent(
    `Reset sân (${competitionMode === 'junior' ? 'Bảng Junior cố định' : 'Bảng Senior ngẫu nhiên'}).`
  );
}

function updateScoreUI() {
  let count = 0;
  LAB_SLOTS.forEach((slot, i) => {
    const filled = slot.occupiedBy !== null;
    if (filled) count++;
    const li = ui.slotItems[i];
    li.classList.toggle('filled', filled);
    li.querySelector('strong').textContent = filled ? 'ĐÃ VÀO LỖ (+1)' : 'Trống';
    slotRings[i].material.color.setHex(filled ? 0x22c55e : 0x38bdf8);
    slotRings[i].material.opacity = filled ? 0.65 : 0.35;
  });
  ui.score.textContent = `${count} / 3`;
}

function syncSliders() {
  ui.sliderLift.value = Math.round(robot.state.liftDeg);
  ui.liftVal.textContent = `${Math.round(robot.state.liftDeg)}°`;
  ui.sliderClamp.value = Math.round(robot.state.clampMm);
  ui.clampVal.textContent = `${Math.round(robot.state.clampMm)} mm`;
}

// ---------- Disc Grab & Drop Physics ----------
function tryGrabDisc() {
  if (heldDisc) return true;
  if (robot.state.liftDeg > 20) return false;

  const pocket = robot.getScoopPocketWorld();
  let best = null;
  let bestDist = 4.2; // V-funnel self-centers within ±4.2 cm

  for (const d of discs) {
    if (d.state !== 'ON_FIELD') continue;
    const dist = Math.hypot(d.x - pocket.x, d.z - pocket.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }

  if (best) {
    heldDisc = best;
    best.state = 'HELD';
    logEvent(`Cảm biến lòng xẻng: Đã kẹp chặt đĩa #${best.id + 1} (sai số tâm ${(bestDist * 10).toFixed(1)} mm).`);
    return true;
  }
  return false;
}

function releaseHeldDisc() {
  if (!heldDisc) return;
  const d = heldDisc;
  heldDisc = null;
  d.state = 'FALLING';
  d.vy = 0;
  logEvent(`Mở xẻng thả đĩa #${d.id + 1} tại (${(d.x * 10).toFixed(0)}, ${(d.z * 10).toFixed(0)}) mm.`);
}

function updateDiscPhysics(dt) {
  // Keep held disc nestled inside the scoop pocket
  if (heldDisc) {
    const pocket = robot.getScoopPocketWorld();
    // Smooth self-centering pull toward pocket center
    heldDisc.x += (pocket.x - heldDisc.x) * Math.min(1, dt * 18);
    heldDisc.z += (pocket.z - heldDisc.z) * Math.min(1, dt * 18);
    heldDisc.y = Math.max(0.05, pocket.y);
    heldDisc.mesh.position.set(heldDisc.x, heldDisc.y, heldDisc.z);
  }

  // Gravity & slot capture for falling discs
  for (const d of discs) {
    if (d.state !== 'FALLING') continue;
    d.vy -= 98 * dt;
    d.y += d.vy * dt;

    // Check if falling over one of the 3 Laboratory 60mm holes
    let targetSlot = null;
    for (const slot of LAB_SLOTS) {
      if (slot.occupiedBy !== null) continue;
      const err = Math.hypot(d.x - slot.x, d.z - slot.z);
      if (err <= 0.65) {
        targetSlot = slot;
        break;
      }
    }

    const insideLabPlate =
      d.x >= -116.5 && d.x <= -98.5 && d.z >= -20.5 && d.z <= 20.5;
    const floorY = targetSlot ? 0.0 : insideLabPlate ? FIELD_SPEC.labHeight : 0.0;

    if (targetSlot && d.y < FIELD_SPEC.labHeight + 0.3) {
      // Gentle self-alignment inside the 60mm bevelled hole
      d.x += (targetSlot.x - d.x) * Math.min(1, dt * 15);
      d.z += (targetSlot.z - d.z) * Math.min(1, dt * 15);
    }

    if (d.y <= floorY) {
      d.y = floorY;
      d.vy = 0;
      if (targetSlot) {
        d.x = targetSlot.x;
        d.z = targetSlot.z;
        d.state = 'IN_SLOT';
        d.slotId = targetSlot.id;
        targetSlot.occupiedBy = d.id;
        updateScoreUI();
        logEvent(`GHI ĐIỂM! Đĩa #${d.id + 1} lọt hoàn toàn vào ${targetSlot.label}.`);
      } else {
        d.state = 'ON_FIELD';
      }
    }
    d.mesh.position.set(d.x, d.y, d.z);
  }
}

// ---------- Autonomous FSM Planner ----------
function buildAutoMission() {
  const queue = [];
  const pushMove = (x, z, label, speed = 28) =>
    queue.push({ type: 'MOVE_TO', x, z, label, speed });
  const pushTurn = (yaw, label) =>
    queue.push({ type: 'TURN_TO', yaw, label });
  const pushServo = (liftDeg, clampMm, label, duration = 0.45) =>
    queue.push({ type: 'SERVO', liftDeg, clampMm, label, duration });
  const pushAction = (fn, label) =>
    queue.push({ type: 'ACTION', fn, label });

  // 1. Exit bottom-left Starting Zone (beside red-cross cubes & biohazard bars), enter H-line & Quarantine
  pushMove(-73, 14, 'EXIT_START: Rời khu vực khối thập đỏ & thanh nhiễm bệnh', 28);
  pushMove(-56, 0, 'FOLLOW_LINE: Bắt line đen chữ H (nhánh trái)', 28);
  pushTurn(Math.PI / 2, 'IMU_TURN: Bám trục dọc chữ H hướng lên Quarantine');
  pushMove(-56, -24, 'FOLLOW_LINE: Chạy dọc line H lên phía trên', 30);
  pushMove(-67, -28, 'NAV_QUARANTINE: Tiến vào cửa vùng Quarantine', 26);

  // Sort discs from rightmost (closest to corridor) to leftmost so robot avoids bumping front discs
  const sortedDiscs = [...discs].sort((a, b) => b.x - a.x);

  sortedDiscs.forEach((disc, idx) => {
    const slot = LAB_SLOTS[idx];
    // Approach disc from the +X / +Z open corridor side
    const approachAngle = Math.atan2(-(disc.z - (-32)), disc.x - (-72));
    const scoopReach = 19.24;    // Exact reach at liftDeg = 0
    const slotDropReach = 19.92; // Exact reach at liftDeg = 42
    const stageDist = scoopReach + 7.5;

    const stageX = disc.x - Math.cos(approachAngle) * stageDist;
    const stageZ = disc.z + Math.sin(approachAngle) * stageDist;
    const grabX = disc.x - Math.cos(approachAngle) * scoopReach;
    const grabZ = disc.z + Math.sin(approachAngle) * scoopReach;

    // 2. Stage & Scoop Disc
    pushMove(stageX, stageZ, `APPROACH_DISC #${disc.id + 1}: Vào vị trí đón đĩa`, 24);
    pushTurn(approachAngle, `ALIGN_DISC #${disc.id + 1}: Căn thẳng mũi xẻng`);
    pushServo(0, 96, `SCOOP_READY #${disc.id + 1}: Hạ xẻng & mở má 96mm`, 0.42);
    pushMove(grabX, grabZ, `SCOOP_INSERT #${disc.id + 1}: Luồn mũi xẻng dưới đáy đĩa`, 16);
    pushServo(0, 56.5, `CLAMP_DISC #${disc.id + 1}: Khép 2 má tự định tâm 56.5mm`, 0.4);
    pushAction(() => tryGrabDisc(), `SENSOR_CHECK #${disc.id + 1}: Xác nhận có đĩa`);
    pushServo(62, 56.5, `LIFT_UP #${disc.id + 1}: Nâng tay đòn 4 khâu qua mặt tấm xám`, 0.5);

    // 3. Back into corridor and align straight in front of target Laboratory 60mm hole
    pushMove(-74, -22, `CLEAR_CORRIDOR: Lùi ra hành lang an toàn`, 24);
    const slotStageX = slot.x + slotDropReach + 8.5;
    const slotDropX = slot.x + slotDropReach;
    pushMove(slotStageX, slot.z, `NAV_SLOT #${slot.id + 1}: Di chuyển tới trước ${slot.label}`, 24);
    pushTurn(Math.PI, `TOF_ALIGN #${slot.id + 1}: Căn vuông góc tấm xám Laboratory`);
    pushMove(slotDropX, slot.z, `POSITION_SLOT #${slot.id + 1}: Đưa tâm đĩa vào đúng tâm lỗ 60mm`, 14);

    // 4. Lower close to hole -> Open scoop -> Drop into 60mm hole -> Gentle flat press check
    pushServo(42, 56.5, `LOWER_SLOT #${slot.id + 1}: Hạ gần mép lỗ (giảm văng)`, 0.35);
    pushServo(42, 74, `OPEN_JAW #${disc.id + 1}: Mở má xẻng thả đĩa`, 0.22);
    pushAction(() => releaseHeldDisc(), `DROP_DISC #${disc.id + 1}: Đĩa rơi vào lỗ 60mm`);
    pushServo(42, 98, `OPEN_WIDE #${disc.id + 1}: Mở rộng xẻng 98mm`, 0.28);
    pushServo(22, 98, `PRESS_CHECK #${slot.id + 1}: Hạ nhẹ kiểm tra đĩa lọt hẳn lỗ`, 0.32);
    pushServo(60, 96, `RETRACT_LIFT #${slot.id + 1}: Nâng xẻng lên an toàn`, 0.35);
    pushMove(slotStageX + 6, slot.z, `BACK_OUT #${slot.id + 1}: Lùi khỏi tấm xám`, 22);
  });

  // Return to center H-line
  pushMove(-56, 0, 'FINISH: Hoàn thành 3/3 đĩa, quay về line chính', 26);
  return queue;
}

function stepAutonomous(dt) {
  if (!autoRunning || autoPaused) return;

  if (!currentStep) {
    if (fsmQueue.length === 0) {
      autoRunning = false;
      ui.btnAutoRun.disabled = false;
      ui.btnPause.disabled = true;
      setFsmLabel('DONE — Hoàn thành nhiệm vụ 3/3 đĩa!');
      logEvent('Hoàn tất chu trình tự hành!');
      return;
    }
    currentStep = fsmQueue.shift();
    currentStep.elapsed = 0;
    setFsmLabel(currentStep.label);
  }

  if (currentStep.type === 'ACTION') {
    currentStep.fn();
    currentStep = null;
    return;
  }

  if (currentStep.type === 'SERVO') {
    currentStep.elapsed += dt;
    if (currentStep.startLift === undefined) {
      currentStep.startLift = robot.state.liftDeg;
      currentStep.startClamp = robot.state.clampMm;
    }
    const p = Math.min(1, currentStep.elapsed / currentStep.duration);
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    robot.state.liftDeg =
      currentStep.startLift + (currentStep.liftDeg - currentStep.startLift) * ease;
    robot.state.clampMm =
      currentStep.startClamp + (currentStep.clampMm - currentStep.startClamp) * ease;
    robot.updateKinematics();
    syncSliders();
    if (p >= 1) currentStep = null;
    return;
  }

  if (currentStep.type === 'TURN_TO') {
    const diff = wrapAngle(currentStep.yaw - robot.state.yaw);
    const maxTurn = 2.6 * dt;
    if (Math.abs(diff) <= maxTurn) {
      robot.state.yaw = currentStep.yaw;
      robot.updateKinematics();
      currentStep = null;
    } else {
      robot.state.yaw = wrapAngle(robot.state.yaw + Math.sign(diff) * maxTurn);
      robot.updateKinematics();
    }
    return;
  }

  if (currentStep.type === 'MOVE_TO') {
    const dx = currentStep.x - robot.state.x;
    const dz = currentStep.z - robot.state.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) {
      robot.state.x = currentStep.x;
      robot.state.z = currentStep.z;
      robot.updateKinematics();
      currentStep = null;
      return;
    }

    const desiredYaw = Math.atan2(-dz, dx);
    const yawDiff = wrapAngle(desiredYaw - robot.state.yaw);

    // Turn in place first if angle > 20 deg, otherwise steer smoothly while driving
    if (Math.abs(yawDiff) > 0.35) {
      const turnStep = Math.sign(yawDiff) * Math.min(Math.abs(yawDiff), 2.8 * dt);
      robot.state.yaw = wrapAngle(robot.state.yaw + turnStep);
    } else {
      robot.state.yaw = wrapAngle(robot.state.yaw + yawDiff * Math.min(1, dt * 6));
      const moveDist = Math.min(dist, currentStep.speed * dt);
      robot.state.x += Math.cos(robot.state.yaw) * moveDist;
      robot.state.z -= Math.sin(robot.state.yaw) * moveDist;
      robot.setWheelSpin(moveDist);
    }
    robot.updateKinematics();
  }
}

function stepManualDrive(dt) {
  if (autoRunning) return;

  let fwd = 0;
  let turn = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp') || driveButtons.fwd) fwd += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown') || driveButtons.back) fwd -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft') || driveButtons.left) turn += 1;
  if (keys.has('KeyD') || keys.has('ArrowRight') || driveButtons.right) turn -= 1;

  if (fwd === 0 && turn === 0) return;

  robot.state.yaw = wrapAngle(robot.state.yaw + turn * 2.1 * dt);
  const step = fwd * 26 * dt;
  const nextX = robot.state.x + Math.cos(robot.state.yaw) * step;
  const nextZ = robot.state.z - Math.sin(robot.state.yaw) * step;

  // Keep robot inside perimeter walls
  const maxX = FIELD_SPEC.width / 2 - 11;
  const maxZ = FIELD_SPEC.depth / 2 - 11;
  robot.state.x = Math.max(-maxX, Math.min(maxX, nextX));
  robot.state.z = Math.max(-maxZ, Math.min(maxZ, nextZ));
  robot.setWheelSpin(step);
  robot.updateKinematics();
}

// ---------- Telemetry & Camera Update ----------
function updateTelemetry() {
  ui.teleX.textContent = `${(robot.state.x * 10).toFixed(0)} mm`;
  ui.teleY.textContent = `${(robot.state.z * 10).toFixed(0)} mm`;
  const deg = ((robot.state.yaw * 180) / Math.PI).toFixed(1);
  ui.teleYaw.textContent = `${deg}°`;

  const tofDist = computeToFDistance();
  ui.teleTof.textContent = `${(tofDist * 10).toFixed(0)} mm`;

  // Update 5-channel TCRT5000 line sensors
  const sensorCoords = robot.getLineSensorsWorld();
  sensorCoords.forEach((pt, idx) => {
    const onLine = sampleBlackLine(pt.x, pt.z);
    ui.lineLeds[idx].classList.toggle('on', onLine);
    robot.lineLedMeshes[idx].material.color.setHex(onLine ? 0xef4444 : 0x334155);
  });

  if (heldDisc) {
    ui.discSensor.textContent = `CÓ ĐĨA #${heldDisc.id + 1}`;
    ui.discSensor.className = 'status-on';
  } else {
    ui.discSensor.textContent = 'TRỐNG';
    ui.discSensor.className = 'status-off';
  }
}

function setCameraPreset(mode) {
  cameraMode = mode;
  Object.entries(ui.camButtons).forEach(([k, btn]) =>
    btn.classList.toggle('active', k === mode)
  );
  if (mode === 'overview') {
    camera.position.set(-45, 95, 105);
    controls.target.set(-55, 2, -10);
  } else if (mode === 'lab') {
    camera.position.set(-64, 34, 24);
    controls.target.set(-100, 2, -15);
  } else if (mode === 'top') {
    camera.position.set(-35, 175, 0.1);
    controls.target.set(-35, 0, 0);
  }
}

function updateFollowCamera() {
  if (cameraMode !== 'follow') return;
  const backX = robot.state.x - Math.cos(robot.state.yaw) * 38;
  const backZ = robot.state.z + Math.sin(robot.state.yaw) * 38;
  camera.position.lerp(new THREE.Vector3(backX, 28, backZ), 0.1);
  controls.target.lerp(new THREE.Vector3(robot.state.x, 3, robot.state.z), 0.15);
}

// ---------- UI Event Bindings ----------
ui.btnJunior.addEventListener('click', () => {
  competitionMode = 'junior';
  ui.btnJunior.classList.add('active');
  ui.btnSenior.classList.remove('active');
  resetField();
});

ui.btnSenior.addEventListener('click', () => {
  competitionMode = 'senior';
  ui.btnSenior.classList.add('active');
  ui.btnJunior.classList.remove('active');
  resetField();
});

ui.btnAutoRun.addEventListener('click', () => {
  if (LAB_SLOTS.every((s) => s.occupiedBy !== null)) resetField();
  fsmQueue = buildAutoMission();
  currentStep = null;
  autoRunning = true;
  autoPaused = false;
  ui.btnAutoRun.disabled = true;
  ui.btnPause.disabled = false;
  ui.btnPause.textContent = 'Tạm dừng';
  logEvent('Bắt đầu chạy tự hành từ Starting Zone...');
});

ui.btnPause.addEventListener('click', () => {
  autoPaused = !autoPaused;
  ui.btnPause.textContent = autoPaused ? 'Tiếp tục' : 'Tạm dừng';
  if (autoPaused) setFsmLabel('PAUSED — Đang tạm dừng');
});

ui.btnReset.addEventListener('click', resetField);

ui.sliderSpeed.addEventListener('input', (e) => {
  simSpeed = parseFloat(e.target.value);
  ui.speedVal.textContent = `${simSpeed.toFixed(1)}x`;
});

ui.sliderLift.addEventListener('input', (e) => {
  if (autoRunning) return;
  robot.state.liftDeg = parseFloat(e.target.value);
  ui.liftVal.textContent = `${Math.round(robot.state.liftDeg)}°`;
  robot.updateKinematics();
});

ui.sliderClamp.addEventListener('input', (e) => {
  if (autoRunning) return;
  robot.state.clampMm = parseFloat(e.target.value);
  ui.clampVal.textContent = `${Math.round(robot.state.clampMm)} mm`;
  robot.updateKinematics();
  if (robot.state.clampMm <= 61) tryGrabDisc();
  else if (robot.state.clampMm >= 68 && heldDisc) releaseHeldDisc();
});

ui.btnManualGrab.addEventListener('click', () => {
  if (autoRunning) return;
  robot.state.liftDeg = 0;
  robot.state.clampMm = 56.5;
  robot.updateKinematics();
  syncSliders();
  tryGrabDisc();
});

ui.btnManualDrop.addEventListener('click', () => {
  if (autoRunning) return;
  robot.state.clampMm = 96;
  robot.updateKinematics();
  syncSliders();
  releaseHeldDisc();
});

document.querySelectorAll('.btn-drive').forEach((btn) => {
  const dir = btn.dataset.drive;
  btn.addEventListener('pointerdown', () => (driveButtons[dir] = true));
  btn.addEventListener('pointerup', () => (driveButtons[dir] = false));
  btn.addEventListener('pointerleave', () => (driveButtons[dir] = false));
});

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && !autoRunning) {
    e.preventDefault();
    if (heldDisc) ui.btnManualDrop.click();
    else ui.btnManualGrab.click();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

ui.chkXray.addEventListener('change', (e) => robot.setXRay(e.target.checked));
ui.chkGuides.addEventListener('change', (e) => robot.setGuidesVisible(e.target.checked));

Object.entries(ui.camButtons).forEach(([mode, btn]) => {
  btn.addEventListener('click', () => setCameraPreset(mode));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Main Animation Loop ----------
let lastTime = performance.now();
resetField();

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const dt = rawDt * simSpeed;

  stepAutonomous(dt);
  stepManualDrive(rawDt);
  updateDiscPhysics(dt);
  updateTelemetry();
  updateFollowCamera();

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
