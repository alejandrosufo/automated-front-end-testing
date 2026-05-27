const express = require("express");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");
const { chromium, expect } = require("playwright");

const app = express();
const PORT = process.env.PORT || 3000;
const ARTIFACTS_DIR = path.join(__dirname, "artifacts");
const recordingSessions = new Map();

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

app.use(express.json({ limit: "1mb" }));
app.use("/artifacts", express.static(ARTIFACTS_DIR));
app.use(express.static(path.join(__dirname, "public")));

const SUPPORTED_ACTIONS = new Set([
  "visit",
  "click",
  "fill",
  "select",
  "check",
  "expectVisible",
  "expectContains",
  "wait"
]);

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function normalizeUrl(baseUrl, stepUrl) {
  if (!stepUrl) {
    return baseUrl;
  }

  return new URL(stepUrl, baseUrl).toString();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildNameMatcher(target) {
  return new RegExp(escapeRegex(target), "i");
}

async function firstSuccessful(locatorFactories, action) {
  let lastError;

  for (const createLocator of locatorFactories) {
    try {
      const locator = createLocator();
      await action(locator);
      return true;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("No matching element was found.");
}

async function clickHumanTarget(page, target) {
  const matcher = buildNameMatcher(target);

  await firstSuccessful(
    [
      () => page.getByRole("button", { name: matcher, exact: false }).first(),
      () => page.getByRole("link", { name: matcher, exact: false }).first(),
      () => page.getByText(target, { exact: false }).first(),
      () => page.getByLabel(target, { exact: false }).first(),
      () => page.getByPlaceholder(target, { exact: false }).first()
    ],
    async (locator) => {
      await locator.waitFor({ state: "visible", timeout: 5000 });
      await locator.click();
    }
  );
}

async function fillHumanTarget(page, target, value) {
  const matcher = buildNameMatcher(target);

  await firstSuccessful(
    [
      () => page.getByLabel(target, { exact: false }).first(),
      () => page.getByPlaceholder(target, { exact: false }).first(),
      () => page.getByRole("textbox", { name: matcher, exact: false }).first(),
      () => page.getByText(target, { exact: false }).first()
    ],
    async (locator) => {
      await locator.waitFor({ state: "visible", timeout: 5000 });
      await locator.fill(value);
    }
  );
}

async function expectHumanTargetVisible(page, target) {
  const matcher = buildNameMatcher(target);

  await firstSuccessful(
    [
      () => page.getByText(target, { exact: false }).first(),
      () => page.getByRole("heading", { name: matcher, exact: false }).first(),
      () => page.getByRole("button", { name: matcher, exact: false }).first(),
      () => page.getByRole("link", { name: matcher, exact: false }).first(),
      () => page.getByLabel(target, { exact: false }).first()
    ],
    async (locator) => {
      await expect(locator).toBeVisible({ timeout: 5000 });
    }
  );
}

async function selectHumanTarget(page, target, value) {
  const matcher = buildNameMatcher(target);

  await firstSuccessful(
    [
      () => page.getByLabel(target, { exact: false }).first(),
      () => page.getByRole("combobox", { name: matcher, exact: false }).first()
    ],
    async (locator) => {
      await locator.waitFor({ state: "visible", timeout: 5000 });
      await locator.selectOption({ label: value }).catch(async () => {
        await locator.selectOption({ value }).catch(async () => {
          await locator.selectOption({ index: Number(value) });
        });
      });
    }
  );
}

async function checkHumanTarget(page, target) {
  const matcher = buildNameMatcher(target);

  await firstSuccessful(
    [
      () => page.getByRole("checkbox", { name: matcher, exact: false }).first(),
      () => page.getByLabel(target, { exact: false }).first()
    ],
    async (locator) => {
      await locator.waitFor({ state: "visible", timeout: 5000 });
      await locator.check();
    }
  );
}

function validateRunPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return "Request body is required.";
  }

  if (!payload.baseUrl || !isValidHttpUrl(payload.baseUrl)) {
    return "A valid base website URL is required.";
  }

  if (!Array.isArray(payload.steps) || payload.steps.length === 0) {
    return "Add at least one test step before running.";
  }

  for (const step of payload.steps) {
    if (!SUPPORTED_ACTIONS.has(step.action)) {
      return `Unsupported action: ${step.action}`;
    }

    if (step.url && !isValidHttpUrl(normalizeUrl(payload.baseUrl, step.url))) {
      return `Invalid step URL for "${step.name || "Untitled step"}".`;
    }
  }

  return null;
}

function buildStepSummary(step) {
  const parts = [step.name || "Untitled step", `Action: ${step.action}`];

  if (step.target) {
    parts.push(`Target: ${step.target}`);
  }

  if (step.value) {
    parts.push(`Value: ${step.value}`);
  }

  return parts.join(" | ");
}

async function executeStep(page, baseUrl, step) {
  const action = step.action;

  if (action === "visit") {
    const destination = normalizeUrl(baseUrl, step.url || baseUrl);
    await page.goto(destination, { waitUntil: "domcontentloaded", timeout: 30000 });
    return `Visited ${destination}`;
  }

  if (action === "click") {
    await clickHumanTarget(page, step.target);
    return `Clicked "${step.target}"`;
  }

  if (action === "fill") {
    await fillHumanTarget(page, step.target, step.value || "");
    return `Filled "${step.target}"`;
  }

  if (action === "select") {
    await selectHumanTarget(page, step.target, step.value || "");
    return `Selected "${step.value}" in "${step.target}"`;
  }

  if (action === "check") {
    await checkHumanTarget(page, step.target);
    return `Checked "${step.target}"`;
  }

  if (action === "expectVisible") {
    await expectHumanTargetVisible(page, step.target);
    return `Verified "${step.target}" is visible`;
  }

  if (action === "expectContains") {
    await expect(page.locator("body")).toContainText(step.target || "", { timeout: 5000 });
    return `Verified page contains "${step.target}"`;
  }

  if (action === "wait") {
    const waitMs = Math.max(0, Number(step.value) || 1000);
    await page.waitForTimeout(waitMs);
    return `Waited ${waitMs}ms`;
  }

  throw new Error(`Unsupported action: ${action}`);
}

function createMonitorState() {
  return {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: []
  };
}

function attachPageMonitoring(page, monitors) {
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      monitors.consoleErrors.push({
        text: msg.text(),
        location: msg.location()
      });
    }
  });

  page.on("pageerror", (error) => {
    monitors.pageErrors.push({
      message: error.message,
      stack: error.stack || ""
    });
  });

  page.on("requestfailed", (request) => {
    monitors.failedRequests.push({
      url: request.url(),
      method: request.method(),
      failure: request.failure()
    });
  });

  page.on("response", async (response) => {
    const status = response.status();
    if (status >= 400) {
      monitors.httpErrors.push({
        url: response.url(),
        status,
        statusText: response.statusText()
      });
    }
  });
}

app.post("/api/run-test", async (req, res) => {
  const validationError = validateRunPayload(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const startedAt = new Date();
  const runId = randomUUID();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const monitors = createMonitorState();
  const stepResults = [];
  let screenshotUrl = null;
  let fatalError = null;

  try {
    attachPageMonitoring(page, monitors);

    for (const [index, step] of req.body.steps.entries()) {
      const result = {
        index,
        name: step.name || `Step ${index + 1}`,
        action: step.action,
        description: step.description || "",
        expected: step.expected || "",
        summary: buildStepSummary(step),
        passed: false,
        error: null,
        startedAt: new Date().toISOString()
      };

      try {
        result.message = await executeStep(page, req.body.baseUrl, step);
        result.passed = true;
      } catch (error) {
        result.error = error.message;
      }

      result.finishedAt = new Date().toISOString();
      stepResults.push(result);
    }

    if (req.body.options?.captureScreenshot) {
      const fileName = `run-${runId}.png`;
      const outputPath = path.join(ARTIFACTS_DIR, fileName);
      await page.screenshot({ path: outputPath, fullPage: true });
      screenshotUrl = `/artifacts/${fileName}`;
    }
  } catch (error) {
    fatalError = error.message;
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  const durationMs = Date.now() - startedAt.getTime();
  const options = req.body.options || {};
  const stepFailure = stepResults.some((step) => !step.passed);
  const optionFailure =
    (options.failOnConsoleErrors && monitors.consoleErrors.length > 0) ||
    (options.failOnJsErrors && monitors.pageErrors.length > 0) ||
    (options.failOnFailedRequests && monitors.failedRequests.length > 0) ||
    (options.failOnHttpErrors && monitors.httpErrors.length > 0);

  const passed = !fatalError && !stepFailure && !optionFailure;

  return res.json({
    status: passed ? "PASSED" : "FAILED",
    fatalError,
    durationMs,
    timestamp: startedAt.toISOString(),
    screenshotUrl,
    steps: stepResults,
    monitors
  });
});

function createRecordingStep(event, index) {
  const base = {
    id: randomUUID(),
    name: `Recorded Step ${index + 1}`,
    description: "",
    url: "",
    expected: "",
    target: "",
    value: "",
    action: "click"
  };

  if (event.type === "navigate") {
    return {
      ...base,
      name: `Navigate to ${event.url}`,
      description: "Recorded page navigation",
      action: "visit",
      url: event.url,
      expected: "Page appears"
    };
  }

  if (event.type === "fill") {
    return {
      ...base,
      name: `Fill ${event.target}`,
      description: "Recorded text entry",
      action: "fill",
      target: event.target,
      value: event.value || "",
      expected: `${event.target} contains the entered value`
    };
  }

  return {
    ...base,
    name: `Click ${event.target}`,
    description: "Recorded click interaction",
    action: "click",
    target: event.target,
    expected: "Next page or state appears"
  };
}

function injectRecordingScript() {
  return `
    (() => {
      if (window.__visualRecorderInstalled) return;
      window.__visualRecorderInstalled = true;

      const lastInputAt = new Map();

      const pickTargetText = (element) => {
        if (!element) return "";
        const aria = element.getAttribute("aria-label");
        const placeholder = element.getAttribute("placeholder");
        const label = element.labels && element.labels[0] ? element.labels[0].innerText : "";
        const text = element.innerText || element.textContent || "";
        return [aria, placeholder, label, text]
          .map((value) => (value || "").trim())
          .find(Boolean) || element.name || element.id || element.tagName.toLowerCase();
      };

      const emit = (payload) => window.__recordEvent(payload).catch(() => {});

      const emitNavigate = () => {
        emit({ type: "navigate", url: window.location.href });
      };

      document.addEventListener("click", (event) => {
        const element = event.target.closest("button, a, input, textarea, select, [role='button'], [role='link'], label");
        if (!element) return;
        const target = pickTargetText(element);
        if (!target) return;
        emit({ type: "click", target });
      }, true);

      document.addEventListener("change", (event) => {
        const element = event.target;
        if (!element) return;
        if (!["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)) return;
        const target = pickTargetText(element);
        const value = element.type === "password" ? "" : String(element.value || "");
        emit({ type: "fill", target, value });
      }, true);

      document.addEventListener("input", (event) => {
        const element = event.target;
        if (!element) return;
        if (!["INPUT", "TEXTAREA"].includes(element.tagName)) return;
        const now = Date.now();
        const last = lastInputAt.get(element) || 0;
        if (now - last < 700) return;
        lastInputAt.set(element, now);
        const target = pickTargetText(element);
        const value = element.type === "password" ? "" : String(element.value || "");
        emit({ type: "fill", target, value });
      }, true);

      window.addEventListener("popstate", emitNavigate);
      window.addEventListener("hashchange", emitNavigate);
      document.addEventListener("DOMContentLoaded", emitNavigate);
      emitNavigate();
    })();
  `;
}

app.post("/api/record/start", async (req, res) => {
  const { baseUrl } = req.body || {};

  if (!baseUrl || !isValidHttpUrl(baseUrl)) {
    return res.status(400).json({ error: "A valid base website URL is required to start recording." });
  }

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  const sessionId = randomUUID();
  const events = [];

  await page.exposeBinding("__recordEvent", async (_source, payload) => {
    if (!payload || typeof payload !== "object") {
      return;
    }

    const previous = events[events.length - 1];
    const duplicate =
      previous &&
      previous.type === payload.type &&
      previous.target === payload.target &&
      previous.value === payload.value &&
      previous.url === payload.url;

    if (!duplicate) {
      events.push({
        ...payload,
        timestamp: new Date().toISOString()
      });
    }
  });

  await context.addInitScript(injectRecordingScript());
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });

  recordingSessions.set(sessionId, { browser, context, page, events });

  return res.json({
    sessionId,
    message: "Recording started. Use the opened browser window to interact with the site, then return here and stop recording."
  });
});

app.post("/api/record/stop", async (req, res) => {
  const { sessionId } = req.body || {};
  const session = recordingSessions.get(sessionId);

  if (!session) {
    return res.status(404).json({ error: "Recording session not found." });
  }

  recordingSessions.delete(sessionId);

  const steps = session.events.map((event, index) => createRecordingStep(event, index));

  await session.context.close().catch(() => {});
  await session.browser.close().catch(() => {});

  return res.json({
    steps,
    rawEvents: session.events
  });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Playwright Visual Test Runner listening on http://localhost:${PORT}`);
});
