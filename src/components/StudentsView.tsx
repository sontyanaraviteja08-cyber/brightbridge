import { useState } from 'react';
import { Plus, Minus, PhoneCall, Trash2, BookOpen } from 'lucide-react';
import type { Student } from '../types';
import { HOME_LANGUAGES, deriveAttendanceStatus } from '../data/lessons';

interface StudentsViewProps {
  students: Student[];
  onAddStudent: (input: Omit<Student, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateDays: (student: Student, nextDays: number) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
  onLoadSampleClass: () => Promise<void>;
  onCallParent: (studentId: string) => void;
  onTutorStudent: () => void;
  sampleLoaded: boolean;
}

const STATUS_LABELS: Record<Student['attendanceStatus'], { label: string; className: string }> = {
  present: { label: 'Present', className: 'text-emerald-800' },
  monitoring: { label: 'Absent 1–2 days', className: 'text-slate-600' },
  call_required: { label: '3+ days · Call parent', className: 'text-amber-800 font-semibold' },
  excused: { label: 'Fair · Noted by HM', className: 'text-emerald-800 font-medium' },
  followup_needed: { label: 'Follow-up needed', className: 'text-red-800 font-medium' },
};

export function StudentsView({
  students,
  onAddStudent,
  onUpdateDays,
  onDeleteStudent,
  onLoadSampleClass,
  onCallParent,
  onTutorStudent,
  sampleLoaded,
}: StudentsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [grade, setGrade] = useState('Grade 5');
  const [section, setSection] = useState('A');
  const [homeLanguage, setHomeLanguage] = useState('Telugu');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [absentDays, setAbsentDays] = useState(0);
  const [recentTopic, setRecentTopic] = useState('How Plants Drink Water');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !parentName.trim() || !parentPhone.trim()) {
      setErrorMsg('Please fill in student name, parent name, and phone number.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onAddStudent({
        name: name.trim(),
        grade: grade.trim() || 'Grade 5',
        section: section.trim() || 'A',
        homeLanguage,
        parentName: parentName.trim(),
        parentPhone: parentPhone.trim(),
        consecutiveAbsentDays: absentDays,
        attendanceStatus: deriveAttendanceStatus(absentDays),
        recentTopic: recentTopic.trim() || 'How Plants Drink Water',
        notes: '',
      });
      setName('');
      setParentName('');
      setParentPhone('');
      setAbsentDays(0);
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add student.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Students & 3-Day Absence Watch
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            Track consecutive absent days. When a student reaches 3 days, BrightBridge flags them for an automated voice call to their parents.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!sampleLoaded && students.length === 0 && (
            <button
              onClick={() => void onLoadSampleClass()}
              className="px-4 py-2 text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              Load Sample Class
            </button>
          )}
          <button
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Student name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ananya Reddy"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Grade</label>
            <input
              type="text"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Section</label>
            <input
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Home language</label>
            <select
              value={homeLanguage}
              onChange={(e) => setHomeLanguage(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {HOME_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Parent name</label>
            <input
              type="text"
              required
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
              placeholder="e.g. Lakshmi Reddy"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Parent phone</label>
            <input
              type="text"
              required
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
              placeholder="+91 98480 21409"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Consecutive absent days</label>
            <input
              type="number"
              min={0}
              max={365}
              value={absentDays}
              onChange={(e) => setAbsentDays(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-xs font-medium text-slate-600 block">Current lesson topic</label>
            <input
              type="text"
              value={recentTopic}
              onChange={(e) => setRecentTopic(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="md:col-span-3 flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Student'}
            </button>
          </div>
        </form>
      )}

      {students.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <p className="text-base font-semibold text-slate-900">Your class roster is empty</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add your own students above or load a sample English-medium class to try the 3-day absence parent caller and Headmaster desk immediately.
          </p>
          <button
            onClick={() => void onLoadSampleClass()}
            className="px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
          >
            Load Sample Class
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="px-5 py-3.5 font-medium">Student</th>
                <th className="px-5 py-3.5 font-medium">Parent Contact</th>
                <th className="px-5 py-3.5 font-medium">Absent Days</th>
                <th className="px-5 py-3.5 font-medium">Status</th>
                <th className="px-5 py-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((student) => {
                const statusInfo = STATUS_LABELS[student.attendanceStatus];
                return (
                  <tr key={student.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">{student.name}</p>
                      <p className="text-xs text-slate-500">
                        {student.grade} {student.section} · {student.homeLanguage}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-slate-800">{student.parentName}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {student.parentPhone}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <div className="inline-flex items-center gap-2 border border-slate-200 rounded-lg px-1.5 py-1 bg-white">
                        <button
                          onClick={() => void onUpdateDays(student, Math.max(0, student.consecutiveAbsentDays - 1))}
                          aria-label={`Decrease absent days for ${student.name}`}
                          className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center font-mono tabular-nums text-sm font-medium text-slate-900">
                          {student.consecutiveAbsentDays}
                        </span>
                        <button
                          onClick={() => void onUpdateDays(student, student.consecutiveAbsentDays + 1)}
                          aria-label={`Increase absent days for ${student.name}`}
                          className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`text-xs ${statusInfo.className}`}>{statusInfo.label}</span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {student.consecutiveAbsentDays >= 3 ? (
                          <button
                            onClick={() => onCallParent(student.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            Call Parent
                          </button>
                        ) : (
                          <button
                            onClick={onTutorStudent}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Tutor
                          </button>
                        )}
                        <button
                          onClick={() => void onDeleteStudent(student.id)}
                          aria-label={`Remove ${student.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
