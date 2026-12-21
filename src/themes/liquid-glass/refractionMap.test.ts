/**
 * @file src/themes/liquid-glass/refractionMap.test.ts
 * @description 液态玻璃 SDF 倒角有向距离场、斯涅尔折射位移计算与贴图像素生成的单元测试
 * @module 液态玻璃显示风格模块
 */
import { describe, expect, it } from 'vitest';
import {
  LENS_PROFILES,
  buildDisplacementPixels,
  computeBevelRefraction,
  roundedRectSDF,
} from './refractionMap';

describe('liquid-glass optical refraction engine', () => {
  it('computes negative SDF inside, zero on edge, and positive outside rounded rect', () => {
    const inside = roundedRectSDF(0, 0, 50, 20, 10);
    expect(inside.dist).toBeLessThan(0);

    const onRightEdge = roundedRectSDF(50, 0, 50, 20, 10);
    expect(Math.abs(onRightEdge.dist)).toBeLessThan(1e-4);
    expect(onRightEdge.nx).toBeCloseTo(1, 3);
    expect(onRightEdge.ny).toBeCloseTo(0, 3);

    const outside = roundedRectSDF(60, 0, 50, 20, 10);
    expect(outside.dist).toBeCloseTo(10, 3);
  });

  it('produces zero displacement in flat interior and directional refraction on bevel', () => {
    const center = computeBevelRefraction(20, 12, 1.48, 1, 0);
    expect(center.dx).toBe(0);
    expect(center.dy).toBe(0);

    const bevelEdge = computeBevelRefraction(2, 12, 1.48, 1, 0);
    expect(bevelEdge.dx).toBeGreaterThan(0);
    expect(bevelEdge.dy).toBe(0);

    const oppositeEdge = computeBevelRefraction(2, 12, 1.48, -1, 0);
    expect(oppositeEdge.dx).toBeCloseTo(-bevelEdge.dx, 5);
  });

  it('generates neutral (128, 128) interior pixels and refracted edge pixels', () => {
    const profile = LENS_PROFILES.btn;
    const pixels = buildDisplacementPixels(profile);
    expect(pixels.length).toBe(profile.width * profile.height * 4);

    // Center pixel must be neutral (no text distortion)
    const cx = Math.floor(profile.width / 2);
    const cy = Math.floor(profile.height / 2);
    const cIdx = (cy * profile.width + cx) * 4;
    expect(pixels[cIdx]).toBe(128);
    expect(pixels[cIdx + 1]).toBe(128);
    expect(pixels[cIdx + 2]).toBe(128);
    expect(pixels[cIdx + 3]).toBe(255);

    // Left bevel pixel should deviate from neutral along X axis
    const lx = 2;
    const lIdx = (cy * profile.width + lx) * 4;
    expect(pixels[lIdx]).not.toBe(128);

    // Right bevel pixel should deviate in the opposite direction
    const rx = profile.width - 3;
    const rIdx = (cy * profile.width + rx) * 4;
    expect(Math.sign(pixels[lIdx] - 128)).toBe(-Math.sign(pixels[rIdx] - 128));
  });
});
