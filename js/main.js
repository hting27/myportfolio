// Builds the lists from WORKS in data/works.js. Adding content normally does not require editing this file.
const TYPE_LABEL = { project: "Project", note: "Note", game: "Game", tool: "Tool" };

// Trophy icon shown next to an entry's award (set "award" in data/works.js).
const TROPHY_ICON = `<svg class="award__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.35A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.35 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.73V7zm10 0v2.73A2 2 0 0 0 18 8V7h-1z"/></svg>`;

function awardBadge(award) {
  return award ? `<p class="award">${TROPHY_ICON}<span>${award}</span></p>` : "";
}

function workItem(w) {
  const meta = [w.showDate ? w.date : "", w.tags.join(", ")].filter(Boolean).join(" | ");
  return `
    <li class="work work--${w.type}${w.pinned ? " work--pinned" : ""}${w.image ? " work--preview" : ""}">
      <a href="${w.link}"${w.external ? ' target="_blank" rel="noopener noreferrer"' : ""}>
        ${w.type === "tool" ? "" : `<span class="work__type">${TYPE_LABEL[w.type]}${w.pinned ? `<span class="work__pin">Pinned</span>` : ""}</span>`}
        ${awardBadge(w.award)}
        <h3 class="work__title">${w.title}</h3>
        <p class="work__summary">${w.summary}</p>
        <p class="work__meta">${meta}</p>
        ${w.image ? `<img class="work__preview" src="${w.image}" alt="${w.imageAlt}" width="1280" height="720" loading="lazy" decoding="async">` : ""}
      </a>
    </li>`;
}

function sortedWorks() {
  // Hidden entries stay in the source for later. Pinned entries come first, then newest first.
  return WORKS.filter(w => !w.hidden).sort((a, b) => (b.pinned === true) - (a.pinned === true) || b.date.localeCompare(a.date));
}

// Home page: three most recent entries
const recentList = document.getElementById("recent-list");
if (recentList) {
  recentList.innerHTML = sortedWorks().slice(0, 3).map(workItem).join("");
}

// Projects page: filter by type
const workList = document.getElementById("work-list");
if (workList) {
  const tabs = document.querySelectorAll("[data-filter]");
  const hashToFilter = { "#projects": "project", "#games": "game", "#tools": "tool" };
  const filterToHash = { project: "#projects", game: "#games", tool: "#tools" };

  function show(filter) {
    const items = sortedWorks().filter(w => filter === "all" || w.type === filter);
    workList.innerHTML = items.length
      ? items.map(workItem).join("")
      : `<li class="empty">No entries in this category yet.</li>`;
    tabs.forEach(t => t.setAttribute("aria-pressed", String(t.dataset.filter === filter)));
    const count = document.getElementById("work-count");
    if (count) count.textContent = `${items.length} ${items.length === 1 ? "entry" : "entries"}`;
  }

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const f = tab.dataset.filter;
      history.replaceState(null, "", filterToHash[f] || location.pathname);
      show(f);
    });
  });

  window.addEventListener("hashchange", () => show(hashToFilter[location.hash] || "all"));
  show(hashToFilter[location.hash] || "all");
}

// Footer year
document.querySelectorAll("[data-year]").forEach(el => (el.textContent = new Date().getFullYear()));

// Photo dialogs use native focus trapping, Escape dismissal, and focus restoration.
document.querySelectorAll("[data-photo-open]").forEach(trigger => {
  const dialog = document.getElementById(trigger.dataset.photoOpen);
  if (!dialog) return;
  trigger.addEventListener("click", () => dialog.showModal());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
});

// The supplied model contains only Dense/ReLU/softmax layers. Use its unmodified
// float32 weights directly; the small forward pass needs no library or server.
function denseDigitPredict(input, model, weights) {
  if (input.length !== model.layers[0].inputs) throw new Error("Unexpected input size");
  let values = input;
  for (const layer of model.layers) {
    const next = new Float64Array(layer.units);
    for (let output = 0; output < layer.units; output++) {
      let sum = weights[layer.biasOffset + output];
      for (let feature = 0; feature < layer.inputs; feature++) {
        sum += values[feature] * weights[layer.kernelOffset + feature * layer.units + output];
      }
      next[output] = layer.activation === "relu" ? Math.max(0, sum) : sum;
    }
    if (layer.activation === "softmax") {
      const maximum = Math.max(...next);
      let total = 0;
      for (let i = 0; i < next.length; i++) total += (next[i] = Math.exp(next[i] - maximum));
      for (let i = 0; i < next.length; i++) next[i] /= total;
    }
    values = next;
  }
  return Array.from(values);
}

async function initializeDigitDemo(root) {
  const canvas = root.querySelector("[data-digit-canvas]");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const preview = root.querySelector("[data-digit-preview]").getContext("2d");
  const status = root.querySelector("[data-digit-status]");
  const results = root.querySelector("[data-digit-results]");
  const recognizeButton = root.querySelector("[data-digit-recognize]");
  const sampleButton = root.querySelector("[data-digit-sample]");
  const modelUrl = new URL(root.dataset.modelUrl, document.baseURI);
  let model, weights, samples, sampleInput, pointer, sampleIndex = 0, revision = 0;

  function resetResults() {
    const empty = document.createElement("li");
    empty.className = "digit-demo__empty";
    empty.textContent = "Draw a digit to see the top three predictions.";
    results.replaceChildren(empty);
  }

  function showInput(input) {
    const image = preview.createImageData(28, 28);
    for (let i = 0; i < 784; i++) {
      const value = Math.round(input[i] * 255);
      image.data.set([value, value, value, 255], i * 4);
    }
    preview.putImageData(image, 0, 0);
  }

  function clear() {
    revision++;
    sampleInput = null;
    // Fixed white/black are model-input values, independent of the site's theme.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "black";
    context.lineWidth = 20;
    context.lineCap = context.lineJoin = "round";
    showInput(new Float32Array(784));
    resetResults();
    if (model && weights) status.textContent = "Ready. Draw one digit (0–9).";
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * canvas.width / bounds.width, y: (event.clientY - bounds.top) * canvas.height / bounds.height };
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    sampleInput = null;
    revision++;
    resetResults();
    const start = point(event);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(start.x + 0.01, start.y + 0.01);
    context.stroke();
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    const position = point(event);
    context.lineTo(position.x, position.y);
    context.stroke();
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(name, event => { if (pointer === event.pointerId) pointer = null; });
  }

  function normalizedDrawing() {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const index = (y * canvas.width + x) * 4;
        if (pixels[index] < 240) {
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
    }
    if (right < left) return null;
    const reduced = document.createElement("canvas");
    reduced.width = reduced.height = 28;
    const small = reduced.getContext("2d", { willReadFrequently: true });
    small.fillStyle = "white";
    small.fillRect(0, 0, 28, 28);
    small.imageSmoothingEnabled = true;
    small.imageSmoothingQuality = "high";
    const width = right - left + 1, height = bottom - top + 1;
    const scale = 20 / Math.max(width, height);
    small.drawImage(canvas, left, top, width, height, (28 - width * scale) / 2, (28 - height * scale) / 2, width * scale, height * scale);
    const rgba = small.getImageData(0, 0, 28, 28).data;
    const input = new Float32Array(784);
    let mass = 0, centerX = 0, centerY = 0;
    for (let i = 0; i < 784; i++) {
      input[i] = 1 - rgba[i * 4] / 255;
      mass += input[i]; centerX += (i % 28) * input[i]; centerY += Math.floor(i / 28) * input[i];
    }
    if (!mass) return null;
    const shiftX = Math.round(13.5 - centerX / mass), shiftY = Math.round(13.5 - centerY / mass);
    const centered = new Float32Array(784);
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
      const nx = x + shiftX, ny = y + shiftY;
      if (nx >= 0 && nx < 28 && ny >= 0 && ny < 28) centered[ny * 28 + nx] = input[y * 28 + x];
    }
    return centered;
  }

  function recognize(input) {
    if (!input) { status.textContent = "Draw a digit first, or choose Try a test digit."; return; }
    showInput(input);
    const predictions = denseDigitPredict(input, model, weights)
      .map((score, index) => ({ score, label: model.labels[index] }))
      .sort((a, b) => b.score - a.score).slice(0, 3);
    results.replaceChildren();
    for (const prediction of predictions) {
      const item = document.createElement("li");
      const heading = document.createElement("div");
      heading.className = "digit-demo__result-heading";
      const digit = document.createElement("strong");
      digit.textContent = `Digit ${prediction.label}`;
      const score = document.createElement("span");
      score.textContent = `${(prediction.score * 100).toFixed(1)}%`;
      const meter = document.createElement("meter");
      meter.min = 0; meter.max = 1; meter.value = prediction.score;
      meter.setAttribute("aria-label", `Digit ${prediction.label} probability`);
      heading.append(digit, score); item.append(heading, meter); results.append(item);
    }
    status.textContent = "Prediction ready. Your drawing stays on this device.";
  }

  root.querySelector("[data-digit-clear]").addEventListener("click", clear);
  recognizeButton.addEventListener("click", () => recognize(sampleInput || normalizedDrawing()));
  sampleButton.addEventListener("click", async () => {
    const request = ++revision;
    sampleButton.disabled = true;
    try {
      if (!samples) {
        const url = new URL(model.samples, modelUrl);
        url.searchParams.set("v", model.sourceSha256.slice(0, 12));
        const response = await fetch(url);
        if (!response.ok) throw new Error("Sample request failed");
        samples = await response.json();
      }
      if (request !== revision) return;
      const sample = samples[sampleIndex++ % samples.length];
      sampleInput = Float32Array.from(sample.pixels, value => value / 255);
      const image = preview.createImageData(28, 28);
      for (let i = 0; i < 784; i++) {
        const shade = 255 - sample.pixels[i];
        image.data.set([shade, shade, shade, 255], i * 4);
      }
      const source = document.createElement("canvas");
      source.width = source.height = 28;
      source.getContext("2d").putImageData(image, 0, 0);
      context.imageSmoothingEnabled = false;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      recognize(sampleInput);
      status.textContent = `MNIST test example loaded (label ${sample.label}).`;
    } catch (error) {
      if (request === revision) status.textContent = "Unable to load a test example. You can still draw your own digit.";
    } finally {
      sampleButton.disabled = false;
    }
  });

  clear();
  try {
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error("Model request failed");
    model = await response.json();
    if (model.format !== "dense-float32-v1" || model.labels.length !== 10) throw new Error("Unsupported model");
    const url = new URL(model.weights, modelUrl);
    url.searchParams.set("v", model.sourceSha256.slice(0, 12));
    const weightResponse = await fetch(url);
    if (!weightResponse.ok) throw new Error("Weight request failed");
    const buffer = await weightResponse.arrayBuffer();
    if (buffer.byteLength !== model.parameterCount * 4) throw new Error("Incomplete weights");
    const view = new DataView(buffer);
    weights = new Float32Array(model.parameterCount);
    for (let i = 0; i < weights.length; i++) weights[i] = view.getFloat32(i * 4, true);
    recognizeButton.disabled = sampleButton.disabled = false;
    status.textContent = "Ready. Draw one digit (0–9).";
  } catch (error) {
    status.textContent = "Unable to load the model. Please refresh the page to try again.";
  }
}

const digitDemo = document.querySelector("[data-digit-demo]");
if (digitDemo) initializeDigitDemo(digitDemo);

// Invoice numbers are strings: preserve leading zeros and award the highest tier once.
function parseInvoiceNumber(value) {
  const match = /^(?:([A-Z]{2}))?([0-9]{8})$/.exec(value.trim().toUpperCase());
  return match ? { prefix: match[1] || "", digits: match[2], id: (match[1] || "") + match[2] } : null;
}

function invoicePrize(number, draw) {
  if (!/^[0-9]{8}$/.test(number)) throw new Error("An invoice needs eight digits");
  if (draw.superPrize.includes(number)) return { name: "Super prize", amount: 10000000 };
  if (draw.specialPrize.includes(number)) return { name: "Special prize", amount: 2000000 };
  const tiers = [
    [8, "First prize", 200000], [7, "Second prize", 40000],
    [6, "Third prize", 10000], [5, "Fourth prize", 4000],
    [4, "Fifth prize", 1000], [3, "Sixth prize", 200]
  ];
  for (const [digits, name, amount] of tiers) {
    if (draw.firstPrizes.some(winner => number.slice(-digits) === winner.slice(-digits))) return { name, amount };
  }
  if (draw.extraSixth.includes(number.slice(-3))) return { name: "Additional sixth prize", amount: 200 };
  return { name: "No matching number prize", amount: 0 };
}

function invoiceAlreadyChecked(records, entry) {
  // A missing prefix cannot distinguish two otherwise identical invoice numbers.
  return records.some(record => record.digits === entry.digits && (!record.prefix || !entry.prefix || record.prefix === entry.prefix));
}

function validInvoiceDraw(draw) {
  const period = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(draw.period || "");
  if (!period || Number(period[1]) < 1912 || ![1, 3, 5, 7, 9, 11].includes(Number(period[2])) || Number(period[3]) !== Number(period[2]) + 1) return false;
  return ["superPrize", "specialPrize", "firstPrizes", "extraSixth"].every(key => {
    const list = draw[key];
    const pattern = key === "extraSixth" ? /^[0-9]{3}$/ : /^[0-9]{8}$/;
    return Array.isArray(list) && list.length <= 100 && (key === "extraSixth" || list.length > 0) && list.every(number => typeof number === "string" && pattern.test(number));
  });
}

async function initializeInvoiceChecker(root) {
  const find = selector => root.querySelector(selector);
  const form = find("[data-invoice-form]");
  const input = form.elements.invoice;
  const result = find("[data-invoice-result]");
  const settings = find("[data-invoice-settings]");
  const settingsStatus = find("[data-invoice-settings-status]");
  const restore = find("[data-invoice-restore]");
  const history = find("[data-invoice-history]");
  const currency = amount => `NT$${amount.toLocaleString("en-US")}`;
  let savedDraw, activeDraw, records = [];

  function renderHistory() {
    find("[data-invoice-total]").textContent = currency(records.reduce((sum, record) => sum + record.prize.amount, 0));
    find("[data-invoice-count]").textContent = records.length;
    history.replaceChildren();
    if (!records.length) {
      const empty = document.createElement("li");
      empty.textContent = "No invoices checked yet.";
      history.append(empty);
    }
    for (const record of records.slice().reverse()) {
      const item = document.createElement("li");
      item.textContent = `${record.id} · ${record.prize.name} · ${currency(record.prize.amount)}`;
      history.append(item);
    }
  }

  function selectDraw(draw, manual) {
    activeDraw = draw;
    records = [];
    renderHistory();
    input.value = "";
    input.removeAttribute("aria-invalid");
    result.textContent = "Ready. Check that your invoice belongs to the period shown above.";
    find("[data-invoice-period]").textContent = draw.label || draw.period;
    find("[data-invoice-source]").textContent = manual
      ? "Manual draw · numbers entered by you, not verified against the official sheet."
      : `Saved official draw · verified ${draw.verifiedAt} · this is not a live feed.`;
    const numbers = find("[data-invoice-draw]");
    numbers.replaceChildren();
    for (const [key, label, amount] of [["superPrize", "Super prize", 10000000], ["specialPrize", "Special prize", 2000000], ["firstPrizes", "First prizes", 200000], ["extraSixth", "Additional sixth prizes", 200]]) {
      if (!draw[key].length) continue;
      const group = document.createElement("div");
      const title = document.createElement("p");
      title.textContent = `${label} · ${currency(amount)}`;
      const values = document.createElement("strong");
      values.textContent = draw[key].join(" · ");
      group.append(title, values); numbers.append(group);
    }
    const notice = find("[data-invoice-notice]");
    notice.textContent = manual ? "Use only the numbers published for this invoice period. General number prizes only." : `Claim period: ${draw.claimStart} to ${draw.claimEnd}. For another invoice period, use Use another draw below.`;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Taipei" });
    if (!manual && today > draw.claimEnd) notice.textContent += " This saved draw's claim period has ended.";
    settings.elements.period.value = draw.period;
    for (const key of ["superPrize", "specialPrize", "firstPrizes", "extraSixth"]) settings.elements[key].value = draw[key].join(", ");
    find("[data-invoice-submit]").disabled = false;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!activeDraw) { result.textContent = "Load a draw or enter one manually first."; return; }
    const entry = parseInvoiceNumber(input.value);
    input.setAttribute("aria-invalid", String(!entry));
    if (!entry) { result.textContent = "Enter exactly 8 digits, optionally preceded by 2 English letters."; input.focus(); return; }
    if (invoiceAlreadyChecked(records, entry)) {
      result.textContent = `${entry.id} has already been checked. The total has not changed. Use different prefixes for distinct invoices with the same digits.`;
      return;
    }
    const prize = invoicePrize(entry.digits, activeDraw);
    records.push({ ...entry, prize });
    result.textContent = `${entry.id} · ${prize.name}${prize.amount ? ` · ${currency(prize.amount)} before tax` : " for this period"}.`;
    renderHistory();
    input.select();
  });

  find("[data-invoice-reset]").addEventListener("click", () => {
    records = []; renderHistory(); input.value = ""; input.removeAttribute("aria-invalid");
    result.textContent = "Session history and total cleared.";
  });
  settings.addEventListener("submit", event => {
    event.preventDefault();
    const draw = { period: settings.elements.period.value.trim() };
    for (const key of ["superPrize", "specialPrize", "firstPrizes", "extraSixth"]) {
      const value = settings.elements[key].value.trim();
      draw[key] = value ? [...new Set(value.split(/[\s,;，、]+/))] : [];
    }
    if (!validInvoiceDraw(draw)) {
      settingsStatus.textContent = "Enter a valid two-month period (YYYY-MM-MM, starting with an odd month), at least one 8-digit number per main prize, and only 3-digit numbers for additional sixth prizes. The active draw has not changed.";
      return;
    }
    draw.label = `${draw.period} · manual draw`;
    selectDraw(draw, true);
    settingsStatus.textContent = "Manual draw applied. Previous history cleared.";
  });
  restore.addEventListener("click", () => {
    if (!savedDraw) return;
    selectDraw(savedDraw, false);
    settingsStatus.textContent = "Saved official draw restored. Previous history cleared.";
  });

  try {
    const response = await fetch(new URL(root.dataset.drawUrl, document.baseURI), { cache: "no-cache" });
    if (!response.ok) throw new Error("Draw request failed");
    savedDraw = await response.json();
    if (!validInvoiceDraw(savedDraw) || !/^\d{4}-\d{2}-\d{2}$/.test(savedDraw.verifiedAt || "") || !/^\d{4}-\d{2}-\d{2}$/.test(savedDraw.claimStart || "") || !/^\d{4}-\d{2}-\d{2}$/.test(savedDraw.claimEnd || "")) throw new Error("Invalid saved draw");
    restore.disabled = false;
    // Do not overwrite a manual draw if it was entered while the download ran.
    if (!activeDraw) selectDraw(savedDraw, false);
  } catch (error) {
    savedDraw = null;
    if (!activeDraw) {
      find("[data-invoice-period]").textContent = "No saved draw available";
      find("[data-invoice-source]").textContent = "Unable to load the saved numbers. Use another draw to enter the official numbers manually.";
    }
  }
}

const invoiceChecker = document.querySelector("[data-invoice-checker]");
if (invoiceChecker) initializeInvoiceChecker(invoiceChecker);
