import { test, expect } from '@playwright/test';

test('aplica preferência real antes do login, persiste e acompanha somente o modo automático', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night');
  const preference = page.getByRole('combobox', { name: 'Aparência', exact: true });
  await expect(preference).toHaveValue('system');
  await preference.selectOption('light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
  await expect(preference).toHaveValue('light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');
  await preference.selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light');

  for (const appearance of ['light', 'night']) {
    await preference.selectOption(appearance);
    const ratios = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      const color = (token: string) => style.getPropertyValue(token).trim();
      const luminance = (hex: string) => {
        if (hex.length === 4) hex = '#' + hex.slice(1).split('').map(value => value + value).join('');
        const values = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
          .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
        return values[0]! * .2126 + values[1]! * .7152 + values[2]! * .0722;
      };
      const ratio = (front: string, back: string) => {
        const first = luminance(color(front)), second = luminance(color(back));
        return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
      };
      return [
        ['primary', ratio('--text-primary', '--surface'), 4.5],
        ['secondary', ratio('--text-secondary', '--surface'), 4.5],
        ['action', ratio('--on-accent', '--action'), 4.5],
        ['success', ratio('--success-text', '--success-bg'), 4.5],
        ['warning', ratio('--warning-text', '--warning-bg'), 4.5],
        ['danger', ratio('--danger-text', '--danger-bg'), 4.5],
        ['violet', ratio('--violet-text', '--violet-bg'), 4.5],
        ['control border', ratio('--control-border', '--surface'), 3],
      ] as [string, number, number][];
    });
    for (const [name, actual, minimum] of ratios) expect(actual, appearance + ' ' + name).toBeGreaterThanOrEqual(minimum);
  }
});
