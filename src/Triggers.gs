/**
 * ============================================================
 *  SHEETS ARCHIVAL SCRIPT — Triggers.gs
 *  Run setupBiweeklyTrigger() ONCE from the Apps Script editor
 *  to install the recurring time-driven trigger.
 * ============================================================
 */

/**
 * Install a bi-weekly (every 14 days) trigger.
 * Safe to call multiple times — removes stale triggers first.
 */
function setupBiweeklyTrigger() {
  _removeTriggers_('runArchive');

  // ScriptApp.newTrigger does not support "every N weeks" directly,
  // so we schedule via everyDays(14) which is equivalent to bi-weekly.
  ScriptApp.newTrigger('runArchive')
    .timeBased()
    .everyDays(14)
    .atHour(2)          // 2 AM — adjust to your preferred hour
    .create();

  console.log('✅ Bi-weekly trigger installed. Next run: ~14 days from now at 02:00.');
}

/**
 * Remove all triggers pointing at a given function name.
 */
function _removeTriggers_(functionName) {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === functionName)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/**
 * List all current project triggers (useful for debugging).
 */
function listTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  if (triggers.length === 0) {
    console.log('No triggers installed.');
    return;
  }
  triggers.forEach(t => {
    console.log(`Function: ${t.getHandlerFunction()} | Type: ${t.getEventType()} | Source: ${t.getTriggerSource()}`);
  });
}

/**
 * Remove the bi-weekly trigger (cleanup / re-install helper).
 */
function removeBiweeklyTrigger() {
  _removeTriggers_('runArchive');
  console.log('🗑️  Bi-weekly trigger removed.');
}
