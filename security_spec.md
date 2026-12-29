# Security Specification — BrightBridge Voice

## 1. Data Invariants
1. Every document in `users`, `students`, `callLogs`, and `studySessions` is strictly isolated to its owner (`ownerId == request.auth.uid` or `uid == request.auth.uid`) or a verified Headmaster/Admin (`request.auth.token.email == "sontyanaraviteja08@gmail.com" && request.auth.token.email_verified == true` or document in `/admins/{uid}`).
2. All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. Every `callLogs` and `studySessions` document referencing `studentId` verifies on `create` that the parent student document exists and belongs to the same owner.
4. `ownerId`, `uid`, `studentId`, and `createdAt` are immortal (cannot change on update). All `createdAt` and `updatedAt` fields must equal `request.time`.
5. No user may self-assign `role: "headmaster"` on `/users/{userId}` creation or escalate their own role on update.
6. Every document ID path variable is validated with `isValidId(id)` on single-doc operations (`get`, `create`, `update`, `delete`), never on `list`.
7. Once a `callLogs` record reaches terminal `fairnessStatus == "resolved"`, non-admin updates are blocked.
8. `parentPhone` and `email` PII are never exposed to blanket `isSignedIn()` reads or unfiltered list queries.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Student Read**: `GET /students/stu_1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Cross-Owner PII Theft**: `GET /students/stu_1` (owned by Alice) by Bob (`uid: "bob"`) -> `PERMISSION_DENIED`.
3. **Unfiltered List Query**: `LIST /students` without `where("ownerId", "==", auth.uid)` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: `CREATE /students/stu_2` including extra key `isAdminOverride: true` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /students/stu_3` with `ownerId: "alice"` while signed in as `"bob"` -> `PERMISSION_DENIED`.
6. **Self-Assigned Headmaster Role**: `CREATE /users/bob` with `role: "headmaster"` by non-admin user -> `PERMISSION_DENIED`.
7. **Email Spoofing Attack**: Request with `email: "sontyanaraviteja08@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
8. **ID Poisoning Attack**: `CREATE /students/bad$id%20with%20symbols` -> `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: `UPDATE /callLogs/log_1` setting `headmasterNote` to a 5,000-character string or boolean -> `PERMISSION_DENIED`.
10. **Forged Client Timestamp**: `CREATE /callLogs/log_2` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
11. **Orphaned Call Log Creation**: `CREATE /callLogs/log_3` referencing nonexistent `studentId: "missing_student"` -> `PERMISSION_DENIED`.
12. **Terminal State Mutation**: Non-admin `UPDATE /callLogs/log_resolved` when `existing().fairnessStatus == "resolved"` -> `PERMISSION_DENIED`.
