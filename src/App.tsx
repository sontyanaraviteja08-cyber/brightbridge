import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogOut } from 'lucide-react';
import type { AppView, CallLog, Student, StudySession } from './types';
import { SAMPLE_STUDENTS_SEED, deriveAttendanceStatus } from './data/lessons';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  subscribeStudents,
  subscribeCallLogs,
  subscribeStudySessions,
  createStudentDoc,
  updateStudentDoc,
  deleteStudentDoc,
  createCallLogDoc,
  updateCallLogHeadmasterNote,
  createStudySessionDoc,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VoiceTutorView } from './components/VoiceTutorView';
import { ParentCallsView } from './components/ParentCallsView';
import { HeadmasterView } from './components/HeadmasterView';
import { StudentsView } from './components/StudentsView';

const LOCAL_STORAGE_KEY = 'brightbridge_local_state_v1';

function loadLocalPreview(): {
  students: Student[];
  callLogs: CallLog[];
  studySessions: StudySession[];
  sampleLoaded: boolean;
} {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        students: Array.isArray(parsed.students) ? parsed.students : [],
        callLogs: Array.isArray(parsed.callLogs) ? parsed.callLogs : [],
        studySessions: Array.isArray(parsed.studySessions) ? parsed.studySessions : [],
        sampleLoaded: Boolean(parsed.sampleLoaded),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    students: SAMPLE_STUDENTS_SEED.map((s, idx) => ({
      ...s,
      id: `local_stu_${idx + 1}`,
      ownerId: 'local',
    })),
    callLogs: [],
    studySessions: [],
    sampleLoaded: true,
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('tutor');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [preselectedStudentId, setPreselectedStudentId] = useState<string | null>(null);
  const [autoStartSignal, setAutoStartSignal] = useState(0);

  // Cloud state (used strictly when authenticated)
  const [cloudStudents, setCloudStudents] = useState<Student[]>([]);
  const [cloudCallLogs, setCloudCallLogs] = useState<CallLog[]>([]);
  const [cloudStudySessions, setCloudStudySessions] = useState<StudySession[]>([]);
  const [cloudSampleLoaded, setCloudSampleLoaded] = useState(false);

  // Local preview state (used smoothly before sign-in)
  const [localState, setLocalState] = useState(() => loadLocalPreview());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setCloudError(null);
    const uid = user.uid;

    const unsubStudents = subscribeStudents(
      uid,
      (items) => setCloudStudents(items),
      (err) => setCloudError(err instanceof Error ? err.message : 'Could not sync student records.')
    );
    const unsubCalls = subscribeCallLogs(
      uid,
      (items) => setCloudCallLogs(items),
      (err) => setCloudError(err instanceof Error ? err.message : 'Could not sync call logs.')
    );
    const unsubStudy = subscribeStudySessions(
      uid,
      (items) => setCloudStudySessions(items),
      (err) => setCloudError(err instanceof Error ? err.message : 'Could not sync study sessions.')
    );

    return () => {
      unsubStudents();
      unsubCalls();
      unsubStudy();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localState));
      } catch {
        // Ignore storage errors
      }
    }
  }, [localState, user]);

  const students = user ? cloudStudents : localState.students;
  const callLogs = user ? cloudCallLogs : localState.callLogs;
  const studySessions = user ? cloudStudySessions : localState.studySessions;
  const sampleLoaded = user ? cloudSampleLoaded : localState.sampleLoaded;

  async function handleSignIn() {
    setCloudError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    }
  }

  async function handleSignOut() {
    await signOutUser();
  }

  async function handleAddStudent(input: Omit<Student, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) {
    if (user) {
      await createStudentDoc(user.uid, input);
    } else {
      const next: Student = {
        ...input,
        id: `local_stu_${Date.now()}`,
        ownerId: 'local',
        createdAt: Date.now(),
      };
      setLocalState((prev) => ({
        ...prev,
        students: [next, ...prev.students],
      }));
    }
  }

  async function handleUpdateDays(student: Student, nextDays: number) {
    const nextStatus = deriveAttendanceStatus(nextDays, student.attendanceStatus);
    if (user) {
      await updateStudentDoc(student.id, {
        consecutiveAbsentDays: nextDays,
        attendanceStatus: nextStatus,
      });
    } else {
      setLocalState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === student.id
            ? { ...s, consecutiveAbsentDays: nextDays, attendanceStatus: nextStatus }
            : s
        ),
      }));
    }
  }

  async function handleUpdateStudentStatus(
    studentId: string,
    status: Student['attendanceStatus'],
    note?: string
  ) {
    if (user) {
      await updateStudentDoc(studentId, {
        attendanceStatus: status,
        ...(note ? { notes: note.slice(0, 600) } : {}),
      });
    } else {
      setLocalState((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId ? { ...s, attendanceStatus: status, notes: note || s.notes } : s
        ),
      }));
    }
  }

  async function handleDeleteStudent(id: string) {
    if (user) {
      await deleteStudentDoc(id);
    } else {
      setLocalState((prev) => ({
        ...prev,
        students: prev.students.filter((s) => s.id !== id),
      }));
    }
  }

  async function handleLoadSampleClass() {
    if (user) {
      setCloudSampleLoaded(true);
      await Promise.all(SAMPLE_STUDENTS_SEED.map((s) => createStudentDoc(user.uid, s)));
    } else {
      setLocalState((prev) => ({
        ...prev,
        sampleLoaded: true,
        students: SAMPLE_STUDENTS_SEED.map((s, idx) => ({
          ...s,
          id: `local_stu_${Date.now()}_${idx}`,
          ownerId: 'local',
        })),
      }));
    }
  }

  async function handleRecordCallLog(
    payload: Omit<CallLog, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) {
    if (user) {
      await createCallLogDoc(user.uid, payload);
    } else {
      const next: CallLog = {
        ...payload,
        id: `local_call_${Date.now()}`,
        ownerId: 'local',
        createdAt: Date.now(),
      };
      setLocalState((prev) => ({
        ...prev,
        callLogs: [next, ...prev.callLogs],
      }));
    }
  }

  async function handleUpdateHeadmasterNote(
    callLogId: string,
    updates: {
      headmasterNote: string;
      headmasterConnected: boolean;
      fairnessStatus: CallLog['fairnessStatus'];
    }
  ) {
    if (user) {
      await updateCallLogHeadmasterNote(callLogId, updates);
    } else {
      setLocalState((prev) => ({
        ...prev,
        callLogs: prev.callLogs.map((c) => (c.id === callLogId ? { ...c, ...updates } : c)),
      }));
    }
  }

  async function handleSaveStudySession(
    payload: Omit<StudySession, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) {
    if (user) {
      await createStudySessionDoc(user.uid, payload);
    } else {
      const next: StudySession = {
        ...payload,
        id: `local_study_${Date.now()}`,
        ownerId: 'local',
        createdAt: Date.now(),
      };
      setLocalState((prev) => ({
        ...prev,
        studySessions: [next, ...prev.studySessions],
      }));
    }
  }

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'tutor', label: 'Voice Tutor' },
    { id: 'calls', label: 'Parent Calls' },
    { id: 'headmaster', label: 'Headmaster' },
    { id: 'students', label: 'Students' },
  ];

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F7F9FC] text-[#0F172A]">
        {/* Strict 3-zone Top Navigation Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single wordmark */}
            <button
              onClick={() => setActiveView('tutor')}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              BrightBridge
            </button>

            {/* Zone 2: Clean single-line text nav links */}
            <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
              {navItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveView(item.id)}
                    className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-sky-700" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single primary action */}
            <div className="flex items-center shrink-0">
              {user ? (
                <button
                  onClick={handleSignOut}
                  title={`Signed in as ${user.email || user.displayName}`}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="truncate max-w-[120px]">
                    {user.displayName?.split(' ')[0] || 'Account'}
                  </span>
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  onClick={handleSignIn}
                  className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          {/* Mobile single-line scrollable nav */}
          <div className="md:hidden border-t border-slate-100 px-4 flex items-center gap-5 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active ? 'border-sky-700 text-slate-900' : 'border-transparent text-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
          {cloudError && (
            <div className="mb-6 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {cloudError}
            </div>
          )}

          {activeView === 'tutor' && (
            <VoiceTutorView
              students={students}
              isSignedIn={Boolean(user)}
              onSaveSession={handleSaveStudySession}
              autoStartSignal={autoStartSignal}
            />
          )}

          {activeView === 'calls' && (
            <ParentCallsView
              students={students}
              preselectedStudentId={preselectedStudentId}
              onRecordCallLog={handleRecordCallLog}
              onUpdateStudentStatus={handleUpdateStudentStatus}
              onGoToHeadmaster={() => setActiveView('headmaster')}
              onGoToStudents={() => setActiveView('students')}
            />
          )}

          {activeView === 'headmaster' && (
            <HeadmasterView
              callLogs={callLogs}
              studySessions={studySessions}
              onUpdateNote={handleUpdateHeadmasterNote}
              onGoToCalls={() => setActiveView('calls')}
            />
          )}

          {activeView === 'students' && (
            <StudentsView
              students={students}
              sampleLoaded={sampleLoaded}
              onAddStudent={handleAddStudent}
              onUpdateDays={handleUpdateDays}
              onDeleteStudent={handleDeleteStudent}
              onLoadSampleClass={handleLoadSampleClass}
              onCallParent={(studentId) => {
                setPreselectedStudentId(studentId);
                setActiveView('calls');
              }}
              onTutorStudent={() => {
                setActiveView('tutor');
                setAutoStartSignal((n) => n + 1);
              }}
            />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <span>BrightBridge Voice · English-Medium Learning & Attendance Care</span>
            <span>
              {user
                ? 'School records synced to your account'
                : 'Preview mode · Sign in to sync records across devices'}
            </span>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
