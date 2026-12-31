import { useEffect, useState } from 'react';
import BinaryRainCanvas from './BinaryRainCanvas.jsx';
import glassBrainImg from '../assets/glass-brain.webp';
import fmriSlicesImg from '../assets/fmri-slices.webp';

export const SCENES = [
  { id: 'binary', label: 'Binary data stream', durationMs: 7000 },
  { id: 'glass-brain', label: 'Glass brain tractography', durationMs: 10000 },
  { id: 'fmri-slices', label: 'fMRI three-plane slices', durationMs: 10000 },
];

// Educational-psychology learning propagation sequence:
// Visual intake (Occipital) -> Attention/Spatial (Parietal) -> Working Memory (Prefrontal) -> Memory Encoding (Hippocampus)
export const BRAIN_STAGES = [
  { id: 'occipital', label: 'Occipital', delay: '0s' },
  { id: 'parietal', label: 'Parietal', delay: '2.4s' },
  { id: 'prefrontal', label: 'Prefrontal', delay: '4.8s' },
  { id: 'hippocampus', label: 'Hippocampus', delay: '7.2s' },
];

// Coordinates aligned to lateral glass-brain.jpg (anterior/frontal left, posterior/occipital right)
const GLASS_BRAIN_REGIONS = [
  { id: 'occipital', x: '68%', y: '52%', w: '28%', h: '34%', delay: '0s' },
  { id: 'parietal', x: '56%', y: '31%', w: '30%', h: '30%', delay: '2.4s' },
  { id: 'prefrontal', x: '34%', y: '40%', w: '34%', h: '36%', delay: '4.8s' },
  { id: 'hippocampus', x: '50%', y: '56%', w: '28%', h: '26%', delay: '7.2s' },
];

// Matching sequential clusters across sagittal (left), coronal (center), and axial (right) planes
const FMRI_SLICE_REGIONS = [
  {
    id: 'occipital',
    delay: '0s',
    spots: [
      { x: '12%', y: '54%', size: '14%' },
      { x: '78%', y: '67%', size: '12%' },
    ],
  },
  {
    id: 'parietal',
    delay: '2.4s',
    spots: [
      { x: '17%', y: '37%', size: '14%' },
      { x: '50%', y: '34%', size: '12%' },
      { x: '84%', y: '51%', size: '12%' },
    ],
  },
  {
    id: 'prefrontal',
    delay: '4.8s',
    spots: [
      { x: '27%', y: '46%', size: '16%' },
      { x: '46%', y: '38%', size: '12%' },
      { x: '79%', y: '31%', size: '14%' },
    ],
  },
  {
    id: 'hippocampus',
    delay: '7.2s',
    spots: [
      { x: '19%', y: '55%', size: '12%' },
      { x: '54%', y: '50%', size: '12%' },
      { x: '74%', y: '52%', size: '12%' },
    ],
  },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReduced(Boolean(event.matches));
    setReduced(Boolean(mq.matches));
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

export default function SignInBackdrop({
  activeIndex: controlledIndex,
  onSelectScene,
  showControls = true,
  controlsClassName = 'absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5',
}) {
  const [internalIndex, setInternalIndex] = useState(0);
  const reducedMotion = usePrefersReducedMotion();

  const isControlled = typeof controlledIndex === 'number';
  const activeIndex = isControlled ? controlledIndex : internalIndex;

  useEffect(() => {
    if (reducedMotion || isControlled) return undefined;
    const duration = SCENES[activeIndex]?.durationMs ?? 7000;
    const timer = window.setTimeout(() => {
      setInternalIndex((prev) => (prev + 1) % SCENES.length);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isControlled, reducedMotion]);

  const handleSelect = (idx) => {
    if (typeof onSelectScene === 'function') {
      onSelectScene(idx);
    }
    if (!isControlled) {
      setInternalIndex(idx);
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden bg-[#03070d]"
      >
        {/* Scene 0: Crisp full-bleed steel/ice-blue binary rain */}
        <div
          className={`absolute inset-0 transform-gpu will-change-[opacity] transition-opacity duration-[2400ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            activeIndex === 0 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <BinaryRainCanvas active={activeIndex === 0} reducedMotion={reducedMotion} />
        </div>

        {/* Scene 1: Translucent glass brain with sequential 4-stage HRF wave & pathway arc */}
        <div
          className={`absolute inset-0 transform-gpu will-change-[opacity] transition-opacity duration-[2400ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            activeIndex === 1 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <img
            src={glassBrainImg}
            alt=""
            decoding="async"
            loading="eager"
            className={`w-full h-full object-cover object-center blur-[0.6px] transform-gpu ${
              !reducedMotion && activeIndex === 1 ? 'animate-brain-drift' : ''
            }`}
          />
          {GLASS_BRAIN_REGIONS.map((region) => (
            <div key={region.id} data-brain-stage={region.id}>
              <div
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none transform-gpu ${
                  reducedMotion
                    ? 'opacity-25'
                    : activeIndex === 1
                      ? 'animate-hrf-wave'
                      : 'opacity-0'
                }`}
                style={{
                  left: region.x,
                  top: region.y,
                  width: region.w,
                  height: region.h,
                  animationDelay: region.delay,
                  background:
                    'radial-gradient(ellipse at center, rgba(255, 178, 76, 0.42) 0%, rgba(232, 124, 34, 0.16) 46%, transparent 74%)',
                }}
              />
              <div
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none transform-gpu ${
                  reducedMotion
                    ? 'opacity-0'
                    : activeIndex === 1
                      ? 'animate-hrf-undershoot'
                      : 'opacity-0'
                }`}
                style={{
                  left: region.x,
                  top: region.y,
                  width: region.w,
                  height: region.h,
                  animationDelay: region.delay,
                  background:
                    'radial-gradient(ellipse at center, rgba(78, 148, 232, 0.28) 0%, rgba(52, 108, 196, 0.10) 50%, transparent 76%)',
                }}
              />
            </div>
          ))}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
          >
            <path
              d="M 68 52 Q 64 38 56 31 Q 44 28 34 40 Q 41 53 50 56"
              fill="none"
              stroke="rgba(255, 204, 128, 0.55)"
              strokeWidth="0.35"
              strokeLinecap="round"
              strokeDasharray="16 84"
              className={
                reducedMotion
                  ? 'opacity-20'
                  : activeIndex === 1
                    ? 'animate-neural-arc'
                    : 'opacity-0'
              }
            />
          </svg>
        </div>

        {/* Scene 2: 3-plane fMRI slices with sequential orange peak / cool-blue undershoot & gliding crosshairs */}
        <div
          className={`absolute inset-0 transform-gpu will-change-[opacity] transition-opacity duration-[2400ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${
            activeIndex === 2 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <img
            src={fmriSlicesImg}
            alt=""
            decoding="async"
            loading="eager"
            className="w-full h-full object-cover object-center blur-[0.6px] transform-gpu"
          />
          {FMRI_SLICE_REGIONS.map((region) => (
            <div key={region.id} data-fmri-stage={region.id}>
              {region.spots.map((s, idx) => (
                <div key={`${region.id}-${idx}`}>
                  <div
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none transform-gpu ${
                      reducedMotion
                        ? 'opacity-25'
                        : activeIndex === 2
                          ? 'animate-hrf-wave'
                          : 'opacity-0'
                    }`}
                    style={{
                      left: s.x,
                      top: s.y,
                      width: s.size,
                      aspectRatio: '1 / 1',
                      animationDelay: region.delay,
                      background:
                        'radial-gradient(circle at center, rgba(255, 148, 56, 0.45) 0%, rgba(224, 102, 32, 0.16) 48%, transparent 74%)',
                    }}
                  />
                  <div
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none transform-gpu ${
                      reducedMotion
                        ? 'opacity-0'
                        : activeIndex === 2
                          ? 'animate-hrf-undershoot'
                          : 'opacity-0'
                    }`}
                    style={{
                      left: s.x,
                      top: s.y,
                      width: s.size,
                      aspectRatio: '1 / 1',
                      animationDelay: region.delay,
                      background:
                        'radial-gradient(circle at center, rgba(88, 166, 255, 0.34) 0%, rgba(44, 108, 212, 0.12) 52%, transparent 76%)',
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
          <div
            className={`hidden md:block absolute top-[20%] bottom-[20%] left-[21%] w-px bg-[#6fb0f5]/45 ${
              !reducedMotion && activeIndex === 2 ? 'animate-crosshair-y' : ''
            }`}
          />
          <div
            className={`hidden md:block absolute left-[6%] right-[66%] top-[49%] h-px bg-[#6fb0f5]/45 ${
              !reducedMotion && activeIndex === 2 ? 'animate-crosshair-x' : ''
            }`}
          />
          <div
            className={`hidden md:block absolute top-[18%] bottom-[18%] right-[21%] w-px bg-[#6fb0f5]/45 ${
              !reducedMotion && activeIndex === 2 ? 'animate-crosshair-y' : ''
            }`}
          />
          <div
            className={`hidden md:block absolute right-[6%] left-[66%] top-[49%] h-px bg-[#6fb0f5]/45 ${
              !reducedMotion && activeIndex === 2 ? 'animate-crosshair-x' : ''
            }`}
          />
        </div>

        {/* Light matte tint + vignette + whisper grain (no per-frame full-screen backdrop-blur readback) */}
        <div className="absolute inset-0 bg-[#050910]/[0.08]" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(3, 7, 13, 0) 0%, rgba(3, 7, 13, 0.34) 100%)',
          }}
        />
        <div className="absolute inset-0 signin-grain" />
      </div>

      {showControls && (
        <div
          role="group"
          aria-label="Background scenes"
          className={controlsClassName}
        >
          {SCENES.map((scene, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={scene.id}
                type="button"
                aria-label={`Show ${scene.label}`}
                aria-pressed={isActive}
                onClick={() => handleSelect(idx)}
                className="p-2 flex items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8ec5ff]"
              >
                <span
                  aria-hidden="true"
                  className={`block h-2 rounded-full transition-all duration-300 ${
                    isActive
                      ? 'w-5 bg-white/90'
                      : 'w-2 bg-white/30 hover:bg-white/55'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
