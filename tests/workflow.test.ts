import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scanDocument } from '../src/modules/scanner';
import { replaceFonts } from '../src/modules/replacer';
import type { ScanOptions } from '../src/types';
import { installFigma, mixed, MockNode, MockPage, MockText, source, target } from './figmaMock';

const defaults: ScanOptions = {
  scope: 'page',
  source: source.family,
  target: target.family,
  includeHidden: true,
  syncStyles: false,
};
const operation = () => ({ cancelled: false });
const scan = (options: Partial<ScanOptions> = {}) =>
  scanDocument({ ...defaults, ...options }, target, operation(), () => {});
describe('扫描与替换集成', () => {
  beforeEach(() => vi.unstubAllGlobals());
  it('默认仅扫描当前页面，精确匹配家族名称，100 个文字全部命中', async () => {
    const pages = [new MockPage('首页'), new MockPage('其他页')];
    pages[0].add(
      ...Array.from({ length: 100 }, (_, i) => new MockText(`文字 ${i}`)),
      new MockText('相似家族', [
        { text: '123', font: { family: 'PingFang SC Pro', style: 'Regular' } },
      ]),
    );
    pages[1].add(new MockText('范围外'));
    installFigma(pages);
    const result = await scan();
    expect(result.layers).toHaveLength(100);
    expect(result.scanned).toBe(101);
    expect(pages[1].loadAsync).not.toHaveBeenCalled();
  });
  it('逐页动态加载全部 10 页；选区父子重复时只处理一次', async () => {
    const pages = Array.from(
      { length: 10 },
      (_, i) => new MockPage(`页面 ${i}`).add(new MockText(`文字 ${i}`)) as MockPage,
    );
    const api = installFigma(pages);
    expect((await scan({ scope: 'file' })).layers).toHaveLength(10);
    for (const page of pages) expect(page.loadAsync).toHaveBeenCalledOnce();
    const frame = new MockNode('FRAME', '画板');
    const text = new MockText('嵌套');
    frame.add(text);
    pages[0].add(frame);
    api.currentPage.selection = [frame, text];
    const selected = await scan({ scope: 'selection' });
    expect(selected.layers.map((l) => l.id)).toEqual([text.id]);
  });
  it('隐藏祖先控制扫描，未选中时提示选择，文字路径也支持', async () => {
    const page = new MockPage('首页');
    const hidden = new MockNode('INSTANCE', '隐藏实例');
    hidden.visible = false;
    hidden.add(new MockText('隐藏文字'));
    const path = new MockText('路径文字', undefined, 'TEXT_PATH');
    page.add(hidden, path);
    installFigma([page]);
    expect((await scan({ includeHidden: false })).layers.map((l) => l.id)).toEqual([path.id]);
    expect((await scan()).layers).toHaveLength(2);
    await expect(scan({ scope: 'selection' })).rejects.toThrow('请先');
  });
  it('只修改混合字体的命中区间，保留内容、字号、颜色、行高和字距', async () => {
    const text = new MockText('混合文本', [
      { text: '账户余额', font: { ...source, style: 'Bold' }, size: 24 },
      { text: '¥', font: { family: 'Arial', style: 'Regular' }, size: 24 },
      { text: '12800', font: { ...source, style: 'Medium' }, size: 32 },
    ]);
    installFigma([new MockPage('首页').add(text) as MockPage]);
    const before = structuredClone(text.data);
    const result = await scan();
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(report.success).toBe(1);
    expect(report.replacedRanges).toBe(2);
    expect(text.characters).toBe('账户余额¥12800');
    expect(text.data[4]).toEqual(before[4]);
    for (let i = 0; i < before.length; i++)
      expect({ ...text.data[i], font: undefined }).toEqual({ ...before[i], font: undefined });
    expect(text.data[0].font).toEqual({ family: target.family, style: 'Bold' });
    expect(text.data[5].font).toEqual({ family: target.family, style: 'Medium' });
  });
  it('缺失原字体也仅加载目标；单个实例失败不阻断其他图层', async () => {
    const missing = new MockText('缺字体');
    missing.hasMissingFont = true;
    const denied = new MockText('不可覆盖');
    denied.failWrite = true;
    const okay = new MockText('正常');
    const api = installFigma([new MockPage('首页').add(missing, denied, okay) as MockPage]);
    const result = await scan();
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(report.success).toBe(2);
    expect(report.failed).toBe(1);
    expect(api.loadFontAsync).toHaveBeenCalledTimes(2);
    expect(api.loadFontAsync.mock.calls[0][0].family).toBe(target.family);
    expect(api.commitUndo).toHaveBeenCalledTimes(2);
  });
  it('加载失败不修改；扫描后内容变化不使用旧区间', async () => {
    const first = new MockText('原文');
    const second = new MockText('未改变');
    const api = installFigma([new MockPage('首页').add(first, second) as MockPage]);
    const result = await scan();
    first.characters = '已经改变的文字';
    api.loadFontAsync.mockRejectedValue(new Error('字体未安装'));
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(first.writes + second.writes).toBe(0);
    expect(report.skipped).toBe(1);
    expect(report.failed).toBe(1);
  });
  it('取消加载阶段时不修改；近似映射必须确认', async () => {
    const text = new MockText('Heavy', [{ text: '重黑', font: { ...source, style: 'Heavy' } }]);
    const api = installFigma([new MockPage('首页').add(text) as MockPage]);
    const result = await scan();
    await expect(
      replaceFonts(result, result.mappings, target, false, operation(), () => {}),
    ).rejects.toThrow('请先确认');
    const op = operation();
    api.loadFontAsync.mockImplementation(async () => {
      op.cancelled = true;
    });
    await expect(replaceFonts(result, result.mappings, target, true, op, () => {})).rejects.toThrow(
      '操作已取消',
    );
    expect(text.writes).toBe(0);
  });
  it('Text Styles 默认关闭，开启时只处理本地匹配样式', async () => {
    const local = { id: 'style-a', name: '正文', type: 'TEXT', remote: false, fontName: source };
    const remote = { id: 'style-b', name: '远程', type: 'TEXT', remote: true, fontName: source };
    const api = installFigma(undefined, [local, remote]);
    expect((await scan()).styles).toHaveLength(0);
    expect(api.getLocalTextStylesAsync).not.toHaveBeenCalled();
    const result = await scan({ syncStyles: true });
    expect(result.styles).toHaveLength(1);
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(report.styleSuccess).toBe(1);
    expect(local.fontName.family).toBe(target.family);
    expect(remote.fontName.family).toBe(source.family);
  });
  it('拒绝选区变化以及未扫描的目标家族', async () => {
    const text = new MockText('选区');
    const api = installFigma([new MockPage('首页').add(text) as MockPage]);
    api.currentPage.selection = [text];
    const result = await scan({ scope: 'selection' });
    api.currentPage.selection = [];
    await expect(
      replaceFonts(result, result.mappings, target, true, operation(), () => {}),
    ).rejects.toThrow('选区已变化');
    api.currentPage.selection = [text];
    const tampered = result.mappings.map((m) => ({
      ...m,
      target: { family: 'Other', style: 'Regular' },
    }));
    await expect(
      replaceFonts(result, tampered, target, true, operation(), () => {}),
    ).rejects.toThrow('可用的目标样式');
  });
  it('读取不到计算字重时仍根据已保存的字体信息识别', async () => {
    const text = new MockText('缺少字重');
    const original = text.getStyledTextSegments.bind(text);
    vi.spyOn(text, 'getStyledTextSegments').mockImplementation(((fields: string[]) => {
      if (fields.includes('fontWeight')) throw new Error('原字体不可用');
      return original();
    }) as typeof text.getStyledTextSegments);
    installFigma([new MockPage('首页').add(text) as MockPage]);
    const result = await scan();
    expect(result.layers).toHaveLength(1);
    expect(result.layers[0].error).toBeUndefined();
    expect(result.mappings[0].target?.style).toBe('Regular');
  });
  it('执行阶段取消保留已完成结果，并记录所有未处理项', async () => {
    const page = new MockPage('首页').add(
      ...Array.from({ length: 50 }, (_, i) => new MockText(`文字 ${i}`)),
    ) as MockPage;
    installFigma([page]);
    const result = await scan();
    const op = operation();
    const report = await replaceFonts(result, result.mappings, target, true, op, (p) => {
      if (p.phase === 'replace' && p.done === 10) op.cancelled = true;
    });
    expect(report.success).toBe(11);
    expect(report.cancelled).toBe(39);
    expect(report.items).toHaveLength(50);
  });
  it('主组件先更新时，随后联动的实例正确计数并标记尺寸变化', async () => {
    const main = new MockText('主组件标题');
    const instance = new MockText('实例标题');
    const component = new MockNode('COMPONENT', '主组件').add(main);
    const instanceRoot = new MockNode('INSTANCE', '实例').add(instance);
    installFigma([new MockPage('首页').add(component, instanceRoot) as MockPage]);
    const original = main.setRangeFontName.bind(main);
    vi.spyOn(main, 'setRangeFontName').mockImplementation((start, end, font) => {
      original(start, end, font);
      instance.data.forEach((c) => (c.font = structuredClone(font)));
      main.width = 150;
    });
    const result = await scan();
    expect(result.warnings.some((w) => w.key === 'engine.components')).toBe(true);
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(report.success).toBe(2);
    expect(instance.writes).toBe(0);
    expect(report.items[1].messages).toContainEqual({ key: 'engine.propagated' });
    expect(report.layoutChanged).toBe(1);
  });
  it('本地样式单项失败时继续其他样式并独立汇总', async () => {
    const bad = {
      id: 'bad-style',
      name: '不可写样式',
      type: 'TEXT',
      remote: false,
      fontName: source,
    };
    const okay = {
      id: 'okay-style',
      name: '正常样式',
      type: 'TEXT',
      remote: false,
      fontName: source,
    };
    Object.defineProperty(bad, 'fontName', {
      get: () => source,
      set: () => {
        throw new Error('无法修改');
      },
    });
    installFigma(undefined, [bad, okay]);
    const result = await scan({ syncStyles: true });
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(report.styleSuccess).toBe(1);
    expect(report.styleFailed).toBe(1);
    expect(report.success).toBe(0);
    expect(okay.fontName.family).toBe(target.family);
  });
  it('模拟大文件：10 页、10000 图层扫描与替换数量一致', async () => {
    const pages = Array.from(
      { length: 10 },
      (_, p) =>
        new MockPage(`页面 ${p}`).add(
          ...Array.from({ length: 1000 }, (_, i) => new MockText(`文字 ${p}-${i}`)),
        ) as MockPage,
    );
    const api = installFigma(pages);
    // O(1) ID lookup mirrors the host API, avoiding test fixture traversal overhead.
    const nodeMap = new Map(pages.flatMap((p) => p.children.map((n) => [n.id, n] as const)));
    api.getNodeByIdAsync.mockImplementation(async (id) => nodeMap.get(id) ?? null);
    const started = Date.now();
    const result = await scan({ scope: 'file' });
    const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
    expect(result.layers).toHaveLength(10000);
    expect(report.success).toBe(10000);
    expect(report.replacedRanges).toBe(10000);
    expect(api.loadFontAsync).toHaveBeenCalledTimes(2);
    console.log(
      `模拟 10 页 / 10000 图层扫描 + 替换：${Date.now() - started}ms（不代表 Figma 实际耗时）`,
    );
  }, 20000);
});

it('原字体无法加载时，修复混排图层并保留未命中字体', async () => {
  const other = { family: 'Roboto', style: 'Regular' };
  const node = new MockText('混排', [
    { text: 'a', font: source },
    { text: 'b', font: other },
    { text: 'c', font: source },
  ]);
  const page = new MockPage('首页');
  page.add(node);
  const api = installFigma([page]);
  api.loadFontAsync.mockImplementation(async (font) => {
    if (font.family === source.family) throw new Error('unavailable');
  });
  const result = await scan();
  const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
  expect(report.success).toBe(1);
  expect(report.replacedRanges).toBe(2);
  expect(node.getRangeFontName(1, 2)).toEqual(other);
  expect(node.characters).toBe('abc');
});

it('段落的整体字体接口返回 mixed 时，按分段字体替换并保留表情区间', async () => {
  const other = { family: 'Roboto', style: 'Regular' };
  const n = new MockText('段落', [
    { text: '中文', font: source },
    { text: '✍️🚀', font: other },
    { text: '结束', font: { ...source, style: 'Bold' } },
  ]);
  const p = new MockPage('测试');
  p.add(n);
  installFigma([p]);
  vi.spyOn(n, 'getRangeFontName').mockReturnValue(mixed);
  const result = await scan();
  const report = await replaceFonts(result, result.mappings, target, true, operation(), () => {});
  expect(report.success).toBe(1);
  expect(report.replacedRanges).toBe(2);
  expect(n.characters).toBe('中文✍️🚀结束');
  expect(n.getStyledTextSegments().map((s) => s.fontName)).toEqual([
    { family: target.family, style: 'Regular' },
    other,
    { family: target.family, style: 'Bold' },
  ]);
});
