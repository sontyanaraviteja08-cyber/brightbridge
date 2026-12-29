import { useRef, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Volume2,
  Square,
  PhoneCall,
} from 'lucide-react';
import type { CallLog, StudySession } from '../types';
import { WavPlayer } from '../lib/audio';

interface HeadmasterViewProps {
  callLogs: CallLog[];
  studySessions: StudySession[];
  onUpdateNote: (
    callLogId: string,
    updates: {
      headmasterNote: string;
      headmasterConnected: boolean;
      fairnessStatus: CallLog['fairnessStatus'];
    }
  ) => Promise<void>;
  onGoToCalls: () => void;
}

export function HeadmasterView({
  callLogs,
  studySessions,
  onUpdateNote,
  onGoToCalls,
}: HeadmasterViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [officeImgFailed, setOfficeImgFailed] = useState(false);

  const playerRef = useRef<WavPlayer | null>(null);

  const escalatedCount = callLogs.filter((c) => c.headmasterConnected).length;
  const openFairCount = callLogs.filter((c) => c.fairnessStatus === 'fair').length;
  const followupCount = callLogs.filter((c) => c.fairnessStatus === 'unfair').length;

  async function speakBriefing(log: CallLog) {
    setErrorMsg(null);
    if (!playerRef.current) playerRef.current = new WavPlayer();
    if (speakingId === log.id) {
      playerRef.current.stop();
      setSpeakingId(null);
      return;
    }

    const text = `Headmaster briefing for ${log.studentName}. Parent ${log.parentName} was called after ${log.absentDays} consecutive absent days. Category: ${log.reasonCategory}. Reason noted: ${log.reasonSummary}. ${
      log.headmasterNote ? `Current Headmaster note: ${log.headmasterNote}.` : 'Awaiting your final remark.'
    }`;

    setSpeakingId(log.id);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName: 'Charon',
          style: 'Calm, respectful, concise school administrator briefing the Headmaster',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not play briefing.');
      await playerRef.current.play(data.audioBase64, data.audioMimeType || 'audio/wav', (playing) => {
        if (!playing) setSpeakingId(null);
      });
    } catch (err) {
      setSpeakingId(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate voice briefing.');
    }
  }

  async function handleSave(log: CallLog, markResolved: boolean) {
    setErrorMsg(null);
    try {
      await onUpdateNote(log.id, {
        headmasterNote: draftNote.trim() || log.headmasterNote,
        headmasterConnected: log.headmasterConnected,
        fairnessStatus: markResolved ? 'resolved' : log.fairnessStatus,
      });
      setEditingId(null);
      setDraftNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update Headmaster note.');
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-sky-700">
              Headmaster register · Direct escalations
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              Escalated Absence Notes & Voice Briefings
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
              Whenever the parent voice agent confirms a fair reason for a 3-day absence, it
              connects directly to this desk and records the note below.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 pt-4 border-t border-slate-100">
            <div>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums font-mono">{escalatedCount}</p>
              <p className="text-xs text-slate-500 mt-0.5">Connected to HM</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-emerald-700 tabular-nums font-mono">{openFairCount}</p>
              <p className="text-xs text-slate-500 mt-0.5">Fair · Open</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-amber-700 tabular-nums font-mono">{followupCount}</p>
              <p className="text-xs text-slate-500 mt-0.5">Follow-up needed</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[210px] bg-slate-100">
          {!officeImgFailed ? (
            <img
              src="/src/assets/images/school_headmaster_office_1798574234808.jpg"
              alt="BrightBridge Headmaster office"
              referrerPolicy="no-referrer"
              onError={() => setOfficeImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center p-6 text-sm text-slate-600">
              Headmaster Office
            </div>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Recorded Call Escalations */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">Parent Call Register</h2>
          <button
            onClick={onGoToCalls}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            New Parent Call
          </button>
        </div>

        {callLogs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900">No escalated parent calls yet</p>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Run a call in the Parent Calls tab. When a parent shares a fair reason for 3+ absent days, the call connects here and notes the reason automatically.
            </p>
            <button
              onClick={onGoToCalls}
              className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
            >
              Open Parent Calls
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {callLogs.map((log) => {
              const isEditing = editingId === log.id;
              return (
                <article
                  key={log.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {log.fairnessStatus === 'resolved' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            Resolved
                          </span>
                        ) : log.fairnessStatus === 'fair' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Fair reason · Connected to Headmaster
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-red-800">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Unexcused · Follow-up required
                          </span>
                        )}
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-500 tabular-nums">{log.absentDays} days absent</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-500">{log.reasonCategory}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {log.studentName} — Parent: {log.parentName}
                      </h3>
                    </div>

                    <button
                      onClick={() => speakBriefing(log)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {speakingId === log.id ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          Stop Briefing
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          Hear Voice Briefing
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{log.reasonSummary}</p>

                  {isEditing ? (
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <textarea
                        rows={2}
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder="Record Headmaster remark or expected return date..."
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleSave(log, false)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                        >
                          Save Note
                        </button>
                        <button
                          onClick={() => handleSave(log, true)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                        >
                          Save & Mark Resolved
                        </button>
                        <button
                          onClick={() => {
                            setEditingId(null);
                            setDraftNote('');
                          }}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                      <p className="text-xs text-slate-600">
                        <strong className="font-medium text-slate-800">Headmaster note:</strong>{' '}
                        {log.headmasterNote || 'No note added yet.'}
                      </p>
                      {log.fairnessStatus !== 'resolved' && (
                        <button
                          onClick={() => {
                            setEditingId(log.id);
                            setDraftNote(log.headmasterNote || '');
                          }}
                          className="text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Edit Note / Resolve
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Voice Tutoring Sessions */}
      {studySessions.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Recent Student Voice Tutoring</h2>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Student</th>
                  <th className="px-5 py-3 font-medium">Lesson</th>
                  <th className="px-5 py-3 font-medium">Language</th>
                  <th className="px-5 py-3 font-medium text-right">Voice turns</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studySessions.map((session) => (
                  <tr key={session.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{session.studentName}</td>
                    <td className="px-5 py-3 text-slate-700">{session.lessonTitle}</td>
                    <td className="px-5 py-3 text-slate-600">{session.homeLanguage}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {session.turnsCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
