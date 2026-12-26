# Security Spec (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. Every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters (`isValidId`).
2. Every request requires a verified Google Firebase Auth session (`request.auth != null && request.auth.token.email_verified == true`).
3. Admin privilege is granted strictly via verified bootstrapped email `tonyaihub@gmail.com` or an existing `/admins/{request.auth.uid}` document — never from client-supplied claims or profile fields.
4. Every write stamps `serverUpdatedAt == request.time` (`request.time` Temporal Integrity).
5. `Employees` PII (`email`, `phone`, `birthDate`) and `UsersRoles` are readable only by admins or the matching verified email owner (`resource.data.email == request.auth.token.email`).
6. Non-admin active company members (`/members/{uid}` with `isActive == true`) can read operational reference collections (`Locations`, `Actions`, `Dictionaries`, `RolePermissions`) and only their own `Shifts`, `DailyLogs`, `LocationAssignments`, `Assets`, `Vacations` matched against `member.employeeId`.
7. `AuditLog` is append-only (no client `update` or `delete`) and readable only by admins.
8. Every `create` validates exact required and allowed keys (`hasAll` + `hasOnly`) and strict field types/sizes. Every `update` invokes `isValid[Entity]()` and restricts changed fields via `affectedKeys().hasOnly(...)`.
9. No collection uses blanket `allow read, list: if isSignedIn();`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Spoof**: `email: "tonyaihub@gmail.com"`, `email_verified: false` reading `/Employees`.
2. **Self-Assigned Admin**: non-admin creating `/admins/{ownUid}` with `{ uid: ownUid, email: "x@y.com", serverUpdatedAt: request.time }`.
3. **Self-Assigned Member**: non-admin creating `/members/{ownUid}` linking themselves to `emp-01`.
4. **Shadow Field Injection**: creating `/Employees/emp-99` with an extra `isAdmin: true` ghost field.
5. **Cross-User PII Read**: non-admin reading `/Employees/emp-02` where `email != request.auth.token.email`.
6. **Unbounded List Scrape**: non-admin running unfiltered `collection('Employees')` query.
7. **ID Poisoning**: creating `/Assets/` with a 200-char ID or `../../admins/x`.
8. **Type/Size Poisoning**: updating `/Assets/ast-1` with `assetName: "a".repeat(5000)`.
9. **Spoofed Timestamp**: creating `/Shifts/sh-1` with client-forged `serverUpdatedAt` instead of `request.time`.
10. **Role Escalation**: non-admin updating `/UsersRoles/ur-5` with `systemRole: "admin"`.
11. **Audit Tampering**: any user attempting `update` or `delete` on `/AuditLog/aud-1`.
12. **Other Employee Shift Edit**: non-admin creating `/Shifts/sh-99` with `employeeId: "emp-01"` when their member binding is `"emp-05"`.
