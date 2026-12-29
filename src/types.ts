export type AppView = 'tutor' | 'calls' | 'headmaster' | 'students';

export type AttendanceStatus =
  | 'present'
  | 'monitoring'
  | 'call_required'
  | 'excused'
  | 'followup_needed';

export type FairnessStatus = 'pending' | 'fair' | 'unfair' | 'resolved';

export interface Student {
  id: string;
  ownerId: string;
  name: string;
  grade: string;
  section: string;
  homeLanguage: string;
  parentName: string;
  parentPhone: string;
  consecutiveAbsentDays: number;
  attendanceStatus: AttendanceStatus;
  recentTopic: string;
  notes: string;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface CallLog {
  id: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  parentName: string;
  absentDays: number;
  fairnessStatus: FairnessStatus;
  reasonCategory: string;
  reasonSummary: string;
  transcriptSummary: string;
  headmasterConnected: boolean;
  headmasterNote: string;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface StudySession {
  id: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  subject: string;
  lessonTitle: string;
  homeLanguage: string;
  turnsCount: number;
  vocabularyPracticed: string[];
  summary: string;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface LessonVocabulary {
  word: string;
  simpleMeaning: string;
  example: string;
}

export interface Lesson {
  id: string;
  subject: string;
  grade: string;
  title: string;
  readingPassage: string;
  summary: string;
  studySteps: string[];
  vocabulary: LessonVocabulary[];
  imageUrl?: string;
  starterQuestions: string[];
}

export interface TranscriptTurn {
  id: string;
  role: 'user' | 'agent' | 'system';
  speakerLabel: string;
  text: string;
  timestamp: string;
  audioBase64?: string;
  audioMimeType?: string;
}

export interface AbsenceEvaluation {
  fairnessStatus: 'pending' | 'fair' | 'unfair';
  reasonCategory: string;
  reasonSummary: string;
  connectToHeadmaster: boolean;
  headmasterBriefing: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'staff' | 'headmaster';
}
