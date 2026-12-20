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
        <span class="work__type">${TYPE_LABEL[w.type]}${w.pinned ? `<span class="work__pin">Pinned</span>` : ""}</span>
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

// ---------- YouBike availability forecast: model inference (no DOM) ----------
// Gradient-boosted tree models exported from scikit-learn (data/youbike-model.json).
// Each split sends a value left when value <= threshold; a missing value follows the
// stored missing-value direction, exactly as HistGradientBoosting does.
function youbikeBytes(base64) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}

function youbikeUnpackTrees(spec) {
  const sizes = new Uint32Array(youbikeBytes(spec.sizes));
  const offsets = new Uint32Array(sizes.length);
  for (let i = 1; i < sizes.length; i++) offsets[i] = offsets[i - 1] + sizes[i - 1];
  return {
    baseline: spec.baseline,
    offsets,
    feature: new Int8Array(youbikeBytes(spec.feature)),
    missingLeft: new Uint8Array(youbikeBytes(spec.missingLeft)),
    left: new Uint16Array(youbikeBytes(spec.left)),
    right: new Uint16Array(youbikeBytes(spec.right)),
    value: new Float64Array(youbikeBytes(spec.value))
  };
}

function youbikeRawScore(trees, x) {
  let total = trees.baseline;
  for (let t = 0; t < trees.offsets.length; t++) {
    const offset = trees.offsets[t];
    let node = 0;
    let f = trees.feature[offset];
    while (f !== -1) {
      const v = x[f];
      const goLeft = v === null || v === undefined || Number.isNaN(v) ? trees.missingLeft[offset + node] === 1 : v <= trees.value[offset + node];
      node = goLeft ? trees.left[offset + node] : trees.right[offset + node];
      f = trees.feature[offset + node];
    }
    total += trees.value[offset + node];
  }
  return total;
}

function youbikeUnpackModel(json) {
  const models = {};
  for (const mode of Object.keys(json.models)) {
    models[mode] = {};
    for (const h of Object.keys(json.models[mode])) {
      const m = json.models[mode][h];
      models[mode][h] = { base: m.base, reg: youbikeUnpackTrees(m.reg), clf: youbikeUnpackTrees(m.clf) };
    }
  }
  return { models, features: json.features, horizons: json.horizons, stationHour: json.stationHour, dataRange: json.dataRange, backtestTestRange: json.backtestTestRange };
}

// Returns the predicted count h minutes ahead and the probability that it is at least 1.
function youbikePredict(model, mode, h, x, current, total) {
  const m = model.models[mode][String(h)];
  const change = youbikeRawScore(m.reg, x);
  const upper = Number.isFinite(total) ? total : Infinity;
  const count = Math.min(Math.max(current + change, 0), upper);
  const probability = 1 / (1 + Math.exp(-youbikeRawScore(m.clf, x)));
  return { count, probability };
}

// Features in the same order and definition as the Python project (features.py).
// history: [{ slot, data: { sno: [bikes, docks] } }], slot = minutes since epoch, floored to 5 minutes.
const YOUBIKE_GRID_MIN = 5;

function youbikeTaipeiParts(slot) {
  // Taiwan has no daylight saving time: Asia/Taipei is always UTC+8.
  const d = new Date((slot + 8 * 60) * 60000);
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  const weekday = (d.getUTCDay() + 6) % 7; // Monday = 0, as in pandas
  return { minutes, hour: d.getUTCHours(), weekday };
}

function youbikeFeatures(mode, station, slot, history, stationHour, weather) {
  const t = youbikeTaipeiParts(slot);
  const past = (minutes, index) => {
    const snapshot = history.find(h => h.slot === slot - minutes);
    const value = snapshot && snapshot.data[station.sno] ? snapshot.data[station.sno][index] : null;
    return value === null || value === undefined ? NaN : value;
  };
  const ratio = (value, total) => (total ? value / total : NaN);
  const habit = stationHour[station.sno];
  const tod = [Math.sin(2 * Math.PI * t.minutes / 1440), Math.cos(2 * Math.PI * t.minutes / 1440)];
  const common = [t.weekday, t.weekday >= 5 ? 1 : 0];
  if (mode === "rent") {
    const mean = habit && habit[0][t.hour] !== null ? habit[0][t.hour] : station.bikes;
    return [station.bikes, station.total, ratio(station.bikes, station.total),
      station.bikes - past(10, 0), station.bikes - past(30, 0), station.bikes - past(60, 0),
      ...tod, ...common, mean, weather.temp, weather.precip];
  }
  const mean = habit && habit[1][t.hour] !== null ? habit[1][t.hour] : station.docks;
  return [station.docks, station.bikes, station.total, ratio(station.docks, station.total),
    station.docks - past(10, 1), station.docks - past(30, 1), station.docks - past(60, 1),
    ...tod, ...common, mean, weather.temp, weather.precip];
}

function youbikeDistance(a, b) {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k);
  const y = (b.lat - a.lat) * k;
  return 6371000 * Math.sqrt(x * x + y * y);
}

function youbikeStations(json) {
  const list = Array.isArray(json) ? json : Object.values(json.retVal || json);
  const number = v => (v === null || v === undefined || v === "" ? NaN : Number(v));
  return list
    .filter(s => String(s.act ?? "1") === "1" && s.sno)
    .map(s => ({
      sno: String(s.sno),
      name: String(s.snaen || s.sna || "").replace(/^YouBike2\.0_/, "").trim(),
      nameZh: String(s.sna || "").replace(/^YouBike2\.0_/, "").trim(),
      area: String(s.sareaen || s.sarea || ""),
      areaZh: String(s.sarea || ""),
      total: number(s.total ?? s.Quantity ?? s.tot),
      bikes: number(s.available_rent_bikes ?? s.sbi),
      docks: number(s.available_return_bikes ?? s.bemp),
      lat: number(s.latitude ?? s.lat),
      lng: number(s.longitude ?? s.lng)
    }))
    .filter(s => Number.isFinite(s.bikes));
}

async function initializeYoubikeTool(root) {
  const find = selector => root.querySelector(selector);
  const status = find("[data-youbike-status]");
  const form = find("[data-youbike-search]");
  const input = form.elements.station;
  const submit = form.querySelector("button[type=submit]");
  const locate = find("[data-youbike-locate]");
  const nearbyList = find("[data-youbike-nearby]");
  const result = find("[data-youbike-result]");
  const HISTORY_KEY = "youbike-history-v1";
  const STATION_KEY = "youbike-last-station";
  const TEXT = {
    rent: { thing: "bike", things: "bikes", nowLabel: n => `${n === 1 ? "bike" : "bikes"} available now`, prob: "Chance of a bike", count: "Expected bikes",
      good: "A bike is likely", mid: "Possible, but not guaranteed", bad: "Consider another station", none: "No nearby station is more likely to have a bike." },
    return: { thing: "free dock", things: "free docks", nowLabel: n => `${n === 1 ? "free dock" : "free docks"} now`, prob: "Chance of a free dock", count: "Expected free docks",
      good: "A free dock is likely", mid: "Possible, but not guaranteed", bad: "Consider another station", none: "No nearby station is more likely to have a free dock." }
  };
  const store = {
    get(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage may be unavailable */ } }
  };
  let model = null;
  let stations = [];
  let bySno = new Map();
  let slot = 0;
  let history = [];
  let weather = { temp: NaN, precip: NaN };
  let mode = "rent";
  let horizon = 20;
  let current = null;
  const forecasts = new Map(); // `${mode}:${sno}` -> { 10: {count, probability}, ... }

  const pctValue = p => Math.min(99, Math.max(1, Math.round(p * 100))); // never show 0% or 100%
  const pct = p => `${pctValue(p)}%`;
  const level = p => (p >= 0.8 ? "good" : p >= 0.5 ? "mid" : "bad");
  const both = (en, zh) => (en && zh && en !== zh ? `${en} · ${zh}` : en || zh);
  const label = s => `${both(s.name, s.nameZh)} (${s.area})`;
  const clock = minutesAhead => {
    const t = youbikeTaipeiParts(slot + minutesAhead);
    return `${String(Math.floor(t.minutes / 60)).padStart(2, "0")}:${String(t.minutes % 60).padStart(2, "0")}`;
  };

  function forecast(station, m = mode) {
    const key = `${m}:${station.sno}`;
    if (forecasts.has(key)) return forecasts.get(key);
    const x = youbikeFeatures(m, station, slot, history, model.stationHour, weather);
    const now = m === "rent" ? station.bikes : station.docks;
    const out = {};
    for (const h of model.horizons) out[h] = youbikePredict(model, m, h, x, now, station.total);
    out.hasHistory = [x[m === "rent" ? 3 : 4], x[m === "rent" ? 4 : 5], x[m === "rent" ? 5 : 6]].filter(Number.isFinite).length;
    forecasts.set(key, out);
    return out;
  }

  function render() {
    if (!current) return;
    const s = bySno.get(current);
    if (!s) { result.hidden = true; return; }
    const text = TEXT[mode];
    const f = forecast(s);
    const now = mode === "rent" ? s.bikes : s.docks;
    result.hidden = false;
    find("[data-youbike-area]").textContent = both(s.area, s.areaZh);
    find("[data-youbike-name]").textContent = both(s.name, s.nameZh);
    find("[data-youbike-now]").textContent = Number.isFinite(now) ? now : "—";
    find("[data-youbike-now-label]").textContent = `${text.nowLabel(now)}${Number.isFinite(s.total) ? ` · ${s.total} docks in total` : ""}`;
    root.querySelectorAll("[data-youbike-horizon]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.youbikeHorizon) === horizon)));
    const p = f[horizon].probability;
    const verdict = find("[data-youbike-verdict]");
    verdict.dataset.level = level(p);
    find("[data-youbike-pct]").textContent = pct(p);
    find("[data-youbike-verdict-title]").textContent = text[level(p)];
    find("[data-youbike-verdict-detail]").textContent = `Chance of at least one ${text.thing} at ${clock(horizon)}, about ${f[horizon].count.toFixed(1)} expected.`;
    find("[data-youbike-table-caption]").textContent = `Forecast from the ${clock(0)} reading`;
    find("[data-youbike-prob-head]").textContent = text.prob;
    find("[data-youbike-count-head]").textContent = text.count;
    find("[data-youbike-forecast]").innerHTML = model.horizons.map(h =>
      `<tr${h === horizon ? ' class="is-selected"' : ""}><td>In ${h} min (${clock(h)})</td><td>${pct(f[h].probability)}</td><td>${f[h].count.toFixed(1)}</td></tr>`).join("");

    const alternatives = Number.isFinite(s.lat) ? stations
      .filter(o => o.sno !== s.sno && Number.isFinite(o.lat))
      .map(o => ({ o, d: youbikeDistance(s, o) }))
      .filter(a => a.d <= 800)
      .map(a => ({ ...a, p: forecast(a.o)[horizon].probability }))
      .filter(a => pctValue(a.p) > pctValue(p)) // only stations that look better at the shown precision
      .sort((a, b) => b.p - a.p || a.d - b.d)
      .slice(0, 3) : [];
    find("[data-youbike-alt-title]").textContent = `Nearby alternatives within 800 m, more likely in ${horizon} min`;
    const alts = find("[data-youbike-alts]");
    alts.innerHTML = "";
    if (!alternatives.length) {
      const li = document.createElement("li");
      li.textContent = text.none;
      alts.append(li);
    }
    for (const a of alternatives) {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = both(a.o.name, a.o.nameZh);
      button.addEventListener("click", () => select(a.o.sno));
      const meta = document.createElement("span");
      const minutes = Math.max(1, Math.round(a.d / 80));
      meta.textContent = `${pct(a.p)} · ${Math.round(a.d)} m, about ${minutes} min walk`;
      li.append(button, meta);
      alts.append(li);
    }
    find("[data-youbike-history-note]").textContent = f.hasHistory === 3
      ? "Recent-change features use readings this browser saved over the past hour."
      : "This browser has not saved a full hour of readings yet, so some recent-change features are treated as missing. Forecasts use more history the longer this page stays open.";
  }

  function select(sno) {
    if (!bySno.has(sno)) return;
    current = sno;
    store.set(STATION_KEY, sno);
    input.value = label(bySno.get(sno));
    nearbyList.hidden = true;
    render();
  }

  function setMode(m) {
    mode = m;
    root.querySelectorAll("[data-youbike-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.youbikeMode === m)));
    render();
  }

  async function refreshLive() {
    const response = await fetch(root.dataset.liveUrl, { cache: "no-store" });
    if (!response.ok) throw new Error("Live data request failed");
    const list = youbikeStations(await response.json());
    if (!list.length) throw new Error("No stations in live data");
    try {
      const w = await (await fetch(root.dataset.weatherUrl, { cache: "no-store" })).json();
      const temp = Number(w.current?.temperature_2m);
      const precip = Number(w.current?.precipitation);
      weather = { temp: Number.isFinite(temp) ? temp : NaN, precip: Number.isFinite(precip) ? precip : NaN };
    } catch (e) {
      weather = { temp: NaN, precip: NaN }; // weather is optional; the trees route missing values
    }
    slot = Math.floor(Date.now() / 60000 / YOUBIKE_GRID_MIN) * YOUBIKE_GRID_MIN;
    stations = list.sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
    bySno = new Map(stations.map(s => [s.sno, s]));
    const data = {};
    for (const s of stations) data[s.sno] = [s.bikes, Number.isFinite(s.docks) ? s.docks : null];
    history = store.get(HISTORY_KEY, []).filter(h => h && Number.isFinite(h.slot) && h.slot < slot && h.slot >= slot - 60);
    store.set(HISTORY_KEY, [...history, { slot, data }]);
    forecasts.clear();
    const datalist = root.querySelector("datalist") || document.getElementById(input.getAttribute("list"));
    datalist.innerHTML = stations.map(s => `<option value="${label(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></option>`).join("");
    status.textContent = `Live data from ${clock(0)} Taipei time · ${stations.length.toLocaleString("en-US")} stations.`;
    render();
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const q = input.value.trim().toLowerCase();
    if (!q) return;
    const exact = stations.find(s => label(s).toLowerCase() === q);
    const match = exact || stations.find(s => label(s).toLowerCase().includes(q));
    if (match) select(match.sno);
    else status.textContent = "No station matches that search. Try part of the name or the district.";
  });
  input.addEventListener("change", () => {
    const s = stations.find(o => label(o) === input.value);
    if (s) select(s.sno);
  });
  root.querySelectorAll("[data-youbike-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.youbikeMode)));
  root.querySelectorAll("[data-youbike-horizon]").forEach(b => b.addEventListener("click", () => { horizon = Number(b.dataset.youbikeHorizon); render(); }));
  locate.addEventListener("click", () => {
    if (!navigator.geolocation) { status.textContent = "Location is not available in this browser. Search for a station instead."; return; }
    locate.disabled = true;
    navigator.geolocation.getCurrentPosition(position => {
      locate.disabled = false;
      const here = { lat: position.coords.latitude, lng: position.coords.longitude };
      const near = stations.filter(s => Number.isFinite(s.lat)).map(s => ({ s, d: youbikeDistance(here, s) })).sort((a, b) => a.d - b.d).slice(0, 5);
      nearbyList.innerHTML = "";
      for (const n of near) {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = both(n.s.name, n.s.nameZh);
        button.addEventListener("click", () => select(n.s.sno));
        const meta = document.createElement("span");
        meta.textContent = `${n.d < 1000 ? `${Math.round(n.d)} m` : `${(n.d / 1000).toFixed(1)} km`} · ${pct(forecast(n.s)[horizon].probability)} in ${horizon} min`;
        li.append(button, meta);
        nearbyList.append(li);
      }
      nearbyList.hidden = false;
    }, () => {
      locate.disabled = false;
      status.textContent = "Location permission was not granted. Search for a station instead.";
    }, { timeout: 8000 });
  });

  try {
    const response = await fetch(new URL(root.dataset.modelUrl, document.baseURI));
    if (!response.ok) throw new Error("Model request failed");
    model = youbikeUnpackModel(await response.json());
  } catch (e) {
    status.textContent = "The forecast model could not be loaded. Reload the page to try again.";
    return;
  }
  try {
    await refreshLive();
  } catch (e) {
    status.textContent = "Taipei's live YouBike data is unavailable right now, so forecasts cannot be shown. Try again in a few minutes.";
    return;
  }
  input.disabled = false;
  submit.disabled = false;
  locate.disabled = false;
  const saved = store.get(STATION_KEY, null);
  if (saved && bySno.has(saved)) select(saved);
  setInterval(() => {
    if (document.visibilityState === "visible") refreshLive().catch(() => {
      status.textContent = "Live data could not be refreshed. The forecast shown is from the last successful update.";
    });
  }, 120000);
}

const youbikeTool = document.querySelector("[data-youbike-tool]");
if (youbikeTool) initializeYoubikeTool(youbikeTool);

// ===== Email to Professor Helper =====
// Code fills in the fixed parts of the email; a small LLM (Qwen3 0.6B, run in the browser
// with Transformers.js) rewrites only the student's note into the middle paragraph.
const EMAIL_TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
const EMAIL_OPENCC_URL = "https://cdn.jsdelivr.net/npm/opencc-js@1.4.2/dist/esm/cn2t.js";
const EMAIL_MODEL_ID = "onnx-community/Qwen3-0.6B-ONNX";

const EMAIL_PURPOSES = {
  leave: { subject: "請假申請", label: "請假" },
  extension: { subject: "作業延後繳交詢問", label: "延後繳交作業" },
  grade: { subject: "成績疑問請教", label: "詢問成績" },
  meeting: { subject: "預約面談時間", label: "預約和老師面談" },
  question: { subject: "課程問題請教", label: "請教課程問題" },
  other: { subject: "來信請教", label: "其他事情" }
};

const EMAIL_SYSTEM_PROMPT = [
  "你是協助台灣大學生寫 email 給教授的助理。請把學生的口語內容改寫成一段正式、禮貌、簡潔的繁體中文 email 正文。",
  "規則：",
  "1. 只寫正文。不要寫稱謂（例如「教授您好」），不要自我介紹，不要寫「敬祝教安」，不要署名。",
  "2. 保留學生提到的每一個事實（日期、原因、作業名稱、請求）。",
  "3. 不要加入學生沒有說的事實，例如日期、理由或證明文件。",
  "4. 句子要完整通順，用二到四句話，語氣客氣但不卑微，不使用網路用語或表情符號，最後清楚說出希望老師怎麼回覆。"
].join("\n");

// One worked example per purpose. Tests showed the model copies wording from examples,
// so each example uses a different situation from what students typically write.
const EMAIL_EXAMPLES = {
  leave: ["12 月 5 日要去醫院回診 沒辦法去上課 可以請假嗎", "因 12 月 5 日需要前往醫院回診，無法出席當天的課程，特此向您請假，懇請老師准假。"],
  extension: ["這週一直發燒 程式作業三來不及寫完 可以晚兩天交嗎", "由於這週持續發燒，程式作業三未能如期完成，想請問老師是否能讓我延後兩天繳交。"],
  grade: ["小考二的分數好像少算了五分 想請老師幫忙確認", "小考二的成績似乎少計了五分，想請老師協助確認，謝謝老師。"],
  meeting: ["想約老師時間討論期末專題 我週三下午有空", "想與老師約時間討論期末專題，我週三下午有空，不知老師是否方便。"],
  question: ["作業二的第三題看不太懂 是要用迴圈寫嗎", "關於作業二的第三題，我對題意不太確定，想請教老師這一題是否需要使用迴圈完成。"],
  other: ["上次上課把水壺忘在教室了 老師有看到嗎", "上次上課時我將水壺遺留在教室，想請問老師是否有看到。"]
};

// Remove the opening address and internet slang that confused the model in tests.
function emailPrepareNotes(notes) {
  return notes
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\b(QQ|XD+|LOL|orz)\b/gi, " ")
    .replace(/^\s*(老師|教授)[，,、！!~～\s]*/, "")
    .replace(/^(抱歉|不好意思|對不起)(啦|喔|哦|耶)?[，,！!~～\s]*/, "$1，")
    .replace(/(哈){2,}|[~～]+/g, " ")
    .replace(/(禮拜|星期|周)(?=[一二三四五六日天])/g, "週")
    .replace(/\s+/g, " ")
    .trim();
}

function emailMessages(purposeKey, notes) {
  const ask = (key, text) => `信件目的：${EMAIL_PURPOSES[key].label}\n學生想說的話：${text} /no_think`;
  const second = purposeKey === "question" ? "leave" : "question";
  const messages = [{ role: "system", content: EMAIL_SYSTEM_PROMPT }];
  for (const key of [purposeKey, second]) {
    messages.push({ role: "user", content: ask(key, EMAIL_EXAMPLES[key][0]) }, { role: "assistant", content: EMAIL_EXAMPLES[key][1] });
  }
  messages.push({ role: "user", content: ask(purposeKey, emailPrepareNotes(notes)) });
  return messages;
}

function emailStripThinking(text) {
  return text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
}

function emailCleanParagraph(text) {
  const lines = text.replace(/\r/g, "").split("\n").map(l => l.trim());
  const kept = [];
  for (const line of lines) {
    if (!line) { if (kept.length && kept[kept.length - 1] !== "") kept.push(""); continue; }
    if (/^(敬祝|此致|祝您|祝老師|順頌)/.test(line)) break;
    if (/(敬上|謹上|拜上)$/.test(line) || /^(學生|Best|Regards)/i.test(line)) break;
    if (/^(教安|順心|平安|安好)[。！]?$/.test(line)) break;
    if (/(教授|老師|您)好[，,：:！!。]?$/.test(line) && line.length <= 12) continue;
    if (/^(主旨|標題|Subject)[：:]/i.test(line)) continue;
    kept.push(line.replace(/^(正文|內容)[：:]\s*/, ""));
  }
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  return kept.join("\n").trim();
}

function emailAssemble(f, paragraph) {
  const p = EMAIL_PURPOSES[f.purpose];
  const who = [f.dept, f.name].filter(Boolean).join(" ");
  const idPart = f.sid ? `（學號 ${f.sid}）` : "";
  const subjectParts = [f.course ? `【${f.course}】` : "", p.subject, who || f.sid ? `－${[f.dept, f.name, f.sid].filter(Boolean).join(" ")}` : ""];
  const intro = `我是${who || "【姓名】"}${idPart}${f.course ? `，目前修習您開設的「${f.course}」` : ""}。`;
  const body = [
    `${f.prof || "【姓氏】"}${f.title}您好：`,
    "",
    intro,
    "",
    paragraph,
    "",
    "感謝老師撥冗閱讀，如需補充資料，也請不吝告知。",
    "",
    "敬祝",
    "教安",
    "",
    `學生 ${f.name || "【姓名】"} 敬上`,
    [f.dept, f.sid ? `學號 ${f.sid}` : ""].filter(Boolean).join("　")
  ].join("\n").trim();
  return { subject: subjectParts.join(""), body };
}

// Dates and numbers the student wrote must survive the rewrite unchanged.
function emailMissingFacts(notes, paragraph) {
  const facts = emailPrepareNotes(notes).match(/[上下這本]?週[一二三四五六日天]|\d+/g) || [];
  return [...new Set(facts)].filter(fact => !paragraph.includes(fact));
}

function emailChecks(f, paragraph) {
  const checks = [];
  const missing = emailMissingFacts(f.notes, paragraph);
  if (missing.length) checks.push(`The email may have changed or dropped a date or number you wrote: ${missing.join("、")}. Check it, or try another version.`);
  if (!f.prof) checks.push("Add the professor’s family name.");
  if (!f.name) checks.push("Add your name.");
  if (!f.sid) checks.push("Add your student ID; professors usually look you up by it.");
  if (!f.course) checks.push("Add the course name so the professor knows which class you mean.");
  const hasDate = /\d|[一二三四五六七八九十]月|週|周|星期|禮拜|今天|明天|後天|下週|下周|這週|本週|日期/.test(f.notes);
  if ((f.purpose === "leave" || f.purpose === "extension" || f.purpose === "meeting") && !hasDate) {
    checks.push("Your note has no date or time. Add when you will be absent, the new deadline you hope for, or times you are free.");
  }
  if (/【[^】]*】/.test(paragraph)) checks.push("Replace the parts in 【】 with real details.");
  if (/[哈啦喔欸耶嗎啊]{2,}|XD|\bLOL\b|[\u{1F300}-\u{1FAFF}]/u.test(paragraph)) checks.push("The paragraph still sounds casual. Try another version or edit it.");
  return checks;
}

function initializeEmailHelper(root) {
  const find = sel => root.querySelector(sel);
  const form = find("[data-email-form]");
  const status = find("[data-email-status]");
  const progress = find("[data-email-progress]");
  const generateBtn = find("[data-email-generate]");
  const againBtn = find("[data-email-again]");
  const result = find("[data-email-result]");
  const subjectEl = find("[data-email-subject]");
  const bodyEl = find("[data-email-body]");
  const checksEl = find("[data-email-checks]");
  const copyBtn = find("[data-email-copy]");
  const mailto = find("[data-email-mailto]");

  let generator = null;
  let loadedModel = "";
  let lib = null;
  let toTraditional = text => text;
  let busy = false;

  async function webgpuInfo() {
    if (!navigator.gpu) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      return adapter ? { f16: adapter.features.has("shader-f16") } : null;
    } catch { return null; }
  }

  async function loadModel(modelId) {
    if (generator && loadedModel === modelId) return;
    if (!lib) {
      status.textContent = "Loading the libraries…";
      lib = await import(EMAIL_TRANSFORMERS_URL);
      try {
        const OpenCC = await import(EMAIL_OPENCC_URL);
        toTraditional = OpenCC.Converter({ from: "cn", to: "twp" });
      } catch { /* conversion is a safeguard; keep going without it */ }
    }
    const gpu = await webgpuInfo();
    const device = gpu ? "webgpu" : "wasm";
    const dtype = gpu ? (gpu.f16 ? "q4f16" : "q4") : "q4";
    const files = new Map();
    progress.hidden = false;
    progress.value = 0;
    status.textContent = `Downloading the model (${device === "webgpu" ? "WebGPU" : "WebAssembly, slower"}). This happens only once.`;
    generator = await lib.pipeline("text-generation", modelId, {
      device, dtype,
      progress_callback: info => {
        if (info.status === "progress" && info.total) {
          files.set(info.file, [info.loaded, info.total]);
          let loaded = 0, total = 0;
          for (const [l, t] of files.values()) { loaded += l; total += t; }
          progress.value = Math.round((loaded / total) * 100);
          status.textContent = `Downloading the model: ${Math.round(loaded / 1e6)} of ${Math.round(total / 1e6)} MB`;
        }
      }
    });
    loadedModel = modelId;
    progress.hidden = true;
  }

  function readForm() {
    const data = new FormData(form);
    const get = k => String(data.get(k) || "").trim();
    return { prof: get("prof"), title: get("title"), course: get("course"), purpose: get("purpose"), name: get("name"), sid: get("sid"), dept: get("dept"), notes: get("notes") };
  }

  function show(f, paragraph) {
    const email = emailAssemble(f, paragraph);
    subjectEl.textContent = email.subject;
    bodyEl.value = email.body;
    const checks = emailChecks(f, paragraph);
    checksEl.innerHTML = "";
    for (const c of checks) {
      const li = document.createElement("li");
      li.textContent = c;
      checksEl.append(li);
    }
    checksEl.hidden = checks.length === 0;
    result.hidden = false;
  }

  async function run(sample) {
    if (busy) return;
    const f = readForm();
    if (!f.notes) { status.textContent = "Write what you want to say first."; form.notes.focus(); return; }
    busy = true;
    generateBtn.disabled = againBtn.disabled = true;
    try {
      await loadModel(EMAIL_MODEL_ID);
      status.textContent = "Writing…";
      const messages = emailMessages(f.purpose, f.notes);
      let streamed = "";
      const streamer = new lib.TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: piece => { streamed += piece; show(f, toTraditional(emailStripThinking(streamed)) || "…"); }
      });
      const started = performance.now();
      const output = await generator(messages, {
        max_new_tokens: 200,
        do_sample: sample,
        temperature: sample ? 0.7 : undefined,
        top_p: sample ? 0.8 : undefined,
        streamer
      });
      const raw = output[0].generated_text.at(-1).content;
      const paragraph = emailCleanParagraph(toTraditional(emailStripThinking(raw)));
      show(f, paragraph || "【模型沒有產生內容，請再試一次或自行填寫】");
      status.textContent = `Done in ${((performance.now() - started) / 1000).toFixed(1)} seconds. You can edit the body before copying it.`;
    } catch (err) {
      progress.hidden = true;
      status.textContent = `Something went wrong: ${err.message || err}`;
    } finally {
      busy = false;
      generateBtn.disabled = false;
      againBtn.disabled = !generator;
    }
  }

  form.addEventListener("submit", e => { e.preventDefault(); run(false); });
  againBtn.addEventListener("click", () => run(true));

  copyBtn.addEventListener("click", async () => {
    const text = `${subjectEl.textContent}\n\n${bodyEl.value}`;
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied";
    } catch {
      bodyEl.select();
      copyBtn.textContent = "Press Ctrl+C to copy";
    }
    setTimeout(() => (copyBtn.textContent = "Copy subject and body"), 2000);
  });

  mailto.addEventListener("click", () => {
    mailto.href = `mailto:?subject=${encodeURIComponent(subjectEl.textContent)}&body=${encodeURIComponent(bodyEl.value)}`;
  });
}

const emailHelper = document.querySelector("[data-email-helper]");
if (emailHelper) initializeEmailHelper(emailHelper);
