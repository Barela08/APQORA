# APQORA Security Specification & Invariants

## 1. Core Data Invariants
1. A regular user can NEVER create or modify a `role` field to `super_admin`, `admin`, or `support_admin`, nor write to `/admins/{adminId}`.
2. PII inside `/users/{userId}` (email, profile, login activity, deletion status) is strictly readable only by the owner (`request.auth.uid == userId`) or an authorized administrator (`isAnyAdmin()`).
3. Every `applications`, `builds`, `downloadEvents`, and `notifications` document belongs to a single `userId`, and `allow list` rules explicitly enforce `resource.data.userId == request.auth.uid || isAnyAdmin()`.
4. Build permanent links (`downloadToken`, `downloadUrl`, `sha256Checksum`) cannot be overwritten by standard user updates.
5. `auditLogs` are append-only by verified admins (`allow update, delete: if false;`).
6. All document IDs are checked against `isValidId(id)` (`^[a-zA-Z0-9_-]{1,128}$`), and every string/list field enforces strict `.size()` caps.
7. Bootstrapped Super Admin (`nbgamer126@gmail.com`) strictly requires `request.auth.token.email_verified == true`.
8. Unverified users cannot perform privilege escalation or bypass email verification checks where required.

## 2. Dirty Dozen Adversarial Payloads
1. **Self-promotion on signup**: `POST /users/{uid}` with `role: "super_admin"` -> `PERMISSION_DENIED`.
2. **Self-promotion on update**: `PATCH /users/{uid}` changing `role` from `"user"` to `"admin"` -> `PERMISSION_DENIED`.
3. **Spoofed admin write**: `SET /admins/{uid}` by a regular user -> `PERMISSION_DENIED`.
4. **Unverified email admin spoof**: Auth token has `email: "nbgamer126@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
5. **Cross-tenant app read**: User A calls `get` or `list` on User B's `/applications/{appId}` -> `PERMISSION_DENIED`.
6. **App ownership hijack**: User A creates `/applications/app1` with `userId: "userB"` -> `PERMISSION_DENIED`.
7. **Disabled-app self-reactivation**: User A updates `/applications/{appId}` from `status: "disabled"` to `"active"` -> `PERMISSION_DENIED`.
8. **Shadow field injection**: User A updates `/users/{uid}` with an unlisted field `isAdmin: true` -> `PERMISSION_DENIED`.
9. **Oversized ID poisoning**: Write to `/applications/<1500-char-string>` -> `PERMISSION_DENIED`.
10. **Audit log tampering**: Admin attempts `update` or `delete` on `/auditLogs/{logId}` -> `PERMISSION_DENIED`.
11. **Support admin privilege overreach**: `support_admin` attempts to modify `/platformSettings/global` or `/admins/{uid}` -> `PERMISSION_DENIED`.
12. **Blanket PII scrape**: User A runs `list` on `/users` -> `PERMISSION_DENIED`.
