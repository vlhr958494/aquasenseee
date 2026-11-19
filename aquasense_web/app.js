// AQUASENSE website
// Home = one box per test day. Click a day -> that day's tests, with Total / Safe / Unsafe filters.

const TZ = (typeof CONFIG !== "undefined" && CONFIG.TIMEZONE) || "Asia/Manila";
const DECIMALS = { ph: 2, tds: 0, turbidity: 2, temperature: 1, dissolvedOxygen: 2, ec: 0 };

// ---- PURE HELPERS START (no page access) ----------------------------------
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

function dateLabel(p) {   // "Thursday, November 12, 2026"
  return new Date(Date.UTC(p.y, p.mo - 1, p.d)).toLocaleDateString("en-US", {
    timeZone: "UTC", weekday: "long", year: "numeric", month: "long", day: "numeric",
  });
}

function clockLabel(p) {  // "10:35:05 PM"
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return h12 + ":" + pad(p.mi) + ":" + pad(p.s) + " " + (p.h >= 12 ? "PM" : "AM");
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
    if (!map.has(key)) map.set(key, { key: key, label: p ? dateLabel(p) : "Date unknown", tests: [] });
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
  dayGrid: document.getElementById("dayGrid"),
  daysCount: document.getElementById("daysCount"),
  homeMessage: document.getElementById("homeMessage"),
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

const state = { days: [], byKey: new Map(), filter: "all" };

function setStatus(text, kind) {
  el.status.textContent = text;
  el.status.className = "status " + (kind || "");
}

function showMessage(node, text, isError) {
  node.hidden = !text;
  node.textContent = text || "";
  node.className = "message" + (isError ? " err" : "");
}

/* ---------------- HOME ---------------- */
function showHome() {
  el.dayView.hidden = true;
  el.homeView.hidden = false;
  el.dayGrid.innerHTML = "";

  state.days.forEach(day => {
    const a = document.createElement("a");
    a.className = "day-box";
    a.href = "#day=" + day.key;
    a.textContent = day.label;                 // only the complete date
    el.dayGrid.appendChild(a);
  });

  el.daysCount.textContent = state.days.length
    ? state.days.length + (state.days.length === 1 ? " day" : " days") + " with recorded tests. Select a day to see its results."
    : "";
  showMessage(el.homeMessage,
    state.days.length ? "" : "No tests have been logged yet. Run a test on the device and it will appear here.", false);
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

/* ---------------- routing ---------------- */
function route() {
  const m = location.hash.match(/^#day=(.+)$/);
  if (m) showDay(decodeURIComponent(m[1])); else showHome();
}

window.addEventListener("hashchange", () => { state.filter = "all"; route(); window.scrollTo(0, 0); });
el.tileAll.addEventListener("click", () => { state.filter = "all"; route(); });
el.tileSafe.addEventListener("click", () => { state.filter = "safe"; route(); });
el.tileUnsafe.addEventListener("click", () => { state.filter = "unsafe"; route(); });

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