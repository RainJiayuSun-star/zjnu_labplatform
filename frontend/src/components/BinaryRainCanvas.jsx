import { useEffect, useRef } from 'react';

const GLYPHS = ['0', '1'];
const DEPTH_LAYERS = [
  { fontSize: 11, speedMin: 1.6, speedMax: 2.9, color: 'rgba(64, 122, 188, 0.42)', lead: 'rgba(150, 204, 255, 0.72)', density: 0.92, spacingFactor: 1.2, lenMin: 14, lenSpan: 18 },
  { fontSize: 13, speedMin: 2.8, speedMax: 4.8, color: 'rgba(88, 158, 228, 0.68)', lead: 'rgba(198, 228, 255, 0.9)', density: 0.95, spacingFactor: 1.18, lenMin: 16, lenSpan: 22 },
  { fontSize: 16, speedMin: 4.2, speedMax: 7.2, color: 'rgba(122, 190, 252, 0.88)', lead: 'rgba(240, 248, 255, 1)', density: 0.78, spacingFactor: 1.4, lenMin: 18, lenSpan: 24 },
];

export default function BinaryRainCanvas({ active = true, reducedMotion = false }) {
  const canvasRef = useRef(null);
  const activeRef = useRef(active);
  const reducedRef = useRef(reducedMotion);
  const fadeStopAtRef = useRef(null);

  useEffect(() => {
    activeRef.current = active;
    reducedRef.current = reducedMotion;
    if (active) {
      fadeStopAtRef.current = null;
    } else if (!reducedMotion) {
      // Keep animating smoothly while the layer crossfades out (2.4s + buffer)
      fadeStopAtRef.current = performance.now() + 2600;
    }
  }, [active, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.getContext !== 'function') return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = null;
    let width = 0;
    let height = 0;
    let layerGroups = [];

    const buildColumns = () => {
      layerGroups = DEPTH_LAYERS.map((layer, layerIdx) => {
        const colSpacing = layer.fontSize * layer.spacingFactor;
        const count = Math.ceil(width / colSpacing);
        const cols = [];
        for (let i = 0; i < count; i += 1) {
          if (Math.random() > layer.density) continue;
          const length = layer.lenMin + Math.floor(Math.random() * layer.lenSpan);
          const chars = Array.from({ length }, () => GLYPHS[Math.random() < 0.5 ? 0 : 1]);
          cols.push({
            x: i * colSpacing + layerIdx * 4,
            y: Math.random() * (height + length * layer.fontSize * 1.4) - length * layer.fontSize * 0.5,
            speed: layer.speedMin + Math.random() * (layer.speedMax - layer.speedMin),
            length,
            chars,
            mutateAt: Math.random() * 10,
          });
        }
        return { layer, cols };
      });
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      width = rect.width || window.innerWidth || 1280;
      height = rect.height || window.innerHeight || 720;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildColumns();
    };

    const drawFrame = (advance) => {
      ctx.fillStyle = '#03070d';
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = 'center';

      for (let l = 0; l < layerGroups.length; l += 1) {
        const { layer, cols } = layerGroups[l];
        const { fontSize, color, lead, speedMin, speedMax } = layer;
        const lineHeight = fontSize * 1.12;
        ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

        for (let c = 0; c < cols.length; c += 1) {
          const col = cols[c];
          for (let j = 0; j < col.length; j += 1) {
            const gy = col.y - j * lineHeight;
            if (gy < -lineHeight || gy > height + lineHeight) continue;

            const fade = 1 - j / col.length;
            ctx.globalAlpha = Math.max(0.08, Math.pow(fade, 1.35));
            ctx.fillStyle = j === 0 ? lead : color;
            ctx.fillText(col.chars[j], col.x, gy);
          }

          if (advance) {
            col.y += col.speed;
            col.mutateAt -= 1;
            if (col.mutateAt <= 0) {
              const idx = Math.floor(Math.random() * col.chars.length);
              col.chars[idx] = GLYPHS[Math.random() < 0.5 ? 0 : 1];
              col.mutateAt = 3 + Math.random() * 8;
            }
            if (col.y - col.length * lineHeight > height) {
              col.y = -Math.random() * height * 0.25;
              col.speed = speedMin + Math.random() * (speedMax - speedMin);
            }
          }
        }
      }

      ctx.globalAlpha = 1;
    };

    resize();
    drawFrame(false);

    if (!reducedRef.current) {
      const tick = (now) => {
        const shouldAdvance =
          activeRef.current ||
          (fadeStopAtRef.current !== null && now < fadeStopAtRef.current);
        if (shouldAdvance) {
          drawFrame(true);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="w-full h-full block" />;
}
