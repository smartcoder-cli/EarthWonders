import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { preview } from "vite";
import { resolveChromeExecutable } from "./_chrome.mjs";

const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: resolveChromeExecutable(),
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
      ...(process.env.EW_NO_SANDBOX === "1" ? ["--no-sandbox"] : [])],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(150000);
  await page.setViewport({ width: 1120, height: 720, deviceScaleFactor: 1 });
  const origin = server.resolvedUrls.local[0];
  await page.setRequestInterception(true);
  page.on("request", req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(origin)) void req.abort();
    else void req.continue();
  });
  await page.goto(origin + "?lang=en&perf=1&adaptive=1", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#viewer[data-perf]");
  const metrics = () => page.$eval("#viewer", el => JSON.parse(el.dataset.perf));
  console.log("Globe", await metrics());
  for (const id of ["giza", "burj"]) {
    await page.click('#wonder-list [data-id="' + id + '"]');
    await page.waitForFunction(target => {
      const perf = JSON.parse(document.querySelector("#viewer").dataset.perf);
      return new URL(location.href).searchParams.get("id") === target &&
        !document.querySelector("#btn-space").disabled && perf.models > 0 &&
        document.querySelector("#hotspot-layer button") &&
        window.__viewer.scene.raw.getObjectByName("earth-wonders-landmarks")
          .children.some(group => group.visible && group.userData.wonderId === target);
    }, {}, id);
    console.log(id, await metrics());
  }
  // Start from noon so the toggle also works when Dubai is already dark.
  await page.click("#btn-solar-noon");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("time") === "noon");
  await page.click("#btn-nightmode");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("time") === "night");
  console.log("Night mode active");
  await page.evaluate(async () => {
    const canvas = window.__viewer.renderer.raw.domElement;
    const gl = canvas.getContext("webgl2");
    const ext = gl.getExtension("WEBGL_lose_context");
    if (!ext) throw Error("WEBGL_lose_context unavailable");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Context restore timed out")), 45000);
      canvas.addEventListener("webglcontextrestored", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      canvas.addEventListener("webglcontextlost", () => setTimeout(() => ext.restoreContext(), 100),
        { once: true });
      ext.loseContext();
    });
  });
  await page.waitForFunction(() => {
    const p = JSON.parse(document.querySelector("#viewer").dataset.perf);
    return p.losses === 1 && p.restores === 1 && p.renderFrame > 0 && p.geometries > 0;
  });
  const restored = await metrics();
  console.log("Restored", restored);
  await page.waitForFunction(frame => window.__viewer.renderer.raw.info.render.frame > frame,
    {}, restored.renderFrame);
  await page.click("#btn-space");
  await page.waitForFunction(() => !new URL(location.href).searchParams.has("id") &&
    !document.querySelector("#btn-space").disabled);
  assert.deepEqual(errors, []);
  console.log("Rendering smoke passed");
} finally {
  await browser?.close();
  await server.close();
}
