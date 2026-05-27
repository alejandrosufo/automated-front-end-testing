const ACTIONS = [
  { value: "visit", label: "Visit page" },
  { value: "click", label: "Click button/link/text" },
  { value: "fill", label: "Fill field" },
  { value: "select", label: "Select dropdown option" },
  { value: "check", label: "Check checkbox" },
  { value: "expectVisible", label: "Expect text visible" },
  { value: "expectContains", label: "Expect page contains text" },
  { value: "wait", label: "Wait" }
];

const DEFAULT_STEPS = [
  {
    id: crypto.randomUUID(),
    name: "Open login page",
    url: "https://example.com/login",
    description: "Go to the login page",
    action: "visit",
    target: "",
    value: "",
    expected: "Login page appears"
  },
  {
    id: crypto.randomUUID(),
    name: "Enter email",
    url: "",
    description: "Fill in the email address",
    action: "fill",
    target: "Email",
    value: "john@example.com",
    expected: "Email field contains the email"
  },
  {
    id: crypto.randomUUID(),
    name: "Enter password",
    url: "",
    description: "Fill in the password",
    action: "fill",
    target: "Password",
    value: "mypassword",
    expected: "Password field contains the password"
  },
  {
    id: crypto.randomUUID(),
    name: "Click login",
    url: "",
    description: "Submit the login form",
    action: "click",
    target: "Log in",
    value: "",
    expected: "Dashboard appears"
  }
];

const state = {
  steps: structuredClone(DEFAULT_STEPS),
  running: false,
  recordingSessionId: null
};

const stepTemplate = document.getElementById("step-template");
const flowList = document.getElementById("flow-list");
const addStepButton = document.getElementById("add-step");
const runButton = document.getElementById("run-button");
const runStatus = document.getElementById("run-status");
const resultsPanel = document.getElementById("results-panel");
const form = document.getElementById("test-form");
const recordButton = document.getElementById("record-button");
const recordingBanner = document.getElementById("recording-banner");

function createEmptyStep() {
  return {
    id: crypto.randomUUID(),
    name: "New step",
    url: "",
    description: "",
    action: "click",
    target: "",
    value: "",
    expected: ""
  };
}

function renderActionOptions(select, currentValue) {
  select.innerHTML = ACTIONS.map(
    (action) => `<option value="${action.value}" ${action.value === currentValue ? "selected" : ""}>${action.label}</option>`
  ).join("");
}

function updateStep(index, field, value) {
  state.steps[index][field] = value;
}

function getActionLabel(actionValue) {
  return ACTIONS.find((action) => action.value === actionValue)?.label || actionValue;
}

function renderSteps() {
  flowList.innerHTML = "";

  state.steps.forEach((step, index) => {
    const fragment = stepTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".step-card");
    const title = fragment.querySelector(".step-title");
    const indexLabel = fragment.querySelector(".step-index");
    const actionSelect = fragment.querySelector('[data-field="action"]');

    title.textContent = step.name || `Step ${index + 1}`;
    indexLabel.textContent = `Step ${index + 1}`;
    renderActionOptions(actionSelect, step.action);

    fragment.querySelectorAll("[data-field]").forEach((input) => {
      const field = input.dataset.field;
      input.value = step[field] || "";
      input.addEventListener("input", (event) => {
        updateStep(index, field, event.target.value);
        if (field === "name") {
          title.textContent = event.target.value || `Step ${index + 1}`;
        }
      });
      input.addEventListener("change", (event) => {
        updateStep(index, field, event.target.value);
      });
    });

    card.querySelector(".delete-step").addEventListener("click", () => {
      state.steps.splice(index, 1);
      if (state.steps.length === 0) {
        state.steps.push(createEmptyStep());
      }
      renderSteps();
    });

    card.querySelector(".duplicate-step").addEventListener("click", () => {
      const clone = { ...step, id: crypto.randomUUID(), name: `${step.name || "Step"} copy` };
      state.steps.splice(index + 1, 0, clone);
      renderSteps();
    });

    card.querySelector(".move-up").addEventListener("click", () => {
      if (index === 0) return;
      [state.steps[index - 1], state.steps[index]] = [state.steps[index], state.steps[index - 1]];
      renderSteps();
    });

    card.querySelector(".move-down").addEventListener("click", () => {
      if (index === state.steps.length - 1) return;
      [state.steps[index + 1], state.steps[index]] = [state.steps[index], state.steps[index + 1]];
      renderSteps();
    });

    flowList.appendChild(fragment);
  });
}

function setRunningState(running) {
  state.running = running;
  runButton.disabled = running;
  const spinner = runButton.querySelector(".spinner");
  const buttonText = runButton.querySelector(".button-text");
  spinner.classList.toggle("hidden", !running);
  buttonText.textContent = running ? "Running test..." : "Run Test";
  runStatus.textContent = running
    ? "Running test and collecting browser, network, and UI feedback..."
    : "Your results will appear on the right after the run finishes.";
}

function getPayload() {
  return {
    baseUrl: document.getElementById("base-url").value.trim(),
    options: {
      failOnConsoleErrors: document.getElementById("fail-console").checked,
      failOnJsErrors: document.getElementById("fail-js").checked,
      failOnFailedRequests: document.getElementById("fail-requests").checked,
      failOnHttpErrors: document.getElementById("fail-http").checked,
      captureScreenshot: document.getElementById("capture-screenshot").checked
    },
    steps: state.steps.map((step) => ({
      name: step.name.trim(),
      url: step.url.trim(),
      description: step.description.trim(),
      action: step.action,
      target: step.target.trim(),
      value: step.value.trim(),
      expected: step.expected.trim()
    }))
  };
}

function renderListBlock(title, items, formatter) {
  if (!items || items.length === 0) {
    return `
      <section class="result-block">
        <div class="result-block-header">
          <h4>${title}</h4>
          <span class="pill neutral">0</span>
        </div>
        <p class="muted-text">None found.</p>
      </section>
    `;
  }

  return `
    <section class="result-block">
      <div class="result-block-header">
        <h4>${title}</h4>
        <span class="pill ${items.length > 0 ? "warning" : "neutral"}">${items.length}</span>
      </div>
      <div class="issue-list">
        ${items.map(formatter).join("")}
      </div>
    </section>
  `;
}

function renderResults(result) {
  const statusClass = result.status === "PASSED" ? "success" : "failure";

  resultsPanel.className = "results-panel";
  resultsPanel.innerHTML = `
    <div class="result-summary">
      <div class="status-badge ${statusClass}">${result.status}</div>
      <div class="result-meta-grid">
        <div class="meta-card">
          <span>Duration</span>
          <strong>${result.durationMs} ms</strong>
        </div>
        <div class="meta-card">
          <span>Timestamp</span>
          <strong>${new Date(result.timestamp).toLocaleString()}</strong>
        </div>
      </div>
      ${result.fatalError ? `<div class="fatal-error">${result.fatalError}</div>` : ""}
    </div>

    <section class="result-block">
      <div class="result-block-header">
        <h4>Step-by-step results</h4>
        <span class="pill neutral">${result.steps.length}</span>
      </div>
      <div class="step-results">
        ${result.steps
          .map(
            (step, index) => `
              <article class="step-result ${step.passed ? "passed" : "failed"}">
                <div class="step-result-top">
                  <div>
                    <p class="step-result-index">Step ${index + 1}</p>
                    <h5>${step.name}</h5>
                  </div>
                  <span class="mini-status ${step.passed ? "success" : "failure"}">${step.passed ? "Passed" : "Failed"}</span>
                </div>
                <p class="muted-text">${getActionLabel(step.action)}</p>
                <p>${step.message || step.summary}</p>
                ${step.expected ? `<p class="muted-text">Expected result: ${step.expected}</p>` : ""}
                ${step.error ? `<div class="inline-error">${step.error}</div>` : ""}
              </article>
            `
          )
          .join("")}
      </div>
    </section>

    ${renderListBlock("Console errors", result.monitors.consoleErrors, (item) => `
      <article class="issue-card">
        <strong>${item.text}</strong>
        <small>${item.location?.url || "Unknown file"}</small>
      </article>
    `)}

    ${renderListBlock("JavaScript page errors", result.monitors.pageErrors, (item) => `
      <article class="issue-card">
        <strong>${item.message}</strong>
        <small>${item.stack || "No stack trace available"}</small>
      </article>
    `)}

    ${renderListBlock("Failed requests", result.monitors.failedRequests, (item) => `
      <article class="issue-card">
        <strong>${item.method} ${item.url}</strong>
        <small>${item.failure?.errorText || "Request failed"}</small>
      </article>
    `)}

    ${renderListBlock("HTTP 4xx/5xx responses", result.monitors.httpErrors, (item) => `
      <article class="issue-card">
        <strong>${item.status} ${item.statusText}</strong>
        <small>${item.url}</small>
      </article>
    `)}

    <section class="result-block">
      <div class="result-block-header">
        <h4>Screenshot preview</h4>
      </div>
      ${
        result.screenshotUrl
          ? `<a href="${result.screenshotUrl}" target="_blank" rel="noreferrer">
              <img class="screenshot-preview" src="${result.screenshotUrl}" alt="Run screenshot preview" />
            </a>`
          : `<p class="muted-text">No screenshot captured for this run.</p>`
      }
    </section>
  `;
}

async function runTest(event) {
  event.preventDefault();
  setRunningState(true);

  try {
    const response = await fetch("/api/run-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getPayload())
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Unable to run the test.");
    }

    renderResults(result);
  } catch (error) {
    resultsPanel.className = "results-panel";
    resultsPanel.innerHTML = `
      <div class="result-summary">
        <div class="status-badge failure">FAILED</div>
        <div class="fatal-error">${error.message}</div>
      </div>
    `;
  } finally {
    setRunningState(false);
  }
}

function setRecordingState(active, message = "") {
  recordButton.textContent = active ? "Stop Recording" : "Start Recording";
  recordingBanner.classList.toggle("hidden", !active && !message);
  recordingBanner.textContent = message;
  recordingBanner.classList.toggle("active", active);
}

async function toggleRecording() {
  const baseUrl = document.getElementById("base-url").value.trim();

  try {
    if (!state.recordingSessionId) {
      const response = await fetch("/api/record/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl })
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Unable to start recording.");
      }
      state.recordingSessionId = result.sessionId;
      setRecordingState(true, result.message);
      return;
    }

    const response = await fetch("/api/record/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: state.recordingSessionId })
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Unable to stop recording.");
    }

    state.recordingSessionId = null;
    if (result.steps.length > 0) {
      state.steps = result.steps;
      renderSteps();
      setRecordingState(false, `Recording finished. Imported ${result.steps.length} editable steps into the flow builder.`);
    } else {
      setRecordingState(false, "Recording finished, but no interactions were captured.");
    }
  } catch (error) {
    state.recordingSessionId = null;
    setRecordingState(false, error.message);
  }
}

addStepButton.addEventListener("click", () => {
  state.steps.push(createEmptyStep());
  renderSteps();
});

recordButton.addEventListener("click", toggleRecording);
form.addEventListener("submit", runTest);

renderSteps();
