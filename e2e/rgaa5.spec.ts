import {test as baseTest, expect} from '@playwright/test';
import PanelPage from './PanelPage';

const test = baseTest.extend<{panelPage: PanelPage}>({
	panelPage: async ({page}, use) => {
		const panelPage = new PanelPage(page);
		await panelPage.setup({referenceVersion: '5'});
		await use(panelPage);
	}
});

test('should display the 17 RGAA 5 themes and 129 criteria', async ({
	panelPage: page
}) => {
	await expect(page.referencePage.locator('.Theme')).toHaveCount(17);
	await expect(page.referencePage.locator('.Criterion')).toHaveCount(129);
});

test('should allow manual evaluation of tests without helpers', async ({
	panelPage: page
}) => {
	// Le RGAA 5 comporte des tests sans aide à l'évaluation : leurs
	// statuts doivent être modifiables sans activation préalable.
	const criterion = page.referencePage.locator('[id="Criterion-1.1"]');
	await criterion.locator('.Criterion-toggle').click();
	await expect(
		criterion.locator('fieldset.TestStatuses').first()
	).toBeVisible();
});
