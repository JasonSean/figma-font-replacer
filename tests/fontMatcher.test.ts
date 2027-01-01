import { describe, expect, it } from 'vitest';
import { matchFont, styleWeight } from '../src/modules/fontMatcher';
import { target } from './figmaMock';
describe('字体匹配', () => {
  it('识别常见字重与大小写、空格差异', () => {
    expect(styleWeight('Extra Light Italic')).toBe(200);
    expect(styleWeight('DemiBold')).toBe(600);
    expect(styleWeight('Mystery')).toBeNull();
    expect(matchFont({ family: 'A', style: 'Semibold' }, 600, target)).toMatchObject({
      kind: 'exact',
      target: { style: 'SemiBold' },
    });
  });
  it('缺字重建议最近值，未知样式不降级为 Regular', () => {
    expect(matchFont({ family: 'A', style: 'Heavy' }, 900, target)).toMatchObject({
      kind: 'approximate',
      target: { style: 'Bold' },
    });
    expect(matchFont({ family: 'A', style: 'Mystery' }, null, target)).toMatchObject({
      kind: 'unresolved',
      target: null,
    });
  });
  it('不自动丢失斜体和字宽', () => {
    expect(matchFont({ family: 'A', style: 'Bold Italic' }, 700, target).kind).toBe('unresolved');
    expect(matchFont({ family: 'A', style: 'Condensed Bold' }, 700, target).kind).toBe(
      'unresolved',
    );
  });
  it('仅向可变目标传递支持的 wght 轴', () => {
    const variable = { ...target, axes: ['wght'] };
    const result = matchFont(
      { family: 'A', style: 'Regular', variationSettings: { wght: 550, wdth: 80 } },
      550,
      variable,
    );
    expect(result).toMatchObject({
      kind: 'variable',
      target: { variationSettings: { wght: 550 } },
    });
    expect(result.target?.variationSettings).not.toHaveProperty('wdth');
    const staticResult = matchFont(
      { family: 'A', style: 'Regular', variationSettings: { wght: 700 } },
      700,
      target,
    );
    expect(staticResult.target?.style).toBe('Bold');
  });
});
