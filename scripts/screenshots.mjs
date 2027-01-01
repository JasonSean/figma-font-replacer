import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const lang of ['zh', 'en']) {
    const page = await browser.newPage({
      viewport: { width: 420, height: 698 },
      deviceScaleFactor: 6,
    });
    await page.goto(pathToFileURL(resolve('Font-Replacer-preview.html')).href);
    const label = (zh, en) => (lang === 'zh' ? zh : en);
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    const shot = (stage) =>
      page.locator('.app').screenshot({
        path: 'docs/screenshots/' + lang + '-' + stage + '.png',
        animations: 'disabled',
      });
    if (lang === 'en') await click('English');
    await page.getByText(label('高级选项', 'Advanced options'), { exact: true }).click();
    await shot('setup');
    await click(label('扫描字体', 'Scan fonts'));
    await page.locator('.layer-row').first().waitFor();
    await shot('preview');
    await click(label('确认替换', 'Confirm replacement'));
    await page.getByRole('dialog').waitFor();
    await shot('confirm');
    await click(label('开始替换', 'Replace fonts'));
    await page.getByText(label('替换处理完成', 'Replacement complete'), { exact: true }).waitFor();
    await shot('report');
    await page.close();
  }
} finally {
  await browser.close();
}
