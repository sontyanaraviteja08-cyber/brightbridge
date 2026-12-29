import { useEffect, useRef, useState } from 'react';
import {
  PhoneCall,
  PhoneOff,
  Mic,
  Square,
  Send,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Volume2,
  UserCheck,
} from 'lucide-react';
import type { AbsenceEvaluation, CallLog, Student, TranscriptTurn } from '../types';
import { PARENT_SAMPLE_REPLIES } from '../data/lessons';
import { LiveVoiceClient, MicRecorder, WavPlayer, formatClockTime } from '../lib/audio';
import { VoiceWaveform } from './VoiceWaveform';

interface ParentCallsViewProps {
  students: Student[];
  onRecordCallLog: (payload: Omit<CallLog, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateStudentStatus: (
    studentId: string,
    status: Student['attendanceStatus'],
    note?: string
  ) => Promise<void>;
  onGoToHeadmaster: () => void;
  onGoToStudents: () => void;
  preselectedStudentId?: string | null;
}

export function ParentCallsView({
  students,
  onRecordCallLog,
  onUpdateStudentStatus,
  onGoToHeadmaster,
  onGoToStudents,
  preselectedStudentId,
}: ParentCallsViewProps) {
  const flaggedStudents = students.filter((s) => s.consecutiveAbsentDays >= 3);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    preselectedStudentId || flaggedStudents[0]?.id || students[0]?.id || ''
  );
  const [callStage, setCallStage] = useState<'idle' | 'parent_call' | 'headmaster_bridge'>('idle');
  const [liveState, setLiveState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [evaluation, setEvaluation] = useState<AbsenceEvaluation | null>(null);
  const [typedInput, setTypedInput] = useState('');
  const [headmasterNote, setHeadmasterNote] = useState('');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [speakerLevel, setSpeakerLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);
  const wavPlayerRef = useRef<WavPlayer | null>(null);

  const activeStudent =
    students.find((s) => s.id === selectedStudentId) || flaggedStudents[0] || students[0] || null;

  useEffect(() => {
    if (preselectedStudentId && students.some((s) => s.id === preselectedStudentId)) {
      setSelectedStudentId(preselectedStudentId);
    } else if (!selectedStudentId && flaggedStudents.length > 0) {
      setSelectedStudentId(flaggedStudents[0].id);
    }
  }, [preselectedStudentId, flaggedStudents, selectedStudentId, students]);

  useEffect(() => {
    return () => {
      liveClientRef.current?.close();
      recorderRef.current?.cancel();
      wavPlayerRef.current?.stop();
    };
  }, []);

  function ensureWavPlayer(): WavPlayer {
    if (!wavPlayerRef.current) wavPlayerRef.current = new WavPlayer();
    return wavPlayerRef.current;
  }

  function appendLiveChunk(role: 'user' | 'agent', chunk: string, label: string) {
    setTurns((prev) => {
      const id = role === 'agent' ? 'call-agent-live' : 'call-user-live';
      const idx = prev.findIndex((t) => t.id === id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], text: `${next[idx].text}${chunk}` };
        return next;
      }
      return [
        ...prev,
        { id, role, speakerLabel: label, text: chunk, timestamp: formatClockTime() },
      ];
    });
  }

  function finalizeLiveChunks() {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === 'call-agent-live' || t.id === 'call-user-live'
          ? { ...t, id: `${t.role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` }
          : t
      )
    );
  }

  async function startLiveParentCall(stage: 'parent_call' | 'headmaster_bridge' = 'parent_call', evalCtx?: AbsenceEvaluation) {
    if (!activeStudent) {
      setErrorMsg('Please select or add a student first.');
      return;
    }
    setErrorMsg(null);
    setSavedBanner(null);
    liveClientRef.current?.close();
    ensureWavPlayer().stop();
    setCallStage(stage);
    setLiveState('connecting');

    if (stage === 'parent_call') {
      setTurns([]);
      setEvaluation(null);
    }

    const client = new LiveVoiceClient();
    liveClientRef.current = client;

    await client.connect(
      {
        mode: stage,
        voice: stage === 'headmaster_bridge' ? 'Charon' : 'Kore',
        studentName: activeStudent.name,
        grade: activeStudent.grade,
        parentName: activeStudent.parentName,
        absentDays: activeStudent.consecutiveAbsentDays,
        homeLanguage: activeStudent.homeLanguage,
        reasonCategory: evalCtx?.reasonCategory || '',
        reasonSummary: evalCtx?.reasonSummary || '',
      },
      {
        onReady: () => setLiveState('connected'),
        onInputTranscript: (text) =>
          appendLiveChunk('user', text, activeStudent.parentName),
        onOutputTranscript: (text) =>
          appendLiveChunk(
            'agent',
            text,
            stage === 'headmaster_bridge' ? 'Headmaster Line' : 'BrightBridge Care Caller'
          ),
        onTurnComplete: () => finalizeLiveChunks(),
        onHeadmasterEscalation: (ev) => {
          setEvaluation(ev);
          setHeadmasterNote(ev.headmasterBriefing || ev.reasonSummary);
          setCallStage('headmaster_bridge');
          setTurns((prev) => [
            ...prev,
            {
              id: `sys_${Date.now()}`,
              role: 'system',
              speakerLabel: 'School Switchboard',
              text: `Fair reason confirmed (${ev.reasonCategory}). Reason noted and connecting directly to the Headmaster.`,
              timestamp: formatClockTime(),
            },
          ]);
        },
        onAbsenceEvaluated: (ev) => {
          setEvaluation(ev);
        },
        onLevel: (mic, speaker) => {
          setMicLevel(mic);
          setSpeakerLevel(speaker);
        },
        onError: (msg) => setErrorMsg(msg),
        onClose: () => {
          finalizeLiveChunks();
          setLiveState('idle');
          setMicLevel(0);
          setSpeakerLevel(0);
        },
      }
    );
  }

  function endCall() {
    liveClientRef.current?.close();
    liveClientRef.current = null;
    finalizeLiveChunks();
    setLiveState('idle');
    setMicLevel(0);
    setSpeakerLevel(0);
  }

  async function sendParentTurn(options: { userText?: string; audioBase64?: string; audioMimeType?: string }) {
    if (!activeStudent) {
      setErrorMsg('Please select a student first.');
      return;
    }
    setErrorMsg(null);
    setSavedBanner(null);

    if (liveState === 'connected' && options.userText) {
      setTurns((prev) => [
        ...prev,
        {
          id: `user_${Date.now()}`,
          role: 'user',
          speakerLabel: activeStudent.parentName,
          text: options.userText!,
          timestamp: formatClockTime(),
        },
      ]);
      liveClientRef.current?.sendText(options.userText);
      setTypedInput('');
      return;
    }

    const mode = callStage === 'headmaster_bridge' ? 'headmaster_bridge' : 'parent_call';
    if (callStage === 'idle') setCallStage('parent_call');

    setProcessing(true);
    try {
      const res = await fetch('/api/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          userText: options.userText || '',
          audioBase64: options.audioBase64,
          audioMimeType: options.audioMimeType,
          homeLanguage: activeStudent.homeLanguage,
          voiceName: mode === 'headmaster_bridge' ? 'Charon' : 'Kore',
          student: {
            name: activeStudent.name,
            grade: activeStudent.grade,
            parentName: activeStudent.parentName,
            consecutiveAbsentDays: activeStudent.consecutiveAbsentDays,
          },
          callContext: {
            reasonCategory: evaluation?.reasonCategory || '',
            reasonSummary: evaluation?.reasonSummary || '',
          },
          history: turns.slice(-8).map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voice call reply failed.');

      const now = formatClockTime();
      const newTurns: TranscriptTurn[] = [
        {
          id: `user_${Date.now()}`,
          role: 'user',
          speakerLabel: activeStudent.parentName,
          text: data.transcript,
          timestamp: now,
        },
        {
          id: `agent_${Date.now() + 1}`,
          role: 'agent',
          speakerLabel: mode === 'headmaster_bridge' ? 'Headmaster Line' : 'BrightBridge Care Caller',
          text: data.replyText,
          timestamp: now,
          audioBase64: data.audioBase64,
          audioMimeType: data.audioMimeType || 'audio/wav',
        },
      ];

      if (data.evaluation) {
        const ev = data.evaluation as AbsenceEvaluation;
        setEvaluation(ev);
        if (ev.fairnessStatus === 'fair' && ev.connectToHeadmaster) {
          setCallStage('headmaster_bridge');
          setHeadmasterNote(ev.headmasterBriefing || ev.reasonSummary);
          newTurns.push({
            id: `sys_${Date.now() + 2}`,
            role: 'system',
            speakerLabel: 'School Switchboard',
            text: `Fair reason confirmed (${ev.reasonCategory}). Reason noted and direct Headmaster line is open.`,
            timestamp: now,
          });
        }
      }

      setTurns((prev) => [...prev, ...newTurns]);
      setTypedInput('');

      if (data.audioBase64) {
        await ensureWavPlayer().play(data.audioBase64, data.audioMimeType || 'audio/wav', (p) => {
          setPlayingAudio(p);
          setSpeakerLevel(p ? 0.65 : 0);
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Call failed.');
    } finally {
      setProcessing(false);
    }
  }

  async function toggleMicReply() {
    if (liveState === 'connected') endCall();
    if (recording) {
      setRecording(false);
      setMicLevel(0);
      try {
        const audio = await recorderRef.current?.stop();
        if (audio?.base64) {
          await sendParentTurn({ audioBase64: audio.base64, audioMimeType: audio.mimeType });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not read recorded speech.');
      }
      return;
    }

    const rec = new MicRecorder();
    recorderRef.current = rec;
    try {
      await rec.start();
      setRecording(true);
      setMicLevel(0.6);
    } catch {
      setErrorMsg('Please allow microphone permission so the parent call agent can hear you.');
    }
  }

  async function handleSaveCallToHeadmaster() {
    if (!activeStudent) return;
    setErrorMsg(null);
    const fairness = evaluation?.fairnessStatus || 'pending';
    const transcriptSummary = turns
      .slice(-10)
      .map((t) => `${t.speakerLabel}: ${t.text}`)
      .join('\n')
      .slice(0, 1950);

    try {
      await onRecordCallLog({
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        parentName: activeStudent.parentName,
        absentDays: activeStudent.consecutiveAbsentDays,
        fairnessStatus: fairness === 'fair' ? 'fair' : fairness === 'unfair' ? 'unfair' : 'pending',
        reasonCategory: evaluation?.reasonCategory || 'Pending Review',
        reasonSummary: evaluation?.reasonSummary || 'Call logged by school voice agent.',
        transcriptSummary,
        headmasterConnected: fairness === 'fair',
        headmasterNote: headmasterNote.trim() || evaluation?.headmasterBriefing || '',
      });

      if (fairness === 'fair') {
        await onUpdateStudentStatus(activeStudent.id, 'excused', evaluation?.reasonSummary || '');
      } else if (fairness === 'unfair') {
        await onUpdateStudentStatus(activeStudent.id, 'followup_needed', evaluation?.reasonSummary || '');
      }

      setSavedBanner(
        fairness === 'fair'
          ? `Reason noted and escalated to the Headmaster Desk for ${activeStudent.name}.`
          : `Call log saved for ${activeStudent.name}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save call record.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Parent Absence Calls
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            Automatically flags students absent 3 or more consecutive days, calls parents by voice,
            and connects fair reasons straight to the Headmaster.
          </p>
        </div>
        <button
          onClick={onGoToStudents}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          Manage Attendance
        </button>
      </div>

      {/* Students Absent 3+ Days Trigger Strip */}
      {flaggedStudents.length > 0 ? (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {flaggedStudents.map((student) => {
            const isSelected = activeStudent?.id === student.id;
            return (
              <button
                key={student.id}
                onClick={() => {
                  endCall();
                  setSelectedStudentId(student.id);
                  setCallStage('idle');
                  setTurns([]);
                  setEvaluation(null);
                  setSavedBanner(null);
                }}
                className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-amber-50/60 border-amber-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-2">
                  <span className="font-medium text-amber-800 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span className="tabular-nums">{student.consecutiveAbsentDays} days absent</span>
                  </span>
                  <span className="text-slate-500">{student.grade}</span>
                </div>
                <p className="text-base font-semibold text-slate-900">{student.name}</p>
                <p className="text-xs text-slate-600 mt-1">
                  Parent: {student.parentName} · <span className="font-mono tabular-nums">{student.parentPhone}</span>
                </p>
              </button>
            );
          })}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900">
            No students are currently at 3 consecutive absent days
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add students or increase consecutive absence days to 3+ in the Students tab (or load the sample class) to run a live parent voice call.
          </p>
          <button
            onClick={onGoToStudents}
            className="px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer"
          >
            Open Students Roster
          </button>
        </section>
      )}

      {/* Active Voice Call Workspace */}
      {activeStudent && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Call Stage */}
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">
                  {callStage === 'headmaster_bridge'
                    ? 'Direct Headmaster line'
                    : 'Automated parent voice call'}
                </p>
                <h2 className="text-base font-semibold text-slate-900">
                  Calling {activeStudent.parentName} regarding {activeStudent.name}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {liveState === 'idle' ? (
                  <button
                    onClick={() => startLiveParentCall('parent_call')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <PhoneCall className="w-4 h-4" />
                    Call Parent Live
                  </button>
                ) : (
                  <button
                    onClick={endCall}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <PhoneOff className="w-4 h-4" />
                    Hang Up
                  </button>
                )}
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <VoiceWaveform
                active={liveState === 'connected' || recording || playingAudio || processing}
                micLevel={micLevel}
                speakerLevel={speakerLevel}
                label={
                  liveState === 'connecting'
                    ? 'Dialing parent voice line...'
                    : liveState === 'connected'
                    ? callStage === 'headmaster_bridge'
                      ? 'Headmaster connected'
                      : 'Call active — speak as parent'
                    : recording
                    ? 'Recording parent answer...'
                    : processing
                    ? 'Checking reason & speaking...'
                    : 'Ready to call or test reply'
                }
              />
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {activeStudent.parentPhone}
              </span>
            </div>

            <div className="p-6 min-h-[260px] max-h-[380px] overflow-y-auto space-y-4">
              {turns.length === 0 ? (
                <div className="py-6 text-center space-y-4">
                  <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                    Start a live voice call above, or speak / pick a sample parent reply below to watch the agent evaluate fairness and connect directly to the Headmaster.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {PARENT_SAMPLE_REPLIES.map((sample) => (
                      <button
                        key={sample.label}
                        onClick={() => sendParentTurn({ userText: sample.text })}
                        disabled={processing}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-sky-50 hover:border-sky-200 hover:text-sky-900 cursor-pointer"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                turns.map((turn) =>
                  turn.role === 'system' ? (
                    <div
                      key={turn.id}
                      className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2"
                    >
                      <UserCheck className="w-4 h-4 shrink-0 text-emerald-700" />
                      <span>{turn.text}</span>
                    </div>
                  ) : (
                    <div
                      key={turn.id}
                      className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div className="text-xs text-slate-500 mb-1 px-1">
                        {turn.speakerLabel} · <span className="font-mono tabular-nums">{turn.timestamp}</span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                          turn.role === 'user'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p>{turn.text}</p>
                        {turn.audioBase64 && (
                          <button
                            onClick={() =>
                              ensureWavPlayer().play(turn.audioBase64!, turn.audioMimeType || 'audio/wav', setPlayingAudio)
                            }
                            className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            Replay voice
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )
              )}
            </div>

            {errorMsg && (
              <div className="mx-6 mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {errorMsg}
              </div>
            )}
            {savedBanner && (
              <div className="mx-6 mb-4 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-4">
                <span>{savedBanner}</span>
                <button
                  onClick={onGoToHeadmaster}
                  className="font-semibold underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open Headmaster Desk
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (typedInput.trim()) void sendParentTurn({ userText: typedInput.trim() });
              }}
              className="p-4 border-t border-slate-200 bg-slate-50 flex items-center gap-3"
            >
              <button
                type="button"
                onClick={toggleMicReply}
                disabled={processing}
                aria-label={recording ? 'Stop recording parent reply' : 'Speak parent reply'}
                className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  recording ? 'bg-red-600 text-white' : 'bg-sky-700 text-white hover:bg-sky-800'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder="Speak or type the parent's reason for the 3-day absence..."
                className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={processing || !typedInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                Reply
              </button>
            </form>
          </section>

          {/* Right Fairness & Headmaster Transfer Panel */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">Fairness Check</h3>

              {!evaluation ? (
                <p className="text-sm text-slate-600 leading-relaxed">
                  Once the parent shares why {activeStudent.name} missed{' '}
                  <span className="tabular-nums">{activeStudent.consecutiveAbsentDays}</span> days,
                  the voice agent decides if the reason is fair or requires teacher follow-up.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {evaluation.fairnessStatus === 'fair' ? (
                      <>
                        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                        <span className="text-emerald-800">Fair Reason · Direct Headmaster Transfer</span>
                      </>
                    ) : evaluation.fairnessStatus === 'unfair' ? (
                      <>
                        <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" />
                        <span className="text-red-800">Unexcused · Teacher Follow-Up Needed</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-5 h-5 text-amber-700 shrink-0" />
                        <span className="text-amber-800">Waiting for clear reason</span>
                      </>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2 text-sm">
                    <div>
                      <span className="text-xs text-slate-500 block">Category</span>
                      <span className="font-medium text-slate-900">{evaluation.reasonCategory || 'Pending'}</span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">Noted Reason</span>
                      <p className="text-slate-700 leading-relaxed">{evaluation.reasonSummary}</p>
                    </div>
                  </div>

                  {evaluation.fairnessStatus === 'fair' && (
                    <button
                      onClick={() => startLiveParentCall('headmaster_bridge', evaluation)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                    >
                      <PhoneCall className="w-4 h-4" />
                      Connect Voice to Headmaster
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <label htmlFor="hm-note-input" className="text-base font-semibold text-slate-900 block">
                Headmaster Note
              </label>
              <textarea
                id="hm-note-input"
                rows={3}
                value={headmasterNote}
                onChange={(e) => setHeadmasterNote(e.target.value)}
                placeholder="Add remarks, expected return date, or follow-up instructions..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400"
              />
              <button
                onClick={handleSaveCallToHeadmaster}
                disabled={turns.length === 0}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                {evaluation?.fairnessStatus === 'fair'
                  ? 'Save & Send to Headmaster Desk'
                  : 'Save Call Record'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
