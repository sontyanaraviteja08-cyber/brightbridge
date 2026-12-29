import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini clients (server-side only)
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.warn('Warning: GEMINI_API_KEY is not set in the environment.');
}

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
function pickVoice(requested: unknown, fallback = 'Zephyr'): string {
  if (typeof requested === 'string' && ALLOWED_VOICES.has(requested)) {
    return requested;
  }
  return fallback;
}

function buildTutorSystemInstruction(params: {
  studentName?: string;
  grade?: string;
  homeLanguage?: string;
  lessonTitle?: string;
  lessonSummary?: string;
}): string {
  const name = params.studentName || 'student';
  const grade = params.grade || 'Grade 5';
  const homeLang =
    params.homeLanguage && params.homeLanguage !== 'English only'
      ? params.homeLanguage
      : null;
  const lessonTitle = params.lessonTitle || 'Everyday English & Science';
  const lessonSummary = params.lessonSummary || '';

  return [
    `You are BrightBridge, a warm, encouraging, patient voice tutor helping ${name} (${grade}), who is new to English-medium school.`,
    `Current lesson: "${lessonTitle}".`,
    lessonSummary ? `Lesson context: ${lessonSummary}` : '',
    `Rules for speaking back:`,
    `- Always speak in very clear, simple, short English sentences (maximum 3–4 short sentences per reply so it sounds natural out loud).`,
    `- Avoid jargon. When introducing a difficult English word, explain it with a simple everyday example and say it slowly.`,
    homeLang
      ? `- Briefly include a short helpful hint or meaning in ${homeLang} (using plain, accurate phrasing) whenever a word is new, then return to simple English so the child builds confidence.`
      : `- Use gentle repetition and easy words suitable for a beginner English-medium learner.`,
    `- Teach the student how to study (for example: read aloud once, underline one key word, repeat in your own words).`,
    `- Always end with ONE friendly, easy question inviting the student to speak back to you.`,
    `- Never use markdown, bullet lists, asterisks, or emojis because your reply will be spoken aloud as voice.`,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildParentCallSystemInstruction(params: {
  studentName?: string;
  grade?: string;
  parentName?: string;
  absentDays?: number;
  homeLanguage?: string;
}): string {
  const studentName = params.studentName || 'the student';
  const grade = params.grade || 'Grade 5';
  const parentName = params.parentName || 'Parent';
  const days = Number(params.absentDays) || 3;
  const homeLang =
    params.homeLanguage && params.homeLanguage !== 'English only'
      ? params.homeLanguage
      : null;

  return [
    `You are the BrightBridge School Care voice agent calling ${parentName}, parent of ${studentName} (${grade}).`,
    `${studentName} has been absent for ${days} consecutive school days.`,
    homeLang ? `Speak politely in clear simple English. If the parent prefers ${homeLang}, you may add a short respectful phrase in ${homeLang}.` : `Speak warmly, respectfully, and in clear simple English.`,
    `Your job on this call:`,
    `1. Greet ${parentName} warmly, mention ${studentName} has missed ${days} days in a row, and politely ask the reason for the absence.`,
    `2. Carefully judge whether the reason given is FAIR (valid) or UNFAIR (needs follow-up):`,
    `   - FAIR reasons: illness, fever, injury, hospital/doctor visit, family emergency, bereavement, severe weather/transport disruption, or religious ceremony with advance notice.`,
    `   - UNFAIR / NOT FAIR reasons: oversleeping, watching TV, playing games, refusing to come, forgot, laziness, or vague unexcused refusal.`,
    `3. If the reason is FAIR, immediately call the connectToHeadmaster tool with the reason category, a concise summary of what the parent said, and a brief polite note for the Headmaster. Then warmly tell the parent you have noted the reason and are connecting them directly to the Headmaster right now.`,
    `4. If the reason is NOT FAIR, politely explain why regular attendance matters especially for new English-medium students, encourage returning tomorrow, and note that the class teacher will follow up.`,
    `5. If you have not heard the reason yet, ask gently and keep fairnessStatus as pending.`,
    `Keep replies brief, calm, natural for a phone call (2–4 sentences). Never use markdown or emojis.`,
  ].join('\n');
}

function buildHeadmasterSystemInstruction(params: {
  studentName?: string;
  parentName?: string;
  absentDays?: number;
  reasonCategory?: string;
  reasonSummary?: string;
}): string {
  return [
    `You are the calm, respectful school Headmaster at BrightBridge answering a directly transferred call from the school voice agent.`,
    `Student: ${params.studentName || 'Student'}, Parent: ${params.parentName || 'Parent'}, Absent Days: ${params.absentDays || 3}.`,
    `Reason already noted: ${params.reasonCategory || 'Approved absence'} — ${params.reasonSummary || 'Parent shared a fair reason.'}`,
    `Acknowledge the parent kindly, reassure them that the absence is noted in the Headmaster register, ask when the student expects to return, and offer BrightBridge voice lesson catch-up support. Speak warmly in 2–4 natural sentences with no markdown or emojis.`,
  ].join('\n');
}

const connectToHeadmasterTool: FunctionDeclaration = {
  name: 'connectToHeadmaster',
  description:
    'Call this immediately when the parent gives a fair/valid reason for the 3-day absence (illness, hospital, family emergency, bereavement, severe weather, etc.) so the school notes the reason and connects the parent directly to the Headmaster.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      fairnessStatus: {
        type: Type.STRING,
        description: 'Must be "fair" when transferring to the Headmaster.',
      },
      reasonCategory: {
        type: Type.STRING,
        description: 'Short category like Medical / Fever, Family Emergency, Travel / Weather, or Bereavement.',
      },
      reasonSummary: {
        type: Type.STRING,
        description: 'Clear one-sentence summary of the reason given by the parent.',
      },
      headmasterBriefing: {
        type: Type.STRING,
        description: 'Respectful 1-2 sentence briefing note for the Headmaster before they join the call.',
      },
    },
    required: ['fairnessStatus', 'reasonCategory', 'reasonSummary', 'headmasterBriefing'],
  },
};

const logUnfairReasonTool: FunctionDeclaration = {
  name: 'logUnfairAbsenceReason',
  description:
    'Call this when the parent gives an unfair or invalid reason (oversleeping, TV, games, skipping, refused school) so the teacher follow-up is logged without connecting to the Headmaster.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reasonCategory: {
        type: Type.STRING,
        description: 'Short category like Unexcused, Routine / Sleep, or Refused School.',
      },
      reasonSummary: {
        type: Type.STRING,
        description: 'Concise summary of the reason shared by the parent.',
      },
    },
    required: ['reasonCategory', 'reasonSummary'],
  },
};

async function synthesizeSpeechWav(text: string, voiceName: string, style: string): Promise<{ data: string; mimeType: string }> {
  const cleanText = text.replace(/[*_`#]+/g, '').trim();
  const tts = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice: voiceName,
        },
      ],
    },
    store: false,
  });

  const audio = tts.output_audio;
  if (!audio?.data) {
    throw new Error('Speech synthesis returned no audio output.');
  }
  return {
    data: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Please check the Gemini API key in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Voice service quota is temporarily reached. Please wait a moment and try again.',
    };
  }
  return { status: 500, message: raw || 'Unexpected error communicating with voice service.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Standalone TTS endpoint for "Hear Slowly" words, sentences, and Headmaster voice briefings
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voiceName, style } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech output.' });
        return;
      }
      const trimmed = text.trim().slice(0, 1200);
      const voice = pickVoice(voiceName, 'Zephyr');
      const speechStyle =
        typeof style === 'string' && style.trim()
          ? style.trim().slice(0, 120)
          : 'Warm, calm, slow, and easy to understand for a student learning English';

      const audio = await synthesizeSpeechWav(trimmed, voice, speechStyle);
      res.json({ audioBase64: audio.data, audioMimeType: audio.mimeType });
    } catch (err) {
      console.error('TTS error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Turn-based two-way voice agent endpoint (mic audio or typed input -> reply text + WAV audio + optional fairness evaluation)
  app.post('/api/voice/turn', async (req, res) => {
    try {
      const {
        mode = 'tutor',
        userText = '',
        audioBase64,
        audioMimeType = 'audio/webm',
        history = [],
        student = {},
        lesson = {},
        homeLanguage = 'English only',
        voiceName,
        callContext = {},
      } = req.body ?? {};

      let transcript = typeof userText === 'string' ? userText.trim() : '';

      // 1. Transcribe recorded speech with gemini-3.5-transcribe when audio is provided
      if (typeof audioBase64 === 'string' && audioBase64.length > 0) {
        const cleanMime = typeof audioMimeType === 'string' && audioMimeType.startsWith('audio/')
          ? audioMimeType.split(';')[0]
          : 'audio/webm';

        const transcribeRes = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: cleanMime,
            },
            {
              type: 'text',
              text: 'Transcribe the spoken words accurately in plain text only.',
            },
          ],
          store: false,
        });

        const heard = transcribeRes.output_text?.trim() || '';
        if (!heard && !transcript) {
          res.status(400).json({ error: 'No clear speech was detected. Please hold and speak closer to your microphone.' });
          return;
        }
        transcript = heard || transcript;
      }

      if (!transcript) {
        res.status(400).json({ error: 'Please speak or type a message for the voice agent.' });
        return;
      }

      // Build concise multi-turn context string from client history
      const safeHistory = Array.isArray(history)
        ? history
            .slice(-10)
            .filter((item): item is { role: string; text: string } => item && typeof item.text === 'string')
            .map((item) => `${item.role === 'user' ? 'Speaker' : 'Agent'}: ${item.text.slice(0, 500)}`)
            .join('\n')
        : '';

      const promptWithHistory = safeHistory
        ? `Conversation so far:\n${safeHistory}\n\nLatest spoken message:\n${transcript}`
        : transcript;

      if (mode === 'parent_call') {
        const systemInstruction = buildParentCallSystemInstruction({
          studentName: student?.name,
          grade: student?.grade,
          parentName: student?.parentName,
          absentDays: student?.consecutiveAbsentDays,
          homeLanguage,
        });

        const evalRes = await ai.interactions.create({
          model: 'gemini-helium',
          input: promptWithHistory,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                spokenReply: {
                  type: 'string',
                  description: 'Natural, respectful 2-4 sentence phone reply to speak back to the parent.',
                },
                fairnessStatus: {
                  type: 'string',
                  enum: ['pending', 'fair', 'unfair'],
                  description: 'pending if no reason given yet, fair if valid excuse, unfair if invalid/unexcused.',
                },
                reasonCategory: {
                  type: 'string',
                  description: 'Short category label (e.g., Medical / Fever, Family Emergency, Unexcused, Pending).',
                },
                reasonSummary: {
                  type: 'string',
                  description: 'One clear sentence summarizing the parent reason for the school record.',
                },
                connectToHeadmaster: {
                  type: 'boolean',
                  description: 'True strictly when fairnessStatus is fair.',
                },
                headmasterBriefing: {
                  type: 'string',
                  description: 'Short respectful note briefing the Headmaster when connected.',
                },
              },
              required: [
                'spokenReply',
                'fairnessStatus',
                'reasonCategory',
                'reasonSummary',
                'connectToHeadmaster',
                'headmasterBriefing',
              ],
            },
          },
        });

        const rawJson = evalRes.output_text?.trim() || '{}';
        const parsed = JSON.parse(rawJson) as {
          spokenReply: string;
          fairnessStatus: 'pending' | 'fair' | 'unfair';
          reasonCategory: string;
          reasonSummary: string;
          connectToHeadmaster: boolean;
          headmasterBriefing: string;
        };

        const replyText = parsed.spokenReply || 'Thank you for answering. Could you tell me why your child has been absent for three days?';
        const voice = pickVoice(voiceName, 'Kore');
        const audio = await synthesizeSpeechWav(
          replyText,
          voice,
          'Polite, caring, calm school coordinator on a phone call with a parent'
        );

        res.json({
          transcript,
          replyText,
          audioBase64: audio.data,
          audioMimeType: audio.mimeType,
          evaluation: {
            fairnessStatus: parsed.fairnessStatus,
            reasonCategory: parsed.reasonCategory,
            reasonSummary: parsed.reasonSummary,
            connectToHeadmaster: parsed.fairnessStatus === 'fair' && Boolean(parsed.connectToHeadmaster),
            headmasterBriefing: parsed.headmasterBriefing || '',
          },
        });
        return;
      }

      if (mode === 'headmaster_bridge') {
        const systemInstruction = buildHeadmasterSystemInstruction({
          studentName: student?.name,
          parentName: student?.parentName,
          absentDays: student?.consecutiveAbsentDays,
          reasonCategory: callContext?.reasonCategory,
          reasonSummary: callContext?.reasonSummary,
        });

        const hmRes = await ai.interactions.create({
          model: 'gemini-helium',
          input: promptWithHistory,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        });

        const replyText = hmRes.output_text?.trim() || 'Thank you for speaking with me. I have noted your child’s absence in the school register.';
        const audio = await synthesizeSpeechWav(
          replyText,
          pickVoice(voiceName, 'Charon'),
          'Calm, reassuring, dignified school headmaster'
        );

        res.json({
          transcript,
          replyText,
          audioBase64: audio.data,
          audioMimeType: audio.mimeType,
        });
        return;
      }

      // Default: English-medium voice tutor
      const systemInstruction = buildTutorSystemInstruction({
        studentName: student?.name,
        grade: student?.grade,
        homeLanguage,
        lessonTitle: lesson?.title,
        lessonSummary: lesson?.summary,
      });

      const tutorRes = await ai.interactions.create({
        model: 'gemini-helium',
        input: promptWithHistory,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const replyText = tutorRes.output_text?.trim() || 'Let us read that together slowly. Can you repeat one word for me?';
      const audio = await synthesizeSpeechWav(
        replyText,
        pickVoice(voiceName, 'Zephyr'),
        'Patient, warm, slightly slow English teacher encouraging a young beginner student'
      );

      res.json({
        transcript,
        replyText,
        audioBase64: audio.data,
        audioMimeType: audio.mimeType,
      });
    } catch (err) {
      console.error('Voice turn error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const server = http.createServer(app);

  // Real-time bidirectional voice bridge using Gemini 4 Live API over WebSocket
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    const reqUrl = new URL(req.url || '/live', `http://${req.headers.host || 'localhost'}`);
    const mode = reqUrl.searchParams.get('mode') || 'tutor';
    const voiceName = pickVoice(reqUrl.searchParams.get('voice'), mode === 'parent_call' ? 'Kore' : mode === 'headmaster_bridge' ? 'Charon' : 'Zephyr');
    const studentName = (reqUrl.searchParams.get('studentName') || 'Student').slice(0, 80);
    const grade = (reqUrl.searchParams.get('grade') || 'Grade 5').slice(0, 24);
    const parentName = (reqUrl.searchParams.get('parentName') || 'Parent').slice(0, 80);
    const absentDays = Math.min(365, Math.max(0, Number(reqUrl.searchParams.get('absentDays')) || 3));
    const homeLanguage = (reqUrl.searchParams.get('homeLanguage') || 'English only').slice(0, 40);
    const lessonTitle = (reqUrl.searchParams.get('lessonTitle') || 'Everyday English').slice(0, 120);
    const lessonSummary = (reqUrl.searchParams.get('lessonSummary') || '').slice(0, 500);
    const reasonCategory = (reqUrl.searchParams.get('reasonCategory') || '').slice(0, 60);
    const reasonSummary = (reqUrl.searchParams.get('reasonSummary') || '').slice(0, 300);

    let systemInstruction = buildTutorSystemInstruction({
      studentName,
      grade,
      homeLanguage,
      lessonTitle,
      lessonSummary,
    });
    let tools: Array<{ functionDeclarations: FunctionDeclaration[] }> | undefined;

    if (mode === 'parent_call') {
      systemInstruction = buildParentCallSystemInstruction({
        studentName,
        grade,
        parentName,
        absentDays,
        homeLanguage,
      });
      tools = [{ functionDeclarations: [connectToHeadmasterTool, logUnfairReasonTool] }];
    } else if (mode === 'headmaster_bridge') {
      systemInstruction = buildHeadmasterSystemInstruction({
        studentName,
        parentName,
        absentDays,
        reasonCategory,
        reasonSummary,
      });
    }

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
          ...(tools ? { tools } : {}),
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready', mode, voiceName });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }

            // Handle live tool calls (fairness decision & direct Headmaster escalation)
            for (const call of message.toolCall?.functionCalls ?? []) {
              if (call.name === 'connectToHeadmaster') {
                const args = (call.args ?? {}) as Record<string, unknown>;
                safeSend({
                  type: 'headmasterEscalation',
                  payload: {
                    fairnessStatus: 'fair',
                    reasonCategory: String(args.reasonCategory || 'Approved absence'),
                    reasonSummary: String(args.reasonSummary || 'Parent shared a valid reason.'),
                    headmasterBriefing: String(args.headmasterBriefing || ''),
                    connectToHeadmaster: true,
                  },
                });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        status: 'connected',
                        message: 'Reason noted in school register. Direct Headmaster line is connected.',
                      },
                    },
                  ],
                });
              } else if (call.name === 'logUnfairAbsenceReason') {
                const args = (call.args ?? {}) as Record<string, unknown>;
                safeSend({
                  type: 'absenceEvaluated',
                  payload: {
                    fairnessStatus: 'unfair',
                    reasonCategory: String(args.reasonCategory || 'Unexcused'),
                    reasonSummary: String(args.reasonSummary || 'Follow-up requested.'),
                    connectToHeadmaster: false,
                    headmasterBriefing: '',
                  },
                });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: 'logged_for_teacher_followup' },
                    },
                  ],
                });
              }
            }
          },
          onerror: (err) => {
            console.error('Gemini Live error:', err);
            safeSend({ type: 'error', message: 'Live voice session encountered an error. You can retry or use Tap to Speak.' });
          },
          onclose: () => {
            if (!closed) {
              safeSend({ type: 'closed' });
            }
          },
        },
      });

      // Kick off the opening greeting automatically so the agent speaks first naturally
      const openingPrompt =
        mode === 'parent_call'
          ? `The phone has just been answered by ${parentName}. Greet them warmly, state that ${studentName} has been absent for ${absentDays} consecutive days, and politely ask the reason.`
          : mode === 'headmaster_bridge'
          ? `The parent has just been connected directly to you. Greet them calmly, confirm you have noted the reason (${reasonCategory}: ${reasonSummary}), and ask when ${studentName} will return.`
          : `Greet ${studentName} warmly, introduce the lesson "${lessonTitle}" in two short simple sentences, and ask one easy opening question.`;

      session.sendRealtimeInput({ text: openingPrompt });
    } catch (err) {
      console.error('Failed to connect Gemini Live:', err);
      const formatted = formatGeminiError(err);
      safeSend({ type: 'error', message: formatted.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; audio?: string; text?: string };
        if (!session || closed) return;
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch (err) {
        console.error('Malformed live client message:', err);
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore teardown errors
      }
    });
  });

  if (isProd) {
    const distDir = path.resolve(__dirname);
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BrightBridge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
