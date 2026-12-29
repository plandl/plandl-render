// A page in Chrome for the tests that need a real layout (modules/viewer/test/browser.test.mjs), driven over Chrome's own
// protocol, with nothing installed for it: the Chrome of this computer, or the one CHROME_PATH names. Without one there is
// no browser, and those tests are skipped.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"];
export const chromePath = process.env.CHROME_PATH ?? PLACES.find((path) => existsSync(path));

/** How long a page has to answer, ms. */
const ANSWER_MS = 20_000;

/** Starts Chrome, unseen: `page(width, height)` opens a page, in a window of its own as only a shown one is laid out, and `close()` ends it. */
export async function openBrowser() {
  const profile = mkdtempSync(join(tmpdir(), "plandl-chrome-"));
  const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--allow-file-access-from-files", "--force-color-profile=srgb", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  // Not left running when the tests are stopped, or stop, before close().
  const kill = () => chrome.kill("SIGKILL");
  process.once("exit", kill);
  const ended = new Promise((resolve) => chrome.once("exit", resolve));
  const address = await new Promise((resolve, reject) => {
    let said = "";
    chrome.stderr.on("data", (text) => {
      said += text;
      const found = /DevTools listening on (ws:\S+)/.exec(said);
      if (found) resolve(found[1]);
    });
    chrome.once("exit", () => reject(new Error(`Chrome did not start: ${said}`)));
  });
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Chrome does not answer"));
  });
  chrome.stderr.destroy();
  let last = 0;
  const waiting = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (id === undefined) return;
    const { resolve, reject } = waiting.get(id) ?? {};
    if (!waiting.delete(id)) return;
    if (error) reject(new Error(error.message));
    else resolve(result);
  };
  const give = (why) => {
    for (const { reject } of waiting.values()) reject(new Error(why));
    waiting.clear();
  };
  socket.onclose = () => give("Chrome has gone");
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++last;
    const late = setTimeout(() => waiting.delete(id) && reject(new Error(`Chrome did not answer ${method} in ${ANSWER_MS / 1000} s: ${JSON.stringify(params).slice(0, 200)}`)), ANSWER_MS);
    waiting.set(id, { resolve: (value) => (clearTimeout(late), resolve(value)), reject: (error) => (clearTimeout(late), reject(error)) });
    socket.send(JSON.stringify({ id: last, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return {
    /** What went wrong in the pages, uncaught. */
    errors,
    async page(width, height, { touch = false, scale = 1 } = {}) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank", newWindow: true });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const tell = (method, params) => send(method, params, sessionId);
      await tell("Page.enable");
      await tell("Runtime.enable");
      const page = {
        /** Runs an expression, or a function with its arguments, in the page, and gives its value, awaited. */
        async run(what, ...args) {
          const expression = typeof what === "function" ? `(${what})(...${JSON.stringify(args)})` : what;
          const { result, exceptionDetails } = await tell("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
          if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
          return result.value;
        },
        async size(width, height) {
          await tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: touch });
          if (touch) await tell("Emulation.setTouchEmulationEnabled", { enabled: true });
        },
        /** Opens an address and waits until `ready`, an expression, is true. */
        async open(url, ready = "document.readyState === 'complete'") {
          await tell("Page.navigate", { url });
          await page.until(ready);
        },
        async until(ready, ms = 15000) {
          for (const start = Date.now(); ;) {
            if (await page.run(`Boolean(${ready})`).catch(() => false)) return;
            if (Date.now() - start > ms) throw new Error(`the page was not ready: ${ready}`);
            await new Promise((resolve) => setTimeout(resolve, 30));
          }
        },
        /** A PNG of the page, or of a part of it. */
        async picture(clip) {
          const { data } = await tell("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
          return Buffer.from(data, "base64");
        },
        close: () => send("Target.closeTarget", { targetId })
      };
      await page.size(width, height);
      return page;
    },
    async close() {
      socket.close();
      kill();
      process.off("exit", kill);
      await ended;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  };
}
