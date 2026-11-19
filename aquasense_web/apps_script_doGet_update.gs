/**
 * AQUASENSE - website data endpoint
 *
 * HOW TO USE
 *  1. In your Apps Script project, DELETE the old  doGet()  function at the bottom of Code.gs.
 *  2. Paste EVERYTHING from this file at the bottom of Code.gs (keep doPost and the rest).
 *  3. Change READ_TOKEN below to your own word/random text. It must be DIFFERENT from SECRET_TOKEN.
 *  4. Deploy > Manage deployments > pencil icon > Version: "New version" > Deploy.
 *     (The /exec URL stays the same.)
 *
 * The website only needs the READ token. Never put SECRET_TOKEN (the write token) in the website.
 */
const READ_TOKEN = 'CHANGE_ME_READ_TOKEN';

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Sheets may turn "2026-11-14 10:30:00" into a real date cell; always give the website plain text.
function timeText_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss');
  return String(v);
}

function doGet(e) {
  const p = (e && e.parameter) || {};

  if (p.action === 'tests') {
    if (p.token !== READ_TOKEN) return json_({ ok: false, error: 'bad token' });

    const limit = Math.max(1, Math.min(2000, parseInt(p.limit, 10) || 500));
    const sh    = getSheet_();
    const tz    = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    const last  = sh.getLastRow();

    let tests = [];
    if (last > 1) {
      const n = Math.min(limit, last - 1);                        // newest n rows
      const values = sh.getRange(last - n + 1, 1, n, HEADERS.length).getValues();
      tests = values.map(r => ({
        id: String(r[0]),
        time: timeText_(r[1], tz),
        timeSource: String(r[2]),
        device: String(r[3]),
        ph: r[4],
        tds: r[5],
        turbidity: r[6],
        temperature: r[7],
        dissolvedOxygen: r[8],
        ec: r[9],
        passed: r[10],
        verdict: String(r[11]),
        failed: String(r[12]),
        notes: String(r[13])
      }));
    }
    return json_({ ok: true, count: tests.length, tests: tests });
  }

  // plain visit in a browser
  return out_('AQUASENSE logger is running');
}
