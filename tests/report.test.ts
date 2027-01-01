import { expect, it } from 'vitest';
import { reportCSV } from '../src/modules/report';
import type { ReplacementReport } from '../src/types';
it('CSV 正确转义中文、引号、逗号与公式前缀', () => {
  const csv = reportCSV({
    items: [
      {
        type: 'layer',
        pageName: '中文,页面',
        name: '=HYPERLINK("bad")',
        status: 'success',
        replacedRanges: 1,
        totalRanges: 1,
        layoutChanged: false,
        messages: [],
      },
    ],
  } as unknown as ReplacementReport);
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"中文,页面"');
  expect(csv).toContain("'=HYPERLINK");
  expect(csv).toContain('""bad""');
});
