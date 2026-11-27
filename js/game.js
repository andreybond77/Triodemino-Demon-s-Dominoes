// ============================================
// TRIOMINO — полная игровая логика
// Уровни сложности: easy / normal / hard
// ============================================
'use strict';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// ---------- SFX-хелпер (безопасный) ----------
const SFX = (name, ...args) => {
  try {
    if (window.TriominoAudio && typeof window.TriominoAudio[name] === 'function') {
      window.TriominoAudio[name](...args);
    }
  } catch (_) { /* ignore */ }
};

// ---------- Константы ----------
const ROWS = 18;
const COLS = 18;

const BOARD_STEP = 96;
const HAND_STEP  = 96;

const HAND_PAD = 5; // синхронизировано с css/game.css --hand-pad
const HAND_H   = HAND_STEP * Math.sqrt(3) / 2 + HAND_PAD * 2;

let STEP = BOARD_STEP;
let H    = STEP * Math.sqrt(3) / 2;

const BOARD_BG        = '#1a1f14';
const GRID_COLOR      = '#5a6b2e';
const TILE_FILL_BOARD = '#f5efdc';
const TILE_FILL_HAND  = '#faf5e6';
const TILE_STROKE     = '#8a6a3a';
const DOTS_COLOR      = '#5b3a1a';
const DOTS_GUIDE      = 'rgba(91, 58, 26, 0.30)';
const DOTS_PREVIEW    = 'rgba(91, 58, 26, 0.45)';

const DRAG_INVALID_FILL   = 'rgba(220, 60, 60, 0.55)';
const DRAG_INVALID_STROKE = '#e05555';
const DRAG_VALID_FILL     = 'rgba(80, 210, 90, 0.60)';
const DRAG_VALID_STROKE   = '#4ddc5a';

const TIMING = {
  computerThink: 700,
  drawFromDeck:  500,
  placeFlash:    300,
  spinAnim:      380,
  rotFlash:      260,
  sliderTickMin: 80,
  longPress:     500,
  tapMax:        300,
  moveThreshold: 10,
  dealStagger:   45
};

const PERMS = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2],
  [1, 2, 0], [2, 0, 1], [2, 1, 0]
];

const DIFFICULTY = (window.TriominoSettings && window.TriominoSettings.getDifficulty()) || 'normal';

// ---------- Состояние ----------
let board = {};
let isFirstMove = true;
let deck = [];
let playerHand = [];
let computerHand = [];
let selectedIdx = 0;
let pScore = 0, cScore = 0;
let isComputerTurn = false;
let isGameOver = false;
let selectedPiece = null;
let placeFlash = null;
let lastTouchEndTime = 0;
let lastSliderTickAt = 0;

let userZoomed = false;

// ---------- Камера ----------
const camera = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  minZoom: 0.35,
  maxZoom: 2.5
};

let CAMERA_BOUNDS = null;
let DPR = window.devicePixelRatio || 1;

function worldToScreen(x, y) {
  return { x: x * camera.zoom + camera.offsetX, y: y * camera.zoom + camera.offsetY };
}
function screenToWorld(x, y) {
  return { x: (x - camera.offsetX) / camera.zoom, y: (y - camera.offsetY) / camera.zoom };
}

function recomputeCameraBounds() {
  const worldW = COLS * STEP + STEP;
  const worldH = (ROWS + 1) * H;
  const cssW = canvas.width / DPR;
  const cssH = canvas.height / DPR;

  const slackX = Math.max(120, cssW * 0.6);
  const slackY = Math.max(120, cssH * 0.6);

  CAMERA_BOUNDS = {
    minX: -worldW * camera.zoom + slackX,
    maxX: cssW - slackX,
    minY: -worldH * camera.zoom + slackY,
    maxY: cssH - slackY
  };

  if (worldW * camera.zoom < cssW - 40) {
    CAMERA_BOUNDS.minX = CAMERA_BOUNDS.maxX = (cssW - worldW * camera.zoom) / 2;
  }
  if (worldH * camera.zoom < cssH - 40) {
    CAMERA_BOUNDS.minY = CAMERA_BOUNDS.maxY = (cssH - worldH * camera.zoom) / 2;
  }

  clampCamera();
}

function clampCamera() {
  if (!CAMERA_BOUNDS) return;
  if (camera.offsetX < CAMERA_BOUNDS.minX) camera.offsetX = CAMERA_BOUNDS.minX;
  if (camera.offsetX > CAMERA_BOUNDS.maxX) camera.offsetX = CAMERA_BOUNDS.maxX;
  if (camera.offsetY < CAMERA_BOUNDS.minY) camera.offsetY = CAMERA_BOUNDS.minY;
  if (camera.offsetY > CAMERA_BOUNDS.maxY) camera.offsetY = CAMERA_BOUNDS.maxY;
}

// ---------- Ячейки ----------
let cells = [];
let cellById = {};
let cellIndex = new Map();

function getTriangleVertices(m, k, dir, step) {
  const h = step * Math.sqrt(3) / 2;
  const offset = (m % 2) * step / 2;
  const x = k * step + offset;
  const y = m * h;
  if (dir === 'down') {
    return [
      { x: x,          y: y },
      { x: x + step,   y: y },
      { x: x + step / 2, y: y + h }
    ];
  } else {
    return [
      { x: x + step / 2,   y: y + h },
      { x: x + 3 * step / 2, y: y + h },
      { x: x + step,       y: y }
    ];
  }
}

function buildCells() {
  cells = [];
  cellById = {};
  cellIndex = new Map();
  for (let m = 0; m < ROWS; m++) {
    for (let k = 0; k < COLS; k++) {
      for (const dir of ['down', 'up']) {
        const v = getTriangleVertices(m, k, dir, STEP);
        const cell = {
          m, k, dir,
          a: v[0], b: v[1], c: v[2],
          orientation: dir,
          fill: BOARD_BG,
          occupied: null,
          vals: null,
          rot: 0
        };
        cells.push(cell);
        cellById[`${m},${k},${dir}`] = cell;
        const key = `${m},${k}`;
        let bucket = cellIndex.get(key);
        if (!bucket) { bucket = {}; cellIndex.set(key, bucket); }
        bucket[dir] = cell;
      }
    }
  }
}

function findCellAt(px, py) {
  const mApprox = Math.round(py / H);
  for (let dm = -1; dm <= 1; dm++) {
    const m = mApprox + dm;
    if (m < 0 || m >= ROWS) continue;
    const offset = (m % 2) * STEP / 2;
    const kApprox = Math.floor((px - offset) / STEP);
    for (let dk = -1; dk <= 1; dk++) {
      const k = kApprox + dk;
      if (k < 0 || k >= COLS) continue;
      const bucket = cellIndex.get(`${m},${k}`);
      if (!bucket) continue;
      if (bucket.down && pointInTriangle(px, py, bucket.down.a, bucket.down.b, bucket.down.c)) return bucket.down;
      if (bucket.up   && pointInTriangle(px, py, bucket.up.a,   bucket.up.b,   bucket.up.c))   return bucket.up;
    }
  }
  return null;
}

function pointInTriangle(px, py, a, b, c) {
  const s1 = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
  const s2 = (c.x - b.x) * (py - b.y) - (c.y - b.y) * (px - b.x);
  const s3 = (a.x - c.x) * (py - c.y) - (a.y - c.y) * (px - c.x);
  const hasNeg = (s1 < 0) || (s2 < 0) || (s3 < 0);
  const hasPos = (s1 > 0) || (s2 > 0) || (s3 > 0);
  return !(hasNeg && hasPos);
}

function strokeTriangle(c, a, b, cc, width, color) {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.lineTo(cc.x, cc.y);
  c.closePath();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function fillTri(c, a, b, cc, color) {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.lineTo(cc.x, cc.y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

// Строим треугольник вокруг ЦЕНТРОИДА (h/3 от основания).
// Для ячеек поля это точно совпадает с вершинами из getTriangleVertices.
function buildTriangleAroundCenter(cx, cy, orientation, step) {
  const h = step * Math.sqrt(3) / 2;
  const h3  = h / 3;
  const h23 = (2 * h) / 3;
  if (orientation === 'down') {
    return {
      a: { x: cx - step / 2, y: cy - h3 },
      b: { x: cx + step / 2, y: cy - h3 },
      c: { x: cx,            y: cy + h23 }
    };
  } else {
    return {
      a: { x: cx - step / 2, y: cy + h3 },
      b: { x: cx + step / 2, y: cy + h3 },
      c: { x: cx,            y: cy - h23 }
    };
  }
}

function getNeighbors(m, k, dir) {
  const even = (m % 2 === 0);
  if (dir === 'down') {
    return [
      { m: m - 1, k: even ? k - 1 : k, dir: 'up',   mySide: 0, theirSide: 0 },
      { m: m,     k: k,                dir: 'up',   mySide: 1, theirSide: 2 },
      { m: m,     k: k - 1,            dir: 'up',   mySide: 2, theirSide: 1 }
    ];
  } else {
    return [
      { m: m + 1, k: even ? k : k + 1, dir: 'down', mySide: 0, theirSide: 0 },
      { m: m,     k: k + 1,            dir: 'down', mySide: 1, theirSide: 2 },
      { m: m,     k: k,                dir: 'down', mySide: 2, theirSide: 1 }
    ];
  }
}

function rotateVals(vals, rot) {
  const n = vals.length;
  const out = new Array(n);
  for (let s = 0; s < n; s++) {
    out[s] = vals[((s + rot) % n + n) % n];
  }
  return out;
}

function checkMove(cell, piece) {
  if (!cell) return { valid: false, contacts: 0 };
  if (cell.occupied) return { valid: false, contacts: 0 };

  const pieceVals = (piece.vals && !piece.baseVals) ? piece.vals : valsOf(piece);
  const rotatedVals = rotateVals(pieceVals, piece.rot);

  if (cell.orientation !== piece.orientation) return { valid: false, contacts: 0 };

  const neighbors = getNeighbors(cell.m, cell.k, cell.dir);
  let contacts = 0;
  let hasNeighbor = false;

  for (const n of neighbors) {
    const nid = `${n.m},${n.k},${n.dir}`;
    const existing = cellById[nid];
    if (!existing || existing === cell || !existing.occupied) continue;
    hasNeighbor = true;
    const theirVals = rotateVals(existing.vals, existing.rot);
    if (rotatedVals[n.mySide] !== theirVals[n.theirSide]) {
      return { valid: false, contacts: 0 };
    }
    contacts++;
  }

  if (contacts === 0 && !isFirstMove) return { valid: false, contacts: 0 };
  return { valid: true, contacts };
}

function checkValsAtCell(cell, valsBySide) {
  if (!cell || cell.occupied) return { valid: false, contacts: 0 };
  const neighbors = getNeighbors(cell.m, cell.k, cell.dir);
  let contacts = 0;
  let hasNeighbor = false;
  for (const n of neighbors) {
    const nid = `${n.m},${n.k},${n.dir}`;
    const existing = cellById[nid];
    if (!existing || !existing.occupied || existing === cell) continue;
    hasNeighbor = true;
    const theirVals = rotateVals(existing.vals, existing.rot);
    if (valsBySide[n.mySide] !== theirVals[n.theirSide]) {
      return { valid: false, contacts: 0 };
    }
    contacts++;
  }
  if (!hasNeighbor) return { valid: false, contacts: 0 };
  return { valid: true, contacts };
}

function getIncenter(p1, p2, p3) {
  const a = Math.hypot(p2.x - p3.x, p2.y - p3.y);
  const b = Math.hypot(p1.x - p3.x, p1.y - p3.y);
  const c = Math.hypot(p1.x - p2.x, p1.y - p2.y);
  const sum = a + b + c;
  return {
    x: (a * p1.x + b * p2.x + c * p3.x) / sum,
    y: (a * p1.y + b * p2.y + c * p3.y) / sum
  };
}

// ---------- Точки на треугольнике ----------
function drawDotsOnTriangle(c, v, vals, opts = {}) {
  const { isPreview = false, color = DOTS_COLOR, step = STEP, rot = 0 } = opts;

  const sideVerts = [
    [v[0], v[1]],
    [v[1], v[2]],
    [v[2], v[0]]
  ];
  const I = getIncenter(v[0], v[1], v[2]);

  if (!isPreview) {
    c.strokeStyle = DOTS_GUIDE;
    c.lineWidth = Math.max(0.6, step * 0.012);
    c.beginPath();
    c.moveTo(I.x, I.y); c.lineTo(v[0].x, v[0].y);
    c.moveTo(I.x, I.y); c.lineTo(v[1].x, v[1].y);
    c.moveTo(I.x, I.y); c.lineTo(v[2].x, v[2].y);
    c.stroke();
  }

  const r  = Math.max(1.2, step * 0.024);
  const GAP = step * 0.020;
  const s  = 2 * r + GAP;
  const sn = Math.max(2 * r + GAP, 3 * r);
  const IN = r + GAP;

  const LAYOUTS = {
    1: [[0, 1]],
    2: [[-1, 1], [1, 1]],
    3: [[-1, 1], [1, 1], [0, 2]],
    4: [[-1, 1], [1, 1], [-1, 2], [1, 2]],
    5: [[-1, 1], [1, 1], [-1, 2], [0, 2], [1, 2]],
    6: [
      [0, 0],
      [-0.5, 1], [0.5, 1],
      [-1, 2], [0, 2], [1, 2]
    ]
  };

  c.fillStyle = isPreview ? DOTS_PREVIEW : color;

  for (let side = 0; side < 3; side++) {
    const value = vals[((side + rot) % 3 + 3) % 3];
    const [va, vb] = sideVerts[side];
    const mx = (va.x + vb.x) / 2;
    const my = (va.y + vb.y) / 2;

    let ux = vb.x - va.x, uy = vb.y - va.y;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul; uy /= ul;

    let vx = I.x - mx, vy = I.y - my;
    const vl = Math.hypot(vx, vy) || 1;
    vx /= vl; vy /= vl;

    const positions = LAYOUTS[value] || [];
    for (const [du, dv] of positions) {
      const py_n = IN + dv * sn;
      const px = mx + ux * du * s + vx * py_n;
      const py = my + uy * du * s + vy * py_n;
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }
  }
}

function drawTileOnBoard(cell, vals, rot, opts = {}) {
  const { isPreview = false, isValid = true } = opts;
  const v = [cell.a, cell.b, cell.c];

  let fill = TILE_FILL_BOARD;
  let stroke = TILE_STROKE;
  if (isPreview) {
    fill = isValid ? 'rgba(76, 175, 80, 0.55)' : 'rgba(244, 67, 54, 0.55)';
    stroke = isValid ? '#4CAF50' : '#f44336';
  }
  fillTri(ctx, v[0], v[1], v[2], fill);
  strokeTriangle(ctx, v[0], v[1], v[2], isPreview ? 3 : 1.8, stroke);
  drawDotsOnTriangle(ctx, v, vals, { isPreview, step: STEP, rot });
}

// ---------- Хелперы для костяшек ----------
function valsOf(piece) {
  if (!piece || !piece.baseVals) return piece ? piece.vals : null;
  const perm = PERMS[piece.permIdx || 0];
  return perm.map(i => piece.baseVals[i]);
}

function makePlayerPiece(vals) {
  return { baseVals: [...vals], permIdx: 0, rot: 0, rotStep: 0, orientation: 'down' };
}

// ---------- Инерция камеры ----------
let cameraVelocity = { vx: 0, vy: 0 };
let cameraInertiaRAF = null;
const INERTIA_FRICTION = 0.92;
const INERTIA_MIN_SPEED = 0.05;
const INERTIA_GAIN = 0.85;

function stopInertia() {
  if (cameraInertiaRAF) {
    cancelAnimationFrame(cameraInertiaRAF);
    cameraInertiaRAF = null;
  }
  cameraVelocity.vx = 0;
  cameraVelocity.vy = 0;
}

function startInertia() {
  stopInertia();
  const stepInertia = () => {
    cameraVelocity.vx *= INERTIA_FRICTION;
    cameraVelocity.vy *= INERTIA_FRICTION;

    if (Math.abs(cameraVelocity.vx) < INERTIA_MIN_SPEED &&
        Math.abs(cameraVelocity.vy) < INERTIA_MIN_SPEED) {
      cameraInertiaRAF = null;
      return;
    }

    camera.offsetX += cameraVelocity.vx;
    camera.offsetY += cameraVelocity.vy;
    clampCamera();
    scheduleDraw();
    cameraInertiaRAF = requestAnimationFrame(stepInertia);
  };
  cameraInertiaRAF = requestAnimationFrame(stepInertia);
}

// ---------- Pinch-zoom ----------
let pinchState = null;

// ---------- Превью ----------
let previewCell = null;
let previewValid = false;

// ---------- Единый цикл рендера ----------
let needsRedraw = true;
let rafLoopRunning = false;

function scheduleDraw() { needsRedraw = true; }

function startRenderLoop() {
  if (rafLoopRunning) return;
  rafLoopRunning = true;
  const tick = () => {
    const now = performance.now();
    if (placeFlash && now > placeFlash.until) placeFlash = null;
    if (needsRedraw || placeFlash) {
      draw();
      needsRedraw = false;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function throttledSliderTick() {
  const now = performance.now();
  if (now - lastSliderTickAt >= TIMING.sliderTickMin) {
    lastSliderTickAt = now;
    SFX('sliderTick');
  }
}

window.addEventListener('touchend', () => {
  lastTouchEndTime = Date.now();
}, { passive: true, capture: true });

// ---------- Генерация ----------
function generateUniqueTriominoes() {
  const seen = new Set();
  const tiles = [];
  for (let a = 1; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      for (let c = b; c <= 6; c++) {
        const canon = [a, b, c].sort((x, y) => x - y).join(',');
        if (!seen.has(canon)) {
          seen.add(canon);
          tiles.push([a, b, c]);
        }
      }
    }
  }
  return tiles;
}

// ---------- Отрисовка поля ----------
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.setTransform(
    camera.zoom * DPR, 0,
    0, camera.zoom * DPR,
    camera.offsetX * DPR, camera.offsetY * DPR
  );

  const cssW = canvas.width / DPR;
  const cssH = canvas.height / DPR;
  const viewLeft   = (-camera.offsetX) / camera.zoom;
  const viewTop    = (-camera.offsetY) / camera.zoom;
  const viewRight  = (cssW - camera.offsetX) / camera.zoom;
  const viewBottom = (cssH - camera.offsetY) / camera.zoom;
  const pad = STEP * 2;

  const mTop = Math.max(0, Math.floor((viewTop - pad) / H));
  const mBottom = Math.min(ROWS, Math.ceil((viewBottom + pad) / H));

  for (let m = mTop; m < mBottom; m++) {
    for (let k = 0; k < COLS; k++) {
      for (const dir of ['down', 'up']) {
        const cell = cellById[`${m},${k},${dir}`];
        if (!cell) continue;
        const minX = Math.min(cell.a.x, cell.b.x, cell.c.x);
        const maxX = Math.max(cell.a.x, cell.b.x, cell.c.x);
        if (maxX < viewLeft - pad || minX > viewRight + pad) continue;
        fillTri(ctx, cell.a, cell.b, cell.c, cell.fill);
        strokeTriangle(ctx, cell.a, cell.b, cell.c, 1.2, GRID_COLOR);
      }
    }
  }

  for (const id in board) {
    const cell = cellById[id];
    const b = board[id];
    if (cell) drawTileOnBoard(cell, b.vals, b.rot);
  }

  if (placeFlash) {
    const cell = cellById[placeFlash.cellId];
    if (cell) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      fillTri(ctx, cell.a, cell.b, cell.c, placeFlash.color || '#4ddc5a');
      ctx.restore();
    }
  }

  // Превью точно по границам ячейки
  if (previewCell) {
    const piece = (isComputerTurn || isGameOver) ? null : playerHand[selectedIdx];
    if (piece) {
      const isValid = previewValid;
      const fillColor   = isValid ? DRAG_VALID_FILL   : DRAG_INVALID_FILL;
      const strokeColor = isValid ? DRAG_VALID_STROKE : DRAG_INVALID_STROKE;

      let pv;
      if (piece.orientation === previewCell.orientation) {
        pv = { a: previewCell.a, b: previewCell.b, c: previewCell.c };
      } else {
        const I = getIncenter(previewCell.a, previewCell.b, previewCell.c);
        pv = buildTriangleAroundCenter(I.x, I.y, piece.orientation, STEP);
      }

      ctx.save();
      ctx.globalAlpha = isValid ? 0.55 : 0.35;
      fillTri(ctx, pv.a, pv.b, pv.c, fillColor);
      ctx.restore();
      strokeTriangle(ctx, pv.a, pv.b, pv.c, isValid ? 3 : 2, strokeColor);

      drawDotsOnTriangle(ctx, [pv.a, pv.b, pv.c], valsOf(piece), {
        color: isValid ? '#1b4d1e' : '#5a1a1a',
        step: STEP,
        rot: piece.rot,
        isPreview: true
      });
    }
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- Отрисовка костяшки в руке ----------
function drawTileInHand(wrapper, piece) {
  const c = wrapper.querySelector('canvas');
  if (!c) return;

  const dpr = window.devicePixelRatio || 1;

  let cssW = c.clientWidth;
  let cssH = c.clientHeight;

  if (cssW <= 0 || cssH <= 0) {
    const cs = getComputedStyle(document.documentElement);
    const tile = parseFloat(cs.getPropertyValue('--hand-tile')) || HAND_STEP;
    const pad  = parseFloat(cs.getPropertyValue('--hand-pad'))  || HAND_PAD;
    cssW = cssH = Math.max(1, tile - pad * 2);
  }

  const expectedW = Math.max(1, Math.round(cssW * dpr));
  const expectedH = Math.max(1, Math.round(cssH * dpr));

  if (c.width !== expectedW || c.height !== expectedH) {
    c.width  = expectedW;
    c.height = expectedH;
  }

  const hctx = c.getContext('2d');
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  hctx.clearRect(0, 0, cssW, cssH);
  hctx.lineJoin = 'round';

  // Запас под обводку, чтобы она не вылезала за край канваса
  const STROKE_W = 1.5;
  const margin = STROKE_W;

  const availW = cssW - margin * 2;
  const availH = cssH - margin * 2;
  const stepByW = availW;
  const stepByH = availH / (Math.sqrt(3) / 2);
  const step = Math.min(stepByW, stepByH);

  // Центрируем по BOUNDING BOX треугольника, а не по центроиду.
  // У правильного треугольника bbox-центр смещён относительно центроида на h/6.
  const h = step * Math.sqrt(3) / 2;
  const cx = cssW / 2;
  const cyBase = cssH / 2;
  const cy = (piece.orientation === 'down')
    ? cyBase - h / 6
    : cyBase + h / 6;

  const v = buildTriangleAroundCenter(cx, cy, piece.orientation, step);
  const vv = [v.a, v.b, v.c];

  fillTri(hctx, vv[0], vv[1], vv[2], TILE_FILL_HAND);
  strokeTriangle(hctx, vv[0], vv[1], vv[2], STROKE_W, TILE_STROKE);
  drawDotsOnTriangle(hctx, vv, valsOf(piece), {
    color: DOTS_COLOR,
    step: step,
    rot: piece.rot
  });
}

function findWrapperByPiece(piece) {
  const container = document.getElementById('handSlider');
  if (!container || !piece) return null;
  const wrappers = container.querySelectorAll('.tile-hand');
  for (const w of wrappers) {
    if (w._piece === piece) return w;
  }
  const key = piece.baseVals.join('-');
  for (const w of wrappers) {
    if (w.dataset.pieceKey === key) return w;
  }
  const idx = playerHand.indexOf(piece);
  if (idx >= 0 && wrappers[idx]) return wrappers[idx];
  return null;
}

function refreshTileInHand(pieceOrIdx) {
  const piece = (typeof pieceOrIdx === 'number') ? playerHand[pieceOrIdx] : pieceOrIdx;
  if (!piece) return;
  const wrapper = findWrapperByPiece(piece);
  if (!wrapper) return;
  drawTileInHand(wrapper, piece);
}

// ---------- Рендер руки ----------
function renderHand(opts = {}) {
  const { animate = false } = opts;
  const container = document.getElementById('handSlider');
  if (!container) return;
  const prevScroll = container.scrollLeft;
  container.innerHTML = '';
  if (playerHand.length === 0) return;

  playerHand.forEach((piece, idx) => {
    const wrapper = document.createElement('div');
    wrapper.className = `tile-hand ${idx === selectedIdx ? 'selected' : ''}`;
    wrapper.dataset.idx = idx;
    wrapper.dataset.pieceKey = piece.baseVals.join('-');
    wrapper._piece = piece;

    if (animate) {
      wrapper.classList.add('deal-in');
      wrapper.style.animationDelay = `${Math.min(idx, 25) * TIMING.dealStagger}ms`;
    }

    const c = document.createElement('canvas');
    c.style.pointerEvents = 'none';
    wrapper.appendChild(c);

    container.appendChild(wrapper);
  });

  requestAnimationFrame(() => {
    container.querySelectorAll('.tile-hand').forEach((w) => {
      drawTileInHand(w, w._piece);
    });
  });

  container.scrollLeft = prevScroll;
}

let handResizeObserver = null;
function setupHandResizeObserver() {
  const container = document.getElementById('handSlider');
  if (!container || typeof ResizeObserver === 'undefined') return;
  if (handResizeObserver) handResizeObserver.disconnect();
  handResizeObserver = new ResizeObserver(() => {
    container.querySelectorAll('.tile-hand').forEach((w) => {
      if (w._piece) drawTileInHand(w, w._piece);
    });
  });
  handResizeObserver.observe(container);
}

// ---------- Делегирование жестов ----------
function setupHandDelegation() {
  const handSlider = document.getElementById('handSlider');
  if (!handSlider) return;

  function wrapperFromEvent(e) {
    const target = e.target.closest('.tile-hand');
    if (target) return target;
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!touch) return null;
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    return el ? el.closest('.tile-hand') : null;
  }

  handSlider.addEventListener('click', (e) => {
    const wrapper = e.target.closest('.tile-hand');
    if (!wrapper) return;
    if (Date.now() - lastTouchEndTime < 500) return;
    if (sliderMoved) { sliderMoved = false; return; }
    handleHandTap(wrapper);
  });

  let pressTimer = null;
  let startX = 0, startY = 0, startTime = 0;
  let longPressFired = false;
  let moved = false;
  let touchActive = false;
  let activeWrapper = null;

  handSlider.addEventListener('touchstart', (e) => {
    if (isComputerTurn || isGameOver) return;
    if (e.touches.length !== 1) return;
    activeWrapper = wrapperFromEvent(e);
    if (!activeWrapper) return;
    touchActive = true;
    const t = e.touches[0];
    startX = t.clientX; startY = t.clientY;
    startTime = Date.now();
    longPressFired = false; moved = false;
    if (navigator.vibrate) { try { navigator.vibrate(10); } catch (_) {} }
    pressTimer = setTimeout(() => {
      pressTimer = null;
      if (!touchActive || !activeWrapper) return;
      const idx = +activeWrapper.dataset.idx;
      const piece = playerHand[idx];
      if (!piece) return;
      longPressFired = true;
      if (idx !== selectedIdx) {
        selectedIdx = idx;
        selectedPiece = playerHand[idx];
        updateSelectedClass();
      }
      selectedPiece = piece;
      handleRotate(activeWrapper);
    }, TIMING.longPress);
  }, { passive: true });

  handSlider.addEventListener('touchmove', (e) => {
    if (!touchActive || !e.touches.length) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (!longPressFired && Math.hypot(dx, dy) > TIMING.moveThreshold) {
      moved = true;
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    }
    if (moved && !longPressFired) {
      handSlider.scrollLeft -= dx;
      startX = t.clientX;
      throttledSliderTick();
    }
  }, { passive: true });

  handSlider.addEventListener('touchend', () => {
    touchActive = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    if (longPressFired) { longPressFired = false; moved = false; return; }
    if (moved) { moved = false; return; }
    const dt = Date.now() - startTime;
    if (dt > TIMING.tapMax) return;
    if (!activeWrapper) return;
    const idx = +activeWrapper.dataset.idx;
    const piece = playerHand[idx];
    if (!piece) return;
    if (idx === selectedIdx) {
      cyclePermutation(piece, activeWrapper);
    } else {
      selectedIdx = idx;
      selectedPiece = playerHand[idx];
      updateSelectedClass();
      SFX('tileSelect');
    }
  });

  handSlider.addEventListener('touchcancel', () => {
    touchActive = false;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    longPressFired = false;
    moved = false;
  });

  handSlider.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const wrapper = e.target.closest('.tile-hand');
    if (!wrapper) return;
    if (e.button !== 2) return;
    if (Date.now() - lastTouchEndTime < 800) return;
    if (isComputerTurn || isGameOver) return;
    const idx = +wrapper.dataset.idx;
    if (idx !== selectedIdx) {
      selectedIdx = idx;
      selectedPiece = playerHand[idx];
      updateSelectedClass();
    }
    handleRotate(wrapper);
  });
}

function handleHandTap(wrapper) {
  if (isComputerTurn || isGameOver) return;
  const idx = +wrapper.dataset.idx;
  const piece = playerHand[idx];
  if (!piece) return;
  if (idx === selectedIdx) {
    cyclePermutation(piece, wrapper);
  } else {
    selectedIdx = idx;
    selectedPiece = playerHand[idx];
    updateSelectedClass();
    SFX('tileSelect');
  }
}

// ---------- Слайдер ----------
let sliderMoved = false;
let sliderDragState = null;

function updateSelectedClass() {
  const container = document.getElementById('handSlider');
  if (!container) return;
  const wrappers = container.querySelectorAll('.tile-hand');
  const selected = playerHand[selectedIdx] || null;
  wrappers.forEach(w => w.classList.toggle('selected', w._piece === selected));
}

function cyclePermutation(piece, wrapper) {
  if (playerHand.indexOf(piece) < 0) return;
  SFX('permute');
  piece.permIdx = (piece.permIdx + 1) % PERMS.length;
  refreshTileInHand(piece);
  showMessage(`🔀 Перестановка ${piece.permIdx + 1}/6: [${valsOf(piece).join(',')}]`);
  const animWrapper = findWrapperByPiece(piece) || wrapper;
  if (animWrapper) {
    animWrapper.classList.remove('spin-tile');
    requestAnimationFrame(() => { animWrapper.classList.add('spin-tile'); });
    clearTimeout(animWrapper._spinTimer);
    animWrapper._spinTimer = setTimeout(() => { animWrapper.classList.remove('spin-tile'); }, TIMING.spinAnim);
  }
  if (previewCell) {
    previewValid = checkMove(previewCell, piece).valid;
    scheduleDraw();
  }
}

function handleRotate(wrapper) {
  if (!selectedPiece) return;
  const now = Date.now();
  if (selectedPiece._lastRotateAt && now - selectedPiece._lastRotateAt < 300) return;
  selectedPiece._lastRotateAt = now;

  if (playerHand.indexOf(selectedPiece) < 0) {
    if (playerHand.length > 0) {
      selectedIdx = Math.min(selectedIdx, playerHand.length - 1);
      selectedPiece = playerHand[selectedIdx];
    } else { selectedPiece = null; return; }
  }

  SFX('tileRotate');

  const piece = selectedPiece;
  piece.rotStep = ((piece.rotStep || 0) + 1) % 6;
  piece.orientation = (piece.rotStep % 2 === 0) ? 'down' : 'up';
  piece.rot = Math.floor(piece.rotStep / 2) % 3;
  refreshTileInHand(piece);
  showMessage(`🔄 Прокрутка: rot=${piece.rot}, ${piece.orientation} (шаг ${piece.rotStep}/6)`);
  const animWrapper = findWrapperByPiece(piece) || wrapper;
  if (animWrapper) flashRotate(animWrapper);

  if (previewCell) {
    previewValid = checkMove(previewCell, piece).valid;
    scheduleDraw();
  }
}

function flashRotate(wrapper) {
  wrapper.classList.remove('rot-flash');
  requestAnimationFrame(() => { wrapper.classList.add('rot-flash'); });
  clearTimeout(wrapper._rotFlashTimer);
  wrapper._rotFlashTimer = setTimeout(() => { wrapper.classList.remove('rot-flash'); }, TIMING.rotFlash);
}

function showMessage(msg) {
  document.getElementById('message').textContent = msg;
}

// ---------- Мышь / тач на канвасе ----------
function eventToCanvasPx(e) {
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * (canvas.width / rect.width);
  const py = (e.clientY - rect.top)  * (canvas.height / rect.height);
  return { x: px, y: py };
}

function getMouseWorld(e) {
  const p = eventToCanvasPx(e);
  return screenToWorld(p.x / DPR, p.y / DPR);
}

let mouseDownInfo = null;
let panning = false;
let panStartScreen = null;
let panStartOffset = null;

canvas.addEventListener('mousemove', (e) => {
  if (panning && panStartScreen && panStartOffset) {
    camera.offsetX = panStartOffset.x + (e.clientX - panStartScreen.x);
    camera.offsetY = panStartOffset.y + (e.clientY - panStartScreen.y);
    clampCamera();
    scheduleDraw();
    return;
  }

  if (isComputerTurn || isGameOver) {
    if (previewCell) { previewCell = null; previewValid = false; scheduleDraw(); }
    return;
  }
  const piece = playerHand[selectedIdx];
  if (!piece) {
    if (previewCell) { previewCell = null; previewValid = false; scheduleDraw(); }
    return;
  }

  const { x, y } = getMouseWorld(e);
  const cell = findCellAt(x, y);
  if (cell !== previewCell) {
    previewCell = cell;
    previewValid = cell ? checkMove(cell, piece).valid : false;
    scheduleDraw();
  } else if (cell) {
    const valid = checkMove(cell, piece).valid;
    if (valid !== previewValid) { previewValid = valid; scheduleDraw(); }
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button === 1 || e.button === 2) {
    stopInertia();
    panning = true;
    panStartScreen = { x: e.clientX, y: e.clientY };
    panStartOffset = { x: camera.offsetX, y: camera.offsetY };
    e.preventDefault();
    return;
  }
  if (e.button !== 0) return;

  stopInertia();
  mouseDownInfo = {
    x: e.clientX,
    y: e.clientY,
    moved: false,
    world: getMouseWorld(e)
  };
});

window.addEventListener('mousemove', (e) => {
  if (mouseDownInfo) {
    const dx = e.clientX - mouseDownInfo.x;
    const dy = e.clientY - mouseDownInfo.y;
    if (Math.hypot(dx, dy) > 6) {
      mouseDownInfo.moved = true;
      if (!panning) {
        panning = true;
        panStartScreen = { x: mouseDownInfo.x, y: mouseDownInfo.y };
        panStartOffset = { x: camera.offsetX, y: camera.offsetY };
        previewCell = null;
        previewValid = false;
        scheduleDraw();
      }
    }
    if (panning && panStartScreen && panStartOffset) {
      camera.offsetX = panStartOffset.x + (e.clientX - panStartScreen.x);
      camera.offsetY = panStartOffset.y + (e.clientY - panStartScreen.y);
      clampCamera();
      scheduleDraw();
    }
  }
});

window.addEventListener('mouseup', () => {
  if (panning) {
    panning = false;
    panStartScreen = null;
    panStartOffset = null;
    mouseDownInfo = null;
    return;
  }
  if (!mouseDownInfo) return;

  const wasMoved = mouseDownInfo.moved;
  const world = mouseDownInfo.world;
  mouseDownInfo = null;

  if (wasMoved) return;

  if (isComputerTurn || isGameOver) return;
  const piece = playerHand[selectedIdx];
  if (!piece) return;
  const cell = findCellAt(world.x, world.y);
  if (!cell) return;
  if (cell.occupied) { SFX('invalid'); flashInvalid(cell); return; }

  const check = checkMove(cell, piece);
  if (check.valid) {
    placePiece(cell, {
      vals: valsOf(piece),
      rot: piece.rot,
      orientation: piece.orientation
    }, true, check.contacts);
  } else {
    SFX('invalid');
    flashInvalid(cell);
  }
  previewCell = null;
  previewValid = false;
  scheduleDraw();
});

canvas.addEventListener('mouseleave', () => {
  if (!mouseDownInfo) {
    previewCell = null;
    previewValid = false;
    scheduleDraw();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Touch на канвасе ----------
let touchState = null;

canvas.addEventListener('touchstart', (e) => {
  stopInertia();

  if (e.touches.length === 2) {
    e.preventDefault();
    const t1 = e.touches[0], t2 = e.touches[1];
    const midX = (t1.clientX + t2.clientX) / 2;
    const midY = (t1.clientY + t2.clientY) / 2;
    const rect = canvas.getBoundingClientRect();
    const cssMidX = (midX - rect.left) * (canvas.width / rect.width) / DPR;
    const cssMidY = (midY - rect.top) * (canvas.height / rect.height) / DPR;

    pinchState = {
      startDist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
      startZoom: camera.zoom,
      worldMid: screenToWorld(cssMidX, cssMidY),
      cssMidX,
      cssMidY
    };
    touchState = null;
    return;
  }

  if (e.touches.length !== 1) return;

  const t = e.touches[0];
  const rect = canvas.getBoundingClientRect();
  const cssX = (t.clientX - rect.left) * (canvas.width / rect.width) / DPR;
  const cssY = (t.clientY - rect.top) * (canvas.height / rect.height) / DPR;
  const world = screenToWorld(cssX, cssY);

  touchState = {
    mode: 'pan',
    startX: t.clientX,
    startY: t.clientY,
    startOffset: { x: camera.offsetX, y: camera.offsetY },
    lastX: t.clientX,
    lastY: t.clientY,
    lastT: performance.now(),
    moved: false,
    worldStart: world,
    worldCurrent: world
  };

  if (!isComputerTurn && !isGameOver) {
    const piece = playerHand[selectedIdx];
    if (piece) {
      const cell = findCellAt(world.x, world.y);
      previewCell = cell;
      previewValid = cell ? checkMove(cell, piece).valid : false;
      scheduleDraw();
    }
  }

  e.preventDefault();
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  if (e.touches.length === 2 && pinchState) {
    e.preventDefault();
    const t1 = e.touches[0], t2 = e.touches[1];
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    const ratio = dist / (pinchState.startDist || 1);
    let newZoom = pinchState.startZoom * ratio;
    newZoom = Math.max(camera.minZoom, Math.min(camera.maxZoom, newZoom));

    camera.zoom = newZoom;
    camera.offsetX = pinchState.cssMidX - pinchState.worldMid.x * camera.zoom;
    camera.offsetY = pinchState.cssMidY - pinchState.worldMid.y * camera.zoom;
    userZoomed = true;
    recomputeCameraBounds();
    scheduleDraw();
    return;
  }

  if (!touchState || e.touches.length !== 1) return;
  e.preventDefault();

  const t = e.touches[0];
  const dx = t.clientX - touchState.startX;
  const dy = t.clientY - touchState.startY;
  const dist = Math.hypot(dx, dy);

  if (dist > 8) {
    if (!touchState.moved) {
      touchState.moved = true;
      previewCell = null;
      previewValid = false;
    }
  }

  if (!touchState.moved) return;

  camera.offsetX = touchState.startOffset.x + dx;
  camera.offsetY = touchState.startOffset.y + dy;
  clampCamera();

  const now = performance.now();
  const dt = now - touchState.lastT;
  if (dt > 0) {
    const vx = (t.clientX - touchState.lastX) / dt;
    const vy = (t.clientY - touchState.lastY) / dt;
    cameraVelocity.vx = vx * 16 * INERTIA_GAIN;
    cameraVelocity.vy = vy * 16 * INERTIA_GAIN;
  }
  touchState.lastX = t.clientX;
  touchState.lastY = t.clientY;
  touchState.lastT = now;

  scheduleDraw();
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  if (pinchState && e.touches.length < 2) pinchState = null;

  if (touchState) {
    const moved = touchState.moved;
    const worldTap = touchState.worldStart;

    if (moved) {
      startInertia();
    } else {
      if (!isComputerTurn && !isGameOver) {
        const piece = playerHand[selectedIdx];
        if (piece) {
          const cell = findCellAt(worldTap.x, worldTap.y);
          if (cell && !cell.occupied) {
            const check = checkMove(cell, piece);
            if (check.valid) {
              placePiece(cell, {
                vals: valsOf(piece),
                rot: piece.rot,
                orientation: piece.orientation
              }, true, check.contacts);
            } else {
              SFX('invalid');
              flashInvalid(cell);
            }
          } else if (cell) {
            SFX('invalid');
            flashInvalid(cell);
          }
        }
      }
    }
  }

  previewCell = null;
  previewValid = false;
  if (e.touches.length === 0) touchState = null;
  scheduleDraw();
});

canvas.addEventListener('touchcancel', () => {
  previewCell = null;
  previewValid = false;
  touchState = null;
  pinchState = null;
  stopInertia();
  scheduleDraw();
});

function flashInvalid(cell) {
  if (!cell) return;
  placeFlash = {
    cellId: `${cell.m},${cell.k},${cell.dir}`,
    until: performance.now() + TIMING.placeFlash,
    color: '#e05555'
  };
  scheduleDraw();
}

// ---------- Проверка «есть ли ходы» ----------
function hasValidMoveAnywhere(hand) {
  if (!hand || hand.length === 0) return false;
  const candidateCells = [];
  const seen = new Set();
  for (const id of Object.keys(board)) {
    const cell = cellById[id];
    if (!cell) continue;
    for (const n of getNeighbors(cell.m, cell.k, cell.dir)) {
      const nid = `${n.m},${n.k},${n.dir}`;
      if (seen.has(nid)) continue;
      seen.add(nid);
      const target = cellById[nid];
      if (target && !target.occupied) candidateCells.push(target);
    }
  }
  if (candidateCells.length === 0) return false;

  for (const cell of candidateCells) {
    for (const pieceLike of hand) {
      const baseVals = pieceLike.baseVals || pieceLike;
      for (let p = 0; p < PERMS.length; p++) {
        const permuted = PERMS[p].map(k => baseVals[k]);
        for (let r = 0; r < 3; r++) {
          const valsBySide = rotateVals(permuted, r);
          if (checkValsAtCell(cell, valsBySide).valid) return true;
        }
      }
    }
  }
  return false;
}

// ---------- Сбор ходов ----------
function collectCandidateCells() {
  const out = [];
  const seen = new Set();
  for (const id of Object.keys(board)) {
    const cell = cellById[id];
    if (!cell) continue;
    for (const n of getNeighbors(cell.m, cell.k, cell.dir)) {
      const nid = `${n.m},${n.k},${n.dir}`;
      if (seen.has(nid)) continue;
      seen.add(nid);
      const target = cellById[nid];
      if (target && !target.occupied) out.push(target);
    }
  }
  return out;
}

function collectAllMoves(hand, candidateCells) {
  const moves = [];
  for (const cell of candidateCells) {
    for (let i = 0; i < hand.length; i++) {
      const base = hand[i].baseVals || hand[i];
      for (let p = 0; p < PERMS.length; p++) {
        const permuted = PERMS[p].map(k => base[k]);
        for (let r = 0; r < 3; r++) {
          const valsBySide = rotateVals(permuted, r);
          const check = checkValsAtCell(cell, valsBySide);
          if (!check.valid) continue;
          moves.push({
            idx: i,
            cell,
            base: base,
            vals: permuted,
            rot: r,
            contacts: check.contacts
          });
        }
      }
    }
  }
  return moves;
}

function evaluateRemainingForPlayer(boardSnapshot) {
  let exposedSum = 0;
  let exposedCount = 0;
  for (const id of Object.keys(boardSnapshot)) {
    const cell = cellById[id];
    const b = boardSnapshot[id];
    if (!cell) continue;
    const neighbors = getNeighbors(cell.m, cell.k, cell.dir);
    const rotatedVals = rotateVals(b.vals, b.rot);
    for (const n of neighbors) {
      const nid = `${n.m},${n.k},${n.dir}`;
      const existing = cellById[nid];
      if (existing && existing.occupied) continue;
      exposedSum += rotatedVals[n.mySide];
      exposedCount++;
    }
  }
  return exposedCount ? exposedSum / exposedCount : 0;
}

// ---------- Ход компьютера ----------
function computerTurn() {
  if (isGameOver) return;
  const candidateCells = collectCandidateCells();
  if (candidateCells.length === 0) {
    endGame('🏁 Рыба!');
    return;
  }

  const moves = collectAllMoves(computerHand, candidateCells);
  if (moves.length === 0) {
    if (deck.length > 0) {
      computerHand.push(deck.pop());
      updateUI();
      SFX('drawFromDeck');
      showMessage('😈 Бес берёт из базара...');
      setTimeout(computerTurn, TIMING.drawFromDeck);
      return;
    }
    endGame('🏁 Рыба!');
    return;
  }

  let chosen = null;

  if (DIFFICULTY === 'easy') {
    chosen = moves[Math.floor(Math.random() * moves.length)];
  } else if (DIFFICULTY === 'normal') {
    for (const m of moves) {
      const sum = m.base[0] + m.base[1] + m.base[2];
      if (!chosen ||
          m.contacts > chosen.contacts ||
          (m.contacts === chosen.contacts && sum > chosen.sum)) {
        chosen = { ...m, sum };
      }
    }
  } else {
    for (const m of moves) {
      const testCell = m.cell;
      const prevOccupied = testCell.occupied;
      const prevVals = testCell.vals;
      const prevRot = testCell.rot;
      const prevBoardEntry = board[`${testCell.m},${testCell.k},${testCell.dir}`];

      const key = `${testCell.m},${testCell.k},${testCell.dir}`;
      testCell.occupied = 'computer';
      testCell.vals = m.vals;
      testCell.rot = m.rot;
      board[key] = { vals: m.vals, rot: m.rot };

      const exposedAvg = evaluateRemainingForPlayer(board);

      if (prevOccupied == null) delete board[key]; else board[key] = prevBoardEntry;
      testCell.occupied = prevOccupied;
      testCell.vals = prevVals;
      testCell.rot = prevRot;

      const sum = m.base[0] + m.base[1] + m.base[2];
      const score = m.contacts * 10 - exposedAvg * 1.5 + sum * 0.1;
      if (!chosen || score > chosen.score) {
        chosen = { ...m, sum, score };
      }
    }
  }

  if (!chosen) {
    endGame('🏁 Рыба!');
    return;
  }

  computerHand.splice(chosen.idx, 1);
  placePiece(chosen.cell, { vals: chosen.vals, rot: chosen.rot }, false, chosen.contacts);
  updateUI();
  showMessage(`😈 Бес поставил костяшку! +${chosen.contacts}`);

  if (isGameOver) return;

  if (computerHand.length === 0) {
    if (playerHand.length === 0) { endGame('🏁 Оба выложили все костяшки.'); return; }
    isComputerTurn = false;
    showMessage('🧑 Компьютер выложил все! Ваш последний ход.');
    return;
  }

  if (!hasValidMoveAnywhere(computerHand)) {
    if (deck.length > 0) {
      computerHand.push(deck.pop());
      updateUI();
      SFX('drawFromDeck');
      showMessage('😈 Бес берёт из базара...');
      setTimeout(computerTurn, TIMING.drawFromDeck);
      return;
    }
    endGame('🏁 Рыба! У беса нет ходов.');
    return;
  }

  isComputerTurn = false;
  showMessage('🧑 Ваш ход!');
  updateUI();
  scheduleDraw();
}

// ---------- Конец игры ----------
function endGame(reason) {
  if (isGameOver) return;
  isGameOver = true;
  updateUI();

  const sumArr = arr => arr.reduce((s, v) => s + v[0] + v[1] + v[2], 0);
  const sumPieces = arr => arr.reduce((s, p) => s + p.baseVals[0] + p.baseVals[1] + p.baseVals[2], 0);

  const pSum = sumPieces(playerHand);
  const cSum = sumArr(computerHand);

  const playerOut   = playerHand.length === 0;
  const computerOut = computerHand.length === 0;

  let winner, result, detail;

  if (playerOut || computerOut) {
    if (pScore > cScore)      { winner = '🏆 Вы победили!';  result = 'win';  }
    else if (cScore > pScore) { winner = '😈 Бес победил!';  result = 'lose'; }
    else                      { winner = '🤝 Ничья!';        result = 'draw'; }
    detail = `Очки: Игрок ${pScore} — Компьютер ${cScore}. Остаток: ${pSum} vs ${cSum}`;
  } else {
    if (pSum < cSum)      { winner = '🏆 Вы победили!';  result = 'win';  }
    else if (cSum < pSum) { winner = '😈 Бес победил!';  result = 'lose'; }
    else                  { winner = '🤝 Ничья!';        result = 'draw'; }
    detail = `Очки: Игрок ${pScore} — Компьютер ${cScore}. На руках: ${pSum} vs ${cSum}`;
  }

  showMessage(`${reason} ${winner} ${detail}`);

  if (result === 'win')  SFX('win');
  if (result === 'lose') SFX('lose');
  if (result === 'draw') SFX('draw');

  try {
    if (window.TriominoStats && typeof window.TriominoStats.recordGame === 'function') {
      window.TriominoStats.recordGame(result, pScore);
    }
  } catch (_) { /* ignore */ }

  draw();
}

// ---------- Установка костяшки ----------
function placePiece(cell, pieceLike, byPlayer, contacts) {
  if (!cell || cell.occupied) return;

  cell.fill = TILE_FILL_BOARD;
  cell.occupied = byPlayer ? 'player' : 'computer';
  cell.vals = [...pieceLike.vals];
  cell.rot = pieceLike.rot;
  const key = `${cell.m},${cell.k},${cell.dir}`;
  board[key] = { vals: [...pieceLike.vals], rot: pieceLike.rot };
  isFirstMove = false;

  SFX('placeTile', contacts);
  if (!byPlayer && contacts > 0) {
    setTimeout(() => SFX('computerMove'), 120);
  }

  placeFlash = { cellId: key, until: performance.now() + TIMING.placeFlash };
  scheduleDraw();

  if (byPlayer) {
    pScore += contacts;
    playerHand.splice(selectedIdx, 1);
    if (playerHand.length > 0) {
      selectedIdx = Math.min(selectedIdx, playerHand.length - 1);
      selectedPiece = playerHand[selectedIdx];
    } else selectedPiece = null;
    updateUI();
    renderHand();

    if (playerHand.length === 0) { endGame('🎉 Вы выложили все костяшки!'); return; }
    if (computerHand.length === 0) { endGame('💀 Бес выложил все костяшки.'); return; }

    if (!hasValidMoveAnywhere(playerHand)) {
      if (deck.length === 0) { endGame('🏁 Рыба! У вас нет ходов.'); return; }
      // Не берём автоматически — игрок сам нажмёт «Взять из базара».
      isComputerTurn = false;
      showMessage('🎲 Ходов нет — возьмите костяшку из базара.');
      updateUI();
      return;
    }

    isComputerTurn = true;
    showMessage('😈 Бес думает...');
    updateUI();
    setTimeout(computerTurn, TIMING.computerThink);
  } else {
    cScore += contacts;
    updateUI();
  }
  scheduleDraw();
}

// ---------- UI ----------
function updateUI() {
  document.getElementById('pScore').textContent = pScore;
  document.getElementById('cScore').textContent = cScore;
  document.getElementById('pHandCount').textContent = playerHand.length;
  document.getElementById('cHandCount').textContent = computerHand.length;
  document.getElementById('deckCount').textContent = deck.length;

  const btn = document.getElementById('btnDraw');
  if (btn) {
    // Классическое домино: брать из базара можно добровольно, когда есть костяшки
    // и сейчас ход игрока. Наличие ходов у игрока не блокирует кнопку.
    const noMoves = playerHand.length > 0 && !hasValidMoveAnywhere(playerHand);
    btn.disabled = isComputerTurn || isGameOver || deck.length === 0;
    btn.classList.toggle('needed', !btn.disabled && noMoves);
  }
}

// Клик — только по бейджу счётчика базара (#deckCount).
// 💰 — декорация, не кликабельна.
function drawFromDeck() {
  if (isComputerTurn || isGameOver) return;
  if (deck.length === 0) {
    showMessage('Базар пуст.');
    SFX('invalid');
    return;
  }

  const vals = deck.pop();
  playerHand.push(makePlayerPiece(vals));
  selectedIdx = playerHand.length - 1;
  selectedPiece = playerHand[selectedIdx];

  renderHand();
  updateUI();
  SFX('drawFromDeck');
  showMessage(`🎲 Вы взяли из базара: [${vals.join(',')}]. Осталось: ${deck.length}.`);
}

const deckCountEl = document.getElementById('deckCount');
if (deckCountEl) {
  deckCountEl.style.cursor = 'pointer';
  deckCountEl.addEventListener('click', (e) => {
    e.stopPropagation();
    drawFromDeck();
  });
}

document.getElementById('exitBtn').onclick = () => {
  window.location.href = 'menu.html';
};

// ---------- Mute ----------
(function setupMute() {
  const btn = document.getElementById('muteBtn');
  if (!btn || !window.TriominoAudio) return;
  let stored = false;
  try { stored = localStorage.getItem('triomino_muted') === '1'; } catch (_) {}
  if (stored) {
    window.TriominoAudio.setMuted(true);
    btn.textContent = '🔇';
    btn.setAttribute('aria-pressed', 'true');
  } else {
    btn.setAttribute('aria-pressed', 'false');
  }
  btn.onclick = () => {
    const nowMuted = !window.TriominoAudio.isMuted();
    window.TriominoAudio.setMuted(nowMuted);
    try { localStorage.setItem('triomino_muted', nowMuted ? '1' : '0'); } catch (_) {}
    btn.textContent = nowMuted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', nowMuted ? 'true' : 'false');
    if (!nowMuted) SFX('tileSelect');
  };
})();

// ---------- Слайдер: drag мышью + wheel ----------
function setupHandSliderDrag() {
  const handSlider = document.getElementById('handSlider');
  if (!handSlider) return;
  handSlider.style.cursor = 'grab';

  handSlider.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.tile-hand')) return;
    sliderDragState = {
      startX: e.clientX,
      startScrollLeft: handSlider.scrollLeft,
      moved: false
    };
    sliderMoved = false;
    handSlider.style.cursor = 'grabbing';
    handSlider.style.userSelect = 'none';
    e.preventDefault();
  });

  window.addEventListener('mousemove', (e) => {
    if (!sliderDragState) return;
    const dx = e.clientX - sliderDragState.startX;
    if (Math.abs(dx) > 3) {
      if (!sliderDragState.moved) {
        sliderDragState.moved = true;
        sliderMoved = true;
      }
      handSlider.scrollLeft = sliderDragState.startScrollLeft - dx;
      throttledSliderTick();
    }
  });

  window.addEventListener('mouseup', () => {
    if (!sliderDragState) return;
    sliderDragState = null;
    handSlider.style.cursor = 'grab';
    handSlider.style.userSelect = '';
    setTimeout(() => { sliderMoved = false; }, 0);
  });

  handSlider.addEventListener('wheel', (e) => {
    if (handSlider.scrollWidth <= handSlider.clientWidth) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (delta === 0) return;
    handSlider.scrollLeft += delta;
    throttledSliderTick();
    e.preventDefault();
  }, { passive: false });
}

// ---------- Canvas fit ----------
function fitCanvasToParent() {
  const wrap = canvas.parentElement;
  const wrapW = wrap.clientWidth;
  const wrapH = wrap.clientHeight;
  if (wrapW <= 0 || wrapH <= 0) {
    fitCanvasToParent._retries = (fitCanvasToParent._retries || 0) + 1;
    if (fitCanvasToParent._retries < 60) {
      requestAnimationFrame(fitCanvasToParent);
    }
    return;
  }
  fitCanvasToParent._retries = 0;

  DPR = window.devicePixelRatio || 1;
  canvas.width  = Math.max(1, Math.round(wrapW * DPR));
  canvas.height = Math.max(1, Math.round(wrapH * DPR));
  canvas.style.width  = wrapW + 'px';
  canvas.style.height = wrapH + 'px';

  if (!userZoomed) {
    centerCameraOnBoard();
  } else {
    recomputeCameraBounds();
  }
  scheduleDraw();
}

function getHandTileCss() {
  const cs = getComputedStyle(document.documentElement);
  const v = parseFloat(cs.getPropertyValue('--hand-tile'));
  return Number.isFinite(v) && v > 0 ? v : HAND_STEP;
}

function centerCameraOnBoard() {
  const handTile = getHandTileCss();
  const worldW = COLS * STEP + STEP;
  const worldH = (ROWS + 1) * H;
  const cssW = canvas.width / DPR;
  const cssH = canvas.height / DPR;

  camera.zoom = handTile / STEP;

  const worldCenterX = worldW / 2;
  const worldCenterY = worldH / 2;
  camera.offsetX = cssW / 2 - worldCenterX * camera.zoom;
  camera.offsetY = cssH / 2 - worldCenterY * camera.zoom;

  recomputeCameraBounds();
}

// ---------- Пауза ----------
let pausedByVisibility = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pausedByVisibility = true;
    stopInertia();
  } else if (pausedByVisibility) {
    pausedByVisibility = false;
    scheduleDraw();
  }
});

// ---------- Init ----------
function init() {
  if (window.TriominoAudio) window.TriominoAudio.unlock();

  DPR = window.devicePixelRatio || 1;
  STEP = BOARD_STEP;
  H = STEP * Math.sqrt(3) / 2;
  buildCells();
  setupHandSliderDrag();
  setupHandDelegation();
  setupHandResizeObserver();
  startRenderLoop();

  const all = generateUniqueTriominoes();

  const devilIdx = all.findIndex(t => t[0] === 6 && t[1] === 6 && t[2] === 6);
  let devil = [6, 6, 6];
  if (devilIdx >= 0) devil = all.splice(devilIdx, 1)[0];

  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }

  computerHand = all.slice(0, 18);
  playerHand   = all.slice(18, 37).map(makePlayerPiece);
  deck         = all.slice(37);

  selectedIdx = 0;
  selectedPiece = playerHand[0];

  const centerM = Math.floor(ROWS / 2);
  const centerK = Math.floor(COLS / 2);
  const centerDir = 'down';
  const centerCell = cellById[`${centerM},${centerK},${centerDir}`];
  if (centerCell) {
    placePiece(centerCell, { vals: devil, rot: 0 }, false, 0);
    isFirstMove = false;
  }

  const wrap = canvas.parentElement;
  let handRendered = false;

  const tryLayout = () => {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w <= 0 || h <= 0) return;
    fitCanvasToParent();
    if (!handRendered) {
      handRendered = true;
      renderHand({ animate: true });
      updateUI();
      isComputerTurn = false;
      const diffLabel = (window.TriominoSettings && window.TriominoSettings.difficultyLabel(DIFFICULTY)) || DIFFICULTY;
      showMessage(`🧑 Сложность: ${diffLabel}. Тап по костяшке — выбрать/перестановка. Тап по ячейке — поставить.`);
      if (ro) ro.disconnect();
    }
  };

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(tryLayout);
    ro.observe(wrap);
  }
  tryLayout();
}

window.addEventListener('load', () => {
  init();
  window.addEventListener('resize', () => fitCanvasToParent());
});

