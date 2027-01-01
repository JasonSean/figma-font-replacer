import { vi } from 'vitest';
import type { FontFamily, FontRef } from '../src/types';
import { styleWeight } from '../src/modules/fontMatcher';

export const mixed = Symbol('mixed');
export const source: FontRef = { family: 'PingFang SC', style: 'Regular' };
export const target: FontFamily = {
  family: 'Noto Sans SC',
  styles: ['Regular', 'Medium', 'SemiBold', 'Bold'],
  axes: [],
};
type Character = {
  text: string;
  font: FontRef;
  size: number;
  fill: string;
  tracking: number;
  lineHeight: number;
};
let serial = 0;
export class MockNode {
  id = `node-${++serial}`;
  name: string;
  parent: MockNode | null = null;
  children: MockNode[] = [];
  visible = true;
  removed = false;
  width = 120;
  height = 24;
  type: string;
  constructor(type: string, name: string) {
    this.type = type;
    this.name = name;
  }
  add(...nodes: MockNode[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
    return this;
  }
  findAllWithCriteria({ types }: { types: string[] }): MockNode[] {
    return this.children.flatMap((child) => [
      ...(types.includes(child.type) ? [child] : []),
      ...child.findAllWithCriteria({ types }),
    ]);
  }
}
export class MockText extends MockNode {
  data: Character[];
  fallback: FontRef = source;
  hasMissingFont = false;
  textAutoResize = 'HEIGHT';
  failWrite = false;
  unreadable = false;
  writes = 0;
  constructor(
    name: string,
    chunks: { text: string; font: FontRef; size?: number }[] = [{ text: name, font: source }],
    type = 'TEXT',
  ) {
    super(type, name);
    this.data = chunks.flatMap((c) =>
      c.text.split('').map((text) => ({
        text,
        font: { ...c.font },
        size: c.size ?? 16,
        fill: '#123456',
        tracking: 2,
        lineHeight: 24,
      })),
    );
  }
  get characters() {
    return this.data.map((c) => c.text).join('');
  }
  set characters(value: string) {
    this.data = value.split('').map((text) => ({
      text,
      font: source,
      size: 16,
      fill: '#123456',
      tracking: 2,
      lineHeight: 24,
    }));
  }
  get fontName(): FontRef | typeof mixed {
    return this.data.length ? this.getRangeFontName(0, this.data.length) : this.fallback;
  }
  set fontName(font: FontRef | typeof mixed) {
    if (font === mixed) throw new Error('invalid font');
    this.fallback = font;
    this.setRangeFontName(0, this.data.length, font);
  }
  get fontWeight() {
    return this.fontName === mixed ? mixed : (styleWeight((this.fontName as FontRef).style) ?? 400);
  }
  get fontSize() {
    return this.data[0]?.size ?? 16;
  }
  getStyledTextSegments() {
    if (this.unreadable) throw new Error('不可读取');
    const result: {
      start: number;
      end: number;
      characters: string;
      fontName: FontRef;
      fontSize: number;
      fontWeight: number;
      textStyleId: string;
    }[] = [];
    for (let index = 0; index < this.data.length; index++) {
      const c = this.data[index];
      const last = result[result.length - 1];
      if (
        last &&
        JSON.stringify(last.fontName) === JSON.stringify(c.font) &&
        last.fontSize === c.size
      ) {
        last.end++;
        last.characters += c.text;
      } else
        result.push({
          start: index,
          end: index + 1,
          characters: c.text,
          fontName: c.font,
          fontSize: c.size,
          fontWeight: c.font.variationSettings?.wght ?? styleWeight(c.font.style) ?? 400,
          textStyleId: '',
        });
    }
    return result;
  }
  getRangeFontName(start: number, end: number): FontRef | typeof mixed {
    const fonts = this.data.slice(start, end).map((c) => c.font);
    return fonts.some((f) => JSON.stringify(f) !== JSON.stringify(fonts[0]))
      ? mixed
      : (fonts[0] ?? this.fallback);
  }
  setRangeFontName(start: number, end: number, font: FontRef) {
    if (this.failWrite) throw new Error('实例禁止覆盖');
    this.writes++;
    this.data.slice(start, end).forEach((c) => (c.font = structuredClone(font)));
  }
}
export class MockPage extends MockNode {
  selection: MockNode[] = [];
  loadAsync = vi.fn(async () => {});
  constructor(name: string) {
    super('PAGE', name);
  }
}
export function installFigma(
  pages: MockPage[] = [new MockPage('首页')],
  localStyles: {
    id: string;
    name: string;
    type: string;
    remote: boolean;
    fontName: FontRef;
  }[] = [],
) {
  const root = new MockNode('DOCUMENT', '测试文件').add(...pages);
  const find = (id: string): MockNode | undefined => {
    const visit = (n: MockNode): MockNode | undefined =>
      n.id === id ? n : n.children.map(visit).find(Boolean);
    return visit(root);
  };
  const api = {
    mixed,
    root,
    currentPage: pages[0],
    skipInvisibleInstanceChildren: true,
    getNodeByIdAsync: vi.fn(async (id: string) => find(id) ?? null),
    getStyleByIdAsync: vi.fn(async (id: string) => localStyles.find((s) => s.id === id) ?? null),
    getLocalTextStylesAsync: vi.fn(async () => localStyles),
    loadFontAsync: vi.fn(async (_font: FontRef) => {}),
    commitUndo: vi.fn(),
  };
  vi.stubGlobal('figma', api);
  return api;
}
