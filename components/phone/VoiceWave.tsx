/** Lightweight animated ribbon sphere; decorative call-state motion, not a volume meter. */
export default function VoiceWave({ active, waiting }: { active: boolean; waiting: boolean }) {
  return <div className={`phone-voice-wave ${active ? 'is-live' : waiting ? 'is-waiting' : 'is-settled'}`} aria-hidden="true">
    <div className="phone-wave-halo" />
    <svg viewBox="0 0 240 170" focusable="false">
      {Array.from({length:25},(_,line) => {
        const latitude = (line / 24 - 0.5) * Math.PI;
        const points = Array.from({length:65},(_,step) => {
          const x = step / 64 * 2 - 1;
          const envelope = Math.sqrt(Math.max(0,1-x*x));
          const y = 85 + envelope * (Math.sin(latitude)*55 + Math.sin(x*3.4+latitude*1.8)*18);
          return `${step ? 'L' : 'M'}${(120+x*100).toFixed(2)},${y.toFixed(2)}`;
        }).join(' ');
        return <path key={line} d={points} fill="none" stroke={line < 12 ? '#b9ead9' : '#eed6aa'} strokeWidth={line % 4 === 0 ? 1.5 : 0.8} opacity={0.35+Math.cos(latitude)*0.55} style={{animationDelay:`${line*-0.13}s`}} />;
      })}
    </svg>
    <div className="phone-wave-reflection" />
  </div>;
}
