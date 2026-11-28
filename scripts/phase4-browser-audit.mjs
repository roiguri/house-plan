/**
 * Phase 4 Visual & Functional Browser Audit (Non-Destructive)
 * Creates a single temporary QA project + custom tile material, verifies all
 * Phase 4 screens (13, 14, 15 & 1280x800 toolbar fit), captures screenshots,
 * and deletes ONLY the exact temporary records it created.
 */
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

function findLocalChromiumPath() {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH && fsSync.existsSync(process.env.PLAYWRIGHT_CHROMIUM_PATH)) {
    return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fsSync.existsSync(defaultPath)) return defaultPath;
  } catch {
    // scan local cache below
  }
  const cacheDir = path.join(process.env.HOME || '', '.cache/ms-playwright');
  if (!fsSync.existsSync(cacheDir)) return undefined;
  const dirs = fsSync
    .readdirSync(cacheDir)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const dir of dirs) {
    for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const candidate = path.join(cacheDir, dir, rel);
      if (fsSync.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const WEB_URL = process.env.WEB_URL ?? 'http://127.0.0.1:5175';
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:3001';
const OUT_DIR =
  process.env.AUDIT_OUT_DIR ??
  '/home/roiguri/.gemini/antigravity/brain/b7806eb4-c886-47d8-8edc-54e1efd53008';

// Tiny valid 1x1 warm limestone PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function main() {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  // Create isolated temporary QA project with a 6m x 5m room
  const createRes = await fetch(`${API_URL}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'QA Phase 4 Audit Studio',
      description: 'Temporary Phase 4 automated verification project',
      unitSystem: 'cm',
      starterRoom: { widthMm: 6000, depthMm: 5000 },
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create QA project: ${createRes.status}`);
  }
  const qaProject = await createRes.json();
  let createdCustomMaterialId = null;

  const browser = await chromium.launch({
    headless: true,
    executablePath: findLocalChromiumPath(),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(`${WEB_URL}/?project=${encodeURIComponent(qaProject.id)}`, {
      waitUntil: 'networkidle',
    });
    await page.waitForSelector('canvas', { timeout: 15000 });
    await page.waitForTimeout(1000);

    // 1. Verify Materials Panel & Custom Photo-to-Material Modal (Mockup 13)
    await page.getByTestId('left-panel-select').selectOption('materials');
    await page.waitForTimeout(400);
    await page.getByTestId('open-custom-material-btn').click();
    await page.waitForTimeout(300);

    const tmpTilePath = '/tmp/qa-phase4-tile.png';
    await fs.writeFile(tmpTilePath, TINY_PNG);
    await page.getByTestId('custom-material-file-input').setInputFiles(tmpTilePath);
    await page.waitForTimeout(350);

    await page.screenshot({ path: path.join(OUT_DIR, 'audit-13-pbr-materials.png') });

    // Save & Paint Surface
    await page.getByRole('button', { name: /Save & Paint Surface/i }).click();
    await page.waitForTimeout(700);

    // Record created custom material id for clean teardown
    const matsRes = await fetch(`${API_URL}/api/materials`);
    const allMats = await matsRes.json();
    const createdMat = allMats.find((m) => m.source === 'custom_photo' && m.name.toLowerCase().includes('qa phase4 tile'));
    if (createdMat) createdCustomMaterialId = createdMat.id;

    // Exit paint mode via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    // 2. Verify Lighting & Sun Study + Indoor Pendant + Eye-Level Walkthrough (Mockup 14)
    await page.getByTestId('toggle-lighting-btn').click();
    await page.waitForTimeout(350);
    await page.getByTestId('add-light-pendant').click();
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape'); // deselect so Lighting panel stays unobstructed
    await page.waitForTimeout(250);
    await page.getByTestId('camera-mode-walk').click();
    await page.waitForSelector('[data-testid="walkthrough-hud"]', { timeout: 5000 });
    await page.waitForTimeout(500);

    await page.screenshot({ path: path.join(OUT_DIR, 'audit-14-lighting-walkthrough.png') });

    // Exit Walk mode & close Lighting panel
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await page.getByTestId('toggle-lighting-btn').click();
    await page.waitForTimeout(250);

    // 3. Verify Structural Pillar, Dropped Ceiling & Technical MEP Layer (Mockup 15)
    await page.getByTestId('left-panel-select').selectOption('floors');
    await page.waitForTimeout(250);
    await page.getByTestId('add-column-btn').click();
    await page.waitForTimeout(300);
    await page.getByTestId('add-soffit-btn').click();
    await page.waitForTimeout(300);

    await page.getByTestId('toggle-mep-btn').click();
    await page.waitForTimeout(350);
    await page.getByTestId('mep-palette-outlet').click();
    await page.waitForTimeout(250);

    // Click center of canvas to place MEP outlet on floor/wall
    const box = await page.locator('canvas').boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.52);
      await page.waitForTimeout(500);
    }

    await page.screenshot({ path: path.join(OUT_DIR, 'audit-15-mep-layer.png') });

    // 4. Verify 1280x800 Viewport & Zero Horizontal Overflow
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(450);

    const overflow1280 = await page.evaluate(() => {
      const header = document.querySelector('header');
      const headerOverflow = header ? header.scrollWidth > header.clientWidth + 1 : false;
      const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      return { headerOverflow, docOverflow, headerScrollW: header?.scrollWidth ?? 0, headerClientW: header?.clientWidth ?? 0 };
    });

    await page.screenshot({ path: path.join(OUT_DIR, 'audit-04-phase4-1280.png') });

    console.log(
      JSON.stringify(
        {
          ok: consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0 && !overflow1280.headerOverflow && !overflow1280.docOverflow,
          consoleErrors,
          pageErrors,
          failedRequests,
          overflow1280,
          createdCustomMaterialId,
        },
        null,
        2,
      ),
    );

    if (
      consoleErrors.length > 0 ||
      pageErrors.length > 0 ||
      failedRequests.length > 0 ||
      overflow1280.headerOverflow ||
      overflow1280.docOverflow
    ) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    // Strict surgical cleanup: delete ONLY our temporary QA project & custom tile
    await fetch(`${API_URL}/api/projects/${encodeURIComponent(qaProject.id)}`, { method: 'DELETE' });
    if (createdCustomMaterialId) {
      await fetch(`${API_URL}/api/materials/${encodeURIComponent(createdCustomMaterialId)}`, {
        method: 'DELETE',
      });
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
