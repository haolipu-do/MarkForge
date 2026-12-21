/**
 * @file src/themes/liquid-glass/LiquidGlassControls.tsx
 * @description 液态玻璃专属「透光度」调节滑杆控件，仅在液态玻璃风格激活时渲染于显示风格下拉菜单内
 * @module 液态玻璃显示风格模块
 */
import React, { useEffect, useState } from 'react';
import { Droplets } from 'lucide-react';

export const LG_CLARITY_STORAGE_KEY = 'markforge-liquid-glass-clarity';
export const DEFAULT_LG_CLARITY = 20;

/**
 * 读取并规范化本地保存的液态玻璃透光度百分比（0~100）
 */
export function readLiquidGlassClarity(): number {
  if (typeof window === 'undefined') return DEFAULT_LG_CLARITY;
  try {
    const raw = Number(localStorage.getItem(LG_CLARITY_STORAGE_KEY));
    if (Number.isFinite(raw)) {
      return Math.max(0, Math.min(100, Math.round(raw)));
    }
  } catch {}
  return DEFAULT_LG_CLARITY;
}

/**
 * 将透光度百分比（0~100）即时写入根元素 CSS 变量 `--lg-clarity`（0~1）
 */
export function applyLiquidGlassClarity(percent: number): void {
  if (typeof document === 'undefined') return;
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  document.documentElement.style.setProperty('--lg-clarity', (clamped / 100).toFixed(2));
}

export const LiquidGlassControls: React.FC = () => {
  const [clarity, setClarity] = useState<number>(() => readLiquidGlassClarity());
  const [isNative, setIsNative] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.lgNative === 'true'
  );

  useEffect(() => {
    applyLiquidGlassClarity(clarity);
    const syncNative = () => {
      setIsNative(document.documentElement.dataset.lgNative === 'true');
    };
    syncNative();
    window.addEventListener('mf-lg-native-changed', syncNative);
    return () => window.removeEventListener('mf-lg-native-changed', syncNative);
  }, [clarity]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setClarity(next);
    applyLiquidGlassClarity(next);
    try {
      localStorage.setItem(LG_CLARITY_STORAGE_KEY, String(next));
    } catch {}
  };

  return (
    <div
      className="lg-controls-panel px-3 py-2 space-y-1.5 select-none"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ') {
          e.stopPropagation();
        }
      }}
    >
      <div className="flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
          <Droplets className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>玻璃透光度</span>
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-[var(--accent-light)] text-[var(--accent)] font-medium">
            {isNative ? '桌面透视' : '极光底景'}
          </span>
          <span className="font-mono text-[10.5px] text-[var(--text-muted)] w-8 text-right">
            {clarity}%
          </span>
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={clarity}
        onChange={handleChange}
        aria-label="液态玻璃透光度"
        className="lg-clarity-slider w-full cursor-pointer"
      />

      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <span>薄雾透视</span>
        <span>完全透明</span>
      </div>
    </div>
  );
};
