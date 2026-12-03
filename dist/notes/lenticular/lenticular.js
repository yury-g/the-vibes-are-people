const canvas = document.getElementById('lenticular-canvas');
const ctx = canvas.getContext('2d');
const angleSlider = document.getElementById('angle-slider');
const pitchSlider = document.getElementById('pitch-slider');
const offsetSlider = document.getElementById('offset-slider');
const lpiInput = document.getElementById('lpi-input');
const stepLpiInput = document.getElementById('step-lpi-input');
const angleReadout = document.getElementById('angle-readout');
const pitchReadout = document.getElementById('pitch-readout');
const offsetReadout = document.getElementById('offset-readout');
const calReadout = document.getElementById('cal-readout');
const modeCaption = document.getElementById('mode-caption');
const motionToggle = document.getElementById('motion-toggle');
const modeButtons = [...document.querySelectorAll('[data-mode]')];

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let mode = 'selector';
let playing = !reducedMotion.matches;
let userMotionChoice = false;
let phase = 0;
let lastTs = 0;

function updateMotionButton() {
  motionToggle.textContent = playing ? 'Pause motion' : 'Play motion';
  motionToggle.setAttribute('aria-pressed', String(playing));
}
updateMotionButton();

function sampleViewA(x, y, w, h) {
  const nx = x / w;
  const ny = y / h;
  const dx = nx - 0.5;
  const dy = ny - 0.5;
  const shaft = Math.abs(dy) < 0.08 && dx > -0.1 && dx < 0.3;
  const head = dx <= -0.02 && dx >= -0.32 && Math.abs(dy) <= (dx + 0.32) * 0.95;
  if (shaft || head) return 24;
  return ((nx + ny) * 14) % 1 < 0.45 ? 198 : 238;
}

function sampleViewB(x, y, w, h) {
  const nx = x / w;
  const ny = y / h;
  const dx = nx - 0.5;
  const dy = ny - 0.5;
  const shaft = Math.abs(dy) < 0.08 && dx > -0.3 && dx < 0.1;
  const head = dx >= 0.02 && dx <= 0.32 && Math.abs(dy) <= (0.32 - dx) * 0.95;
  const rad = Math.hypot(dx, dy);
  const ring = rad > 0.34 && rad < 0.41;
  if (shaft || head || ring) return 24;
  return ((nx - ny + 2) * 14) % 1 < 0.45 ? 176 : 238;
}

export function stripSlotForCoord(coord, pitchPx) {
  const p = Math.max(2, Math.round(pitchPx));
  const pos = ((coord % p) + p) % p;
  return pos * 2 < p ? 0 : 1;
}

function readCalibrationParams() {
  const nominalLpi = Math.max(10, Math.min(160, Number(lpiInput.value) || 50));
  const stepLpi = Math.max(0.05, Math.min(2, Number(stepLpiInput.value) || 0.2));
  return { nominalLpi, stepLpi };
}

function updateCalibrationReadout() {
  const { nominalLpi, stepLpi } = readCalibrationParams();
  const repeatMm = 25.4 / nominalLpi;
  const minLpi = Math.max(5, nominalLpi - 3 * stepLpi);
  const maxLpi = nominalLpi + 3 * stepLpi;
  calReadout.textContent =
    `Nominal repeat: ${repeatMm.toFixed(4)} mm (25.4 / ${nominalLpi.toFixed(2)} LPI) · ` +
    `Sweep: ${minLpi.toFixed(2)}–${maxLpi.toFixed(2)} LPI`;
}

export function buildCalibrationSvg(nominalLpiInput, stepLpiInput) {
  const nominalLpi = Math.max(10, Math.min(160, Number(nominalLpiInput) || 50));
  const stepLpi = Math.max(0.05, Math.min(2, Number(stepLpiInput) || 0.2));
  const W = 200;
  const H = 175;
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`,
    `<text x="12" y="10" font-family="monospace" font-size="3.6" fill="#111111">` +
      `LENTICULAR PITCH-TEST SHEET (PRINT 100% SCALE, NO FIT-TO-PAGE / NO BORDERLESS)` +
    `</text>`,
    `<text x="12" y="15" font-family="monospace" font-size="3.1" fill="#333333">` +
      `Nominal=${nominalLpi.toFixed(2)} LPI (repeat ${(25.4 / nominalLpi).toFixed(4)} mm) | ` +
      `Fine step=${stepLpi.toFixed(2)} LPI | Measure 100 mm ruler before test` +
    `</text>`,
  ];

  const bandStartX = 68;
  const bandWidthMm = 120;
  for (let idx = 0; idx < 7; idx++) {
    const offsetIdx = idx - 3;
    const bandLpi = Math.max(5, nominalLpi + offsetIdx * stepLpi);
    const repeatMm = 25.4 / bandLpi;
    const halfMm = repeatMm * 0.5;
    const y = 21 + idx * 17.5;
    const label = `${bandLpi.toFixed(2)} LPI (${repeatMm.toFixed(4)} mm)`;
    lines.push(
      `<g class="pitch-band" data-band-lpi="${bandLpi.toFixed(3)}" data-repeat-mm="${repeatMm.toFixed(5)}">`,
      `<text x="12" y="${(y + 8.5).toFixed(2)}" font-family="monospace" font-size="3.0" fill="#111111">${label}</text>`,
      `<rect x="${bandStartX}" y="${y.toFixed(2)}" width="${bandWidthMm}" height="13.5" fill="none" stroke="#cccccc" stroke-width="0.15"/>`
    );
    for (let dx = 0; dx + halfMm <= bandWidthMm + 1e-6; dx += repeatMm) {
      const barW = Math.min(halfMm, bandWidthMm - dx);
      if (barW > 0.01) {
        lines.push(
          `<rect x="${(bandStartX + dx).toFixed(4)}" y="${y.toFixed(2)}" width="${barW.toFixed(4)}" height="13.5" fill="#000000"/>`
        );
      }
    }
    lines.push(`</g>`);
  }

  // Exact 100 mm verification check ruler
  const ry = 152;
  lines.push(
    `<g id="check-ruler" data-length-mm="100">`,
    `<text x="15" y="${ry - 5}" font-family="monospace" font-size="3.2" fill="#111111">` +
      `0–100 mm CHECK RULER (verify 100.0 mm physically after 100% printing)` +
    `</text>`,
    `<line x1="15" y1="${ry}" x2="115" y2="${ry}" stroke="#000000" stroke-width="0.4"/>`
  );
  for (let mm = 0; mm <= 100; mm++) {
    const tickH = mm % 10 === 0 ? 5.5 : (mm % 5 === 0 ? 3.8 : 2.2);
    const x = 15 + mm;
    lines.push(
      `<line x1="${x}" y1="${ry}" x2="${x}" y2="${(ry + tickH).toFixed(2)}" stroke="#000000" stroke-width="${mm % 10 === 0 ? '0.35' : '0.18'}"/>`
    );
    if (mm % 10 === 0) {
      lines.push(
        `<text x="${x}" y="${(ry + 9.2).toFixed(2)}" font-family="monospace" font-size="2.7" text-anchor="middle" fill="#111111">${mm}</text>`
      );
    }
  }
  lines.push(`</g></svg>`);
  return lines.join('\n');
}

export function buildInterlacedSvg(calibratedLpiInput) {
  const lpi = Math.max(10, Math.min(160, Number(calibratedLpiInput) || 50));
  const repeatMm = 25.4 / lpi;
  const halfMm = repeatMm * 0.5;
  const W = 140;
  const H = 105;
  const gx = 10;
  const gy = 16;
  const gw = 120;
  const gh = 66;

  // Build horizontal stripe clip paths for View A ([k*P, k*P + P/2)) and View B ([k*P + P/2, (k+1)*P))
  let pathA = '';
  let pathB = '';
  for (let dx = 0; dx < gw - 1e-6; dx += repeatMm) {
    const xA = gx + dx;
    const wA = Math.min(halfMm, gw - dx);
    if (wA > 0.005) {
      pathA += `M${xA.toFixed(4)},${gy}h${wA.toFixed(4)}v${gh}h-${wA.toFixed(4)}z`;
    }
    const startB = dx + halfMm;
    if (startB < gw - 1e-6) {
      const xB = gx + startB;
      const wB = Math.min(halfMm, gw - startB);
      if (wB > 0.005) {
        pathB += `M${xB.toFixed(4)},${gy}h${wB.toFixed(4)}v${gh}h-${wB.toFixed(4)}z`;
      }
    }
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`,
    `<defs>`,
    `<clipPath id="view-a-strips"><path d="${pathA}"/></clipPath>`,
    `<clipPath id="view-b-strips"><path d="${pathB}"/></clipPath>`,
    `</defs>`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`,
    `<text x="10" y="9" font-family="monospace" font-size="3.4" fill="#111111">` +
      `TWO-VIEW INTERLACED PRINT (${lpi.toFixed(2)} LPI, repeat ${repeatMm.toFixed(4)} mm — PRINT 100%)` +
    `</text>`,
    `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#f7f7f5" stroke="#111111" stroke-width="0.35"/>`,
    `<g id="view-a" clip-path="url(#view-a-strips)">`,
    `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#eaeae6"/>`,
    `<polygon points="${gx + 22},${gy + 33} ${gx + 54},${gy + 15} ${gx + 54},${gy + 25} ${gx + 96},${gy + 25} ${gx + 96},${gy + 41} ${gx + 54},${gy + 41} ${gx + 54},${gy + 51}" fill="#111111"/>`,
    `</g>`,
    `<g id="view-b" clip-path="url(#view-b-strips)">`,
    `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#dcdcd6"/>`,
    `<circle cx="${gx + 60}" cy="${gy + 33}" r="26" fill="none" stroke="#111111" stroke-width="5"/>`,
    `<polygon points="${gx + 98},${gy + 33} ${gx + 66},${gy + 15} ${gx + 66},${gy + 25} ${gx + 26},${gy + 25} ${gx + 26},${gy + 41} ${gx + 66},${gy + 41} ${gx + 66},${gy + 51}" fill="#111111"/>`,
    `</g>`,
    `<g id="interlaced-check-ruler" data-length-mm="100">`,
    `<text x="10" y="91" font-family="monospace" font-size="3.0" fill="#111111">100 mm scale check bar (align lenticules parallel to vertical strips)</text>`,
    `<line x1="10" y1="95" x2="110" y2="95" stroke="#000000" stroke-width="0.45"/>`,
    `<line x1="10" y1="92" x2="10" y2="98" stroke="#000000" stroke-width="0.35"/>`,
    `<line x1="110" y1="92" x2="110" y2="98" stroke="#000000" stroke-width="0.35"/>`,
    `</g>`,
    `</svg>`,
  ].join('\n');
}

function downloadSvg(filename, svgText) {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = filename;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render() {
  const w = canvas.width;
  const h = canvas.height;
  const mixPct = Number(angleSlider.value);
  const pitch = Math.max(2, Math.round(Number(pitchSlider.value)));
  const offset = Number(offsetSlider.value);

  angleReadout.textContent = `${mixPct}%`;
  pitchReadout.textContent = `${pitch} px`;
  offsetReadout.textContent = `${offset} px`;
  updateCalibrationReadout();

  const img = ctx.createImageData(w, h);
  const d = img.data;
  const mix = Math.max(0, Math.min(1, mixPct / 100));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = sampleViewA(x, y, w, h);
      const b = sampleViewB(x, y, w, h);
      let val = 238;

      if (mode === 'selector') {
        const eff = Math.max(0, Math.min(1, mix + offset * 0.04));
        if (eff < 0.42) val = a;
        else if (eff > 0.58) val = b;
        else {
          const t = (eff - 0.42) / 0.16;
          val = Math.round(a * (1 - t) + b * t);
        }
      } else if (mode === 'interlaced') {
        val = stripSlotForCoord(x + offset, pitch) === 0 ? a : b;
      } else {
        const shift = Math.round((mixPct * pitch) / 100) + offset;
        const cellX = ((x + shift) % pitch + pitch) % pitch;
        const slitW = Math.max(1, Math.floor(pitch / 3));
        if (cellX < slitW) {
          val = stripSlotForCoord(x, pitch) === 0 ? a : b;
        } else {
          val = 28;
        }
      }

      const idx = (y * w + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = Math.max(0, val - 3);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  if (mode === 'selector') {
    modeCaption.textContent =
      `Illustrative normalized view selector (${mixPct}% mix, not degrees): sweeps View A and View B on screen.`;
  } else if (mode === 'interlaced') {
    modeCaption.textContent =
      `Screen strip preview (exact repeat ${pitch} px, offset ${offset} px): export millimeter SVGs below for physical printing.`;
  } else {
    modeCaption.textContent =
      `Opaque slit barrier comparison (repeat ${pitch} px): dark mask bars block neighboring strips rather than refracting light.`;
  }
}

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    render();
  });
});

[angleSlider, pitchSlider, offsetSlider].forEach((el) => {
  el.addEventListener('input', () => {
    userMotionChoice = true;
    playing = false;
    updateMotionButton();
    render();
  });
});

[lpiInput, stepLpiInput].forEach((el) => {
  el.addEventListener('input', updateCalibrationReadout);
});

motionToggle.addEventListener('click', () => {
  userMotionChoice = true;
  playing = !playing;
  updateMotionButton();
});

reducedMotion.addEventListener?.('change', () => {
  if (!userMotionChoice) {
    playing = !reducedMotion.matches;
    updateMotionButton();
  }
});

let lastExportedSvg = null;
document.getElementById('print-sheet-btn').addEventListener('click', () => {
  const { nominalLpi, stepLpi } = readCalibrationParams();
  lastExportedSvg = buildCalibrationSvg(nominalLpi, stepLpi);
  downloadSvg('lenticular-pitch-calibration-mm.svg', lastExportedSvg);
});

document.getElementById('export-interlaced-svg-btn').addEventListener('click', () => {
  const { nominalLpi } = readCalibrationParams();
  lastExportedSvg = buildInterlacedSvg(nominalLpi);
  downloadSvg('lenticular-two-view-interlaced-mm.svg', lastExportedSvg);
});

window.__LENTICULAR_STUDY__ = {
  buildCalibrationSvg,
  buildInterlacedSvg,
  stripSlotForCoord,
  getLastExportedSvg: () => lastExportedSvg,
};

function tick(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (playing && !document.hidden) {
    phase += dt * 1.4;
    angleSlider.value = String(Math.round(50 + 48 * Math.sin(phase)));
    render();
  }
  requestAnimationFrame(tick);
}

render();
requestAnimationFrame(tick);
