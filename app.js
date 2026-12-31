// Colorado Alpine Tech — Procedural Topographic Contours, Snowfall & Peak Explorer

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// 1. Procedural Topographic Contour Canvas + Optional Snowfall
// ---------------------------------------------------------------------------
const canvas = document.getElementById('topo-canvas');
const ctx = canvas?.getContext('2d');
const elevReadout = document.getElementById('elev-readout');
const snowToggle = document.getElementById('snow-toggle');

let width = 0;
let height = 0;
let dpr = 1;
let time = 0;
let snowEnabled = false;
const pointer = { x: -9999, y: -9999, active: false };
const snowflakes = [];

// Smooth multi-octave trigonometric elevation field (fast, zero dependencies)
function elevationAt(nx, ny, t) {
  const w1 = Math.sin(nx * 2.4 + t * 0.14) * Math.cos(ny * 2.1 - t * 0.1);
  const w2 = 0.55 * Math.sin((nx * 4.2 - ny * 3.3) + t * 0.08);
  const w3 = 0.35 * Math.cos(nx * 6.1 + ny * 5.2 - t * 0.12);
  const ridge = 0.45 * Math.sin(Math.hypot(nx - 0.65, ny - 0.35) * 5.2 - t * 0.09);
  return (w1 + w2 + w3 + ridge) * 0.5;
}

function resizeCanvas() {
  if (!canvas || !ctx) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  initSnowflakes();
  drawFrame();
}

function initSnowflakes() {
  snowflakes.length = 0;
  const count = Math.min(75, Math.max(30, Math.floor(width / 20)));
  for (let i = 0; i < count; i++) {
    snowflakes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.0,
      vy: 0.35 + Math.random() * 0.85,
      vx: -0.25 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.55,
    });
  }
}

// Marching-squares contour segment interpolation on a coarse grid
function drawContours() {
  const cell = width < 720 ? 34 : 28;
  const cols = Math.ceil(width / cell) + 1;
  const rows = Math.ceil(height / cell) + 1;
  const field = new Float32Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const py = r * cell;
    const ny = py / Math.max(height, 1);
    for (let c = 0; c < cols; c++) {
      const px = c * cell;
      const nx = px / Math.max(width, 1);
      let val = elevationAt(nx * 1.4, ny * 1.4, time);
      if (pointer.active) {
        const dx = px - pointer.x;
        const dy = py - pointer.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 52000) {
          val += 0.22 * Math.exp(-distSq / 18000);
        }
      }
      field[r * cols + c] = val;
    }
  }

  const levels = [-0.72, -0.48, -0.24, 0.0, 0.24, 0.48, 0.72];

  for (let li = 0; li < levels.length; li++) {
    const iso = levels[li];
    const isMajor = li % 2 === 1;
    ctx.beginPath();
    ctx.strokeStyle = isMajor ? 'rgba(56, 189, 248, 0.11)' : 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = isMajor ? 1.15 : 0.85;

    for (let r = 0; r < rows - 1; r++) {
      const y0 = r * cell;
      const y1 = y0 + cell;
      for (let c = 0; c < cols - 1; c++) {
        const x0 = c * cell;
        const x1 = x0 + cell;

        const v0 = field[r * cols + c];
        const v1 = field[r * cols + c + 1];
        const v2 = field[(r + 1) * cols + c + 1];
        const v3 = field[(r + 1) * cols + c];

        let mask = 0;
        if (v0 > iso) mask |= 1;
        if (v1 > iso) mask |= 2;
        if (v2 > iso) mask |= 4;
        if (v3 > iso) mask |= 8;
        if (mask === 0 || mask === 15) continue;

        const lerp = (a, b) => {
          const d = b - a;
          return Math.abs(d) < 1e-5 ? 0.5 : (iso - a) / d;
        };

        const top = [x0 + lerp(v0, v1) * cell, y0];
        const right = [x1, y0 + lerp(v1, v2) * cell];
        const bottom = [x0 + lerp(v3, v2) * cell, y1];
        const left = [x0, y0 + lerp(v0, v3) * cell];

        const seg = (p, q) => {
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(q[0], q[1]);
        };

        switch (mask) {
          case 1: case 14: seg(left, top); break;
          case 2: case 13: seg(top, right); break;
          case 3: case 12: seg(left, right); break;
          case 4: case 11: seg(right, bottom); break;
          case 5: seg(left, bottom); seg(top, right); break;
          case 6: case 9: seg(top, bottom); break;
          case 7: case 8: seg(left, bottom); break;
          case 10: seg(left, top); seg(right, bottom); break;
        }
      }
    }
    ctx.stroke();
  }
}

function drawSnow() {
  if (!snowEnabled) return;
  for (const flake of snowflakes) {
    flake.y += flake.vy;
    flake.x += flake.vx + Math.sin(time * 1.4 + flake.phase) * 0.3;
    if (flake.y > height + 4) {
      flake.y = -4;
      flake.x = Math.random() * width;
    }
    if (flake.x < -4) flake.x = width + 4;
    if (flake.x > width + 4) flake.x = -4;

    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(226, 232, 240, ${flake.alpha})`;
    ctx.fill();
  }
}

function drawFrame() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  drawContours();
  drawSnow();
}

let rafId = null;
function animate() {
  time += 0.012;
  drawFrame();
  rafId = requestAnimationFrame(animate);
}

window.addEventListener('resize', resizeCanvas, { passive: true });
window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
  if (elevReadout && width > 0 && height > 0) {
    const val = elevationAt((e.clientX / width) * 1.4, (e.clientY / height) * 1.4, time);
    const ft = Math.round(9800 + val * 3400);
    elevReadout.textContent = `TOPO ${ft.toLocaleString()} FT`;
  }
  if (prefersReducedMotion) drawFrame();
}, { passive: true });

window.addEventListener('pointerleave', () => {
  pointer.active = false;
});

if (snowToggle) {
  snowToggle.addEventListener('click', () => {
    snowEnabled = !snowEnabled;
    snowToggle.setAttribute('aria-pressed', String(snowEnabled));
    if (prefersReducedMotion) drawFrame();
  });
}

resizeCanvas();
if (!prefersReducedMotion) {
  rafId = requestAnimationFrame(animate);
}

// ---------------------------------------------------------------------------
// 2. Project Category Filter
// ---------------------------------------------------------------------------
const filterBtns = document.querySelectorAll('.filter-btn');
const cards = document.querySelectorAll('.projects-grid .card');

filterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const selected = btn.dataset.filter;
    filterBtns.forEach((b) => {
      const isActive = b === btn;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-selected', String(isActive));
    });

    cards.forEach((card) => {
      const match = selected === 'all' || card.dataset.category === selected;
      card.classList.toggle('is-hidden', !match);
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Interactive Colorado Alpine Elevation Explorer
// ---------------------------------------------------------------------------
const PEAKS = {
  abasin: {
    name: 'Arapahoe Basin',
    region: 'CONTINENTAL DIVIDE · SUMMIT COUNTY, CO',
    pass: 'Ikon Pass',
    summit: 13050,
    base: 10780,
    snow: '350 in/yr',
    profile: [10780, 11100, 11640, 12180, 12450, 13050, 12620, 11900, 11200],
  },
  loveland: {
    name: 'Loveland Ski Area',
    region: 'CONTINENTAL DIVIDE · CLEAR CREEK COUNTY, CO',
    pass: 'Independent',
    summit: 13010,
    base: 10800,
    snow: '422 in/yr',
    profile: [10800, 11250, 11700, 12200, 12720, 13010, 12400, 11750, 11050],
  },
  copper: {
    name: 'Copper Mountain',
    region: 'TENMILE RANGE · SUMMIT COUNTY, CO',
    pass: 'Ikon Pass',
    summit: 12313,
    base: 9712,
    snow: '305 in/yr',
    profile: [9712, 10200, 10900, 11500, 12050, 12313, 11880, 11100, 10150],
  },
  winterpark: {
    name: 'Winter Park Resort',
    region: 'FRONT RANGE · GRAND COUNTY, CO',
    pass: 'Ikon Pass',
    summit: 12060,
    base: 9000,
    snow: '344 in/yr',
    profile: [9000, 9650, 10450, 11180, 11750, 12060, 11420, 10500, 9500],
  },
  steamboat: {
    name: 'Steamboat Resort',
    region: 'PARK RANGE · ROUTT COUNTY, CO',
    pass: 'Ikon Pass',
    summit: 10568,
    base: 6900,
    snow: '314 in/yr',
    profile: [6900, 7750, 8650, 9400, 10150, 10568, 9980, 8950, 7600],
  },
};

function elevToY(ft) {
  // Maps 6,500 ft -> y=165, 13,500 ft -> y=18
  const clamped = Math.max(6500, Math.min(13500, ft));
  return 165 - ((clamped - 6500) / (13500 - 6500)) * (165 - 18);
}

function renderPeak(key) {
  const peak = PEAKS[key];
  if (!peak) return;

  const titleEl = document.getElementById('peak-title');
  const regionEl = document.getElementById('peak-region');
  const passEl = document.getElementById('peak-pass');
  const summitEl = document.getElementById('metric-summit');
  const baseEl = document.getElementById('metric-base');
  const vertEl = document.getElementById('metric-vert');
  const snowEl = document.getElementById('metric-snow');
  const areaEl = document.getElementById('peak-area');
  const lineEl = document.getElementById('peak-line');
  const summitDot = document.getElementById('summit-dot');
  const baseDot = document.getElementById('base-dot');
  const treelineLine = document.getElementById('treeline-line');
  const treelineLabel = document.getElementById('treeline-label');

  const vert = peak.summit - peak.base;
  if (titleEl) titleEl.textContent = peak.name;
  if (regionEl) regionEl.textContent = peak.region;
  if (passEl) passEl.textContent = peak.pass;
  if (summitEl) summitEl.textContent = `${peak.summit.toLocaleString()} ft`;
  if (baseEl) baseEl.textContent = `${peak.base.toLocaleString()} ft`;
  if (vertEl) vertEl.textContent = `${vert.toLocaleString()} ft`;
  if (snowEl) snowEl.textContent = peak.snow;

  const pts = peak.profile.map((ft, idx) => {
    const x = 65 + (idx / (peak.profile.length - 1)) * 520;
    const y = elevToY(ft);
    return [x, y];
  });

  const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L${pts[pts.length - 1][0].toFixed(1)} 172 L${pts[0][0].toFixed(1)} 172 Z`;

  if (lineEl) lineEl.setAttribute('d', lineD);
  if (areaEl) areaEl.setAttribute('d', areaD);

  // Summit point is index 5, Base is index 0
  const [sx, sy] = pts[5];
  const [bx, by] = pts[0];
  if (summitDot) {
    summitDot.setAttribute('cx', sx.toFixed(1));
    summitDot.setAttribute('cy', sy.toFixed(1));
  }
  if (baseDot) {
    baseDot.setAttribute('cx', bx.toFixed(1));
    baseDot.setAttribute('cy', by.toFixed(1));
  }

  const ty = elevToY(11500);
  if (treelineLine) {
    treelineLine.setAttribute('y1', ty.toFixed(1));
    treelineLine.setAttribute('y2', ty.toFixed(1));
  }
  if (treelineLabel) {
    treelineLabel.setAttribute('y', (ty - 6).toFixed(1));
  }
}

const peakBtns = document.querySelectorAll('.peak-btn');
peakBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    peakBtns.forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderPeak(btn.dataset.peak);
  });
});

renderPeak('abasin');

// ---------------------------------------------------------------------------
// 4. Footer Year & Lightweight Live GitHub Public Repo Count
// ---------------------------------------------------------------------------
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

fetch('https://api.github.com/users/jaredromano')
  .then((res) => (res.ok ? res.json() : null))
  .then((data) => {
    if (!data || typeof data.public_repos !== 'number') return;
    const countEl = document.getElementById('gh-repo-count');
    const labelEl = document.getElementById('gh-repo-label');
    if (countEl) countEl.textContent = String(data.public_repos);
    if (labelEl) labelEl.textContent = 'Public GitHub repositories';
  })
  .catch(() => {
    // Graceful static fallback already rendered
  });
