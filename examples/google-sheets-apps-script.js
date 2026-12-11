/**
 * Send GeoLeads results straight to a Google Sheet, with no API keys.
 *
 * 1. Open your sheet → Extensions → Apps Script, paste this file, save.
 * 2. Deploy → New deployment → Web app → "Execute as: Me", "Who has access: Anyone" → Deploy.
 * 3. Copy the web app URL and run:
 *      geoleads "cafes in Pune" -l 20 --webhook "https://script.google.com/macros/s/XXXX/exec"
 */
const COLUMNS = ['name', 'score', 'scoreReasons', 'category', 'rating', 'reviews', 'phoneIntl', 'whatsapp',
  'email', 'website', 'websiteStatus', 'address', 'city', 'mapsUrl', 'instagram', 'facebook'];

function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) sheet.appendRow(COLUMNS);
  const rows = body.leads.map((lead) => COLUMNS.map((c) => lead[c] ?? ''));
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, COLUMNS.length).setValues(rows);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, added: rows.length }))
    .setMimeType(ContentService.MimeType.JSON);
}
