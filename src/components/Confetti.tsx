"use client";
import { useEffect, useRef } from "react";

const COLORS = ["#059669", "#00e05a", "#6366f1", "#f59e0b", "#ec4899", "#171717"];

/** Two confetti pops that fall and clear by themselves. Skipped for people who ask for reduced motion. */
export default function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    g.scale(dpr, dpr);

    // One pop from each lower corner, aimed up and inwards.
    const power = Math.sqrt(h) * 44;
    const bits = Array.from({ length: 160 }, (_, i) => {
      const left = i % 2 === 0;
      const angle = ((50 + Math.random() * 38) * Math.PI) / 180;
      const speed = power * (0.45 + Math.random() * 0.6);
      return {
        x: left ? 0 : w,
        y: h * 0.8,
        vx: Math.cos(angle) * speed * (left ? 1 : -1) * Math.min(1, w / 700),
        vy: -Math.sin(angle) * speed,
        size: 6 + Math.random() * 6,
        spin: Math.random() * 6,
        turn: (Math.random() - 0.5) * 12,
        color: COLORS[i % COLORS.length],
      };
    });

    let raf = 0;
    let last = performance.now();
    const start = last;
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const age = (now - start) / 1000;
      g.clearRect(0, 0, w, h);
      if (age > 4.5) return;
      g.globalAlpha = Math.min(1, Math.max(0, 4.5 - age));
      for (const b of bits) {
        b.vy += 900 * dt;
        b.vx *= 1 - 0.6 * dt;
        b.vy *= 1 - 0.9 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.spin += b.turn * dt;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.spin);
        g.fillStyle = b.color;
        g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        g.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} data-testid="confetti" aria-hidden className="pointer-events-none fixed inset-0 z-40 h-full w-full" />;
}
