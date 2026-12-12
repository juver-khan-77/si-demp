import { useEffect, useRef } from 'react';
import { SignovaVoiceStatus } from '../hooks/useSignovaVoice';

interface SignovaGenieWidgetProps {
  status: SignovaVoiceStatus;
  onActivate: () => void;
}

export function SignovaGenieWidget({
  status,
  onActivate,
}: SignovaGenieWidgetProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef(status);
  const onActivateRef = useRef(onActivate);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    onActivateRef.current = onActivate;
  }, [onActivate]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const x = c.getContext('2d');
    if (!x) return;

    let W = window.innerWidth;
    let H = window.innerHeight;
    let rx = W - 85;
    let ry = H - 110;
    let mx = W / 2;
    let my = H / 2;
    let drag = false;
    let movedDistance = 0;
    let downX = 0;
    let downY = 0;
    let ox = 0;
    let oy = 0;
    let idle = 0;
    let t = 0;
    let tick = 0;
    let rafId = 0;

    const resize = () => {
      W = c.width = window.innerWidth;
      H = c.height = window.innerHeight;
      rx = Math.max(45, Math.min(W - 45, rx));
      ry = Math.max(55, Math.min(H - 75, ry));
    };
    resize();

    const smoke: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      a: number;
    }> = [];

    function rr(
      X: number,
      Y: number,
      w: number,
      h: number,
      R: number,
      F?: string
    ) {
      if (!x) return;
      x.beginPath();
      x.moveTo(X + R, Y);
      x.arcTo(X + w, Y, X + w, Y + h, R);
      x.arcTo(X + w, Y + h, X, Y + h, R);
      x.arcTo(X, Y + h, X, Y, R);
      x.arcTo(X, Y, X + w, Y, R);
      x.closePath();
      if (F) {
        x.fillStyle = F;
        x.fill();
      }
    }

    const hit = (cx: number, cy: number) =>
      Math.hypot(cx - rx, cy - (ry + 10)) < 58;

    const startPointer = (cx: number, cy: number, e?: Event) => {
      if (hit(cx, cy)) {
        e?.preventDefault();
        drag = true;
        idle = 0;
        movedDistance = 0;
        downX = cx;
        downY = cy;
        ox = cx - rx;
        oy = cy - ry;
        document.body.style.cursor = 'grabbing';
      }
    };

    const movePointer = (cx: number, cy: number) => {
      mx = cx;
      my = cy;
      idle = 0;
      if (drag) {
        movedDistance = Math.hypot(mx - downX, my - downY);
        rx = Math.max(45, Math.min(W - 45, mx - ox));
        ry = Math.max(55, Math.min(H - 75, my - oy));
      } else {
        document.body.style.cursor = hit(mx, my) ? 'pointer' : '';
      }
    };

    const endPointer = () => {
      if (drag) {
        drag = false;
        document.body.style.cursor = hit(mx, my) ? 'pointer' : '';
        if (movedDistance < 8) {
          onActivateRef.current();
        }
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) startPointer(e.clientX, e.clientY, e);
    };
    const onMouseMove = (e: MouseEvent) => movePointer(e.clientX, e.clientY);
    const onMouseUp = () => endPointer();

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) startPointer(touch.clientX, touch.clientY, e);
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) movePointer(touch.clientX, touch.clientY);
    };
    const onTouchEnd = () => endPointer();

    window.addEventListener('resize', resize);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);

    const loop = () => {
      t += 0.06;
      idle += 0.016;
      tick++;
      x.clearRect(0, 0, W, H);

      const activeVoice =
        statusRef.current === 'listening' || statusRef.current === 'speaking';
      const dx = mx - rx;
      const dy = my - ry;
      const ang = Math.atan2(dy, dx);
      const dist = Math.min(1, Math.hypot(dx, dy) / 250);
      const sleep = idle > 5 && !activeVoice;
      const bob = Math.sin(t) * (sleep ? 1.5 : 4);
      const tx = sleep ? 0 : Math.cos(ang) * dist * 4;
      const ty = sleep ? 3 : Math.sin(ang) * dist * 4;
      const sway = Math.sin(t * 1.6) * 12 - tx * 1.8;

      if (tick % 4 === 0) {
        smoke.push({
          x: rx + sway * 0.85 + (Math.random() - 0.5) * 5,
          y: ry + 68 + bob,
          vx: (Math.random() - 0.5) * 0.4 - tx * 0.08,
          vy: 0.35 + Math.random() * 0.4,
          r: 2.5 + Math.random() * 2.5,
          a: 0.32,
        });
      }

      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.x += p.vx + Math.sin(t + i) * 0.15;
        p.y += p.vy;
        p.r += 0.12;
        p.a -= 0.009;
        if (p.a <= 0) {
          smoke.splice(i, 1);
          continue;
        }
        x.fillStyle = activeVoice
          ? `rgba(34, 255, 102, ${p.a * 0.75})`
          : `rgba(235, 248, 255, ${p.a})`;
        x.beginPath();
        x.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        x.fill();
      }

      const aura = x.createRadialGradient(
        rx,
        ry + 10 + bob,
        8,
        rx,
        ry + 15 + bob,
        70
      );
      aura.addColorStop(
        0,
        activeVoice ? 'rgba(34, 255, 102, 0.32)' : 'rgba(34, 255, 102, 0.16)'
      );
      aura.addColorStop(0.6, 'rgba(255, 255, 255, 0.06)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      x.fillStyle = aura;
      x.beginPath();
      x.arc(rx, ry + 15 + bob, 70, 0, Math.PI * 2);
      x.fill();

      const tg = x.createLinearGradient(
        rx,
        ry + 24 + bob,
        rx + sway,
        ry + 75 + bob
      );
      tg.addColorStop(0, '#ffffff');
      tg.addColorStop(0.5, activeVoice ? '#22ff66' : '#86efac');
      tg.addColorStop(1, 'rgba(255,255,255,0.08)');
      x.fillStyle = tg;
      x.beginPath();
      x.moveTo(rx - 18, ry + 22 + bob);
      x.bezierCurveTo(
        rx - 18,
        ry + 45 + bob,
        rx + sway * 0.5,
        ry + 58 + bob,
        rx + sway,
        ry + 76 + bob
      );
      x.bezierCurveTo(
        rx + sway * 0.6 + 4,
        ry + 58 + bob,
        rx + 18,
        ry + 45 + bob,
        rx + 18,
        ry + 22 + bob
      );
      x.closePath();
      x.fill();

      x.save();
      x.translate(rx + tx * 0.4, ry + bob + ty * 0.4);
      x.rotate(tx * 0.015);
      x.strokeStyle = '#cbd5e1';
      x.lineWidth = 3.5;
      x.beginPath();
      x.moveTo(0, -26);
      x.lineTo(0, -40);
      x.stroke();

      const antennaColor = activeVoice ? '#22ff66' : '#ffffff';
      const g = x.createRadialGradient(0, -43, 1, 0, -43, 12);
      g.addColorStop(
        0,
        activeVoice ? 'rgba(34,255,102,0.95)' : 'rgba(255,255,255,0.8)'
      );
      g.addColorStop(1, 'rgba(34,255,102,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, -43, 12, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = antennaColor;
      x.beginPath();
      x.arc(0, -43, 4, 0, Math.PI * 2);
      x.fill();

      x.strokeStyle = '#cbd5e1';
      x.lineWidth = 2;
      rr(35, -3, 8, 7, 3.5);
      x.stroke();
      rr(-38, -10, 9, 20, 4, '#cbd5e1');
      rr(29, -10, 9, 20, 4, '#cbd5e1');
      rr(-32, -26, 64, 52, 14, '#dcfce7');
      rr(-30, -24, 60, 48, 13, '#ffffff');
      rr(-24, -18, 48, 36, 10, '#050608');

      [-14, 14].forEach((px) => {
        const bg = x.createRadialGradient(px, 7, 1, px, 7, 8);
        bg.addColorStop(0, 'rgba(34, 255, 102, 0.35)');
        bg.addColorStop(1, 'transparent');
        x.fillStyle = bg;
        x.beginPath();
        x.arc(px, 7, 8, 0, Math.PI * 2);
        x.fill();
      });

      [-10, 10].forEach((ex) => {
        if (sleep) {
          x.strokeStyle = '#22ff66';
          x.lineWidth = 2;
          x.lineCap = 'round';
          x.beginPath();
          x.arc(ex, -2, 4.5, 0.1 * Math.PI, 0.9 * Math.PI);
          x.stroke();
        } else {
          x.fillStyle = '#fff';
          x.beginPath();
          x.ellipse(ex, -2, 5.5, 6.5, 0, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = '#22ff66';
          x.beginPath();
          x.arc(ex + tx * 0.6, -2 + ty * 0.6, 3.5, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = '#050608';
          x.beginPath();
          x.arc(ex + tx * 0.7, -2 + ty * 0.7, 1.8, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = '#fff';
          x.beginPath();
          x.arc(ex + tx * 0.6 - 1, -3 + ty * 0.6, 1, 0, Math.PI * 2);
          x.fill();
        }
      });

      x.strokeStyle = '#22ff66';
      x.lineWidth = 2.5;
      x.lineCap = 'round';
      x.beginPath();
      x.arc(0, 6, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
      x.stroke();
      x.restore();

      if (sleep) {
        x.fillStyle = '#dcfce7';
        x.font = 'bold 12px sans-serif';
        x.fillText('z', rx + 26, ry - 28 - ((t * 6) % 14));
        x.fillText('Z', rx + 34, ry - 36 - ((t * 6) % 14));
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      document.body.style.cursor = '';
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-screen h-screen pointer-events-none z-40"
    />
  );
}
