# Security Specification — Pipnex Desk

## 1. Data Invariants
1. **Strict Ownership**: Every document in `tradePlans`, `botStrategies`, `mt5Orders`, and `watchlist` must carry `ownerId == request.auth.uid`, which is immutable after creation.
2. **PII Isolation**: Trader email, display name, and account balance live exclusively in `/users/{userId}/private/profile` where only `request.auth.uid == userId` may read or write.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Relational Integrity**: Every `mt5Orders` document created must reference an existing `tradePlans/{planId}` document owned by `request.auth.uid`.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable; `updatedAt` must equal `request.time` on creation and every update.
6. **Terminal State Locking**: Once a `tradePlans` document reaches `hit_tp2`, `stopped`, or `cancelled`, or an `mt5Orders` document reaches `closed` or `cancelled`, further updates are forbidden.
7. **Strict Key Allowlists & Boundaries**: No shadow fields allowed on create (`hasAll` + `hasOnly`) or update (`diff(existing()).affectedKeys().hasOnly(...)`). All strings, arrays, and document IDs are strictly bounded.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on TradePlan**: Create `/tradePlans/tp1` with `ownerId: "victim_uid"`.
2. **Shadow Field Injection**: Create `/tradePlans/tp2` with extra field `isAdmin: true`.
3. **Poisoned Document ID**: Create `/tradePlans/bad$id!` containing invalid characters or length > 128.
4. **Spoofed Timestamp**: Create `/botStrategies/bs1` with client-forged `createdAt` not equal to `request.time`.
5. **Orphaned MT5 Order**: Create `/mt5Orders/o1` referencing non-existent `planId: "missing_plan"`.
6. **Cross-Tenant MT5 Order**: Create `/mt5Orders/o2` referencing another user's `planId`.
7. **Unverified Email Write**: Attempt any create/update when `request.auth.token.email_verified == false`.
8. **Cross-User PII Read**: Read `/users/victim_uid/private/profile` as `attacker_uid`.
9. **Blanket List Scrape**: Query `/tradePlans` without `where('ownerId', '==', auth.uid)`.
10. **Terminal State Re-open**: Update `/tradePlans/tp_stopped` from `status: "stopped"` back to `status: "active"`.
11. **Value Poisoning on Update**: Update `/botStrategies/bs1` with `riskPercent: 999` or `sessions` array size > 4.
12. **Mutate Immutable Owner**: Update `/watchlist/w1` changing `ownerId` from self to another UID.
