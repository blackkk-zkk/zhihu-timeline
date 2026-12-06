// 浏览器检查：启动本地服务，在 390 像素宽的手机视口里打开首页和全部话题页，
// 核对页面渲染出来、没有脚本异常和控制台报错、没有失败的请求、没有横向滚动条。
// 由队友 jiuxin 编写（原在 variants/jiuxin/check-pages.mjs）。用法见同目录 README.md。
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createTimelineServer } from '../../server/index.mjs';

async function checkPage(context, url, ready) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', request => {
    errors.push(`${request.url()} ${request.failure()?.errorText}`);
  });

  try {
    await page.goto(url, { waitUntil: 'load' });
    await ready(page).waitFor({ state: 'visible' });
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    assert.ok(scrollWidth <= clientWidth, `页面出现横向滚动条（${scrollWidth}px > ${clientWidth}px）`);
    assert.equal(await page.locator('.state.error').count(), 0, '页面显示错误提示');
  } catch (error) {
    errors.push(error.message);
  } finally {
    await page.close();
  }
  assert.equal(errors.length, 0, errors.join('\n'));
}

const server = createTimelineServer().listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/topics`);
  assert.ok(response.ok, `话题列表接口返回 ${response.status}`);
  const topics = await response.json();
  assert.ok(topics.length >= 26, `至少应有 26 个话题，实际为 ${topics.length} 个`);
  assert.equal(new Set(topics.map(({ id }) => id)).size, topics.length, '话题 ID 重复');

  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    context.setDefaultTimeout(10_000);
    const pages = [
      { path: '/', ready: page => page.locator('a[href^="#/topic/"]').first() },
      ...topics.map(({ id, title }) => ({
        path: `/#/topic/${encodeURIComponent(id)}`,
        ready: page => page.getByRole('heading', { level: 1, name: title, exact: true }),
      })),
    ];
    let failed = 0;
    for (const { path, ready } of pages) {
      try {
        await checkPage(context, base + path, ready);
        console.log(`通过 ${path}`);
      } catch (error) {
        failed += 1;
        console.error(`失败 ${path}\n${error.message}`);
      }
    }
    assert.equal(failed, 0, `${failed} 个页面检查失败`);
    console.log(`首页和 ${topics.length} 个话题页全部通过。`);
  } finally {
    await browser.close();
  }
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
