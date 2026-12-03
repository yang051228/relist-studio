# Phase 1 offline / Phase 2 reader foundation
Default disabled. No production resource IDs, credentials, customer data or photos in source.
Run `node --test tests/kc-reader.test.mjs` without npm install. No live traffic.
The reader is server-only, allows only fixed Sheets values GET and Drive direct-child listing GET; OAuth refresh POST is authentication only. No mutation API or public route is exposed.
To enable later: server-only KC_INTEGRATION_MODE=READ_ONLY, KC_GOOGLE_READ_APPROVED=true, KC_GOOGLE_CLIENT_ID, KC_GOOGLE_CLIENT_SECRET, KC_GOOGLE_REFRESH_TOKEN, KC_SHEET_ID, KC_FOLDER_ID. Do not set until owner approves scope and billing. Refresh token must have appropriate read scopes; acquisition/consent flow not implemented. drive.file does not automatically grant existing descendants. Consider a dedicated read-only identity shared only target files, pending review.
Local rolling budget 20/minute per process is not a distributed quota. Before live deployment add shared durable limit, authenticated endpoint and isolated preview configuration. Image check is metadata-only, not binary validation. No real uploads, Google test resources, or production schema changes.
