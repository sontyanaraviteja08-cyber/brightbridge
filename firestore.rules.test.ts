/**
 * Security Rules Assertion Specification for BrightBridge Voice.
 * Run with @firebase/rules-unit-testing when a local Firestore emulator is attached.
 */
export const dirtyDozenCases = [
  { id: '1_unauth_read', path: 'students/stu_1', auth: null, op: 'get', expect: 'PERMISSION_DENIED' },
  { id: '2_cross_owner_pii', path: 'students/stu_1', auth: { uid: 'bob', email_verified: true }, op: 'get', expect: 'PERMISSION_DENIED' },
  { id: '3_unfiltered_list', path: 'students', auth: { uid: 'bob', email_verified: true }, op: 'list', expect: 'PERMISSION_DENIED' },
  { id: '4_shadow_field_create', path: 'students/stu_2', extra: { isAdminOverride: true }, op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '5_owner_spoof_create', path: 'students/stu_3', ownerId: 'alice', auth: { uid: 'bob', email_verified: true }, op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '6_self_headmaster_role', path: 'users/bob', role: 'headmaster', auth: { uid: 'bob', email_verified: true }, op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '7_unverified_admin_email', path: 'students/stu_1', auth: { uid: 'spoof', email: 'sontyanaraviteja08@gmail.com', email_verified: false }, op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '8_invalid_doc_id', path: 'students/bad$id', auth: { uid: 'alice', email_verified: true }, op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '9_value_poison_update', path: 'callLogs/log_1', headmasterNote: 'x'.repeat(2000), op: 'update', expect: 'PERMISSION_DENIED' },
  { id: '10_forged_timestamp', path: 'callLogs/log_2', createdAt: '2020-01-01T00:00:00Z', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '11_orphan_call_log', path: 'callLogs/log_3', studentId: 'missing_student', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: '12_terminal_resolved_update', path: 'callLogs/log_resolved', fairnessStatus: 'pending', op: 'update', expect: 'PERMISSION_DENIED' },
] as const;
