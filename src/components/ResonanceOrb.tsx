import { useEffect, useRef } from 'react';
import { SignovaVoiceStatus } from '../hooks/useSignovaVoice';

interface ResonanceOrbProps {
  status: SignovaVoiceStatus;
  muted: boolean;
  getAudioLevels: () => { inputLevel: number; outputLevel: number };
  onToggle: () => void;
}

export function ResonanceOrb({
  status,
  muted,
  getAudioLevels,
  onToggle,
}: ResonanceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef(status);
  const mutedRef = useRef(muted);
  const getAudioLevelsRef = useRef(getAudioLevels);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    getAudioLevelsRef.current = getAudioLevels;
  }, [getAudioLevels]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let rafId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const particles = Array.from({ length: 42 }, (_, i) => ({
      angle: (i / 42) * Math.PI * 2,
      radiusOffset: (i % 3) * 14,
      speed: (i % 2 === 0 ? 1 : -1) * (0.004 + (i % 5) * 0.0018),
      size: 1.2 + (i % 3) * 0.7,
      isWhite: i % 3 === 0,
    }));

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      const curStatus = statusRef.current;
      const isMuted = mutedRef.current;
      const { inputLevel, outputLevel } = getAudioLevelsRef.current();

      const targetLevel =
        curStatus === 'speaking'
          ? Math.max(0.28, outputLevel)
          : curStatus === 'listening' && !isMuted
            ? Math.max(0.1, inputLevel)
            : curStatus === 'connecting'
              ? 0.22
              : 0.04;

      smoothLevel += (targetLevel - smoothLevel) * 0.16;
      const speedMult = prefersReducedMotion
        ? 0.2
        : curStatus === 'speaking'
          ? 2.2
          : curStatus === 'connecting'
            ? 2.8
            : curStatus === 'listening'
              ? 1.35
              : 0.65;
      phase += 0.025 * speedMult;

      const baseRadius = Math.min(w, h) * 0.27;
      const activeRadius = baseRadius * (1 + smoothLevel * 0.22);

      // 1. Deep neon-green & white outer atmospheric halo
      const halo = ctx.createRadialGradient(
        cx,
        cy,
        activeRadius * 0.55,
        cx,
        cy,
        activeRadius * 1.95
      );
      if (curStatus === 'error') {
        halo.addColorStop(0, 'rgba(255, 92, 92, 0.25)');
        halo.addColorStop(0.55, 'rgba(255, 92, 92, 0.06)');
        halo.addColorStop(1, 'rgba(5, 6, 8, 0)');
      } else {
        const greenAlpha =
          curStatus === 'speaking'
            ? 0.42
            : curStatus === 'listening'
              ? 0.28
              : 0.14;
        halo.addColorStop(0, `rgba(34, 255, 102, ${greenAlpha})`);
        halo.addColorStop(0.45, `rgba(255, 255, 255, ${greenAlpha * 0.22})`);
        halo.addColorStop(1, 'rgba(5, 6, 8, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, activeRadius * 1.95, 0, Math.PI * 2);
      ctx.fill();

      // 2. Reactive harmonic wave rings (Neon Green & Pure White)
      const ringCount = 3;
      for (let r = 0; r < ringCount; r++) {
        const isWhiteRing = r === 1;
        const points = 96;
        const amp =
          (curStatus === 'idle' ? 2.5 : 8 + smoothLevel * 28) *
          (1 - r * 0.18);
        const ringBase = activeRadius + r * 11 + smoothLevel * 10;

        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const theta = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(theta * (3 + r) + phase * (1 + r * 0.35)) * amp * 0.6 +
            Math.cos(theta * (5 - r) - phase * 1.4) * amp * 0.4;
          const rad = ringBase + wave;
          const px = cx + Math.cos(theta) * rad;
          const py = cy + Math.sin(theta) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();

        if (curStatus === 'error') {
          ctx.strokeStyle = isWhiteRing
            ? 'rgba(255,255,255,0.45)'
            : 'rgba(255,92,92,0.75)';
        } else if (isWhiteRing) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + smoothLevel * 0.55})`;
        } else {
          ctx.strokeStyle = `rgba(34, 255, 102, ${0.38 + smoothLevel * 0.58 - r * 0.1})`;
        }
        ctx.lineWidth = r === 0 ? 2 : 1.35;
        ctx.stroke();
      }

      // 3. Obsidian Black Core Sphere with crisp white & neon-green rim
      const coreGrad = ctx.createRadialGradient(
        cx - activeRadius * 0.25,
        cy - activeRadius * 0.28,
        activeRadius * 0.08,
        cx,
        cy,
        activeRadius
      );
      coreGrad.addColorStop(0, '#18221D');
      coreGrad.addColorStop(0.55, '#090C0B');
      coreGrad.addColorStop(0.92, '#040507');
      coreGrad.addColorStop(1, '#0F291A');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, activeRadius, 0, Math.PI * 2);
      ctx.fill();

      // Inner crisp white crescent specular highlight
      ctx.strokeStyle =
        curStatus === 'speaking'
          ? 'rgba(255, 255, 255, 0.9)'
          : 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, activeRadius - 2, -Math.PI * 0.82, -Math.PI * 0.18);
      ctx.stroke();

      // Outer neon-green precision border
      ctx.strokeStyle =
        curStatus === 'error'
          ? 'rgba(255, 92, 92, 0.85)'
          : `rgba(34, 255, 102, ${curStatus === 'idle' ? 0.55 : 0.95})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, activeRadius, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Inner Acoustic Resonance Filaments inside the Black Orb
      const filamentCount = 2;
      for (let f = 0; f < filamentCount; f++) {
        ctx.beginPath();
        const span = activeRadius * 0.72;
        const step = 3;
        for (let dx = -span; dx <= span; dx += step) {
          const norm = dx / span;
          const envelope = 1 - norm * norm;
          const freq = f === 0 ? 0.055 : 0.09;
          const amp =
            (curStatus === 'idle' ? 4 : 10 + smoothLevel * 32) * envelope;
          const yOff =
            Math.sin(dx * freq + phase * (2.1 + f * 0.7) + f * 1.4) * amp;
          const px = cx + dx;
          const py = cy + yOff;
          if (dx === -span) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle =
          f === 0
            ? curStatus === 'error'
              ? 'rgba(255, 92, 92, 0.85)'
              : 'rgba(34, 255, 102, 0.92)'
            : 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = f === 0 ? 2 : 1.2;
        ctx.stroke();
      }

      // 5. Orbiting Harmonic Particles
      for (const p of particles) {
        p.angle += p.speed * speedMult;
        const pr =
          activeRadius +
          18 +
          p.radiusOffset +
          Math.sin(phase * 1.5 + p.angle * 3) * (4 + smoothLevel * 12);
        const px = cx + Math.cos(p.angle) * pr;
        const py = cy + Math.sin(p.angle) * pr;
        ctx.fillStyle = p.isWhite
          ? `rgba(255, 255, 255, ${0.45 + smoothLevel * 0.5})`
          : `rgba(34, 255, 102, ${0.45 + smoothLevel * 0.55})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const ariaLabel =
    status === 'idle' || status === 'error'
      ? 'Start Signova voice assistant'
      : 'Stop Signova voice assistant';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={ariaLabel}
      className="group relative flex items-center justify-center w-[320px] h-[320px] sm:w-[400px] sm:h-[400px] rounded-full cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22FF66] focus-visible:ring-offset-4 focus-visible:ring-offset-[#050608] transition-transform duration-200 ease-out hover:scale-[1.03] active:scale-[0.97]"
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full pointer-events-none block"
      />
    </button>
  );
}
