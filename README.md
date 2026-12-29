# Syncventory

Syncventory is a browser-based operations toolkit for inventory reports, vendor orders, warehouse transfers, cash reconciliation, and weekly employee scheduling.

## Run locally

No build step or package install is required. Serve this folder with any static web server, then open `index.html` through that server. Opening the file directly works for most report tools, but the installable/offline features require HTTPS or localhost.

## One inventory export for all stores

In Lifelong POS, export **Full Inventory Report → All Stores → CSV**. Load it in **Negative Report** or **Full Inventory Report**. Switch between those reports without uploading again. A standard single-store CSV still works.

- Pick a store shortcut to view, print or download the current results. Negative counts on the shortcuts exclude surplus. The CSV keeps the product name, quantity and barcode slots.
- Choose **All Stores** to compare quantities by product or barcode. A dash indicates no quantity was reported. The negative view starts with **Negative at any store** checked.
- **Send All Negative Reports** opens a review. Check the store names and uncheck any you want to exclude, then choose **Send selected**. Each selected store receives its own negative-only PDF. Shared webhook IDs, missing webhooks and unmatched locations are skipped. Verify unconfirmed deliveries in Discord before retrying.

## Install on iPad

1. Open the hosted site in Safari.
2. Choose **Share > Add to Home Screen**.
3. Launch Syncventory from the Home Screen once while online so the app shell can be cached.

## Data and backups

Stores, theme preferences, Discord webhook URLs, and saved helper work remain in the browser on that device. Use **Menu > Settings backup > Download Settings Backup** before clearing browser data or moving to another device.

Discord sending requires an internet connection and the local Discord sender/helper. The remaining reporting tools run entirely in the browser and do not upload CSV files.

## v2.0 refresh

- Updated the home screen and workspace styling for desktop, iPad, and mobile sizes.
- Improved keyboard focus, modal behavior, reduced-motion support, and status announcements.
- Made the cash guide appear only on first use while keeping it available from **How to Use**.
- Hardened offline caching so missing assets no longer fall back to the home page and unrelated origin caches are preserved.

## Repository layout

- `index.html`, `script.js`, and `styles.css` provide the main workspace.
- `weekly-schedule.html` and the referenced schedule scripts provide the weekly schedule.
- `cash-reconciliation.*` contains the cash reconciliation tool.
- `service-worker.js` manages offline caching.
- `tests/` contains automated inventory and schedule tests.

## Run tests

With Node.js installed, run `node --test "tests/*.test.js"` from the repository root.
