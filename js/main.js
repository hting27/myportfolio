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
