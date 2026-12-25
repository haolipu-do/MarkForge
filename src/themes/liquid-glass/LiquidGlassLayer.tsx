/**
 * @file src/themes/liquid-glass/LiquidGlassLayer.tsx
 * @description 液态玻璃运行期挂载层：协同 Win11 原生 Acrylic 桌面透视、淡淡着色玻璃面纱、离屏 SDF 折射滤镜池及全局指针光学引擎
 * @module 液态玻璃显示风格模块
 */
import React, { useEffect, useMemo, useRef } from 'react';
import type { ThemeMode, ThemeStyleId } from '../types';
import {
  LENS_PROFILES,
  getDisplacementMapDataUrl,
  getNoiseGrainDataUrl,
  type GlassLensBucket,
} from './refractionMap';
import { startLiquidGlassPointerEngine } from './pointerEngine';
import { applyLiquidGlassClarity, readLiquidGlassClarity } from './LiquidGlassControls';

interface LiquidGlassLayerProps {
  themeStyle: ThemeStyleId;
  theme: ThemeMode;
}

const BUCKETS: GlassLensBucket[] = ['pill', 'btn', 'tab', 'panel', 'modal'];

/**
 * 仅在当前风格为 `liquid-glass` 时激活；切回其他风格时立即关闭原生透明材质并释放所有监听与 DOM
 */
export const LiquidGlassLayer: React.FC<LiquidGlassLayerProps> = ({ themeStyle, theme }) => {
  const isActive = themeStyle === 'liquid-glass';
  const prevIsActiveRef = useRef(isActive);

  // 协同 Electron 主进程启停 Win11 原生 Acrylic 桌面透视材质，确保不影响其他主题
  useEffect(() => {
    let cancelled = false;
    const isToggle = prevIsActiveRef.current !== isActive;
    prevIsActiveRef.current = isActive;

    const applyNativeGlass = async () => {
      const api = window.electronAPI?.setGlassMode;
      if (!isActive) {
        delete document.documentElement.dataset.lgNative;
        document.documentElement.style.removeProperty('--lg-clarity');
        window.dispatchEvent(new CustomEvent('mf-lg-native-changed'));
        if (api) {
          try {
            const res = await api({ enabled: false, theme });
            if (!cancelled && isToggle && res?.needsRestart) {
              const shouldRestart = window.confirm(
                '已切回常规主题。重启应用后将启用零闪屏原生不透明窗口，现在立即重启吗？'
              );
              if (shouldRestart) {
                void window.electronAPI?.relaunchApp?.();
              }
            }
          } catch {}
        }
        return;
      }

      applyLiquidGlassClarity(readLiquidGlassClarity());

      if (!api) {
        document.documentElement.dataset.lgNative = 'false';
        window.dispatchEvent(new CustomEvent('mf-lg-native-changed'));
        return;
      }

      try {
        const res = await api({ enabled: true, theme });
        if (!cancelled) {
          document.documentElement.dataset.lgNative = res?.active ? 'true' : 'false';
          window.dispatchEvent(new CustomEvent('mf-lg-native-changed'));
          if (isToggle && res?.needsRestart) {
            const shouldRestart = window.confirm(
              '「液态玻璃」原生透明效果需要重启应用以启用透明窗口。现在立即重启吗？'
            );
            if (shouldRestart) {
              void window.electronAPI?.relaunchApp?.();
            }
          }
        }
      } catch {
        if (!cancelled) {
          document.documentElement.dataset.lgNative = 'false';
          window.dispatchEvent(new CustomEvent('mf-lg-native-changed'));
        }
      }
    };

    void applyNativeGlass();
    return () => {
      cancelled = true;
    };
  }, [isActive, theme]);

  useEffect(() => {
    if (!isActive) return;
    return startLiquidGlassPointerEngine();
  }, [isActive]);

  const filterAssets = useMemo(() => {
    if (!isActive) return null;
    return {
      grainUrl: getNoiseGrainDataUrl(),
      maps: BUCKETS.map((bucket) => ({
        profile: LENS_PROFILES[bucket],
        href: getDisplacementMapDataUrl(bucket),
      })),
    };
  }, [isActive]);

  if (!isActive || !filterAssets) return null;

  return (
    <>
      {/* 离屏 SVG 光学折射滤镜池：单通道纯净圆角 SDF 倒角位移 */}
      <svg
        className="lg-svg-defs"
        aria-hidden="true"
        width="0"
        height="0"
        focusable="false"
      >
        <defs>
          {filterAssets.maps.map(({ profile, href }) => {
            if (!href) return null;
            const filterId = `lg-refract-${profile.id}`;
            return (
              <filter
                key={filterId}
                id={filterId}
                x="0%"
                y="0%"
                width="100%"
                height="100%"
                colorInterpolationFilters="sRGB"
                filterUnits="objectBoundingBox"
              >
                <feImage
                  href={href}
                  x="0%"
                  y="0%"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="dispMap"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="dispMap"
                  scale={profile.scale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            );
          })}
        </defs>
      </svg>

      {/* L0 着色玻璃底景层：
          - Win11 原生 Acrylic 启用时（data-lg-native="true"）：隐去实底，仅保留淡淡的冰蓝/深海着色面纱与柔和边角氛围，直接透出模糊桌面
          - 回退模式下：展示全幅极光流体渐变底景 */}
      <div className="lg-backdrop" aria-hidden="true">
        <div className="lg-mesh" />
        <div className="lg-orb lg-orb-1" />
        <div className="lg-orb lg-orb-2" />
        <div className="lg-orb lg-orb-3" />
        <div className="lg-orb lg-orb-4" />
        <div className="lg-orb lg-orb-5" />
        <div className="lg-cursor-aura" />
        <div className="lg-glass-veil" />
        {filterAssets.grainUrl && (
          <div
            className="lg-grain"
            style={{ backgroundImage: `url("${filterAssets.grainUrl}")` }}
          />
        )}
      </div>
    </>
  );
};
