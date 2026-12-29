import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Volume2,
  Square,
  Check,
  BookOpen,
  RotateCcw,
} from 'lucide-react';
import type { Lesson, Student, TranscriptTurn } from '../types';
import { HOME_LANGUAGES, LESSONS, VOICE_OPTIONS } from '../data/lessons';
import { LiveVoiceClient, MicRecorder, WavPlayer, formatClockTime } from '../lib/audio';
import { VoiceWaveform } from './VoiceWaveform';

interface VoiceTutorViewProps {
  students: Student[];
  isSignedIn: boolean;
  onSaveSession: (payload: {
    studentId: string;
    studentName: string;
    subject: string;
    lessonTitle: string;
    homeLanguage: string;
    turnsCount: number;
    vocabularyPracticed: string[];
    summary: string;
  }) => Promise<void>;
  autoStartSignal?: number;
}

export function VoiceTutorView({
  students,
  isSignedIn,
  onSaveSession,
  autoStartSignal = 0,
}: VoiceTutorViewProps) {
  const [selectedLesson, setSelectedLesson] = useState<Lesson>(LESSONS[0]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [homeLanguage, setHomeLanguage] = useState<string>(
    students[0]?.homeLanguage || 'Telugu'
  );
  const [voiceName, setVoiceName] = useState<string>('Zephyr');
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [typedInput, setTypedInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Live WebSocket state
  const [liveState, setLiveState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [muted, setMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [speakerLevel, setSpeakerLevel] = useState(0);

  // Turn-based recording / processing / playback
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);

  // Lesson interaction progress
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [practicedWords, setPracticedWords] = useState<string[]>([]);
  const [deskImgFailed, setDeskImgFailed] = useState(false);
  const [diagramImgFailed, setDiagramImgFailed] = useState(false);

  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);
  const wavPlayerRef = useRef<WavPlayer | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const liveAgentBufferRef = useRef<string>('');
  const liveUserBufferRef = useRef<string>('');

  const activeStudent = students.find((s) => s.id === selectedStudentId) || null;

  useEffect(() => {
    if (!selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
      setHomeLanguage(students[0].homeLanguage || 'Telugu');
    }
  }, [students, selectedStudentId]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  useEffect(() => {
    return () => {
      liveClientRef.current?.close();
      recorderRef.current?.cancel();
      wavPlayerRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (autoStartSignal > 0 && liveState === 'idle') {
      void startLiveCall();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartSignal]);

  function ensureWavPlayer(): WavPlayer {
    if (!wavPlayerRef.current) {
      wavPlayerRef.current = new WavPlayer();
    }
    return wavPlayerRef.current;
  }

  function appendLiveChunk(role: 'user' | 'agent', chunk: string) {
    setTurns((prev) => {
      const id = role === 'agent' ? 'live-agent-current' : 'live-user-current';
      const existingIdx = prev.findIndex((t) => t.id === id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          text: `${updated[existingIdx].text}${chunk}`,
        };
        return updated;
      }
      return [
        ...prev,
        {
          id,
          role,
          speakerLabel: role === 'agent' ? `BrightBridge Tutor (${voiceName})` : activeStudent?.name || 'You',
          text: chunk,
          timestamp: formatClockTime(),
        },
      ];
    });
  }

  function finalizeLiveBuffers() {
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id === 'live-agent-current' || t.id === 'live-user-current') {
          return { ...t, id: `${t.role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` };
        }
        return t;
      })
    );
    liveAgentBufferRef.current = '';
    liveUserBufferRef.current = '';
  }

  async function startLiveCall() {
    setErrorMsg(null);
    setSaveNotice(null);
    ensureWavPlayer().stop();
    setLiveState('connecting');
    const client = new LiveVoiceClient();
    liveClientRef.current = client;

    try {
      await client.connect(
        {
          mode: 'tutor',
          voice: voiceName,
          studentName: activeStudent?.name || 'Student',
          grade: activeStudent?.grade || selectedLesson.grade,
          homeLanguage,
          lessonTitle: selectedLesson.title,
          lessonSummary: selectedLesson.summary,
        },
        {
          onReady: () => {
            setLiveState('connected');
          },
          onInputTranscript: (text) => {
            liveUserBufferRef.current += text;
            appendLiveChunk('user', text);
          },
          onOutputTranscript: (text) => {
            liveAgentBufferRef.current += text;
            appendLiveChunk('agent', text);
          },
          onTurnComplete: () => {
            finalizeLiveBuffers();
          },
          onLevel: (mic, speaker) => {
            setMicLevel(mic);
            setSpeakerLevel(speaker);
          },
          onError: (msg) => {
            setErrorMsg(msg);
          },
          onClose: () => {
            finalizeLiveBuffers();
            setLiveState('idle');
            setMicLevel(0);
            setSpeakerLevel(0);
          },
        }
      );
    } catch {
      setLiveState('idle');
      setErrorMsg('Unable to start live voice call. Try Tap to Speak below.');
    }
  }

  function endLiveCall() {
    liveClientRef.current?.close();
    liveClientRef.current = null;
    finalizeLiveBuffers();
    setLiveState('idle');
    setMuted(false);
    setMicLevel(0);
    setSpeakerLevel(0);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    liveClientRef.current?.setMuted(next);
  }

  async function sendTurn(options: { userText?: string; audioBase64?: string; audioMimeType?: string }) {
    setErrorMsg(null);
    setSaveNotice(null);

    if (liveState === 'connected' && options.userText) {
      const userTurn: TranscriptTurn = {
        id: `user_${Date.now()}`,
        role: 'user',
        speakerLabel: activeStudent?.name || 'You',
        text: options.userText,
        timestamp: formatClockTime(),
      };
      setTurns((prev) => [...prev, userTurn]);
      liveClientRef.current?.sendText(options.userText);
      setTypedInput('');
      return;
    }

    setProcessing(true);
    try {
      const res = await fetch('/api/voice/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'tutor',
          userText: options.userText || '',
          audioBase64: options.audioBase64,
          audioMimeType: options.audioMimeType,
          homeLanguage,
          voiceName,
          student: {
            name: activeStudent?.name || 'Student',
            grade: activeStudent?.grade || selectedLesson.grade,
          },
          lesson: {
            title: selectedLesson.title,
            summary: selectedLesson.summary,
          },
          history: turns.slice(-8).map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voice tutor request failed.');
      }

      const now = formatClockTime();
      const userTurn: TranscriptTurn = {
        id: `user_${Date.now()}`,
        role: 'user',
        speakerLabel: activeStudent?.name || 'You',
        text: data.transcript,
        timestamp: now,
      };
      const agentTurn: TranscriptTurn = {
        id: `agent_${Date.now() + 1}`,
        role: 'agent',
        speakerLabel: `BrightBridge Tutor (${voiceName})`,
        text: data.replyText,
        timestamp: now,
        audioBase64: data.audioBase64,
        audioMimeType: data.audioMimeType || 'audio/wav',
      };
      setTurns((prev) => [...prev, userTurn, agentTurn]);
      setTypedInput('');

      if (data.audioBase64) {
        await ensureWavPlayer().play(data.audioBase64, data.audioMimeType || 'audio/wav', (p) => {
          setPlayingAudio(p);
          setSpeakerLevel(p ? 0.65 : 0);
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reach the voice tutor.');
    } finally {
      setProcessing(false);
    }
  }

  async function toggleTapToSpeak() {
    setErrorMsg(null);
    if (liveState === 'connected') {
      endLiveCall();
    }
    if (recording) {
      setRecording(false);
      setMicLevel(0);
      try {
        const audio = await recorderRef.current?.stop();
        if (audio && audio.base64) {
          await sendTurn({ audioBase64: audio.base64, audioMimeType: audio.mimeType });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not read recorded speech.');
      }
      return;
    }

    ensureWavPlayer().stop();
    const rec = new MicRecorder();
    recorderRef.current = rec;
    try {
      await rec.start();
      setRecording(true);
      setMicLevel(0.6);
    } catch {
      setErrorMsg('Please allow microphone access in your browser so the tutor can hear you.');
    }
  }

  async function speakTextSlowly(text: string, practicedWord?: string) {
    setErrorMsg(null);
    if (practicedWord && !practicedWords.includes(practicedWord)) {
      setPracticedWords((prev) => [...prev, practicedWord]);
    }
    setProcessing(true);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName,
          style: 'Clear, gentle, unhurried English teacher speaking for a beginner learner',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not play speech.');
      await ensureWavPlayer().play(data.audioBase64, data.audioMimeType || 'audio/wav', (p) => {
        setPlayingAudio(p);
        setSpeakerLevel(p ? 0.62 : 0);
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not play audio.');
    } finally {
      setProcessing(false);
    }
  }

  async function handleSaveStudySummary() {
    setErrorMsg(null);
    if (!activeStudent) {
      setErrorMsg('Add or select a student in the Students tab to save a study summary.');
      return;
    }
    const lastAgent = [...turns].reverse().find((t) => t.role === 'agent')?.text || '';
    try {
      await onSaveSession({
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        subject: selectedLesson.subject,
        lessonTitle: selectedLesson.title,
        homeLanguage,
        turnsCount: turns.filter((t) => t.role === 'user').length,
        vocabularyPracticed: practicedWords.length > 0 ? practicedWords : selectedLesson.vocabulary.map((v) => v.word),
        summary: lastAgent || `Practiced "${selectedLesson.title}" with ${homeLanguage} support.`,
      });
      setSaveNotice(
        isSignedIn
          ? `Study session saved for ${activeStudent.name}.`
          : `Saved locally for ${activeStudent.name}. Sign in to sync to cloud.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save study session.');
    }
  }

  function handleResetSession() {
    endLiveCall();
    ensureWavPlayer().stop();
    setPlayingAudio(false);
    setTurns([]);
    setCheckedSteps([]);
    setPracticedWords([]);
    setErrorMsg(null);
    setSaveNotice(null);
  }

  const waveformLabel =
    liveState === 'connecting'
      ? 'Connecting live voice...'
      : liveState === 'connected'
      ? muted
        ? 'Microphone muted'
        : speakerLevel > 0.04
        ? 'Tutor speaking'
        : 'Live — speak anytime'
      : recording
      ? 'Listening — tap again to send'
      : processing
      ? 'Preparing spoken reply...'
      : playingAudio
      ? 'Playing voice reply'
      : 'Ready to talk';

  return (
    <div className="space-y-8">
      {/* Opening Hero Strip — Balanced 2-Column Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-sky-700 tracking-wide">
              Voice tutor · 3-day absence calls · Headmaster desk
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight text-balance">
              Learn English-medium lessons by talking back out loud
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
              Speak directly with a patient voice teacher that explains lessons slowly, adds short{' '}
              {homeLanguage !== 'English only' ? `${homeLanguage} hints` : 'easy word meanings'},
              and listens to every student reply.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {liveState === 'idle' ? (
              <button
                onClick={startLiveCall}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Phone className="w-4 h-4" />
                Start Live Voice Call
              </button>
            ) : (
              <button
                onClick={endLiveCall}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <PhoneOff className="w-4 h-4" />
                End Live Call
              </button>
            )}

            <button
              onClick={toggleTapToSpeak}
              disabled={processing}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                recording
                  ? 'bg-sky-50 border-sky-600 text-sky-800'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {recording ? 'Stop & Hear Reply' : 'Tap to Speak'}
            </button>

            <span className="text-xs text-slate-500 pl-1">
              {activeStudent ? `Studying: ${activeStudent.name} · ${activeStudent.grade}` : selectedLesson.grade}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] bg-slate-100">
          {!deskImgFailed ? (
            <img
              src="/src/assets/images/tutor_welcome_desk_1798574232798.jpg"
              alt="Sunlit school study desk with open notebook and globe"
              referrerPolicy="no-referrer"
              onError={() => setDeskImgFailed(true)}
              className="w-full h-full lg:h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-sky-50 to-slate-100">
              <BookOpen className="w-10 h-10 text-sky-700 mb-3" />
              <p className="text-sm font-medium text-slate-700">BrightBridge Voice Desk</p>
            </div>
          )}
        </div>
      </section>

      {/* Main Two-Zone Interactive Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Zone: Interactive Voice Conversation Stage (65%) */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Voice Stage Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
            <VoiceWaveform
              active={liveState === 'connected' || recording || playingAudio || processing}
              micLevel={micLevel}
              speakerLevel={speakerLevel}
              label={waveformLabel}
            />
            <div className="flex items-center gap-2">
              {liveState === 'connected' && (
                <button
                  onClick={toggleMute}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {muted ? 'Unmute' : 'Mute'}
                </button>
              )}
              {playingAudio && (
                <button
                  onClick={() => {
                    ensureWavPlayer().stop();
                    setPlayingAudio(false);
                    setSpeakerLevel(0);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Audio
                </button>
              )}
              <button
                onClick={handleResetSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>

          {/* Reading Card + Lesson Diagram */}
          <div className="p-6 border-b border-slate-100 bg-slate-50/60">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              <div className={selectedLesson.imageUrl ? 'sm:col-span-8 space-y-3' : 'sm:col-span-12 space-y-3'}>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{selectedLesson.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedLesson.grade}</span>
                </div>
                <h2 className="text-xl font-semibold text-slate-900">{selectedLesson.title}</h2>
                <p className="font-serif text-base text-slate-700 leading-relaxed">
                  {selectedLesson.readingPassage}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={() => speakTextSlowly(selectedLesson.readingPassage)}
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Read Passage Slowly
                  </button>
                  <button
                    onClick={() =>
                      sendTurn({
                        userText: `Please explain the lesson "${selectedLesson.title}" simply and give me one easy study tip.`,
                      })
                    }
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Explain by Voice
                  </button>
                </div>
              </div>

              {selectedLesson.imageUrl && (
                <div className="sm:col-span-4 aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-white">
                  {!diagramImgFailed ? (
                    <img
                      src={selectedLesson.imageUrl}
                      alt={selectedLesson.title}
                      referrerPolicy="no-referrer"
                      onError={() => setDiagramImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-4 text-xs text-slate-500 text-center">
                      {selectedLesson.title}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Live Spoken Conversation Transcript */}
          <div className="p-6 min-h-[260px] max-h-[420px] overflow-y-auto space-y-4">
            {turns.length === 0 ? (
              <div className="py-8 text-center space-y-5">
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Click <strong>Start Live Voice Call</strong> to talk freely, use{' '}
                  <strong>Tap to Speak</strong>, or try a question below to hear your tutor reply aloud.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {selectedLesson.starterQuestions.map((q) => (
                    <button
                      key={q}
                      onClick={() => sendTurn({ userText: q })}
                      disabled={processing}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-sky-50 hover:border-sky-200 hover:text-sky-800 transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-1 px-1">
                    <span className="font-medium text-slate-700">{turn.speakerLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums font-mono">{turn.timestamp}</span>
                  </div>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-sky-700 text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    <p>{turn.text}</p>
                    {turn.audioBase64 && (
                      <button
                        onClick={() =>
                          ensureWavPlayer().play(turn.audioBase64!, turn.audioMimeType || 'audio/wav', (p) => {
                            setPlayingAudio(p);
                            setSpeakerLevel(p ? 0.6 : 0);
                          })
                        }
                        className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Replay voice reply
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {errorMsg && (
            <div className="mx-6 mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {saveNotice && (
            <div className="mx-6 mb-4 px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {saveNotice}
            </div>
          )}

          {/* Voice + Typed Reply Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typedInput.trim()) void sendTurn({ userText: typedInput.trim() });
            }}
            className="p-4 border-t border-slate-200 bg-slate-50/70 flex items-center gap-3"
          >
            <button
              type="button"
              onClick={toggleTapToSpeak}
              disabled={processing}
              aria-label={recording ? 'Stop recording and send' : 'Record voice message'}
              className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                recording
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-sky-700 text-white hover:bg-sky-800'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              placeholder="Or type a question or word — the tutor will answer out loud..."
              className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={processing || !typedInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </section>

        {/* Right Zone: Control & Study Deck (35%) */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-base font-semibold text-slate-900">Lesson & Voice Setup</h3>

            <div className="space-y-1.5">
              <label htmlFor="tutor-lesson" className="text-xs font-medium text-slate-600 block">
                Active lesson
              </label>
              <select
                id="tutor-lesson"
                value={selectedLesson.id}
                onChange={(e) => {
                  const found = LESSONS.find((l) => l.id === e.target.value);
                  if (found) {
                    setSelectedLesson(found);
                    setCheckedSteps([]);
                    setDiagramImgFailed(false);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                {LESSONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.subject})
                  </option>
                ))}
              </select>
            </div>

            {students.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="tutor-student" className="text-xs font-medium text-slate-600 block">
                  Student
                </label>
                <select
                  id="tutor-student"
                  value={selectedStudentId}
                  onChange={(e) => {
                    setSelectedStudentId(e.target.value);
                    const s = students.find((st) => st.id === e.target.value);
                    if (s?.homeLanguage) setHomeLanguage(s.homeLanguage);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.grade}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="home-lang" className="text-xs font-medium text-slate-600 block">
                  Support language
                </label>
                <select
                  id="home-lang"
                  value={homeLanguage}
                  onChange={(e) => setHomeLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                >
                  {HOME_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="tutor-voice" className="text-xs font-medium text-slate-600 block">
                  Tutor voice
                </label>
                <select
                  id="tutor-voice"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {turns.length > 0 && activeStudent && (
              <button
                onClick={handleSaveStudySummary}
                className="w-full px-4 py-2 text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer"
              >
                Save Study Summary for {activeStudent.name}
              </button>
            )}
          </div>

          {/* Vocabulary Practice */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Key Words to Say Aloud</h3>
            <div className="divide-y divide-slate-100">
              {selectedLesson.vocabulary.map((item) => (
                <div key={item.word} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-slate-900">{item.word}</p>
                    <p className="text-xs text-slate-600">{item.simpleMeaning}</p>
                  </div>
                  <button
                    onClick={() =>
                      speakTextSlowly(`${item.word}. ${item.simpleMeaning}. For example: ${item.example}`, item.word)
                    }
                    disabled={processing}
                    aria-label={`Pronounce ${item.word}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Hear
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Study Steps */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">How to Study This Lesson</h3>
            <ul className="space-y-2.5">
              {selectedLesson.studySteps.map((step, idx) => {
                const done = checkedSteps.includes(idx);
                return (
                  <li key={step}>
                    <button
                      onClick={() =>
                        setCheckedSteps((prev) =>
                          prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                        )
                      }
                      className="w-full flex items-start gap-2.5 text-left cursor-pointer group"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white group-hover:border-sky-600'
                        }`}
                      >
                        {done && <Check className="w-3 h-3" />}
                      </span>
                      <span className={`text-xs leading-relaxed ${done ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                        {step}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
