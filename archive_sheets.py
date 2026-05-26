#!/usr/bin/env python3
"""
archive_sheets.py — Optional Python companion script
-----------------------------------------------------
Uses the Google Sheets + Drive APIs to perform the same archival
logic locally (useful for CI pipelines, cron on a server, or when
you can't use Apps Script).

Requirements:
    pip install google-auth google-auth-oauthlib google-auth-httplib2 \
                google-api-python-client

Auth:
    - Create OAuth credentials (Desktop app) in Google Cloud Console
    - Download credentials.json to this directory
    - First run will open a browser for authorization
    - token.json is saved automatically for future runs

Usage:
    python archive_sheets.py            # normal run
    python archive_sheets.py --dry-run  # preview only
"""

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

# ── Config (mirrors Config.gs) ────────────────────────────────────────────────

CONFIG = {
    "archive_folder_name": "Sheets Archive",
    "timestamp_format": "%Y-%m-%d",
    "send_email": False,          # Email via Python requires extra SMTP setup
    "notify_email": "",
    "sheets": [
        {
            "id": "SPREADSHEET_ID_1",
            "name": "Sales Pipeline",
            "tabs": ["Pipeline", "Closed Won"],   # [] = all tabs
            "clear_after_archive": False,
            "clear_keep_header": True,
            "subfolder": "Sales",
        },
        {
            "id": "SPREADSHEET_ID_2",
            "name": "Marketing Tracker",
            "tabs": [],
            "clear_after_archive": False,
            "clear_keep_header": True,
            "subfolder": "Marketing",
        },
    ],
}

# ── Auth ──────────────────────────────────────────────────────────────────────

SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
]

def get_credentials():
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import InstalledAppFlow
    from google.auth.transport.requests import Request

    creds = None
    token_path = Path("token.json")
    creds_path = Path("credentials.json")

    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not creds_path.exists():
                print("ERROR: credentials.json not found. Download it from Google Cloud Console.")
                sys.exit(1)
            flow = InstalledAppFlow.from_client_secrets_file(str(creds_path), SCOPES)
            creds = flow.run_local_server(port=0)
        token_path.write_text(creds.to_json())

    return creds

# ── Drive helpers ─────────────────────────────────────────────────────────────

def get_or_create_folder(drive_svc, name, parent_id):
    """Return the ID of a folder by name under parent_id, creating if needed."""
    q = (
        f"name='{name}' and "
        f"'{parent_id}' in parents and "
        "mimeType='application/vnd.google-apps.folder' and "
        "trashed=false"
    )
    result = drive_svc.files().list(q=q, fields="files(id,name)").execute()
    files = result.get("files", [])
    if files:
        return files[0]["id"]
    meta = {
        "name": name,
        "mimeType": "application/vnd.google-apps.folder",
        "parents": [parent_id],
    }
    folder = drive_svc.files().create(body=meta, fields="id").execute()
    return folder["id"]

def copy_file(drive_svc, file_id, new_name, parent_id):
    body = {"name": new_name, "parents": [parent_id]}
    copied = drive_svc.files().copy(fileId=file_id, body=body, fields="id,webViewLink").execute()
    return copied

# ── Sheets helpers ────────────────────────────────────────────────────────────

def get_sheet_tabs(sheets_svc, spreadsheet_id):
    meta = sheets_svc.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
    return [s["properties"]["title"] for s in meta.get("sheets", [])]

def clear_sheet_data(sheets_svc, spreadsheet_id, tab_name, keep_header):
    """Clear data from a tab, optionally preserving row 1."""
    range_name = f"'{tab_name}'!A2:ZZ" if keep_header else f"'{tab_name}'!A1:ZZ"
    sheets_svc.spreadsheets().values().clear(
        spreadsheetId=spreadsheet_id,
        range=range_name,
    ).execute()

def delete_tabs(sheets_svc, spreadsheet_id, tab_names_to_delete):
    """Delete a list of sheet tabs by name."""
    meta = sheets_svc.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
    sheets = meta.get("sheets", [])
    keep_count = len(sheets) - len(tab_names_to_delete)
    if keep_count < 1:
        print("  ⚠️  Cannot delete all tabs; at least one must remain.")
        return

    requests = []
    for s in sheets:
        if s["properties"]["title"] in tab_names_to_delete:
            requests.append({"deleteSheet": {"sheetId": s["properties"]["sheetId"]}})

    if requests:
        sheets_svc.spreadsheets().batchUpdate(
            spreadsheetId=spreadsheet_id,
            body={"requests": requests},
        ).execute()

# ── Main ──────────────────────────────────────────────────────────────────────

def run(dry_run=False):
    from googleapiclient.discovery import build

    creds      = get_credentials()
    drive_svc  = build("drive", "v3", credentials=creds)
    sheets_svc = build("sheets", "v4", credentials=creds)

    date_str  = datetime.now(timezone.utc).strftime(CONFIG["timestamp_format"])
    log_lines = [f"[{datetime.now().isoformat()}] Archive run started — dry_run={dry_run}"]

    # Root archive folder (only needed when not dry-run)
    root_folder_id = None
    if not dry_run:
        root_folder_id = get_or_create_folder(drive_svc, CONFIG["archive_folder_name"], "root")

    for entry in CONFIG["sheets"]:
        label = entry["name"] or entry["id"]
        log_lines.append(f"\n── {label}")

        try:
            all_tabs = get_sheet_tabs(sheets_svc, entry["id"])
            tabs_to_archive = (
                [t for t in all_tabs if t in entry["tabs"]]
                if entry["tabs"]
                else all_tabs
            )

            if not tabs_to_archive:
                log_lines.append("  ⚠️  No matching tabs found — skipping.")
                continue

            log_lines.append(f"  Tabs: {', '.join(tabs_to_archive)}")
            archive_name = f"{label} — {date_str}"
            log_lines.append(f"  Archive file: \"{archive_name}\"")

            if dry_run:
                folder_path = CONFIG["archive_folder_name"]
                if entry.get("subfolder"):
                    folder_path += "/" + entry["subfolder"]
                log_lines.append(f"  [DRY-RUN] Would create copy → {folder_path}/{archive_name}")
                if entry["clear_after_archive"]:
                    log_lines.append(f"  [DRY-RUN] Would clear {len(tabs_to_archive)} tab(s) after archiving.")
                continue

            # Resolve sub-folder
            parent_id = root_folder_id
            if entry.get("subfolder"):
                parent_id = get_or_create_folder(drive_svc, entry["subfolder"], root_folder_id)

            # Copy the spreadsheet
            copied = copy_file(drive_svc, entry["id"], archive_name, parent_id)
            log_lines.append(f"  ✅ Archived → {copied.get('webViewLink', copied['id'])}")

            # Remove unwanted tabs from the copy
            if entry["tabs"]:
                tabs_to_delete = [t for t in all_tabs if t not in tabs_to_archive]
                if tabs_to_delete:
                    delete_tabs(sheets_svc, copied["id"], tabs_to_delete)

            # Optional source cleanup
            if entry["clear_after_archive"]:
                for tab in tabs_to_archive:
                    clear_sheet_data(sheets_svc, entry["id"], tab, entry["clear_keep_header"])
                    log_lines.append(f"  🧹 Cleared \"{tab}\" (keep_header={entry['clear_keep_header']})")

        except Exception as exc:
            log_lines.append(f"  ❌ ERROR: {exc}")
            import traceback; traceback.print_exc()

    log_lines.append(f"\n[{datetime.now().isoformat()}] Archive run complete.")
    summary = "\n".join(log_lines)
    print(summary)

    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Google Sheets archival script")
    parser.add_argument("--dry-run", action="store_true", help="Preview without writing")
    args = parser.parse_args()
    run(dry_run=args.dry_run)
