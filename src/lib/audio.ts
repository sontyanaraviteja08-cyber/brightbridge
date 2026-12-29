import type { AbsenceEvaluation } from '../types';

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export interface LiveVoiceCallbacks {
  onReady?: () => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onHeadmasterEscalation?: (evaluation: AbsenceEvaluation) => void;
  onAbsenceEvaluated?: (evaluation: AbsenceEvaluation) => void;
  onLevel?: (micLevel: number, speakerLevel: number) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}

export class LiveVoiceClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private nextStartTime = 0;
  private closed = false;
  private muted = false;
  private speakerDecay = 0;

  async connect(params: Record<string, string | number>, callbacks: LiveVoiceCallbacks): Promise<void> {
    this.closed = false;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });

    this.outputCtx = new AudioContext({ sampleRate: 24000 });
    this.nextStartTime = this.outputCtx.currentTime;

    const ws = new WebSocket(`${protocol}//${window.location.host}/live?${query.toString()}`);
    this.ws = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          payload?: AbsenceEvaluation;
        };

        if (msg.type === 'ready') {
          callbacks.onReady?.();
        } else if (msg.type === 'audio' && msg.data) {
          this.schedulePcm24k(msg.data, callbacks);
        } else if (msg.type === 'interrupted') {
          this.clearPlaybackQueue();
        } else if (msg.type === 'inputTranscript' && msg.text) {
          callbacks.onInputTranscript?.(msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          callbacks.onOutputTranscript?.(msg.text);
        } else if (msg.type === 'turnComplete') {
          callbacks.onTurnComplete?.();
        } else if (msg.type === 'headmasterEscalation' && msg.payload) {
          callbacks.onHeadmasterEscalation?.(msg.payload);
        } else if (msg.type === 'absenceEvaluated' && msg.payload) {
          callbacks.onAbsenceEvaluated?.(msg.payload);
        } else if (msg.type === 'error') {
          callbacks.onError?.(msg.message || 'Live voice connection failed.');
        } else if (msg.type === 'closed') {
          callbacks.onClose?.();
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (!this.closed) {
        callbacks.onError?.('Could not open live voice connection. Try Tap to Speak.');
      }
    };

    ws.onclose = () => {
      if (!this.closed) {
        callbacks.onClose?.();
      }
    };

    // Start microphone capture at 16kHz PCM
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.inputCtx = new AudioContext({ sampleRate: 16000 });
      const source = this.inputCtx.createMediaStreamSource(this.stream);
      const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
      this.processor = processor;

      processor.onaudioprocess = (e) => {
        if (this.closed || this.ws?.readyState !== WebSocket.OPEN) return;
        const channel = e.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < channel.length; i++) sum += channel[i] * channel[i];
        const rms = Math.min(1, Math.sqrt(sum / channel.length) * 4);
        this.speakerDecay = Math.max(0, this.speakerDecay * 0.85);
        callbacks.onLevel?.(this.muted ? 0 : rms, this.speakerDecay);

        if (this.muted) return;
        const base64 = float32ToPcm16Base64(channel);
        this.ws.send(JSON.stringify({ audio: base64 }));
      };

      source.connect(processor);
      processor.connect(this.inputCtx.destination);
    } catch {
      callbacks.onError?.('Microphone access is required for Live Voice. Please allow mic permission or use Tap to Speak / Type.');
    }
  }

  sendText(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ text }));
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private schedulePcm24k(base64: string, callbacks: LiveVoiceCallbacks): void {
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }
    const float32 = pcm16Base64ToFloat32(base64);
    let sum = 0;
    for (let i = 0; i < float32.length; i += 4) sum += float32[i] * float32[i];
    const rms = Math.min(1, Math.sqrt(sum / Math.max(1, float32.length / 4)) * 3.5);
    this.speakerDecay = Math.max(this.speakerDecay, rms);
    callbacks.onLevel?.(0, this.speakerDecay);

    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);
    const startAt = Math.max(this.outputCtx.currentTime, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
  }

  private clearPlaybackQueue(): void {
    this.activeSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    });
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
  }

  close(): void {
    this.closed = true;
    this.clearPlaybackQueue();
    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch {
        // Ignore
      }
      this.processor = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close();
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close();
      this.outputCtx = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}

export class WavPlayer {
  private audio: HTMLAudioElement | null = null;
  private rafId: number | null = null;

  play(
    base64: string,
    mimeType = 'audio/wav',
    onStateChange?: (playing: boolean) => void
  ): Promise<void> {
    this.stop();
    return new Promise((resolve) => {
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      this.audio = audio;
      onStateChange?.(true);
      audio.onended = () => {
        onStateChange?.(false);
        this.audio = null;
        resolve();
      };
      audio.onerror = () => {
        onStateChange?.(false);
        this.audio = null;
        resolve();
      };
      void audio.play().catch(() => {
        onStateChange?.(false);
        this.audio = null;
        resolve();
      });
    });
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio = null;
    }
  }
}

export class MicRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];

  async start(): Promise<void> {
    this.chunks = [];
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : 'audio/mp4';
    const recorder = new MediaRecorder(this.stream, { mimeType });
    this.recorder = recorder;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.start();
  }

  async stop(): Promise<{ base64: string; mimeType: string }> {
    return new Promise((resolve, reject) => {
      const recorder = this.recorder;
      if (!recorder) {
        reject(new Error('Recorder is not active.'));
        return;
      }
      const mimeType = recorder.mimeType || 'audio/webm';
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType });
        this.stream?.getTracks().forEach((t) => t.stop());
        this.stream = null;
        this.recorder = null;

        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : '';
          resolve({ base64, mimeType });
        };
        reader.onerror = () => reject(new Error('Could not read recorded audio.'));
        reader.readAsDataURL(blob);
      };
      recorder.stop();
    });
  }

  cancel(): void {
    try {
      this.recorder?.stop();
    } catch {
      // Ignore
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
  }
}

export function formatClockTime(date = new Date()): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
