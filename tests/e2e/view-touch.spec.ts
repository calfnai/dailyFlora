import { expect, test } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });

for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
  test(`VIEW stays tappable, including over the calendar at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    const toggle = page.locator('#controls-toggle');
    const panel = page.locator('#controls-panel');
    const calendar = page.locator('#date-calendar');
    await expect(calendar).toBeAttached();
    await expect(toggle).toHaveText('VIEW');
    const box = (await toggle.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    const tapToggle = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    const checkClosed = async () => {
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(toggle).toHaveText('VIEW');
      await expect(panel).toBeHidden();
      await expect(calendar).toBeHidden();
    };

    await tapToggle();
    await expect(toggle).toHaveText('CLOSE');
    await expect(panel).toBeVisible();
    expect(await toggle.boundingBox()).toEqual(box);
    const bounds = (await panel.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThan(box.y);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    if (width === 390) {
      // Wait past the desktop auto-collapse threshold before tapping the same spot.
      await page.waitForTimeout(3800);
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
    await tapToggle();
    await checkClosed();

    await tapToggle();
    await page.locator('#today-button').tap();
    await expect(calendar).toBeVisible();
    const days = (await calendar.boundingBox())!;
    expect(days.y + days.height).toBeLessThan(box.y);
    await calendar.locator('[data-calendar-nav="-1"]').tap();
    await expect(panel).toBeVisible();
    await expect(calendar).toBeVisible();
    await tapToggle();
    await checkClosed();

    await tapToggle();
    await page.locator('#pause-button').tap();
    await expect(panel).toBeVisible();
    await page.touchscreen.tap(25, 100);
    await checkClosed();
  });
}

test('clock mode keeps VIEW available and INDEX dismisses it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  const toggle = page.locator('#controls-toggle');
  const clock = page.locator('#clock-toggle');
  await expect(page.locator('#date-calendar')).toBeAttached();
  await toggle.tap();
  await clock.tap();
  await expect(page.locator('body')).toHaveClass(/is-clock-visible/);
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.tap();
  await clock.tap();
  await expect(page.locator('body')).not.toHaveClass(/is-clock-visible/);
  await page.locator('#site-menu-toggle').tap();
  await expect(page.locator('#site-menu-panel')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
