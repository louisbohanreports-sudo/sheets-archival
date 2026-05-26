/**
 * ============================================================
 *  SHEETS ARCHIVAL SCRIPT — Archiver.gs
 *  Core archive logic. Do not edit unless you know what you're doing.
 * ============================================================
 */

/**
 * Main entry point — called by the time-driven trigger (or manually).
 */
function runArchive() {
  const cfg    = ARCHIVE_CONFIG;
  const dryRun = cfg.dryRun;
  const log    = [];

  log.push(`[${new Date().toISOString()}] Archive run started — dryRun=${dryRun}`);

  // Resolve (or create) the top-level archive folder
  const rootFolder = dryRun ? null : _getOrCreateFolder_(cfg.archiveFolderName, DriveApp.getRootFolder());

  for (const entry of cfg.sheets) {
    try {
      _processEntry_(entry, rootFolder, cfg, log);
    } catch (err) {
      log.push(`  ❌ ERROR processing "${entry.name}": ${err.message}`);
      console.error(err);
    }
  }

  log.push(`[${new Date().toISOString()}] Archive run complete.`);
  const summary = log.join('\n');
  console.log(summary);

  if (cfg.sendEmail) {
    _sendSummaryEmail_(summary, dryRun, cfg.notifyEmail);
  }
}

// ── Private helpers ──────────────────────────────────────────────────────────

function _processEntry_(entry, rootFolder, cfg, log) {
  const dryRun   = cfg.dryRun;
  const dateStr  = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), cfg.timestampFormat);
  const label    = entry.name || entry.id;

  log.push(`\n── ${label}`);

  // Open source spreadsheet
  const source = SpreadsheetApp.openById(entry.id);
  const allTabs = source.getSheets();

  // Resolve which tabs to archive
  const tabsToArchive = (entry.tabs && entry.tabs.length > 0)
    ? allTabs.filter(s => entry.tabs.includes(s.getName()))
    : allTabs;

  if (tabsToArchive.length === 0) {
    log.push(`  ⚠️  No matching tabs found — skipping.`);
    return;
  }

  log.push(`  Tabs: ${tabsToArchive.map(s => s.getName()).join(', ')}`);

  const archiveFileName = `${label} — ${dateStr}`;
  log.push(`  Archive file: "${archiveFileName}"`);

  if (dryRun) {
    log.push(`  [DRY-RUN] Would create copy in Drive folder "${cfg.archiveFolderName}${entry.subfolder ? '/' + entry.subfolder : ''}"`);
    if (entry.clearAfterArchive) {
      log.push(`  [DRY-RUN] Would clear data rows in ${tabsToArchive.length} tab(s) after archiving.`);
    }
    return;
  }

  // Resolve sub-folder
  const targetFolder = entry.subfolder
    ? _getOrCreateFolder_(entry.subfolder, rootFolder)
    : rootFolder;

  // Copy the entire spreadsheet, then delete unwanted tabs
  const sourceDriveFile = DriveApp.getFileById(entry.id);
  const copyFile        = sourceDriveFile.makeCopy(archiveFileName, targetFolder);
  const copySheet       = SpreadsheetApp.open(copyFile);

  // Remove tabs NOT in our target list (only when a subset was requested)
  if (entry.tabs && entry.tabs.length > 0) {
    const keepNames = new Set(tabsToArchive.map(s => s.getName()));
    copySheet.getSheets().forEach(s => {
      if (!keepNames.has(s.getName())) {
        // Can't delete the last sheet, so only delete when others exist
        if (copySheet.getSheets().length > 1) {
          copySheet.deleteSheet(s);
        }
      }
    });
  }

  log.push(`  ✅ Archived → ${copyFile.getUrl()}`);

  // Optional cleanup of source sheet
  if (entry.clearAfterArchive) {
    tabsToArchive.forEach(sheet => {
      _clearSheetData_(sheet, entry.clearKeepHeader);
      log.push(`  🧹 Cleared "${sheet.getName()}" (keepHeader=${entry.clearKeepHeader})`);
    });
  }
}

/**
 * Clear all data rows. If keepHeader is true, row 1 is preserved.
 */
function _clearSheetData_(sheet, keepHeader) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return;

  const startRow = keepHeader ? 2 : 1;
  const numRows  = lastRow - startRow + 1;
  if (numRows < 1) return;

  sheet.getRange(startRow, 1, numRows, lastCol).clearContent();
}

/**
 * Find a Drive folder by name inside a parent; create it if it doesn't exist.
 */
function _getOrCreateFolder_(name, parent) {
  const iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

/**
 * Send an email summary to the configured address (or script owner).
 */
function _sendSummaryEmail_(body, dryRun, toOverride) {
  const to      = toOverride || Session.getEffectiveUser().getEmail();
  const subject = dryRun
    ? '[DRY-RUN] Sheets Archive Summary'
    : '✅ Sheets Archive Complete';

  MailApp.sendEmail({
    to:      to,
    subject: subject,
    body:    body,
  });
}
