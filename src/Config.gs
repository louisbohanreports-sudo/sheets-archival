/**
 * ============================================================
 *  SHEETS ARCHIVAL SCRIPT — Config.gs
 *  Edit this file to control what gets archived and how.
 * ============================================================
 */

const ARCHIVE_CONFIG = {

  // ── Global settings ─────────────────────────────────────
  dryRun: false,              // true = log only, no files written
  sendEmail: true,            // email summary after each run
  notifyEmail: '',            // leave blank to use the script owner's email

  archiveFolderName: 'Sheets Archive',   // top-level Drive folder (created if missing)
  timestampFormat: 'yyyy-MM-dd',         // appended to every archive filename

  // ── Sheets to archive ────────────────────────────────────
  // Each entry targets ONE spreadsheet. You can have many entries.
  sheets: [
    {
      id: 'SPREADSHEET_ID_1',            // File → Share → Copy link → the long ID
      name: 'Sales Pipeline',            // Human-readable label used in logs + email
      tabs: ['Pipeline', 'Closed Won'],  // Sheet tab names to copy; [] = all tabs
      clearAfterArchive: false,          // Wipe source data rows after archiving?
      clearKeepHeader: true,             // If clearing, preserve row 1 as header?
      subfolder: 'Sales',                // Optional sub-folder inside archiveFolderName
    },
    {
      id: 'SPREADSHEET_ID_2',
      name: 'Marketing Tracker',
      tabs: [],                          // Empty = archive every tab
      clearAfterArchive: false,
      clearKeepHeader: true,
      subfolder: 'Marketing',
    },
    // Add more entries as needed …
  ],
};
