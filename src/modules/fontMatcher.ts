import { msg } from '../i18n';
import type { FontFamily, FontRef, WeightMapping } from '../types';
import { mappingKey } from './utils';

const normalize = (s: string) => s.toLowerCase().replace(/[\s_-]/g, '');
const isItalic = (s: string) => /italic|oblique|斜体/i.test(s);
const widthClass = (s: string) =>
  /condensed|narrow|compressed/i.test(s)
    ? 'condensed'
    : /expanded|extended|wide/i.test(s)
      ? 'expanded'
      : 'normal';
export function styleWeight(style: string): number | null {
  const s = normalize(style).replace(
    /italic|oblique|condensed|narrow|compressed|expanded|extended|wide/g,
    '',
  );
  if (/^(thin|hairline|极细|纤细)$/.test(s)) return 100;
  if (/^(extralight|ultralight|特细)$/.test(s)) return 200;
  if (/^(light|细体|细)$/.test(s)) return 300;
  if (/^(regular|normal|book|roman|常规|标准|正常|italic|)$/.test(s)) return 400;
  if (/^(medium|中等|中黑)$/.test(s)) return 500;
  if (/^(semibold|demibold|半粗|中粗)$/.test(s)) return 600;
  if (/^(bold|粗体|粗)$/.test(s)) return 700;
  if (/^(extrabold|ultrabold|特粗)$/.test(s)) return 800;
  if (/^(black|heavy|ultrablack|特黑|重黑)$/.test(s)) return 900;
  const numeric = s.match(/^(100|200|300|400|500|600|700|800|900)$/);
  return numeric ? Number(numeric[1]) : null;
}
export function matchFont(
  source: FontRef,
  weight: number | null,
  target: FontFamily,
): WeightMapping {
  const base = { key: mappingKey(source, weight), source, weight };
  const knownWeight = source.variationSettings?.wght ?? weight ?? styleWeight(source.style);
  const exact = target.styles.find(
    (style) =>
      normalize(style) === normalize(source.style) &&
      (knownWeight === null || styleWeight(style) === null || styleWeight(style) === knownWeight),
  );
  const candidates = target.styles.filter(
    (s) => isItalic(s) === isItalic(source.style) && widthClass(s) === widthClass(source.style),
  );
  const matchingWeight =
    knownWeight === null ? undefined : candidates.find((s) => styleWeight(s) === knownWeight);
  if (target.axes.includes('wght') && knownWeight !== null) {
    const style =
      exact ?? matchingWeight ?? candidates.find((s) => styleWeight(s) === 400) ?? candidates[0];
    if (style)
      return {
        ...base,
        target: { family: target.family, style, variationSettings: { wght: knownWeight } },
        kind: 'variable',
        reason: msg('engine.variable', { n: knownWeight }),
      };
  }
  if (exact || matchingWeight)
    return {
      ...base,
      target: { family: target.family, style: exact ?? matchingWeight! },
      kind: 'exact',
      reason: msg('engine.exact'),
    };
  if (knownWeight !== null) {
    const ranked = candidates
      .filter((s) => styleWeight(s) !== null)
      .sort(
        (a, b) => Math.abs(styleWeight(a)! - knownWeight) - Math.abs(styleWeight(b)! - knownWeight),
      );
    if (ranked[0])
      return {
        ...base,
        target: { family: target.family, style: ranked[0] },
        kind: 'approximate',
        reason: msg('engine.approx', { n: styleWeight(ranked[0])! }),
      };
  }
  return {
    ...base,
    target: null,
    kind: 'unresolved',
    reason: msg('engine.unresolved'),
  };
}
