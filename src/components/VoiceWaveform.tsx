interface VoiceWaveformProps {
  active: boolean;
  micLevel: number;
  speakerLevel: number;
  label: string;
}

const BAR_WEIGHTS = [0.35, 0.55, 0.78, 0.96, 1.0, 0.88, 0.94, 0.72, 0.58, 0.42, 0.66, 0.85, 0.52, 0.38];

export function VoiceWaveform({ active, micLevel, speakerLevel, label }: VoiceWaveformProps) {
  const isSpeaking = speakerLevel > 0.04;
  const energy = Math.max(micLevel, speakerLevel);
  const barColor = isSpeaking
    ? 'bg-emerald-600'
    : micLevel > 0.04
    ? 'bg-sky-600'
    : active
    ? 'bg-sky-500/70'
    : 'bg-slate-300';

  return (
    <div className="flex items-center gap-4">
      <div
        className="flex items-center gap-1 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200/80"
        aria-hidden="true"
      >
        {BAR_WEIGHTS.map((weight, idx) => {
          const scale = active ? Math.max(0.2, Math.min(1, weight * (0.28 + energy * 1.15))) : 0.16;
          return (
            <span
              key={idx}
              className={`w-1 h-6 rounded-full transition-transform duration-100 origin-center ${barColor}`}
              style={{ transform: `scaleY(${scale})` }}
            />
          );
        })}
      </div>
      <span className="text-xs font-medium text-slate-600 whitespace-nowrap">{label}</span>
    </div>
  );
}
