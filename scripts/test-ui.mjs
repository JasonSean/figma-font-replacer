import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

await mkdir('test-results', { recursive: true });
await mkdir('docs', { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 420, height: 698 },
    deviceScaleFactor: 2,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.goto(pathToFileURL(resolve('Font-Replacer-preview.html')).href);
  await page.getByText('示例数据 · 不修改画布', { exact: true }).waitFor();
  await page.getByText('高级选项', { exact: true }).click();
  assert.equal(
    await page.getByRole('button', { name: '当前页面', exact: true }).getAttribute('aria-pressed'),
    'true',
  );
  assert.equal(
    await page.getByRole('switch', { name: '包含隐藏图层' }).getAttribute('aria-checked'),
    'true',
  );
  assert.equal(
    await page.getByRole('switch', { name: '同步替换 Text Styles' }).getAttribute('aria-checked'),
    'false',
  );
  assert.equal(await page.getByRole('button', { name: '确认替换' }).count(), 0);
  await page.getByText('高级选项', { exact: true }).click();
  await page.screenshot({ path: 'docs/preview.png' });
  await page.getByRole('button', { name: '扫描字体', exact: true }).click();
  await page.getByText('已检查 146 层 · 1 页').waitFor();
  assert.equal(await page.locator('.layer-row').count(), 8);
  await page.getByRole('combobox', { name: 'Medium 的目标样式', exact: true }).click();
  await page
    .getByRole('listbox', { name: 'Medium 的目标样式候选', exact: true })
    .getByRole('option', { name: 'Bold', exact: true })
    .click();
  await page.getByRole('button', { name: '确认替换' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  assert.equal(
    await dialog.getByRole('button', { name: '开始替换', exact: true }).isDisabled(),
    true,
  );
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: '开始替换', exact: true }).click();
  await page.getByText('替换处理完成', { exact: true }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 CSV' }).click();
  const download = await downloadPromise;
  await download.saveAs('test-results/report.csv');
  assert.match(await readFile('test-results/report.csv', 'utf8'), /账户余额/);
  await page.screenshot({ path: 'test-results/report.png', fullPage: true });
  await page.locator('.configuration > summary').click();
  await page.getByLabel('目标字体', { exact: true }).fill('不存在的字体');
  assert.equal(await page.locator('.layer-row').count(), 0);
  assert.equal(
    await page.getByRole('button', { name: '扫描字体', exact: true }).isDisabled(),
    true,
  );
  await page.reload();
  await page.getByRole('button', { name: '扫描字体', exact: true }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByText('操作已取消，尚未执行替换。').waitFor();
  await page.waitForTimeout(750);
  assert.equal(await page.locator('.layer-row').count(), 0);
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: 'test-results/narrow.png', fullPage: true });
  // Keep the same scanned data, manual mapping, filter, and modal acknowledgement
  // while toggling. Verify the packaged offline preview (not a separate UI fixture).
  const choose = (view, name) => view.getByRole('button', { name, exact: true }).click();
  await choose(page, 'English');
  await page.reload();
  await page.getByRole('button', { name: 'Scan fonts', exact: true }).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal(
    await page.getByRole('button', { name: 'English', exact: true }).getAttribute('aria-pressed'),
    'true',
  );
  await page.getByLabel('Preview scenario').selectOption('failure');
  await choose(page, 'Entire file');
  await choose(page, 'Scan fonts');
  await choose(page, '简体中文');
  await page.getByText('已检查 146 层 · 10 页').waitFor();
  await page.getByRole('combobox', { name: 'Medium 的目标样式', exact: true }).click();
  await page.getByRole('option', { name: 'Bold', exact: true }).click();
  await page.getByLabel('仅需检查').check();
  await page.getByLabel('搜索扫描结果').fill('demo filter');
  await choose(page, 'English');
  assert.equal(await page.getByLabel('Search results').inputValue(), 'demo filter');
  assert.equal(await page.getByLabel('Issues only').isChecked(), true);
  assert.match(
    await page.getByRole('combobox', { name: 'Target style for Medium', exact: true }).innerText(),
    /Bold/,
  );
  await choose(page, 'Confirm replacement');
  await dialog.getByRole('checkbox').check();
  await choose(dialog, '简体中文');
  assert.equal(await dialog.getByRole('checkbox').isChecked(), true);
  await choose(dialog, 'English');
  await choose(dialog, 'Replace fonts');
  await page.getByRole('heading', { name: 'Finished with issues' }).waitFor();
  await page.getByLabel('Issues only').check();
  await page.locator('.layer-row > summary').first().click();
  await page.getByText(/Sample: this instance/).waitFor();
  await choose(page, '简体中文');
  await page.getByText(/示例：实例文字不允许覆盖/).waitFor();
  await choose(page, 'English');
  assert.equal(await page.locator('.layer-row[open]').count(), 1);
  assert.equal(
    await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    true,
  );
  for (const [label, extension] of [
    ['Full JSON', 'json'],
    ['Export CSV', 'csv'],
  ]) {
    const dl = page.waitForEvent('download');
    await choose(page, label);
    const file = await dl;
    await file.saveAs('test-results/en-report.' + extension);
    const data = await readFile('test-results/en-report.' + extension, 'utf8');
    assert.ok(data.includes('Spending this month') && data.includes('this instance'));
    if (extension === 'json') {
      const result = JSON.parse(data);
      assert.equal(result.locale, 'en');
      assert.equal(result.failed, 1);
      assert.equal(result.mappings.find((m) => m.source.style === 'Medium').target.style, 'Bold');
      assert.equal(result.items[1].status, 'failed');
    } else assert.ok(data.includes('"Replaced ranges"'));
  }
  await page.getByLabel('Preview scenario').selectOption('empty');
  await choose(page, 'Scan fonts');
  await page.getByRole('heading', { name: 'No matching fonts' }).waitFor();
  await choose(page, '简体中文');
  assert.equal(await page.getByRole('button', { name: '确认替换' }).isDisabled(), true);
  // File viewers and the Figma host both embed HTML. Only the preview file
  // should use sample data when there is a parent window.
  const host = await browser.newPage();
  await host.setContent('<iframe title="插件" style="width:420px;height:640px;border:0"></iframe>');
  const frame = host.frameLocator('iframe');
  const embed = async (file) => {
    await host.locator('iframe').evaluate(
      (element, html) => {
        element.srcdoc = html;
      },
      await readFile(file, 'utf8'),
    );
  };
  await embed('Font-Replacer-preview.html');
  await frame.getByRole('combobox', { name: '预览场景' }).waitFor();
  // Load the shipped controller alongside the shipped iframe, with only document/font APIs
  // simulated. Exercise a delayed catalog and source-less desktop message relay.
  await host.evaluate(
    (controller) => {
      const iframe = document.querySelector('iframe');
      const events = new Map();
      const root = { name: '宿主测试文件', type: 'DOCUMENT' };
      const page = {
        type: 'PAGE',
        id: 'page',
        name: '宿主测试页',
        parent: root,
        loadAsync: async () => {},
      };
      const frame = { type: 'FRAME', id: 'frame', name: '已选画板', parent: page };
      const oldFont = { family: '旧字体', style: 'Regular' };
      const text = {
        type: 'TEXT',
        id: 'text',
        parent: frame,
        name: '画板标题',
        characters: '标题',
        width: 100,
        height: 20,
        fontName: oldFont,
        hasMissingFont: true,
        getStyledTextSegments: () => [
          {
            fontName: oldFont,
            fontWeight: 400,
            fontSize: 16,
            characters: '标题',
            start: 0,
            end: 2,
            textStyleId: '',
          },
        ],
      };
      root.children = [page];
      page.selection = [frame];
      frame.findAllWithCriteria = () => [text];
      page.findAllWithCriteria = () => [text];
      window.selectFrame = (selected) => {
        page.selection = selected ? [frame] : [];
        events.get('selectionchange')();
      };
      let attempt = 0;
      const storage = new Map();
      let holdFirstRead = true;
      const api = {
        clientStorage: {
          getAsync: async (key) => {
            const snapshot = storage.get(key);
            if (holdFirstRead) {
              holdFirstRead = false;
              await new Promise((resolve) => {
                window.finishReadingLanguage = resolve;
              });
            }
            return snapshot;
          },
          setAsync: async (key, value) => {
            storage.set(key, value);
          },
        },
        root,
        currentPage: page,
        showUI: () => {},
        on: (event, callback) => events.set(event, callback),
        ui: {
          postMessage: (payload) => {
            const view = iframe.contentWindow;
            view.dispatchEvent(
              new view.MessageEvent('message', {
                data: { pluginMessage: structuredClone(payload) },
              }),
            );
          },
        },
        getFontFamilyVariationAxes: () => [],
        listAvailableFontsAsync: () => {
          attempt++;
          if (attempt > 1)
            return Promise.resolve(
              Array.from({ length: 101 }, (_, index) => ({
                fontName: {
                  family: index === 100 ? 'Inter' : index === 99 ? 'MiSans' : 'A' + index + 'm',
                  style: 'Regular',
                },
              })),
            );
          return new Promise((_resolve, reject) => {
            window.failCatalog = () => reject(new Error('字体服务暂时未响应'));
          });
        },
      };
      window.reopenPlugin = () => new Function('figma', '__html__', controller)(api, '');
      window.reopenPlugin();
      let ignoreFirstInit = true;
      window.addEventListener('message', (event) => {
        const message = event.data?.pluginMessage;
        if (event.source !== iframe.contentWindow || !message) return;
        if (message.type === 'init' && ignoreFirstInit) {
          ignoreFirstInit = false;
          return;
        }
        api.ui.onmessage(message);
      });
    },
    await readFile('dist/code.js', 'utf8'),
  );
  await embed('dist/ui.html');
  // Switch before the lost init request is retried; a stale storage read must not undo it.
  await choose(frame, 'English');
  await frame.getByRole('button', { name: 'Scan 1 selected item only' }).waitFor();
  await host.evaluate(() => window.finishReadingLanguage());
  await frame.getByText('宿主测试文件', { exact: true }).waitFor();
  await choose(frame, '简体中文');
  assert.equal(await frame.getByRole('combobox', { name: '预览场景' }).count(), 0);
  await frame.getByRole('button', { name: '仅扫描选中的 1 项' }).click();
  await host.evaluate(() => window.selectFrame(false));
  assert.equal(await frame.getByRole('button', { name: '扫描字体' }).isDisabled(), true);
  await host.evaluate(() => window.selectFrame(true));
  await frame.getByRole('button', { name: '扫描字体' }).click();
  const used = frame.getByLabel('从扫描结果选择原字体');
  await used.click();
  await frame.getByRole('option', { name: '旧字体 · 1 个图层', exact: true }).click();
  await host.evaluate(() => window.failCatalog());
  await choose(frame, 'English');
  await frame.getByText('Figma: 字体服务暂时未响应').waitFor();
  assert.equal(
    await frame.getByLabel('Choose a source font from scan results', { exact: true }).innerText(),
    '旧字体 · 1 layer',
  );
  await choose(frame, 'Retry loading fonts');
  await choose(frame, '简体中文');
  for (const [label, original] of [
    ['原字体', '旧字体'],
    ['目标字体', ''],
  ]) {
    const input = frame.getByLabel(label, { exact: true });
    await input.fill('M');
    await frame.getByRole('option', { name: 'MiSans', exact: true }).waitFor();
    assert.deepEqual(
      await frame
        .getByRole('listbox', { name: label + '候选' })
        .getByRole('option')
        .allTextContents(),
      ['MiSans'],
    );
    await input.fill(original);
    await input.press('Escape');
  }
  await frame.getByLabel('目标字体', { exact: true }).click();
  await frame.getByRole('option', { name: 'Inter', exact: true }).click();
  await frame.getByRole('button', { name: '预览替换' }).click();
  await frame.getByText('画板标题', { exact: true }).waitFor();
  assert.equal(await frame.locator('.layer-row').count(), 1);
  await host.evaluate(() => window.selectFrame(false));
  await frame.getByText('页面或选区已变化，请重新扫描。').waitFor();
  await choose(frame, 'English');
  await frame.getByText('The page or selection changed. Scan again.').waitFor();
  // Recreate both the controller and iframe; only clientStorage survives.
  await host.evaluate(() => window.reopenPlugin());
  await embed('dist/ui.html');
  await frame.getByRole('button', { name: 'Scan fonts', exact: true }).waitFor();
  assert.equal(
    await frame.getByRole('button', { name: 'English', exact: true }).getAttribute('aria-pressed'),
    'true',
  );
  await host.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    'UI passed: defaults, scan, manual mapping, confirmation, report export, invalidation, cancellation, 360px layout, offline operation; packaged host/iframe handshake, live selection, inventory during a stalled catalog, retry and replacement preview; bilingual persistence, busy/scan/modal/report switches, retained selections, filters, both exports, and host preference restore.',
  );
} finally {
  await browser.close();
}
