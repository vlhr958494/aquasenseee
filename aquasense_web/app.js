// AQUASENSE website
// Landing: 5 most recent test days (+ "Show more" for all days, + date search).
// Click a day -> that day's tests with Total / Safe / Unsafe filters.

const TZ = (typeof CONFIG !== "undefined" && CONFIG.TIMEZONE) || "Asia/Manila";
const RECENT_COUNT = 5;
const DECIMALS = { ph: 2, tds: 0, turbidity: 2, temperature: 1, dissolvedOxygen: 2, ec: 0 };

// ---- PURE HELPERS START (no page access) ----------------------------------
const MONTHS = ["january", "february", "march", "april", "may", "june", "july",
                "august", "september", "october", "november", "december"];

function pad(n) { return String(n).padStart(2, "0"); }

// Understands "2026-11-12 22:35:05" and "Thu Nov 12 2026 22:35:05 GMT+0800 (...)".
function parseParts(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (m) return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6] };

  const dt = new Date(s.replace(/\s*\(.*\)\s*$/, ""));       // drop "(Standard na Oras sa Pilipinas)"
  if (isNaN(dt.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(dt);
  const o = {};
  parts.forEach(p => { o[p.type] = p.value; });
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second };
}

function dateLabel(p) {   // "November 12, 2026"  (no weekday)
  return new Date(Date.UTC(p.y, p.mo - 1, p.d)).toLocaleDateString("en-US", {
    timeZone: "UTC", year: "numeric", month: "long", day: "numeric",
  });
}

function clockLabel(p) {  // "10:35:05 PM"
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return h12 + ":" + pad(p.mi) + ":" + pad(p.s) + " " + (p.h >= 12 ? "PM" : "AM");
}

// Every spelling of a date a person might type into the search bar.
function searchText(p) {
  const long = MONTHS[p.mo - 1], short = long.slice(0, 3);
  const mm = pad(p.mo), dd = pad(p.d), m = p.mo, d = p.d, y = p.y;
  return [
    long + " " + d + ", " + y, short + " " + d + ", " + y, long + " " + dd,
    y + "-" + mm + "-" + dd,
    mm + "/" + dd + "/" + y, m + "/" + d + "/" + y, dd + "/" + mm + "/" + y, d + "/" + m + "/" + y,
    mm + "-" + dd + "-" + y, dd + "-" + mm + "-" + y,
  ].join(" ").toLowerCase();
}

function dayMatches(day, query) {
  const tokens = String(query || "").toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  return tokens.every(t => day.search.includes(t));
}

function buildDays(tests) {
  const map = new Map();
  tests.forEach(t => {
    const p = parseParts(t.time);
    const key = p ? p.y + "-" + pad(p.mo) + "-" + pad(p.d) : "unknown";
    const rec = Object.assign({}, t, {
      sortValue: p ? Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) : 0,
      timeLabel: p ? clockLabel(p) : "—",
      isSafe: String(t.verdict).toUpperCase() === "SAFE",
    });
    if (!map.has(key)) {
      map.set(key, { key: key, label: p ? dateLabel(p) : "Date unknown", search: p ? searchText(p) : "date unknown", tests: [] });
    }
    map.get(key).tests.push(rec);
  });
  const days = Array.from(map.values());
  days.forEach(d => d.tests.sort((a, b) => b.sortValue - a.sortValue));          // newest first
  days.sort((a, b) => a.key === "unknown" ? 1 : b.key === "unknown" ? -1 : (a.key < b.key ? 1 : -1));
  return days;
}

function fmt(value, decimals) {
  if (value === "" || value === null || value === undefined || isNaN(Number(value))) return null;
  return Number(value).toFixed(decimals);
}
// ---- PURE HELPERS END -----------------------------------------------------

const el = {
  status: document.getElementById("status"),
  refresh: document.getElementById("refresh"),
  homeView: document.getElementById("homeView"),
  dayView: document.getElementById("dayView"),
  listTitle: document.getElementById("listTitle"),
  daysCount: document.getElementById("daysCount"),
  dayGrid: document.getElementById("dayGrid"),
  homeMessage: document.getElementById("homeMessage"),
  search: document.getElementById("search"),
  dateBtn: document.getElementById("dateBtn"),
  datePick: document.getElementById("datePick"),
  moreBtn: document.getElementById("moreBtn"),
  moreText: document.getElementById("moreText"),
  moreChevron: document.getElementById("moreChevron"),
  dayTitle: document.getElementById("dayTitle"),
  dayMessage: document.getElementById("dayMessage"),
  rows: document.getElementById("rows"),
  tileAll: document.getElementById("tileAll"),
  tileSafe: document.getElementById("tileSafe"),
  tileUnsafe: document.getElementById("tileUnsafe"),
  cntAll: document.getElementById("cntAll"),
  cntSafe: document.getElementById("cntSafe"),
  cntUnsafe: document.getElementById("cntUnsafe"),
};

const state = { days: [], byKey: new Map(), filter: "all", showAll: false, query: "" };

function setStatus(text, kind) {
  el.status.textContent = text;
  el.status.className = "status " + (kind || "");
}

function showMessage(node, text, isError) {
  node.hidden = !text;
  node.textContent = text || "";
  node.className = "message" + (isError ? " err" : "");
}

/* ---------------- HOME (landing) ---------------- */
function renderDays() {
  const query = state.query.trim();
  const matches = state.days.filter(d => dayMatches(d, query));
  const shown = query || state.showAll ? matches : matches.slice(0, RECENT_COUNT);

  el.dayGrid.innerHTML = "";
  shown.forEach(day => {
    const a = document.createElement("a");
    a.className = "day-box";
    a.href = "#day=" + day.key;
    a.textContent = day.label;                  // only the complete date
    el.dayGrid.appendChild(a);
  });

  // headings
  const total = state.days.length;
  if (query) {
    el.listTitle.textContent = "Search results";
    el.daysCount.textContent = matches.length + (matches.length === 1 ? " day matches" : " days match") + " \u201C" + query + "\u201D";
  } else if (state.showAll) {
    el.listTitle.textContent = "All test days";
    el.daysCount.textContent = total + (total === 1 ? " day" : " days") + " with recorded tests. Select a day to see its results.";
  } else {
    el.listTitle.textContent = "Recent test days";
    el.daysCount.textContent = total
      ? "Showing the " + Math.min(RECENT_COUNT, total) + " most recent of " + total + (total === 1 ? " day." : " days.") + " Select a day to see its results."
      : "";
  }

  // messages
  if (!total) showMessage(el.homeMessage, "No tests have been logged yet. Run a test on the device and it will appear here.", false);
  else if (query && !matches.length) showMessage(el.homeMessage, "No tests found for that date. Try a format like November 12, 2026 or 2026-11-12.", false);
  else showMessage(el.homeMessage, "", false);

  // show more / show less
  const canToggle = !query && total > RECENT_COUNT;
  el.moreBtn.hidden = !canToggle;
  el.moreBtn.setAttribute("aria-expanded", String(state.showAll));
  el.moreText.textContent = state.showAll ? "Show less" : "Show more (" + (total - RECENT_COUNT) + " more " + (total - RECENT_COUNT === 1 ? "day" : "days") + ")";
  el.moreChevron.setAttribute("d", state.showAll ? "M6 15 L12 9 L18 15" : "M6 9 L12 15 L18 9");
}

function showHome() {
  document.body.classList.remove("in-day");
  el.dayView.hidden = true;
  el.homeView.hidden = false;
  renderDays();
}

/* ---------------- DAY ---------------- */
function cell(text, className) {
  const td = document.createElement("td");
  if (text === null || text === undefined || text === "") { td.textContent = "—"; td.className = "na"; }
  else { td.textContent = text; if (className) td.className = className; }
  return td;
}

function badgeCell(isSafe) {
  const td = document.createElement("td");
  const span = document.createElement("span");
  span.className = "badge " + (isSafe ? "safe" : "unsafe");
  span.textContent = isSafe ? "SAFE" : "UNSAFE";
  td.appendChild(span);
  return td;
}

function showDay(key) {
  const day = state.byKey.get(key);
  if (!day) { showHome(); return; }

  document.body.classList.add("in-day");
  el.homeView.hidden = true;
  el.dayView.hidden = false;
  el.dayTitle.textContent = day.label;

  const safeCount = day.tests.filter(t => t.isSafe).length;
  el.cntAll.textContent = day.tests.length;
  el.cntSafe.textContent = safeCount;
  el.cntUnsafe.textContent = day.tests.length - safeCount;
  el.tileAll.setAttribute("aria-pressed", String(state.filter === "all"));
  el.tileSafe.setAttribute("aria-pressed", String(state.filter === "safe"));
  el.tileUnsafe.setAttribute("aria-pressed", String(state.filter === "unsafe"));

  const list = day.tests.filter(t =>
    state.filter === "all" ? true : state.filter === "safe" ? t.isSafe : !t.isSafe);

  el.rows.innerHTML = "";
  list.forEach(t => {
    const tr = document.createElement("tr");
    tr.appendChild(cell(t.timeLabel));
    tr.appendChild(cell(fmt(t.ph, DECIMALS.ph)));
    tr.appendChild(cell(fmt(t.tds, DECIMALS.tds)));
    tr.appendChild(cell(fmt(t.turbidity, DECIMALS.turbidity)));
    tr.appendChild(cell(fmt(t.temperature, DECIMALS.temperature)));
    tr.appendChild(cell(fmt(t.dissolvedOxygen, DECIMALS.dissolvedOxygen)));
    tr.appendChild(cell(fmt(t.ec, DECIMALS.ec)));
    tr.appendChild(cell(t.passed === "" || t.passed === null ? null : t.passed + " / 6"));
    tr.appendChild(badgeCell(t.isSafe));
    tr.appendChild(cell(t.failed));
    el.rows.appendChild(tr);
  });

  showMessage(el.dayMessage,
    list.length ? "" : "No " + (state.filter === "safe" ? "SAFE" : "UNSAFE") + " tests on this day.", false);
}

/* ---------------- routing + events ---------------- */
function route() {
  const m = location.hash.match(/^#day=(.+)$/);
  if (m) showDay(decodeURIComponent(m[1])); else showHome();
}

window.addEventListener("hashchange", () => { state.filter = "all"; route(); window.scrollTo(0, 0); });
el.tileAll.addEventListener("click", () => { state.filter = "all"; route(); });
el.tileSafe.addEventListener("click", () => { state.filter = "safe"; route(); });
el.tileUnsafe.addEventListener("click", () => { state.filter = "unsafe"; route(); });

el.search.addEventListener("input", () => { state.query = el.search.value; renderDays(); });
el.moreBtn.addEventListener("click", () => { state.showAll = !state.showAll; renderDays(); });

// optional calendar picker (only shown where the browser supports it)
if (typeof HTMLInputElement !== "undefined" && typeof HTMLInputElement.prototype.showPicker === "function") {
  el.dateBtn.hidden = false;
  el.dateBtn.addEventListener("click", () => { try { el.datePick.showPicker(); } catch (e) { el.search.focus(); } });
  el.datePick.addEventListener("change", () => {
    const m = el.datePick.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return;
    const label = dateLabel({ y: +m[1], mo: +m[2], d: +m[3] });
    el.search.value = label;
    state.query = label;
    renderDays();
  });
}

/* ---------------- data ---------------- */
async function load() {
  el.refresh.disabled = true;
  setStatus("Loading…", "");
  try {
    const url = CONFIG.API_URL +
      "?action=tests&limit=" + encodeURIComponent(CONFIG.LIMIT) +
      "&token=" + encodeURIComponent(CONFIG.READ_TOKEN);

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("Server answered HTTP " + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error === "bad token"
      ? "The read token in config.js does not match READ_TOKEN in the Apps Script."
      : (data.error || "Unknown error from the script."));

    state.days = buildDays(data.tests);
    state.byKey = new Map(state.days.map(d => [d.key, d]));
    route();
    setStatus("Updated " + new Date().toLocaleTimeString(), "ok");
  } catch (err) {
    console.error(err);
    showMessage(el.homeMessage, "Could not load data. " + err.message +
      " Check config.js, that the script was redeployed as a NEW VERSION, and that access is set to Anyone.", true);
    setStatus("Connection problem", "err");
  } finally {
    el.refresh.disabled = false;
  }
}

el.refresh.addEventListener("click", load);
load();
setInterval(load, (CONFIG.REFRESH_SECONDS || 60) * 1000); 