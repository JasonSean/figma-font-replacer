import { afterEach, expect, it, vi } from 'vitest';
import { waitForFont } from '../src/modules/utils';
afterEach(() => vi.useRealTimers());
it('取消不必等待字体服务返回', async () => {
  vi.useFakeTimers();
  const operation = { cancelled: false };
  const promise = waitForFont(new Promise(() => {}), operation);
  const assertion = expect(promise).rejects.toThrow('操作已取消');
  operation.cancelled = true;
  await vi.advanceTimersByTimeAsync(100);
  await assertion;
});
it('字体服务没有响应时超时退出并清理计时器', async () => {
  vi.useFakeTimers();
  const promise = waitForFont(new Promise(() => {}), { cancelled: false }, 200);
  const assertion = expect(promise).rejects.toThrow('字体加载超时');
  await vi.advanceTimersByTimeAsync(200);
  await assertion;
  expect(vi.getTimerCount()).toBe(0);
});
