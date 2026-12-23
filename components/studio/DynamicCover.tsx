'use client';
import { useEffect, useRef, useState } from 'react';
import './DynamicCover.css';

type CoverTheme = 'violet' | 'cyber' | 'aurora';

const STORAGE_KEY = 'wenxing_cover_dismissed_session';
const OPEN_EVENT = 'wenxing-open-cover';

// Exact natural anchor point of the floating 3-layer diamond crystal in /cover-hero-female.jpg
const CRYSTAL_UV = { u: 0.466, v: 0.212 };

const THEMES: Record<CoverTheme, { primary: string; secondary: string; accent: string; spark: string }> = {
  violet: {
    primary: '124, 92, 255',
    secondary: '192, 132, 252',
    accent: '56, 189, 248',
    spark: '244, 114, 182',
  },
  cyber: {
    primary: '168, 85, 247',
    secondary: '236, 72, 153',
    accent: '34, 211, 238',
    spark: '251, 191, 36',
  },
  aurora: {
    primary: '56, 189, 248',
    secondary: '129, 140, 248',
    accent: '45, 212, 191',
    spark: '192, 132, 252',
  },
};

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
  twinkleSpeed: number;
  depth: number;
  colorType: 'secondary' | 'accent' | 'spark';
}

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  rotSpeed: number;
  spinPhase: number;
  spinSpeed: number;
  depth: number;
  colorType: 'primary' | 'accent';
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  decay: number;
  colorType: 'accent' | 'secondary';
}

interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  decay: number;
  isDiamond: boolean;
  colorType: 'accent' | 'secondary';
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  rot: number;
}

export function openDynamicCover() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  }
}

export function DynamicCover() {
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [theme, setTheme] = useState<CoverTheme>('violet');
  const [pureMode, setPureMode] = useState(false);
  const [skipSession, setSkipSession] = useState(false);
  const [slashKey, setSlashKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const parallaxRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const themeRef = useRef<CoverTheme>(theme);
  const isOpenRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spawnShockwaveRef = useRef<((x: number, y: number) => void) | null>(null);
  const spawnMeteorRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  function triggerOpen(force: boolean) {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (!force) {
      try {
        if (sessionStorage.getItem(STORAGE_KEY) === '1') return;
      } catch {
        // Ignore storage restrictions
      }
    } else {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
      setSkipSession(false);
    }
    setPureMode(false);
    setIsClosing(false);
    setIsOpen(true);
    setSlashKey((k) => k + 1);
    setTimeout(() => {
      if (isOpenRef.current) spawnMeteorRef.current?.();
    }, 420);
    setTimeout(() => {
      if (isOpenRef.current) spawnMeteorRef.current?.();
    }, 760);
  }

  function handleClose() {
    if (!isOpenRef.current || isClosing) return;
    if (skipSession) {
      try {
        sessionStorage.setItem(STORAGE_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      setPureMode(false);
    }, 620);
  }

  // Auto-popup on launch + listen for manual reopen trigger
  useEffect(() => {
    const launchTimer = setTimeout(() => triggerOpen(false), 120);
    const onOpenEvent = () => triggerOpen(true);
    window.addEventListener(OPEN_EVENT, onOpenEvent);
    return () => {
      clearTimeout(launchTimer);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      window.removeEventListener(OPEN_EVENT, onOpenEvent);
    };
  }, []);

  // Lock page scroll only while cover is active
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Keyboard shortcuts (ESC to enter, H to toggle pure wallpaper)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'h' || e.key === 'H') {
        setPureMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isClosing, skipSession]);

  // 60fps Canvas VFX & Parallax Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;

    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };

    const createMote = (randomY: boolean): Mote => {
      const depth = 0.35 + Math.random() * 0.95;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : height + 10 + Math.random() * 40,
        vx: (Math.random() - 0.42) * 0.28 * depth,
        vy: -(0.22 + Math.random() * 0.68) * depth,
        r: (0.9 + Math.random() * 2.5) * depth,
        alpha: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.015 + Math.random() * 0.035,
        depth,
        colorType: Math.random() < 0.48 ? 'secondary' : Math.random() < 0.72 ? 'accent' : 'spark',
      };
    };

    const createShard = (randomY: boolean): Shard => {
      const depth = 0.55 + Math.random() * 0.9;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : height + 50,
        vx: (Math.random() - 0.46) * 0.35 * depth,
        vy: -(0.18 + Math.random() * 0.42) * depth,
        size: (7 + Math.random() * 14) * depth,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.018,
        spinPhase: Math.random() * Math.PI * 2,
        spinSpeed: 0.02 + Math.random() * 0.028,
        depth,
        colorType: Math.random() < 0.65 ? 'primary' : 'accent',
      };
    };

    const motes: Mote[] = Array.from({ length: 88 }, () => createMote(true));
    const shards: Shard[] = Array.from({ length: 13 }, () => createShard(true));
    const meteors: Meteor[] = [];
    const trailParticles: TrailParticle[] = [];
    const shockwaves: Shockwave[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnMeteor = () => {
      const fromRight = Math.random() < 0.72;
      const startX = fromRight
        ? width * (0.25 + Math.random() * 0.75)
        : width * (0.05 + Math.random() * 0.55);
      const startY = Math.random() * height * 0.42;
      const angle = Math.PI * (0.68 + Math.random() * 0.14);
      const speed = 11 + Math.random() * 10;
      meteors.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        len: 95 + Math.random() * 130,
        life: 1,
        decay: 0.018 + Math.random() * 0.015,
        colorType: Math.random() < 0.55 ? 'accent' : 'secondary',
      });
    };

    const spawnShockwave = (x: number, y: number) => {
      shockwaves.push({
        x,
        y,
        radius: 8,
        maxRadius: 150 + Math.random() * 70,
        life: 1,
        rot: Math.random() * Math.PI,
      });
      for (let i = 0; i < 18; i++) {
        const a = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
        const sp = 2.2 + Math.random() * 4.8;
        trailParticles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          r: 1.8 + Math.random() * 2.8,
          life: 1,
          decay: 0.024 + Math.random() * 0.018,
          isDiamond: i % 3 === 0,
          colorType: i % 2 === 0 ? 'accent' : 'secondary',
        });
      }
    };

    spawnMeteorRef.current = spawnMeteor;
    spawnShockwaveRef.current = spawnShockwave;

    const getArtworkScreenPoint = (u: number, v: number, parallaxX: number, parallaxY: number) => {
      const natW = imgRef.current?.naturalWidth || 1600;
      const natH = imgRef.current?.naturalHeight || 900;
      const boxW = width * 1.09;
      const boxH = height * 1.09;
      const scale = Math.max(boxW / natW, boxH / natH);
      const renderW = natW * scale;
      const renderH = natH * scale;
      const offsetX = (width - renderW) / 2 + parallaxX;
      const offsetY = (height - renderH) / 2 + parallaxY;
      return { x: offsetX + u * renderW, y: offsetY + v * renderH, scale };
    };

    const drawFourPointStar = (x: number, y: number, r: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -r * 2.2);
      ctx.quadraticCurveTo(0, 0, r * 2.2, 0);
      ctx.quadraticCurveTo(0, 0, 0, r * 2.2);
      ctx.quadraticCurveTo(0, 0, -r * 2.2, 0);
      ctx.quadraticCurveTo(0, 0, 0, -r * 2.2);
      ctx.fill();
      ctx.restore();
    };

    const drawCrystalAura = (time: number, px: number, py: number) => {
      const pal = THEMES[themeRef.current];
      const pt = getArtworkScreenPoint(CRYSTAL_UV.u, CRYSTAL_UV.v, px, py);
      const baseR = Math.max(46, 68 * pt.scale);

      ctx.save();
      ctx.translate(pt.x, pt.y);

      const pulse = 0.85 + Math.sin(time * 0.0024) * 0.15;
      const grad = ctx.createRadialGradient(0, 0, baseR * 0.08, 0, 0, baseR * 1.95 * pulse);
      grad.addColorStop(0, `rgba(${pal.secondary}, 0.20)`);
      grad.addColorStop(0.45, `rgba(${pal.primary}, 0.11)`);
      grad.addColorStop(1, `rgba(${pal.primary}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.95 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(-0.22);
      ctx.scale(1, 0.36);

      ctx.strokeStyle = `rgba(${pal.accent}, 0.34)`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([18, 10, 4, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.55, time * 0.0007, time * 0.0007 + Math.PI * 1.82);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${pal.secondary}, 0.42)`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([8, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.15, -time * 0.0011, -time * 0.0011 + Math.PI * 1.65);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 3; i++) {
        const angle = time * 0.0013 + (i * Math.PI * 2) / 3;
        const ox = Math.cos(angle) * baseR * 1.55;
        const oy = Math.sin(angle) * baseR * 1.55;
        ctx.fillStyle = i === 0 ? `rgba(${pal.accent}, 0.95)` : 'rgba(255, 255, 255, 0.9)';
        ctx.shadowColor = `rgba(${pal.primary}, 0.95)`;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      const flareH = baseR * (1.2 + Math.sin(time * 0.003) * 0.2);
      const flareGrad = ctx.createLinearGradient(0, -flareH, 0, flareH * 0.6);
      flareGrad.addColorStop(0, `rgba(${pal.accent}, 0)`);
      flareGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.16)');
      flareGrad.addColorStop(1, `rgba(${pal.primary}, 0)`);
      ctx.strokeStyle = flareGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -flareH);
      ctx.lineTo(0, flareH * 0.6);
      ctx.stroke();

      ctx.restore();
    };

    const drawShard = (s: Shard, px: number, py: number) => {
      const pal = THEMES[themeRef.current];
      const sx = s.x + px * (0.5 + s.depth * 0.9);
      const sy = s.y + py * (0.5 + s.depth * 0.9);
      const w = s.size * (0.35 + Math.abs(Math.cos(s.spinPhase)) * 0.55);
      const h = s.size * 1.35;
      const rgb = pal[s.colorType];

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(s.rot);
      ctx.shadowColor = `rgba(${rgb}, 0.75)`;
      ctx.shadowBlur = 14;

      ctx.fillStyle = `rgba(${rgb}, 0.24)`;
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(-w, 0);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(255, 255, 255, ${0.18 + Math.abs(Math.sin(s.spinPhase)) * 0.26})`;
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w, 0);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(235, 226, 255, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w, 0);
      ctx.lineTo(0, h);
      ctx.lineTo(-w, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    };

    let lastTrailTime = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (!isOpenRef.current) return;
      pointer.tx = (e.clientX / width - 0.5) * 2;
      pointer.ty = (e.clientY / height - 0.5) * 2;

      const now = performance.now();
      if (now - lastTrailTime > 24) {
        lastTrailTime = now;
        trailParticles.push({
          x: e.clientX,
          y: e.clientY,
          vx: (Math.random() - 0.5) * 1.1,
          vy: -0.3 - Math.random() * 0.9,
          r: 1.4 + Math.random() * 1.8,
          life: 0.9,
          decay: 0.032,
          isDiamond: Math.random() < 0.35,
          colorType: Math.random() < 0.5 ? 'accent' : 'secondary',
        });
      }
    };

    const animate = (time: number) => {
      rafId = requestAnimationFrame(animate);
      if (!isOpenRef.current) return;

      const driftX = Math.sin(time * 0.00038) * 7;
      const driftY = Math.cos(time * 0.00052) * 5;
      pointer.x += (pointer.tx - pointer.x) * 0.065;
      pointer.y += (pointer.ty - pointer.y) * 0.065;

      const imgShiftX = -pointer.x * 18 + driftX;
      const imgShiftY = -pointer.y * 12 + driftY;
      if (parallaxRef.current) {
        parallaxRef.current.style.transform = `translate3d(${imgShiftX.toFixed(2)}px, ${imgShiftY.toFixed(2)}px, 0)`;
      }

      ctx.clearRect(0, 0, width, height);
      const pal = THEMES[themeRef.current];

      drawCrystalAura(time, imgShiftX, imgShiftY);

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx;
        m.y += m.vy;
        m.phase += m.twinkleSpeed;

        if (m.y < -20 || m.x < -30 || m.x > width + 30) {
          motes[i] = createMote(false);
          continue;
        }

        const twinkle = 0.45 + Math.sin(m.phase) * 0.55;
        const a = m.alpha * twinkle;
        const mx = m.x + imgShiftX * (0.4 + m.depth * 0.7);
        const my = m.y + imgShiftY * (0.4 + m.depth * 0.7);
        const rgb = pal[m.colorType];

        if (m.r > 2.2 && twinkle > 0.85) {
          drawFourPointStar(mx, my, m.r * 1.15, `rgba(255, 255, 255, ${a * 0.92})`);
        }

        const g = ctx.createRadialGradient(mx, my, 0, mx, my, m.r * 4.2);
        g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
        g.addColorStop(0.35, `rgba(${rgb}, ${a * 0.75})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, m.r * 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        s.x += s.vx;
        s.y += s.vy;
        s.rot += s.rotSpeed;
        s.spinPhase += s.spinSpeed;
        if (s.y < -60 || s.x < -60 || s.x > width + 60) {
          shards[i] = createShard(false);
          continue;
        }
        drawShard(s, imgShiftX, imgShiftY);
      }

      if (Math.random() < 0.009) {
        spawnMeteor();
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const mt = meteors[i];
        mt.x += mt.vx;
        mt.y += mt.vy;
        mt.life -= mt.decay;
        if (mt.life <= 0) {
          meteors.splice(i, 1);
          continue;
        }
        const mag = Math.hypot(mt.vx, mt.vy) || 1;
        const tailX = mt.x - (mt.vx / mag) * mt.len;
        const tailY = mt.y - (mt.vy / mag) * mt.len;
        const rgb = pal[mt.colorType];

        const grad = ctx.createLinearGradient(mt.x, mt.y, tailX, tailY);
        grad.addColorStop(0, `rgba(255, 255, 255, ${mt.life})`);
        grad.addColorStop(0.25, `rgba(${rgb}, ${mt.life * 0.85})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);

        ctx.save();
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mt.x, mt.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();
        drawFourPointStar(mt.x, mt.y, 2.2 * mt.life, `rgba(255,255,255,${mt.life})`);
        ctx.restore();
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.radius += (sw.maxRadius - sw.radius) * 0.11;
        sw.life -= 0.032;
        if (sw.life <= 0) {
          shockwaves.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(sw.x, sw.y);
        ctx.rotate(sw.rot + (1 - sw.life) * 0.6);
        ctx.strokeStyle = `rgba(${pal.accent}, ${sw.life * 0.85})`;
        ctx.lineWidth = 2 * sw.life;
        ctx.shadowColor = `rgba(${pal.primary}, 0.9)`;
        ctx.shadowBlur = 16;

        ctx.beginPath();
        ctx.moveTo(0, -sw.radius);
        ctx.lineTo(sw.radius * 0.85, 0);
        ctx.lineTo(0, sw.radius);
        ctx.lineTo(-sw.radius * 0.85, 0);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = `rgba(${pal.secondary}, ${sw.life * 0.45})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, sw.radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = trailParticles.length - 1; i >= 0; i--) {
        const tp = trailParticles[i];
        tp.x += tp.vx;
        tp.y += tp.vy;
        tp.vx *= 0.96;
        tp.vy *= 0.96;
        tp.life -= tp.decay;
        if (tp.life <= 0) {
          trailParticles.splice(i, 1);
          continue;
        }
        const rgb = pal[tp.colorType];
        if (tp.isDiamond) {
          drawFourPointStar(tp.x, tp.y, tp.r * tp.life, `rgba(255,255,255,${tp.life})`);
        } else {
          ctx.fillStyle = `rgba(${rgb}, ${tp.life * 0.85})`;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, tp.r * tp.life, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove);
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  const overlayClass = [
    'wx-cover-overlay',
    isOpen ? 'is-open' : '',
    isClosing ? 'is-closing' : '',
    pureMode ? 'is-pure' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={overlayClass}
      data-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label="问形动态封面"
      aria-hidden={!isOpen}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button, label, input, .wx-cover-dock')) return;
        spawnShockwaveRef.current?.(e.clientX, e.clientY);
      }}
    >
      <div className="wx-cover-stage">
        <div ref={parallaxRef} className="wx-cover-parallax">
          <img
            ref={imgRef}
            className="wx-cover-img"
            src="/cover-hero-female.jpg"
            alt="问形二次元动态主视觉"
          />
        </div>
        <div className="wx-cover-rays" aria-hidden="true" />
        <div className="wx-cover-vignette" aria-hidden="true" />
        <canvas ref={canvasRef} className="wx-cover-canvas" />
        {slashKey > 0 && <div key={slashKey} className="wx-cover-slash play" aria-hidden="true" />}
      </div>

      <div className="wx-cover-hud" aria-hidden="true">
        <div className="wx-cover-corner wx-cover-tl" />
        <div className="wx-cover-corner wx-cover-tr" />
        <div className="wx-cover-corner wx-cover-bl" />
        <div className="wx-cover-corner wx-cover-br" />
        <div className="wx-cover-line-top" />
        <div className="wx-cover-line-bottom" />
      </div>

      <div className="wx-cover-ui">
        <div className="wx-cover-top">
          <div className="wx-cover-badge">
            <span className="wx-cover-dot" />
            <span>WENXING · PROMPT STUDIO</span>
          </div>

          <button className="wx-cover-skip" type="button" onClick={handleClose}>
            <span>跳过封面</span>
            <span className="wx-cover-kbd">ESC</span>
          </button>
        </div>

        <div className="wx-cover-hero">
          <div className="wx-cover-emblem-row wx-cover-stagger wx-cover-s1">
            <div className="wx-cover-emblem" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path d="M12 2.8L21.2 8L12 13.2L2.8 8L12 2.8Z" fill="#ffffff" />
                <path d="M2.8 12L12 17.2L21.2 12" stroke="#e9ddff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2.8 16L12 21.2L21.2 16" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="wx-cover-en-stack">
              <div className="wx-cover-kicker">FROM IDEA TO PROMPT</div>
              <div className="wx-cover-subbrand">WENXING PROMPT STUDIO</div>
            </div>
          </div>

          <div className="wx-cover-title-wrap wx-cover-stagger wx-cover-s2">
            <h1 className="wx-cover-title">问形</h1>
            <span className="wx-cover-vtag">AI STUDIO</span>
          </div>

          <div className="wx-cover-slogan wx-cover-stagger wx-cover-s3">
            让好想法，<span>有更好的表达。</span>
          </div>

          <p className="wx-cover-desc wx-cover-stagger wx-cover-s3">
            把脑海中一闪而过的灵感碎片，塑造成清晰、惊艳、可直接投入创作的高精度提示词。
          </p>

          <div className="wx-cover-tags wx-cover-stagger wx-cover-s4">
            <span className="wx-cover-chip"><i />灵感共创</span>
            <span className="wx-cover-chip"><i />画面构型</span>
            <span className="wx-cover-chip"><i />提示词精炼</span>
          </div>

          <div className="wx-cover-actions wx-cover-stagger wx-cover-s5">
            <button className="wx-cover-enter" type="button" onClick={handleClose}>
              <span>进入问形工作室</span>
              <span className="wx-cover-arrow">→</span>
            </button>

            <label className="wx-cover-check">
              <input
                type="checkbox"
                checked={skipSession}
                onChange={(e) => setSkipSession(e.target.checked)}
              />
              <span>本次会话不再自动弹出</span>
            </label>
          </div>
        </div>

        <div className="wx-cover-bottom">
          <div className="wx-cover-hint">✦ 移动鼠标感受 3D 视差 · 点击画面释放星芒棱镜</div>
        </div>
      </div>

      <div className="wx-cover-dock" aria-label="动态壁纸视图控制">
        <button
          className={`wx-cover-dock-btn ${theme === 'violet' ? 'active' : ''}`}
          type="button"
          onClick={() => setTheme('violet')}
        >
          星紫
        </button>
        <button
          className={`wx-cover-dock-btn ${theme === 'cyber' ? 'active' : ''}`}
          type="button"
          onClick={() => setTheme('cyber')}
        >
          霓虹
        </button>
        <button
          className={`wx-cover-dock-btn ${theme === 'aurora' ? 'active' : ''}`}
          type="button"
          onClick={() => setTheme('aurora')}
        >
          极光
        </button>
        <span className="wx-cover-dock-sep" aria-hidden="true" />
        <button
          className={`wx-cover-dock-btn ${pureMode ? 'active' : ''}`}
          type="button"
          onClick={() => setPureMode((v) => !v)}
        >
          {pureMode ? '恢复文字' : '纯净壁纸'}
        </button>
      </div>
    </div>
  );
}
