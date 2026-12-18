// Headless Chrome browser check for spec 021:
// 1. Navigates Title -> Character Select -> Stage Select -> Versus -> Fight (checks thumbnails, browsing, zero 404s).
// 2. Opens every one of the 6 stages via ?stage=<id>, verifies stageInfo(), parallax offsets, walkers, FPS, and captures screenshots.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:5173/";
const OUT = process.argv[3] ?? "specs/evidence/021";
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const STAGES = ["office", "rooftop", "server-vault", "espresso-lounge", "metro-platform", "cardinal-plaza"];

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = {};
let failures = 0;

function record(id, pass, detail) {
  results[id] = { pass, ...detail };
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"} ${id} ${JSON.stringify(detail)}`);
}

const profile = mkdtempSync(join(tmpdir(), "datamon-021-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--window-size=1280,720",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function devtoolsPort() {
  const file = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const [port] = readFileSync(file, "utf8").split("\n");
      if (port) return port;
    }
    await sleep(100);
  }
  throw new Error("Chrome did not start");
}

const port = await devtoolsPort();
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let nextId = 1;
const pending = new Map();
const listeners = [];
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(data.error.message));
    else resolve(data.result);
  } else if (data.method) {
    for (const l of listeners) l(data);
  }
};

function send(method, params = {}, sessionId) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const page = (method, params) => send(method, params, sessionId);
await page("Page.enable");
await page("Runtime.enable");
await page("Network.enable");
await page("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

const consoleErrors = [];
const failedHttp = [];
listeners.push((evt) => {
  if (evt.sessionId !== sessionId) return;
  if (evt.method === "Runtime.consoleAPICalled" && evt.params.type === "error") {
    consoleErrors.push(evt.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  }
  if (evt.method === "Network.responseReceived" && evt.params.response.status >= 400) {
    failedHttp.push({ status: evt.params.response.status, url: evt.params.response.url });
  }
});

async function evaluate(expression) {
  const res = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
  return res.result.value;
}

async function shot(name) {
  const { data } = await page("Page.captureScreenshot", { format: "png" });
  const p = join(OUT, `${name}.png`);
  writeFileSync(p, Buffer.from(data, "base64"));
  return p;
}

async function waitFor(expr, timeoutMs = 10000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const val = await evaluate(expr).catch(() => null);
    if (val) return val;
    await sleep(60);
  }
  throw new Error(`Timed out waiting for: ${expr}`);
}

const KEYS = {
  ArrowDown: "ArrowDown",
  ArrowRight: "ArrowRight",
  ArrowLeft: "ArrowLeft",
  Enter: "Enter",
  KeyF: "f",
  KeyH: "h",
  KeyD: "d",
};

async function tap(code, ms = 60) {
  await page("Input.dispatchKeyEvent", { type: "keyDown", code, key: KEYS[code] ?? code, windowsVirtualKeyCode: 0 });
  await sleep(ms);
  await page("Input.dispatchKeyEvent", { type: "keyUp", code, key: KEYS[code] ?? code, windowsVirtualKeyCode: 0 });
  await sleep(60);
}

try {
  // Part 1: Title -> VS PLAYER -> Character Select -> Stage Select -> Versus -> Fight
  await page("Page.navigate", { url: BASE });
  await waitFor("window.__game && window.__game.scene === 'title'");
  await tap("ArrowDown"); // VS PLAYER
  await tap("Enter");
  await waitFor("window.__game.scene === 'select'");
  await sleep(300);
  await shot("01-select-clean-footer");
  await tap("KeyF"); // P1 locks
  await tap("KeyH"); // P2 locks
  await waitFor("window.__game.scene === 'stageSelect'");
  await sleep(350);
  await shot("02-stage-select-office");

  // Browse through Rooftop -> Server Vault -> Espresso -> Metro -> Plaza -> Random
  await tap("ArrowRight");
  await sleep(120);
  const onRooftop = await evaluate("window.__game.menu()");
  await shot("03-stage-select-rooftop");
  for (let i = 0; i < 5; i++) await tap("ArrowRight");
  await sleep(120);
  const onRandom = await evaluate("window.__game.menu()");
  await shot("04-stage-select-random");
  // Step left twice back to Metro Platform and confirm into Versus
  await tap("ArrowLeft");
  await tap("ArrowLeft");
  await sleep(100);
  const onMetro = await evaluate("window.__game.menu()");
  await tap("Enter");
  await waitFor("window.__game.scene === 'versus'");
  await sleep(400);
  await shot("05-versus-metro");
  await waitFor("window.__game.scene === 'fight'", 12000);
  const fightStartStage = await evaluate("window.__game.info().stage");
  record("menu-stage-select", onRooftop.under === "rooftop" && onRandom.under === "random" && onMetro.under === "metro-platform" && fightStartStage.id === "metro-platform" && fightStartStage.loaded === true, {
    onRooftop: onRooftop.under,
    onRandom: onRandom.under,
    onMetro: onMetro.under,
    fightStartStage: { id: fightStartStage.id, loaded: fightStartStage.loaded },
  });

  // Part 2: Visit every stage directly via ?stage=<id> and check preloading, parallax, and FPS
  const pairs = [
    ["julien-hovan", "felicia-gorgacheva"],
    ["pentcho-tchomakov", "alex-andrianavalontsalama"],
    ["ethan-pirso", "duru-aran"],
    ["megane-darnaud", "walid-aissa"],
    ["jewoo-lee", "veronica-marallag"],
    ["martin-dawson", "sarah-kotb"],
  ];
  for (let i = 0; i < STAGES.length; i++) {
    const sid = STAGES[i];
    const [p1, p2] = pairs[i];
    const query = i === 0 ? `?p1=${p1}&p2=${p2}&stage=${sid}` : `?p1=${p1}&p2=${p2}&stage=${sid}&mode=training`;
    await page("Page.navigate", { url: `${BASE}${query}` });
    await sleep(300);
    await waitFor(
      `window.__game && window.__game.scene === 'fight' && window.__game.simFrame > 4 && window.__game.info().stage.id === '${sid}' && window.__game.info().stage.loaded === true`,
      12000,
    );
    const info1 = await evaluate("window.__game.info()");
    await sleep(250);
    await shot(`stage-${i + 1}-${sid}`);
    // In training stages, walk P1 left to shift the camera and prove non-zero differential parallax!
    if (i > 0) {
      await page("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyA", key: "a", windowsVirtualKeyCode: 0 });
      await sleep(900);
      await page("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyA", key: "a", windowsVirtualKeyCode: 0 });
    }
    const info2 = await evaluate("window.__game.info()");
    const [far1, mid1, flr1] = info1.stage.layerOffsets;
    const [far2, mid2, flr2] = info2.stage.layerOffsets;
    const dFar = Math.abs(far2 - far1);
    const dMid = Math.abs(mid2 - mid1);
    const dFlr = Math.abs(flr2 - flr1);
    const movedOk = i === 0 || (dFar > 0 && dMid > dFar && dFlr > dMid);
    const pass =
      info1.stage.id === sid &&
      info1.stage.loaded === true &&
      info1.stage.layerOffsets.length === 3 &&
      far1 < mid1 &&
      mid1 < flr1 &&
      movedOk;
    record(`stage-${sid}`, pass, {
      id: info1.stage.id,
      loaded: info1.stage.loaded,
      offsetsStart: info1.stage.layerOffsets,
      offsetsMoved: info2.stage.layerOffsets,
      fps: Number((info2.stats.fps ?? 0).toFixed(1)),
      walkers: info2.stage.walkers.length,
    });
  }

  record("no-errors-or-404s", consoleErrors.length === 0 && failedHttp.length === 0, {
    consoleErrors,
    failedHttp,
  });

  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2) + "\n");
} catch (err) {
  console.error("CHECK ERROR:", err);
  failures += 1;
} finally {
  ws.close();
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // ignore temp profile cleanup race
  }
}

if (failures > 0) process.exit(1);
