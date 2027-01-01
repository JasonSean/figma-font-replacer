import { expect, it } from 'vitest';
import { installFigma, MockNode, MockPage, MockText, source, target } from './figmaMock';
import { scanDocument } from '../src/modules/scanner';
import { replaceFonts } from '../src/modules/replacer';
import { layerNeedsReview } from '../src/ui/summary';
const options = {
  scope: 'page' as const,
  source: source.family,
  target: target.family,
  includeHidden: false,
  syncStyles: false,
};
const scan = (overrides = {}) =>
  scanDocument({ ...options, ...overrides }, target, { cancelled: false }, () => {});
const run = (result: Awaited<ReturnType<typeof scan>>) =>
  replaceFonts(result, result.mappings, target, true, { cancelled: false }, () => {});
it('扫描后移至其他页的图层不再被替换', async () => {
  const a = new MockPage('A'),
    b = new MockPage('B'),
    text = new MockText('内容');
  a.add(text);
  installFigma([a, b]);
  const result = await scan();
  b.add(text);
  const report = await run(result);
  expect(report.skipped).toBe(1);
  expect(text.writes).toBe(0);
});
it('扫描后移出所选画板的图层不再被替换', async () => {
  const page = new MockPage('A'),
    frame = new MockNode('FRAME', '选区'),
    text = new MockText('内容');
  frame.add(text);
  page.add(frame);
  const api = installFigma([page]);
  api.currentPage.selection = [frame];
  const result = await scan({ scope: 'selection' });
  page.add(text);
  expect((await run(result)).skipped).toBe(1);
  expect(text.writes).toBe(0);
});
it('加载字体期间隐藏的图层在写入前再次排除', async () => {
  const page = new MockPage('A'),
    text = new MockText('内容');
  page.add(text);
  const api = installFigma([page]);
  const result = await scan();
  api.loadFontAsync.mockImplementation(async () => {
    text.visible = false;
  });
  expect((await run(result)).skipped).toBe(1);
  expect(text.writes).toBe(0);
});
it('包含隐藏图层开启时仍处理隐藏文字', async () => {
  const page = new MockPage('A'),
    text = new MockText('内容');
  page.add(text);
  installFigma([page]);
  const result = await scan({ includeHidden: true });
  text.visible = false;
  expect((await run(result)).success).toBe(1);
});
it('手动映射的需检查计数与列表筛选一致', async () => {
  const page = new MockPage('A');
  page.add(new MockText('内容'));
  installFigma([page]);
  const result = await scan();
  expect(layerNeedsReview(result.layers[0], result.mappings)).toBe(false);
  expect(
    layerNeedsReview(
      result.layers[0],
      result.mappings.map((m) => ({ ...m, kind: 'manual' })),
    ),
  ).toBe(true);
});
