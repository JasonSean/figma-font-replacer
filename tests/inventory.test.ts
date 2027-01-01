import { expect, it } from 'vitest';
import { scanUsedFonts } from '../src/modules/scanner';
import { installFigma, MockNode, MockPage, MockText, source } from './figmaMock';

const inspect = (scope: 'selection' | 'file', includeHidden = false) =>
  scanUsedFonts({ scope, includeHidden }, { cancelled: false }, () => {});

it('画板字体按图层计数，涵盖混合和缺失字体，并排除范围外文字', async () => {
  const legacy = { family: '未安装的字体', style: 'Bold' };
  const text = new MockText('标题', [
    { text: 'a', font: source },
    { text: 'b', font: legacy },
    { text: 'c', font: source },
  ]);
  const frame = new MockNode('FRAME', '画板').add(text, new MockText('正文'));
  const page = new MockPage('页面');
  page.add(frame, new MockText('画板外'));
  installFigma([page]);
  page.selection = [frame, text];
  expect(await inspect('selection')).toMatchObject({
    scanned: 2,
    families: [
      { family: source.family, layers: 2 },
      { family: legacy.family, layers: 1 },
    ],
  });
  expect(text.writes).toBe(0);
});

it('清单遵循隐藏设置，单个不可读取图层有记录，保留其他图层结果', async () => {
  const hidden = new MockNode('FRAME', '隐藏画板').add(new MockText('隐藏'));
  hidden.visible = false;
  const broken = new MockText('无法读取');
  broken.unreadable = true;
  const page = new MockPage('页面');
  page.add(hidden, new MockText('空文字', []), broken);
  installFigma([page, new MockPage('第二页')]);
  expect(await inspect('file')).toMatchObject({
    pages: 2,
    scanned: 2,
    unreadable: 1,
    families: [{ family: source.family, layers: 1 }],
  });
  expect(await inspect('file', true)).toMatchObject({
    scanned: 3,
    families: [{ family: source.family, layers: 2 }],
  });
});

it('扫描时选区换成同数量的其他画板，过期清单不返回给界面', async () => {
  const page = new MockPage('页面');
  const left = new MockNode('FRAME', 'A'),
    right = new MockNode('FRAME', 'B');
  page.add(left, right);
  page.selection = [left];
  installFigma([page]);
  page.loadAsync.mockImplementationOnce(async () => {
    page.selection = [right];
  });
  await expect(inspect('selection')).rejects.toThrow('选区');
  page.selection = [];
  await expect(inspect('selection')).rejects.toThrow('请先');
});
