import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const chromePath =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const baseUrl = process.env.PANEL_URL ?? "http://127.0.0.1:8080";
const password = process.env.PANEL_PASSWORD;
if (!password) {
  console.error("请设置 PANEL_PASSWORD 环境变量（测试面板密码）");
  process.exit(1);
}
const outDir = process.env.OUT_DIR ?? "/tmp/flop-visual";

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const errors = [];

async function login(page) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${baseUrl}/`, { timeout: 15_000 });
  await page.waitForSelector("text=Total calibrated capacity", { timeout: 15_000 });
}

async function capture(page, name) {
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return { file, overflow };
}

try {
  const context = await browser.newContext({ locale: "en-US" });
  const desktop = await context.newPage();
  await desktop.setViewportSize({ width: 1440, height: 1000 });
  desktop.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  desktop.on("pageerror", (error) => errors.push(String(error)));
  await login(desktop);
  const desktopDashboard = await capture(desktop, "dashboard-desktop");

  const minerRow = desktop.locator('tr[role="link"]').first();
  await minerRow.click();
  await desktop.waitForSelector("text=Calibration & lease", { timeout: 15_000 });
  const minerHref = new URL(desktop.url()).pathname;
  const desktopDetail = await capture(desktop, "miner-detail-desktop");

  await desktop.goto(`${baseUrl}/miners`, { waitUntil: "networkidle" });
  await desktop.waitForSelector("text=Add miner", { timeout: 15_000 });
  const desktopSettings = await capture(desktop, "settings-desktop");

  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  mobile.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  mobile.on("pageerror", (error) => errors.push(String(error)));
  await mobile.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
  await mobile.waitForSelector("text=Total calibrated capacity", { timeout: 15_000 });
  const mobileDashboard = await capture(mobile, "dashboard-mobile");

  const summary = {
    baseUrl,
    minerHref,
    desktopDashboard,
    desktopDetail,
    desktopSettings,
    mobileDashboard,
    errors,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (errors.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
