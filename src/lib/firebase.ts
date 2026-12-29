import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CallLog, Student, StudySession } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function clip(value: string, max: number): string {
  return (value || '').trim().slice(0, max);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const userRef = doc(db, 'users', user.uid);
  try {
    const isAdminEmail = user.email === 'sontyanaraviteja08@gmail.com';
    await setDoc(
      userRef,
      {
        uid: user.uid,
        displayName: clip(user.displayName || user.email?.split('@')[0] || 'Educator', 100),
        email: clip(user.email || 'user@example.com', 200),
        role: isAdminEmail ? 'headmaster' : 'staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch {
    // Profile already exists — update displayName only if needed
    try {
      await updateDoc(userRef, {
        displayName: clip(user.displayName || user.email?.split('@')[0] || 'Educator', 100),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore non-fatal repeat sign-in sync errors
    }
  }
  return user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeStudents(
  uid: string,
  onData: (students: Student[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'students';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Student[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          name: String(data.name || ''),
          grade: String(data.grade || ''),
          section: String(data.section || ''),
          homeLanguage: String(data.homeLanguage || 'English only'),
          parentName: String(data.parentName || ''),
          parentPhone: String(data.parentPhone || ''),
          consecutiveAbsentDays: Number(data.consecutiveAbsentDays || 0),
          attendanceStatus: data.attendanceStatus || 'present',
          recentTopic: String(data.recentTopic || ''),
          notes: String(data.notes || ''),
          createdAt: data.createdAt?.toMillis?.() ?? undefined,
          updatedAt: data.updatedAt?.toMillis?.() ?? undefined,
        };
      });
      items.sort((a, b) => b.consecutiveAbsentDays - a.consecutiveAbsentDays || a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error surfaced via callback
      }
    }
  );
}

export function subscribeCallLogs(
  uid: string,
  onData: (logs: CallLog[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'callLogs';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CallLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          studentId: String(data.studentId || ''),
          studentName: String(data.studentName || ''),
          parentName: String(data.parentName || ''),
          absentDays: Number(data.absentDays || 0),
          fairnessStatus: data.fairnessStatus || 'pending',
          reasonCategory: String(data.reasonCategory || ''),
          reasonSummary: String(data.reasonSummary || ''),
          transcriptSummary: String(data.transcriptSummary || ''),
          headmasterConnected: Boolean(data.headmasterConnected),
          headmasterNote: String(data.headmasterNote || ''),
          createdAt: data.createdAt?.toMillis?.() ?? undefined,
          updatedAt: data.updatedAt?.toMillis?.() ?? undefined,
        };
      });
      items.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      onData(items);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export function subscribeStudySessions(
  uid: string,
  onData: (sessions: StudySession[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'studySessions';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: StudySession[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          studentId: String(data.studentId || ''),
          studentName: String(data.studentName || ''),
          subject: String(data.subject || ''),
          lessonTitle: String(data.lessonTitle || ''),
          homeLanguage: String(data.homeLanguage || ''),
          turnsCount: Number(data.turnsCount || 0),
          vocabularyPracticed: Array.isArray(data.vocabularyPracticed) ? data.vocabularyPracticed.map(String) : [],
          summary: String(data.summary || ''),
          createdAt: data.createdAt?.toMillis?.() ?? undefined,
          updatedAt: data.updatedAt?.toMillis?.() ?? undefined,
        };
      });
      items.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      onData(items);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export async function createStudentDoc(
  uid: string,
  input: Omit<Student, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('stu');
  const path = `students/${id}`;
  try {
    await setDoc(doc(db, 'students', id), {
      ownerId: uid,
      name: clip(input.name, 100) || 'Student',
      grade: clip(input.grade, 24) || 'Grade 5',
      section: clip(input.section, 16),
      homeLanguage: clip(input.homeLanguage, 40) || 'English only',
      parentName: clip(input.parentName, 100) || 'Parent',
      parentPhone: clip(input.parentPhone, 32) || 'Not provided',
      consecutiveAbsentDays: Math.max(0, Math.min(365, Math.round(input.consecutiveAbsentDays))),
      attendanceStatus: input.attendanceStatus,
      recentTopic: clip(input.recentTopic, 140),
      notes: clip(input.notes, 600),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudentDoc(
  id: string,
  updates: Partial<Omit<Student, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `students/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 100);
  if (updates.grade !== undefined) payload.grade = clip(updates.grade, 24);
  if (updates.section !== undefined) payload.section = clip(updates.section, 16);
  if (updates.homeLanguage !== undefined) payload.homeLanguage = clip(updates.homeLanguage, 40);
  if (updates.parentName !== undefined) payload.parentName = clip(updates.parentName, 100);
  if (updates.parentPhone !== undefined) payload.parentPhone = clip(updates.parentPhone, 32);
  if (updates.consecutiveAbsentDays !== undefined) {
    payload.consecutiveAbsentDays = Math.max(0, Math.min(365, Math.round(updates.consecutiveAbsentDays)));
  }
  if (updates.attendanceStatus !== undefined) payload.attendanceStatus = updates.attendanceStatus;
  if (updates.recentTopic !== undefined) payload.recentTopic = clip(updates.recentTopic, 140);
  if (updates.notes !== undefined) payload.notes = clip(updates.notes, 600);
  try {
    await updateDoc(doc(db, 'students', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentDoc(id: string): Promise<void> {
  const path = `students/${id}`;
  try {
    await deleteDoc(doc(db, 'students', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCallLogDoc(
  uid: string,
  input: Omit<CallLog, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('call');
  const path = `callLogs/${id}`;
  try {
    await setDoc(doc(db, 'callLogs', id), {
      ownerId: uid,
      studentId: input.studentId,
      studentName: clip(input.studentName, 100),
      parentName: clip(input.parentName, 100),
      absentDays: Math.max(0, Math.min(365, Math.round(input.absentDays))),
      fairnessStatus: input.fairnessStatus,
      reasonCategory: clip(input.reasonCategory, 60),
      reasonSummary: clip(input.reasonSummary, 500),
      transcriptSummary: clip(input.transcriptSummary, 2000),
      headmasterConnected: Boolean(input.headmasterConnected),
      headmasterNote: clip(input.headmasterNote, 800),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCallLogHeadmasterNote(
  id: string,
  updates: {
    headmasterNote: string;
    headmasterConnected: boolean;
    fairnessStatus: CallLog['fairnessStatus'];
  }
): Promise<void> {
  const path = `callLogs/${id}`;
  try {
    await updateDoc(doc(db, 'callLogs', id), {
      headmasterNote: clip(updates.headmasterNote, 800),
      headmasterConnected: Boolean(updates.headmasterConnected),
      fairnessStatus: updates.fairnessStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createStudySessionDoc(
  uid: string,
  input: Omit<StudySession, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('study');
  const path = `studySessions/${id}`;
  try {
    await setDoc(doc(db, 'studySessions', id), {
      ownerId: uid,
      studentId: input.studentId,
      studentName: clip(input.studentName, 100),
      subject: clip(input.subject, 60),
      lessonTitle: clip(input.lessonTitle, 140),
      homeLanguage: clip(input.homeLanguage, 40),
      turnsCount: Math.max(0, Math.min(500, Math.round(input.turnsCount))),
      vocabularyPracticed: input.vocabularyPracticed.slice(0, 20).map((w) => clip(w, 60)),
      summary: clip(input.summary, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
