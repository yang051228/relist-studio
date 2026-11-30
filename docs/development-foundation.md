# Re:List Studio — development foundation

## Scope
Internal Kidscloset operations only. No external seller onboarding, subscriptions or multi-tenant customization. Approved individual staff accounts share inventory; retain existing records and attribution. Do not grant access merely because a user is authenticated.

## Baseline
Main baseline: fd773881c208d36f33200629a5c8a610d5cf49cc. User-reported production schema: products (34 columns), seller_profiles (15 columns); 10 products (5 ready_to_sell, 5 published), 4 profiles. Both tables have ownership RLS. Product-images bucket is public and authenticated storage policies are bucket-wide, not owner-scoped. These are reported metadata, not a backup or a live access test.
Known baseline: 38 TypeScript errors across dashboard, product list and settings. Build ignores TS errors. Existing legacy and newer content fields coexist. Preserve both pending compatibility review.

## Isolation and backup gate
Cloud project quota prevents a separate hosted test project. Use synthetic fixtures and isolated local Supabase when integration testing is required. Never use production credentials in CI. A preview branch is not a database boundary; do not perform write tests on previews connected to production.
Before production migration: privately export products and seller_profiles, preserve storage originals and paths, record schema/policies and auth recovery plan, verify backup counts and restore procedure. Do not commit exports, user identifiers, credentials or real inventory to this public repository. Do not delete existing accounts or records.
No production schema or policy mutation until backup and isolated integration tests are verified and owner approves release.

## Next implementation
1. Align application types with existing columns; preserve legacy content and states.
2. Fix missing timestamps and content/status metrics; remove build bypass only after typecheck succeeds.
3. Design external product number, measurement and operational workflow fields from Kidscloset's inventory sheet. Keep UUID internal; preserve sheet formulas and photo path matching.
4. Design explicit staff membership and shared inventory access. Retain seller_id attribution; avoid accidental cascade deletion when staff leave. Keep existing policies until coordinated migration; audit API authorization and private image retrieval before switching storage visibility.
5. Validate with synthetic fixtures, typecheck, build, and isolated two-staff plus unauthorized-account tests. Actual DB, storage, AI and UI tests remain pending until executed.

## Release rules
Work on feat/day1-foundation; no main merge without approval. No paid services without approval. Report verified results separately from planned or blocked checks.
