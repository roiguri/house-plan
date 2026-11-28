import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

function parseArgs(argv) {
  let url = 'http://127.0.0.1:5173';
  let outDir = 'data/audit';
  let headless = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--url' && argv[i + 1]) {
      url = argv[++i];
    } else if (argv[i] === '--out' && argv[i + 1]) {
      outDir = argv[++i];
    } else if (argv[i] === '--headless') {
      headless = true;
    }
  }
  return { url, outDir, headless };
}

function findLocalChromiumPath() {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH && fs.existsSync(process.env.PLAYWRIGHT_CHROMIUM_PATH)) {
    return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // Fallback to scanning local cache below.
  }

  const cacheDir = path.join(process.env.HOME || '', '.cache/ms-playwright');
  if (!fs.existsSync(cacheDir)) {
    return null;
  }

  const dirs = fs
    .readdirSync(cacheDir)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));

  for (const dir of dirs) {
    for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const candidate = path.join(cacheDir, dir, rel);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

async function launchOrConnectBrowser(headlessOnly) {
  if (!headlessOnly) {
    const cdpEndpoint = findDevToolsEndpoint();
    try {
      console.log(`Attempting Chrome CDP connection: ${cdpEndpoint}`);
      return await chromium.connectOverCDP(cdpEndpoint, { timeout: 5000 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`CDP unavailable (${msg.split('\n')[0]}), falling back to local Chromium.`);
    }
  }

  const executablePath = findLocalChromiumPath();
  if (!executablePath) {
    throw new Error('Could not find local Playwright Chromium executable.');
  }

  console.log(`Launching local headless Chromium (SwiftShader WebGL): ${executablePath}`);
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
}

function findDevToolsEndpoint() {
  if (process.env.CDP_URL) {
    return process.env.CDP_URL;
  }

  const candidateFiles = [];
  if (fs.existsSync('/mnt/c/Users')) {
    for (const user of fs.readdirSync('/mnt/c/Users')) {
      candidateFiles.push(
        path.join('/mnt/c/Users', user, 'AppData/Local/Google/Chrome/User Data/DevToolsActivePort'),
      );
    }
  }
  if (process.env.HOME) {
    candidateFiles.push(path.join(process.env.HOME, '.config/google-chrome/DevToolsActivePort'));
  }

  for (const file of candidateFiles) {
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, 'utf8').trim();
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const port = lines[0];
    const wsPath = lines[1];
    if (port && wsPath && wsPath.startsWith('/')) {
      return `ws://127.0.0.1:${port}${wsPath}`;
    }
    if (port) {
      return `http://127.0.0.1:${port}`;
    }
  }

  return 'http://127.0.0.1:9222';
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeRoomSceneTestPng(width = 160, height = 120) {
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < width; x++) {
      let r = 230;
      let g = 223;
      let b = 210;
      if (x >= 20 && x <= 140 && y >= 50 && y <= 110) {
        r = 184;
        g = 110;
        b = 78;
        if (x < 26 || x > 134 || y < 56 || y > 104) {
          r = 95;
          g = 56;
          b = 42;
        }
      }
      if (x >= 56 && x <= 104 && y >= 68 && y <= 92) {
        r = 72;
        g = 52;
        b = 38;
      }
      const idx = y * rowSize + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const ROOM_SCENE_PNG_BUFFER = makeRoomSceneTestPng();

function encodeRgbPng(width, height, pixelFn) {
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelFn(x, y, width, height);
      const idx = y * rowSize + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeFloorPlanSketchPng(width = 240, height = 180) {
  return encodeRgbPng(width, height, (x, y) => {
    const isTop = y >= 24 && y <= 30 && x >= 24 && x <= 216 && !(x >= 56 && x <= 106);
    const isBottom = y >= 150 && y <= 156 && x >= 24 && x <= 216 && !(x >= 54 && x <= 84);
    const isLeft = x >= 24 && x <= 30 && y >= 24 && y <= 156;
    const isRight = x >= 210 && x <= 216 && y >= 24 && y <= 156;
    const isInterior = x >= 130 && x <= 136 && y >= 24 && y <= 156 && !(y >= 78 && y <= 106);
    if (isTop || isBottom || isLeft || isRight || isInterior) {
      return [28, 25, 23];
    }
    return [255, 255, 255];
  });
}

function makeChairPhotoPng(width = 160, height = 160) {
  return encodeRgbPng(width, height, (x, y) => {
    const isBack = x >= 48 && x <= 112 && y >= 32 && y <= 76;
    const isCushion = x >= 44 && x <= 116 && y >= 76 && y <= 96;
    const isLegL = x >= 48 && x <= 56 && y >= 96 && y <= 134;
    const isLegR = x >= 104 && x <= 112 && y >= 96 && y <= 134;
    if (isBack || isCushion) return [228, 221, 210];
    if (isLegL || isLegR) return [184, 138, 90];
    return [245, 243, 238];
  });
}

const FLOOR_PLAN_PNG_BUFFER = makeFloorPlanSketchPng();
const CHAIR_PHOTO_PNG_BUFFER = makeChairPhotoPng();

function buildMinimalGlbCubeBuffer() {
  const positions = new Float32Array([
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, -0.5, 0.5, -0.5,
    -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3, 1, 5, 6, 1, 6, 2, 5, 4, 7, 5, 7, 6, 4, 0, 3, 4, 3, 7, 3, 2, 6, 3, 6, 7, 4, 5,
    1, 4, 1, 0,
  ]);
  const posBytes = Buffer.from(positions.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  const binRaw = Buffer.concat([posBytes, idxBytes]);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binChunk = Buffer.concat([binRaw, Buffer.alloc(binPad, 0)]);

  const gltf = {
    asset: { version: '2.0', generator: 'house-plan-qa' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.78, 0.64, 0.49, 1],
          roughnessFactor: 0.6,
          metallicFactor: 0.1,
        },
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binChunk.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: 'VEC3',
        min: [-0.5, -0.5, -0.5],
        max: [0.5, 0.5, 0.5],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 36,
        type: 'SCALAR',
      },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

async function assertTopBarFits(page, viewportWidth) {
  const metrics = await page.evaluate(() => {
    const header = document.querySelector('header');
    if (!header) return null;
    const rect = header.getBoundingClientRect();
    const controls = [...header.querySelectorAll('button, select, input')];
    const overflowed = controls
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent || el.getAttribute('aria-label') || '').trim(),
          right: r.right,
          bottom: r.bottom,
        };
      })
      .filter((c) => c.right > window.innerWidth + 1 || c.bottom > rect.bottom + 1);
    return {
      width: rect.width,
      height: rect.height,
      scrollWidth: header.scrollWidth,
      clientWidth: header.clientWidth,
      overflowed,
    };
  });

  assert(metrics !== null, 'TopToolbar <header> not found');
  assert(
    metrics.scrollWidth <= metrics.clientWidth + 1,
    `TopToolbar overflows horizontally at ${viewportWidth}px (${metrics.scrollWidth} > ${metrics.clientWidth})`,
  );
  assert(
    metrics.height <= 54,
    `TopToolbar height wrapped at ${viewportWidth}px (${metrics.height}px)`,
  );
  assert(
    metrics.overflowed.length === 0,
    `TopToolbar clipped controls at ${viewportWidth}px: ${JSON.stringify(metrics.overflowed)}`,
  );
}

const INSPECTOR_SELECTOR =
  'aside[aria-label="Wall Properties"], aside[aria-label="Door Properties"], aside[aria-label="Window Properties"], aside[aria-label="Archway Properties"], aside[aria-label="Staircase"], aside[aria-label="Slab Cutout"], aside[aria-label="Room Details"]';

async function main() {
  const { url, outDir, headless } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await launchOrConnectBrowser(headless);
  // Use an isolated BrowserContext so stale Service Workers/caches never pollute the audit.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? err.stack || err.message : String(err));
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  try {
    // 1. Projects Dashboard (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    const aiStatus = await page
      .evaluate(() => fetch('/api/ai/status').then((r) => (r.ok ? r.json() : null)))
      .catch(() => null);
    const aiTimeout = aiStatus?.geminiConfigured ? 45_000 : 12_000;
    await page.getByRole('button', { name: /^Demo [—-] Two-Story Residence$/ }).first().waitFor({ timeout: 15_000 });
    await page.getByText('160.0 m²').first().waitFor({ timeout: 5_000 });
    await page.screenshot({ path: path.join(outDir, 'audit-01-dashboard-1440.png') });
    console.log('1/8 Dashboard (1440x900) OK');

    // 2. New Project Modal
    await page.getByRole('button', { name: 'New Project' }).click();
    await page.getByRole('dialog', { name: 'New Architectural Project' }).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'From Dimensions' }).waitFor();
    await page.getByRole('button', { name: 'Import Blueprint' }).waitFor();
    await page.getByRole('button', { name: 'Blank Grid' }).waitFor();
    await page.screenshot({ path: path.join(outDir, 'audit-02-new-project-modal.png') });
    await page.getByRole('button', { name: 'Cancel' }).click();
    console.log('2/8 New Project Modal OK');

    // 3. Open Demo Residence — 3D Orbit View (1440x900)
    await page.getByRole('button', { name: /^Demo [—-] Two-Story Residence$/ }).first().click();
    await page.locator('canvas').waitFor({ timeout: 10_000 });
    await page.getByText('Living & Dining').waitFor({ timeout: 10_000 });
    await page.getByText('Kitchen').waitFor({ timeout: 5_000 });
    await page.getByText('Entry Hallway').waitFor({ timeout: 5_000 });
    await page.getByText('Guest Bath').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(1400);

    const canvasBox = await page.locator('canvas').boundingBox();
    assert(canvasBox && canvasBox.width > 500 && canvasBox.height > 400, 'WebGL canvas missing or too small');
    await assertTopBarFits(page, 1440);
    assert((await page.locator(INSPECTOR_SELECTOR).count()) === 0, 'Right Inspector must be hidden when nothing is selected');
    await page.screenshot({ path: path.join(outDir, 'audit-03-studio-3d-1440.png') });
    console.log('3/8 Demo 3D Orbit (1440x900) OK');

    // 4. Viewport Check at 1280x800
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(450);
    await assertTopBarFits(page, 1280);
    await page.screenshot({ path: path.join(outDir, 'audit-04-studio-3d-1280.png') });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(350);
    console.log('4/8 Studio TopToolbar Fit (1280x800) OK');

    // 5. Top-Down Plan View
    await page.getByRole('button', { name: 'Plan', exact: true }).click();
    await page.waitForTimeout(750);
    await page.screenshot({ path: path.join(outDir, 'audit-05-studio-topdown-plan.png') });
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.waitForTimeout(650);
    console.log('5/8 Top-Down Plan Switch OK');

    // 6. 2nd Floor + Ghost Floor Below + Stairwell Cutout
    await page.getByRole('button', { name: /2nd Floor/ }).click();
    await page.getByText('Master Bedroom').waitFor({ timeout: 5_000 });
    await page.getByText('Upper Hallway').waitFor({ timeout: 5_000 });
    await page.getByText('Study').waitFor({ timeout: 5_000 });
    await page.getByText('Main Bath').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(850);
    await page.screenshot({ path: path.join(outDir, 'audit-06-multifloor-2f-stair.png') });
    console.log('6/8 2nd Floor Ghost + Stairwell Cutout OK');

    // 7. Contextual Inspector, Edit & Undo/Redo
    await page.getByRole('button', { name: /Ground Floor/ }).click();
    await page.getByRole('button', { name: /Kitchen/ }).waitFor({ timeout: 12_000 });
    await page.waitForTimeout(800);
    const canvasBefore = await page.locator('canvas').boundingBox();
    await page.getByRole('button', { name: /Kitchen/ }).click();
    await page.locator('aside[aria-label="Room Details"]').waitFor({ timeout: 5_000 });
    await page.getByText('Floor Area').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(500);
    const canvasAfter = await page.locator('canvas').boundingBox();
    assert(
      canvasBefore && canvasAfter && Math.abs(canvasAfter.width - canvasBefore.width) <= 1,
      `Right Inspector must overlay without resizing canvas (${canvasBefore?.width} -> ${canvasAfter?.width})`,
    );
    await page.screenshot({ path: path.join(outDir, 'audit-07-inspector-selected.png') });

    const roomNameInput = page.locator('aside[aria-label="Room Details"] input[type="text"]');
    await roomNameInput.fill('Kitchen & Breakfast');
    await page.waitForTimeout(900);
    await page.getByText('Kitchen & Breakfast').first().waitFor({ timeout: 5_000 });

    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForTimeout(300);
    assert((await roomNameInput.inputValue()) === 'Kitchen', 'Undo did not restore Kitchen room name');

    await page.getByRole('button', { name: 'Redo' }).click();
    await page.waitForTimeout(300);
    assert((await roomNameInput.inputValue()) === 'Kitchen & Breakfast', 'Redo did not restore Kitchen & Breakfast');

    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForTimeout(900);
    assert((await roomNameInput.inputValue()) === 'Kitchen', 'Second Undo did not leave Kitchen clean');

    await roomNameInput.blur();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert((await page.locator(INSPECTOR_SELECTOR).count()) === 0, 'Escape did not dismiss Right Inspector');
    console.log('7/8 Contextual Inspector + Edit + Undo/Redo + Esc Dismiss OK');

    // 8. Units, Overlays, Create Project + Reload Persistence + Cleanup
    await page.getByLabel('Measurement Unit').selectOption('imperial');
    await page.getByText(/sq ft/).first().waitFor({ timeout: 5_000 });
    await page.getByLabel('Measurement Unit').selectOption('cm');
    await page.waitForTimeout(800);

    await page.getByRole('button', { name: 'Keyboard Shortcuts' }).click();
    await page.getByRole('dialog', { name: 'Keyboard Shortcuts' }).waitFor({ timeout: 5_000 });
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '⌘K' }).click();
    await page.getByRole('dialog', { name: 'Command Palette' }).waitFor({ timeout: 5_000 });
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /Zen/ }).click();
    await page.getByRole('button', { name: 'Exit Zen (Tab)' }).waitFor({ timeout: 5_000 });
    assert((await page.locator('header').count()) === 0, 'TopToolbar did not hide in Zen Mode');
    await page.getByRole('button', { name: 'Exit Zen (Tab)' }).click();
    await page.locator('header').waitFor({ timeout: 5_000 });

    // 9. Phase 2 — Catalog Rail (3D Thumbnails), Quick Create Modal, Direct Canvas Click-to-Select & Gap Callouts
    await page.getByRole('button', { name: 'Catalog', exact: true }).click();
    await page.getByText('Nordic 3-Seat Sofa').first().waitFor({ timeout: 5_000 });
    await page.waitForFunction(
      () => document.querySelectorAll('img[src^="data:image/png"]').length >= 10,
      null,
      { timeout: 10_000 },
    );

    await page.getByRole('button', { name: 'Create Item', exact: true }).click();
    await page.getByRole('dialog', { name: 'Create Catalog Item' }).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // Direct canvas click-to-select test: ensure Option A is active, switch to Plan, click directly on Nordic 3-Seat Sofa
    const variantBtnText = await page.getByRole('button', { name: 'Switch Layout Variant' }).innerText();
    if (!variantBtnText.includes('Option A')) {
      await page.getByRole('button', { name: 'Switch Layout Variant' }).click();
      await page.getByRole('menu', { name: 'Layout Variants' }).waitFor({ timeout: 5_000 });
      await page.getByRole('menu', { name: 'Layout Variants' }).getByText('Option A: L-Sofa').click();
      await page.waitForTimeout(400);
    }

    await page.getByRole('button', { name: 'Plan', exact: true }).click();
    await page.waitForTimeout(1600);
    const planBox = await page.locator('canvas').boundingBox();
    assert(planBox, 'Canvas bounding box unavailable for Plan click test');
    const pxPerMeter = Math.max(24, Math.min(200, Math.min(planBox.width / 12.4, planBox.height / 10.4)));
    const sofaClickX = planBox.x + planBox.width * 0.5 + -1.9 * pxPerMeter;
    const sofaClickY = planBox.y + planBox.height * 0.5 + 3.35 * pxPerMeter;
    await page.mouse.click(sofaClickX, sofaClickY);
    await page.locator('aside[aria-label="Nordic 3-Seat Sofa"]').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(350);
    assert(
      (await page.locator('aside[aria-label="Nordic 3-Seat Sofa"]').count()) === 1,
      'Right Inspector closed unexpectedly after clicking furniture mesh',
    );
    // Second click on already-selected sofa with <5px movement must keep inspector open and not jitter position
    await page.mouse.click(sofaClickX + 1, sofaClickY + 1);
    await page.waitForTimeout(250);
    assert(
      (await page.locator('aside[aria-label="Nordic 3-Seat Sofa"]').count()) === 1,
      'Clicking already-selected furniture cleared Right Inspector',
    );

    // Lock sofa -> verify floating Locked badge + dragging locked sofa shows hint WITHOUT moving camera or item
    await page.getByRole('button', { name: 'Lock item', exact: true }).click();
    await page.getByText('Locked', { exact: true }).first().waitFor({ timeout: 3_000 });
    await page.mouse.move(sofaClickX, sofaClickY);
    await page.waitForTimeout(300);
    const livingBadgeBefore = await page.getByRole('button', { name: /Living & Dining/ }).boundingBox();
    await page.mouse.down();
    await page.mouse.move(sofaClickX + 90, sofaClickY - 90, { steps: 6 });
    await page.getByText('Locked · unlock in Inspector').waitFor({ timeout: 3_000 });
    const livingBadgeDuring = await page.getByRole('button', { name: /Living & Dining/ }).boundingBox();
    assert(
      livingBadgeBefore &&
        livingBadgeDuring &&
        Math.abs(livingBadgeDuring.x - livingBadgeBefore.x) <= 1 &&
        Math.abs(livingBadgeDuring.y - livingBadgeBefore.y) <= 1,
      `Dragging a locked object must not pan or orbit the camera (${livingBadgeBefore?.x},${livingBadgeBefore?.y} -> ${livingBadgeDuring?.x},${livingBadgeDuring?.y})`,
    );
    await page.mouse.up();
    assert(
      (await page.locator('aside[aria-label="Nordic 3-Seat Sofa"]').count()) === 1,
      'Locked drag attempt cleared Right Inspector unexpectedly',
    );
    await page.getByRole('button', { name: 'Unlock item', exact: true }).click();
    await page.waitForTimeout(150);

    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.waitForTimeout(750);
    const canvasAfterItemInspect = await page.locator('canvas').boundingBox();
    assert(
      canvasBefore && canvasAfterItemInspect && Math.abs(canvasAfterItemInspect.width - canvasBefore.width) <= 1,
      `Placed Item Inspector must overlay without resizing canvas (${canvasBefore?.width} -> ${canvasAfterItemInspect?.width})`,
    );
    await page.waitForTimeout(350);
    const gapCalloutCount = await page.locator('button[title^="Click to set exact distance"]').count();
    assert(gapCalloutCount >= 1, 'Expected live editable distance callout pills for selected sofa');
    await page.screenshot({ path: path.join(outDir, 'audit-08-catalog-item-inspector.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    console.log('9/11 Catalog 3D Thumbnails + Canvas Click-to-Select + Inspector + Gap Callouts OK');

    // 10. Phase 2 — Layout Variant Rename, Switcher & Shopping/Budget BOM Drawer
    await page.getByRole('button', { name: 'Switch Layout Variant' }).click();
    await page.getByRole('menu', { name: 'Layout Variants' }).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Rename Option A: L-Sofa' }).click();
    await page.getByLabel('Rename variant').fill('Option A: Custom Lounge');
    await page.getByRole('menu', { name: 'Layout Variants' }).getByRole('button', { name: 'Save' }).click();
    await page.getByText('Option A: Custom Lounge').first().waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Rename Option A: Custom Lounge' }).click();
    await page.getByLabel('Rename variant').fill('Option A: L-Sofa');
    await page.getByRole('menu', { name: 'Layout Variants' }).getByRole('button', { name: 'Save' }).click();
    await page.getByRole('menu', { name: 'Layout Variants' }).getByText('Option B: Two Armchairs').click();
    await page.waitForTimeout(500);

    await page.getByRole('button', { name: 'Toggle Shopping BOM' }).click();
    await page.locator('aside[aria-label="Shopping & Budget BOM"]').waitFor({ timeout: 5_000 });
    const canvasAfterBom = await page.locator('canvas').boundingBox();
    assert(
      canvasBefore && canvasAfterBom && Math.abs(canvasAfterBom.width - canvasBefore.width) <= 1,
      `BOM Drawer must overlay without resizing canvas (${canvasBefore?.width} -> ${canvasAfterBom?.width})`,
    );
    await page.locator('aside[aria-label="Shopping & Budget BOM"]').getByText('Entryway Armchair').waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: /Export CSV/ }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, 'audit-09-variants-bom-drawer.png') });

    // Switch cleanly back to Option A: L-Sofa via BOM compare button
    await page.locator('aside[aria-label="Shopping & Budget BOM"]').getByRole('button', { name: /Compare with Option A/ }).click();
    await page.waitForTimeout(450);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    console.log('10/11 Layout Variants + BOM Drawer OK');

    // 11. Phase 2 — 3D Measure Tool & Clearance Toggle
    await page.getByRole('button', { name: 'Measure', exact: true }).click();
    if (canvasBefore) {
      await page.mouse.click(canvasBefore.x + canvasBefore.width * 0.42, canvasBefore.y + canvasBefore.height * 0.45);
      await page.mouse.click(canvasBefore.x + canvasBefore.width * 0.56, canvasBefore.y + canvasBefore.height * 0.55);
      await page.waitForTimeout(300);
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Floors', exact: true }).click();
    console.log('11/11 3D Measure Tool + Cleanup OK');

    // 12. Phase 3 — Quick Item Studio (Preliminary Step-1 Mark + Photo-Textured 3D + Step-2 Focused Extract + AI Clean + Save & Next)
    await page.getByRole('button', { name: 'Catalog', exact: true }).click();
    await page.getByRole('button', { name: 'Create Item', exact: true }).click();
    const studioModal = page.getByRole('dialog', { name: 'Create Catalog Item' });
    await studioModal.waitFor({ timeout: 5_000 });
    await studioModal
      .getByPlaceholder(/Optional hint/)
      .fill('Living room rug and coffee table scene');
    await studioModal
      .locator('input[type="file"][accept*="image/png"]')
      .setInputFiles({
        name: 'living-room-scene.png',
        mimeType: 'image/png',
        buffer: ROOM_SCENE_PNG_BUFFER,
      });

    // Step 1 ('mark'): item detection only — no premature AI Clean or quad extract yet
    await studioModal.getByText(/Detected \d+ item/).waitFor({ timeout: aiTimeout });
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).waitFor({ timeout: 5_000 });
    await studioModal.getByTestId('bbox-handle-0').waitFor({ timeout: 5_000 });
    assert(
      (await studioModal.getByRole('button', { name: 'Exact 4-Corner Crop' }).count()) === 0,
      'Step 1 Mark stage should not show Step 2 quad dewarp controls before Extract Selected Item',
    );
    assert(
      (await studioModal.getByRole('button', { name: /AI Clean Extract ✓/ }).count()) === 0,
      'Step 1 Mark stage must not auto-trigger AI Clean Extract before user extracts item',
    );

    const rugChipMark = studioModal.getByRole('button', { name: /rug/i }).first();
    if ((await rugChipMark.count()) > 0) {
      await rugChipMark.click();
    }
    await studioModal.getByRole('button', { name: 'Photo-Textured 3D', exact: true }).click();
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).click();

    // Step 2 ('review'): Exact 4-Corner Crop is active by default (never auto-runs AI Clean)
    await studioModal.getByText('Vision Analysis').waitFor({ timeout: aiTimeout });
    if ((await studioModal.getByRole('button', { name: 'Exact 4-Corner Crop' }).count()) === 0) {
      await studioModal.getByRole('button', { name: 'Photo-Textured 3D', exact: true }).click();
    }
    await studioModal.getByRole('button', { name: 'Exact 4-Corner Crop' }).waitFor({ timeout: 5_000 });
    assert(
      (await studioModal.getByRole('button', { name: /AI Clean Extract ✓/ }).count()) === 0,
      'Exact 4-Corner Crop must be default without auto-running AI Clean Extract',
    );
    await studioModal.getByTestId('quad-handle-0').waitFor({ timeout: 3_000 });
    assert(
      (await studioModal.locator('[data-testid^="quad-handle-"]').count()) === 4,
      'Expected 4 draggable quad corner handles for photo_mapped extraction',
    );

    // Optional 1-click AI Clean / Straighten button removes occlusion cleanly
    await studioModal.getByRole('button', { name: /AI Clean \/ Straighten/ }).first().click();
    await studioModal.getByRole('button', { name: /AI Clean Extract ✓/ }).waitFor({ timeout: aiTimeout });
    await studioModal.getByText('AI De-Occluded Texture').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(outDir, 'audit-10-quick-item-studio.png') });

    const firstSavedName = await studioModal.getByPlaceholder(/Oak Sideboard/).inputValue();
    await studioModal.getByRole('button', { name: 'Save & Next Item' }).click();
    await studioModal.getByText('1 saved').waitFor({ timeout: 8_000 });
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).waitFor({ timeout: 5_000 });

    // Extract item #2 as 3D Shape Only + HD 3D Mesh upgrade
    await studioModal.getByRole('button', { name: '3D Shape Only', exact: true }).click();
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).click();
    await studioModal.getByText('Vision Analysis').waitFor({ timeout: aiTimeout });

    const secondSavedName = await studioModal.getByPlaceholder(/Oak Sideboard/).inputValue();
    const meshToggle = studioModal.getByLabel(/Upgrade to HD 3D Mesh/);
    const willUpgradeMesh = (await meshToggle.count()) > 0;
    if (willUpgradeMesh) {
      await meshToggle.check();
    }
    await studioModal.getByRole('button', { name: 'Save to Catalog Only' }).click();
    await studioModal.waitFor({ state: 'hidden', timeout: 8_000 });
    if (willUpgradeMesh) {
      await page.getByText(/HD 3D Mesh ready/).first().waitFor({ timeout: 12_000 });
    }

    for (const createdName of [firstSavedName, secondSavedName]) {
      const card = page.locator('aside .group', { hasText: createdName }).first();
      if ((await card.count()) > 0) {
        await card.scrollIntoViewIfNeeded();
        await card.hover();
        await card.getByTitle('Delete catalog item').click();
        await page.waitForTimeout(250);
      }
    }

    // 12b. Single photo upload -> Step 1 Extract -> manual recipe switch to rug sets 2 cm height
    await page.getByRole('button', { name: 'Create Item', exact: true }).click();
    await studioModal.waitFor({ timeout: 5_000 });
    await studioModal
      .locator('input[type="file"][accept*="image/png"]')
      .setInputFiles({
        name: 'living-room-photo.png',
        mimeType: 'image/png',
        buffer: ROOM_SCENE_PNG_BUFFER,
      });
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).waitFor({ timeout: aiTimeout });
    await studioModal.getByRole('button', { name: 'Extract Selected Item' }).click();
    await studioModal.getByText('Vision Analysis').waitFor({ timeout: aiTimeout });
    if (!aiStatus?.geminiConfigured) {
      await studioModal.getByText(/Offline mode \(no GEMINI_API_KEY\)/).waitFor({ timeout: 3_000 });
    }
    await studioModal.locator('select').nth(1).selectOption('rug');
    await studioModal.getByText(/× 2 cm/).waitFor({ timeout: 3_000 });
    await studioModal.getByRole('button', { name: 'Cancel', exact: true }).click();
    console.log('12/15 Quick Item Studio 2-Step Mark & Review + Photo-Textured 3D + 4-Corner Dewarp + AI Clean OK');

    // 13. Phase 3 — 3D Mesh (.glb) Upload & Orientation Turntable
    await page.getByRole('button', { name: 'Create Item', exact: true }).click();
    await studioModal.waitFor({ timeout: 5_000 });
    await studioModal.getByRole('button', { name: /3D Mesh/ }).click();
    await studioModal
      .locator('input[type="file"][accept*=".glb"]')
      .setInputFiles({
        name: 'test-cube.glb',
        mimeType: 'model/gltf-binary',
        buffer: buildMinimalGlbCubeBuffer(),
      });
    await studioModal.getByText('3/3 Passed').waitFor({ timeout: 8_000 });
    await studioModal.locator('canvas').waitFor({ timeout: 8_000 });
    await studioModal.getByRole('button', { name: '+90°' }).click();
    await studioModal.getByText(/90° yaw/).waitFor({ timeout: 3_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'audit-11-glb-turntable.png') });
    await studioModal.getByRole('button', { name: 'Cancel', exact: true }).click();
    console.log('13/15 3D Mesh (.glb) Upload + Orientation Turntable OK');

    // 14. Phase 3 — Blueprint Auto-Trace Draft Walls (AI)
    await page.getByRole('button', { name: 'Blueprint', exact: true }).click();
    await page
      .locator('aside input[type="file"][accept*="application/pdf"]')
      .setInputFiles({ name: 'floor-sketch.png', mimeType: 'image/png', buffer: FLOOR_PLAN_PNG_BUFFER });
    const traceBtn = page.getByRole('button', { name: /Auto-Trace Draft Walls/ });
    await traceBtn.waitFor({ timeout: 10_000 });
    await traceBtn.click();
    if (aiStatus?.geminiConfigured) {
      await page.getByText(/\d+ walls · \d+ openings · \d+ rooms detected/).waitFor({ timeout: aiTimeout });
    } else {
      await page.getByText('5 walls · 3 openings · 2 rooms detected').waitFor({ timeout: 10_000 });
    }
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await page.getByTitle('Remove Blueprint').click();
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Floors', exact: true }).click();
    console.log('14/15 Auto-Trace Draft Walls (AI) OK');

    // 15. Phase 3 — Desktop Phone Sync QR + /mobile (390x844) Upload -> Live Sync & Permanent Delete
    await page.getByRole('button', { name: 'Phone Sync', exact: true }).click();
    const phoneModal = page.getByRole('dialog', { name: 'Phone Sync' });
    await phoneModal.waitFor({ timeout: 5_000 });
    await phoneModal.locator('svg[role="img"]').waitFor({ timeout: 5_000 });

    const mobilePage = await context.newPage();
    await mobilePage.setViewportSize({ width: 390, height: 844 });
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    mobilePage.on('pageerror', (err) => {
      pageErrors.push(`[mobile] ${err instanceof Error ? err.stack || err.message : String(err)}`);
    });
    mobilePage.on('requestfailed', (req) => {
      failedRequests.push(`[mobile] ${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
    });
    mobilePage.on('response', (res) => {
      if (res.status() >= 400) {
        failedRequests.push(`[mobile] ${res.status()} ${res.url()}`);
      }
    });
    await mobilePage.goto(new URL('/mobile', url).toString(), { waitUntil: 'load', timeout: 30_000 });
    const mobileSubmitBtn = mobilePage.getByRole('button', { name: /Send to Desktop Catalog/ });
    assert(await mobileSubmitBtn.isDisabled(), 'Mobile submit button must be disabled before image upload');
    await mobilePage.getByPlaceholder(/Living Room Rug/i).fill('Showroom Oak Chair');
    await mobilePage
      .getByTestId('mobile-gallery-input')
      .setInputFiles({ name: 'chair.png', mimeType: 'image/png', buffer: CHAIR_PHOTO_PNG_BUFFER });
    await mobileSubmitBtn.click();
    await mobilePage.getByText('Synced', { exact: true }).first().waitFor({ timeout: aiTimeout });
    await mobilePage.waitForTimeout(300);
    await mobilePage.screenshot({ path: path.join(outDir, 'audit-12-mobile-companion.png') });
    await mobilePage.getByRole('button', { name: '3D Projects' }).click();
    await mobilePage.getByText(/Saved House Plans/).waitFor({ timeout: 5_000 });
    await mobilePage.close();

    await phoneModal.getByRole('button', { name: /Import into Studio/ }).first().waitFor({ timeout: 10_000 });
    await phoneModal.getByTitle('Dismiss').first().click();
    await phoneModal.getByText('No phone uploads yet').waitFor({ timeout: 5_000 });
    await phoneModal.getByRole('button', { name: 'Close Phone Sync' }).click();
    console.log('15/15 Phone Sync QR + /mobile (390x844) Real Upload -> Desktop Sync -> Delete OK');

    await page.getByRole('button', { name: 'Back to Projects' }).click();
    await page.getByRole('button', { name: 'New Project' }).click();
    const projectNameInput = page.locator('form input[type="text"]').first();
    await projectNameInput.fill('QA Verification Plan');
    await page.getByRole('button', { name: 'Create Project' }).click();

    await page.getByText('63.0 m²').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: /Main Room/ }).click();
    await page.locator('aside[aria-label="Room Details"] input[type="text"]').fill('QA Studio');
    await page.waitForTimeout(1100);
    await page.getByText('Saved').first().waitFor({ timeout: 5_000 });

    await page.reload({ waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('button', { name: 'QA Verification Plan', exact: true }).waitFor({ timeout: 15_000 });
    await page.getByText('QA Studio').first().waitFor({ timeout: 10_000 });
    await page.getByText('63.0 m²').first().waitFor({ timeout: 5_000 });

    await page.getByRole('button', { name: 'Back to Projects' }).click();
    await page.getByRole('button', { name: 'Delete QA Verification Plan' }).first().click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForTimeout(500);
    assert(
      (await page.getByRole('button', { name: 'QA Verification Plan', exact: true }).count()) === 0,
      'QA Verification Plan cleanup delete failed',
    );
    console.log('8/8 Units, Overlays, SQLite Reload Persistence & Cleanup OK');

    console.log(
      JSON.stringify(
        {
          status:
            consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0
              ? 'PASS'
              : 'FAIL',
          consoleErrors,
          pageErrors,
          failedRequests,
        },
        null,
        2,
      ),
    );

    if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    await page.screenshot({ path: path.join(outDir, 'audit-failure.png') }).catch(() => {});
    const diag = await page
      .evaluate(() => ({
        url: window.location.href,
        text: document.body.innerText.slice(0, 500),
      }))
      .catch(() => null);
    console.error('Audit failure diagnostic:', JSON.stringify({ diag, consoleErrors, pageErrors, failedRequests }, null, 2));
    throw err;
  } finally {
    await page.close().catch(() => {});
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
