# Google Sheets Archival Script

Automatically archives Google Sheets to a timestamped Drive folder every two weeks. Supports dry-run mode, per-tab selection, optional source cleanup, and email summaries.

---

## Project structure

```
sheets-archival/
├── src/
│   ├── appsscript.json   — Manifest (OAuth scopes, runtime)
│   ├── Config.gs         — ✏️  Edit this: what to archive and how
│   ├── Archiver.gs       — Core archive logic
│   └── Triggers.gs       — Install / remove the bi-weekly trigger
├── archive_sheets.py     — Optional Python alternative (server/CI use)
└── README.md             — This file
```

---

## Quick start — Google Apps Script (recommended)

### 1. Create a standalone script project

1. Go to [script.google.com](https://script.google.com) → **New project**
2. Rename it to something like `Sheets Archival`

### 2. Add the files

For each `.gs` file in `src/`, click **＋ File → Script** in the editor sidebar and paste the contents:

| File | Purpose |
|------|---------|
| `Config.gs` | Your settings — edit this |
| `Archiver.gs` | Archive engine — leave as-is |
| `Triggers.gs` | Trigger management — leave as-is |

Replace the default `appsscript.json` (use **Project Settings → Show appsscript.json**) with the contents of `src/appsscript.json`.

### 3. Configure `Config.gs`

Open `Config.gs` and update the `sheets` array:

```js
sheets: [
  {
    id: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms',  // ← your Sheet ID
    name: 'Q2 Sales',
    tabs: ['Pipeline'],   // specific tabs; [] = all tabs
    clearAfterArchive: false,
    clearKeepHeader: true,
    subfolder: 'Sales',
  },
]
```

**Finding your Sheet ID:** Open the spreadsheet → copy the long string between `/d/` and `/edit` in the URL.

### 4. Test with dry-run

In `Config.gs`, set `dryRun: true`, then run `runArchive` from the editor (**Run → Run function → runArchive**). Check the execution log to see what *would* happen.

### 5. Install the bi-weekly trigger

1. Set `dryRun: false` in `Config.gs`
2. Open the **Run** menu → **Run function → `setupBiweeklyTrigger`**
3. Authorize the requested permissions when prompted
4. Verify: **Run → `listTriggers`** — you should see the trigger listed

The trigger fires every **14 days at 02:00** in the script's timezone (set in `appsscript.json`). Edit `Triggers.gs` → `atHour(2)` to change the time.

### 6. Grant Drive/Sheets access

On first run (manual or triggered), Google will ask you to authorize. Follow the OAuth prompts. The scopes required are:

- `spreadsheets` — read/copy sheets and clear data
- `drive` — create folders and copy files
- `mail.google.com` — send the email summary
- `script.scriptapp` — manage triggers

---

## Configuration reference

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `dryRun` | bool | `false` | Log-only mode — no files written, no data cleared |
| `sendEmail` | bool | `true` | Send summary email after each run |
| `notifyEmail` | string | `''` | Recipient email; blank = script owner's Gmail |
| `archiveFolderName` | string | `'Sheets Archive'` | Top-level Drive folder name |
| `timestampFormat` | string | `'yyyy-MM-dd'` | Date format appended to archive filename |
| `sheets[].id` | string | — | Spreadsheet ID |
| `sheets[].name` | string | — | Human-readable label used in filenames and emails |
| `sheets[].tabs` | string[] | `[]` | Tab names to include; empty = all tabs |
| `sheets[].clearAfterArchive` | bool | `false` | Clear source data after archiving |
| `sheets[].clearKeepHeader` | bool | `true` | Preserve row 1 when clearing |
| `sheets[].subfolder` | string | `''` | Sub-folder inside the archive folder |

---

## Trigger management

| Function | Purpose |
|----------|---------|
| `setupBiweeklyTrigger()` | Install trigger (safe to re-run) |
| `removeBiweeklyTrigger()` | Uninstall trigger |
| `listTriggers()` | List all installed triggers |

**Changing the schedule:** Apps Script's `everyDays(N)` supports 1–30 days. For a different cadence, edit `Triggers.gs`:

```js
// Monthly (every 30 days)
.everyDays(30)

// Weekly
.everyWeeks(1)

// Every Monday at 08:00
.onWeekDay(ScriptApp.WeekDay.MONDAY)
.atHour(8)
```

---

## Python alternative (`archive_sheets.py`)

Use this when Apps Script isn't an option (CI pipeline, scheduled server job, etc.).

### Setup

```bash
pip install google-auth google-auth-oauthlib google-auth-httplib2 google-api-python-client
```

1. Create OAuth 2.0 **Desktop app** credentials in [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials
2. Enable the **Google Drive API** and **Google Sheets API** in your project
3. Download `credentials.json` to the same directory as `archive_sheets.py`

### Run

```bash
# Dry-run (preview)
python archive_sheets.py --dry-run

# Live run
python archive_sheets.py
```

Edit the `CONFIG` dict at the top of `archive_sheets.py` — same structure as `Config.gs`.

### Automate with cron

```bash
# Run every 14 days at 02:00 — add to crontab (crontab -e)
0 2 */14 * * /usr/bin/python3 /path/to/archive_sheets.py >> /var/log/sheets-archive.log 2>&1
```

---

## Email summary example

```
[2026-05-24T02:00:01] Archive run started — dryRun=false

── Sales Pipeline
  Tabs: Pipeline, Closed Won
  Archive file: "Sales Pipeline — 2026-05-24"
  ✅ Archived → https://docs.google.com/spreadsheets/d/…

── Marketing Tracker
  Tabs: Campaign Data, Budget
  Archive file: "Marketing Tracker — 2026-05-24"
  ✅ Archived → https://docs.google.com/spreadsheets/d/…

[2026-05-24T02:00:08] Archive run complete.
```

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Exception: You do not have permission to access the requested document` | Make sure the script owner has at least **Editor** access to the source spreadsheet |
| `Exception: Daily limit for unauthenticated use of Drive exceeded` | Re-authorize the script (revoke + re-run OAuth flow) |
| No email received | Check `sendEmail: true` and verify `notifyEmail` or that the script owner's Gmail is correct |
| Trigger not firing | Re-run `setupBiweeklyTrigger()`; check Apps Script dashboard → Triggers for error count |
| Tab not found | Tab names are case-sensitive; double-check spelling in `Config.gs` |
