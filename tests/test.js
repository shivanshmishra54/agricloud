import { expect, test } from '@playwright/test';

test('AgriCloud overview page renders heading and operating mode badge', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('h1')).toContainText('Field Overview Dashboard');
	await expect(page.getByTestId('mode-indicator')).toBeVisible();
});
