# Kidscloset production integration proposal — review only

Status: NOT APPROVED, NOT APPLIED. No production migration or Google writes authorized.
Scope: Kidscloset only; retain existing products, seller_profiles, storage, and manual Sheets operation.

## Sources of truth
- Existing Sheets 2. 온보딩 (header row 5, A:Z): authoritative inventory and business status. Do not replace formulas in B, V, X or assume C is a URL.
- Drive identification folder: match by normalized product code; do not rename, delete or overwrite legacy files.
- Supabase: workflow state, idempotency, selected sales photos, content drafts; existing product UUID remains unchanged.
- No customer names, addresses or contact information in new workflow tables.
- No AI pricing. Confirmed size and measurements stay human-controlled.

## Proposed additive data model (not executable SQL)
Private, non-exposed schema for integration state. All records scoped to verified operator/store ownership.
1. inventory_link: owner_id, canonical_code (unique per store), optional existing product UUID, source row fingerprint, source status, identification file ID, sync state, revision, timestamps. Recheck code at time of write; row index only a hint.
2. onboarding_session: owner_id, collection/box identifier, customer code, state, timestamps. No customer PII.
3. code_reservation: store + box/customer prefix + ordinal unique, request UUID unique, reservation state. Use transaction lock; seed from current sheet and reservations, never reclaim issued numbers automatically.
4. sales_selection: inventory link, active, revision, selected_at. Separate from actual sale status.
5. sales_photo: inventory link, purpose=sales, role=full/detail, private object key, SHA256, verified MIME/bytes. Unique per inventory+hash. One full image required, max four, max 1 MiB each. Existing identification files never passed to copy generation.
6. operation_ledger: idempotency key unique, payload fingerprint, revision, status, attempt, safe error code, timestamps. No raw tokens or PII.
7. generation_job: inventory revision, selection revision, photo manifest digest, prompt version, state, result reference, unique request key. Atomic claim before AI call; ambiguous timeout is not auto-retried. Selection cancellation/revision change prevents new jobs and stale result publication.
8. quota_event: shared limits across workers, fail closed on unavailable storage. Start at existing tested 20 upstream requests/minute; Gemini quota separately disabled until actual account billing/quota checked.
9. OAuth state: hashed state, verified owner, encrypted verifier, expiry, consumed timestamp; atomic one-time consume. Google credentials initially use server-only environment variables for one dedicated account, not browser storage or repo; no token values in logs. Rotation/revocation documented before enablement.

## Access and rollout
- No client-controlled owner, selection, object purpose or status trusted by generation route.
- Verify authenticated server identity, store membership and row ownership; shared-login model does not justify cross-user access.
- Default deny: no anon/authenticated grants on private tables. Explicit narrowly scoped server access, RLS defense in depth. Do not use service credentials in browser. Audit existing policies and storage separately before activation.
- Existing /api/generate-copy stays legacy until a separate inventory-backed route is implemented and verified. New flow fails closed without trusted persisted selection and photos; client flag is not authorization.
- No live Google transport until explicit read approval. Metadata-only Drive scope cannot retrieve photo bytes: keep thumbnails disabled until separately approved scope/path. Do not broaden scope silently.
- Sheet/Drive writes are separate approval gates. Use isolated test spreadsheet/folder first. Sheets/Drive cannot share a DB transaction: durable ledger, deterministic operation IDs, verify after uncertain response, reconcile before retry. Never overwrite a row/file by guessing.
- Keep Google manual operation usable. Stop app writes on mismatches, permission changes, quotas, or external errors; no bulk writes or automatic repair.
- Use private preview with synthetic credentials. Production rollout requires owner approval, backup/export, read-only reconciliation, 3–5 new items then 10–20 only after checks. Kill switch blocks new writes and AI jobs. Rollback disables new workflow and preserves ledger/evidence; do not drop legacy data.

## Required before approval
- Inspect actual current schema, constraints, RLS, storage policies and existing statuses read-only; normalize actual Sheets sale status vocabulary (unknown means blocked).
- Establish migration in isolated PostgreSQL/Supabase test environment; test tenant separation, duplicate request/concurrency, stale revisions, crash recovery, quotas, storage access, and unchanged legacy behavior.
- Verify current Vercel/Gemini/Google/Supabase plan terms and usage; no paid upgrade or commercial deployment assumption.
- Propose exact migration and rollback with explicit owner approval; no production schema operation in this document.
- User actions at activation: approve scope/account and Google consent, approve exact DB change, approve isolated write resources and later production write pilot. These are distinct gates.
