/* The front desk (age and problem), the emergency sheet and the emergency numbers. */
import { appState, assert, check, clipboard, eventually, focused, openApp, suite, textOf } from '../lib.mjs';

export default async function frontDeskAndEmergency({ browser, appUrl }) {
    suite('Front desk, emergency sheet and numbers');
    const app = await openApp(browser, appUrl);
    const { page } = app;

    await check('typing an age picks the age group: g(72) = Senior citizen', async () => {
        await page.fill('#ageInput', '72');
        assert.equal(await textOf(page, '#ageResult'), '72 years is in the group Senior citizen (60+ years).');
        assert.equal(await appState(page, () => window.HospitalFinder.state.ageGroup), 'senior');
        assert.match(await textOf(page, '#mathsPanel'), /g\(72\) = Senior citizen/);
        await page.fill('#ageInput', '12');
        assert.match(await textOf(page, '#ageResult'), /12 years is in the group Child/);
        await page.fill('#ageInput', '13');
        assert.match(await textOf(page, '#ageResult'), /13 years is in the group Adult/);
        await page.fill('#ageInput', '1');
        assert.match(await textOf(page, '#ageResult'), /^1 year is in the group Child/);
        await page.fill('#ageInput', '200');
        assert.equal(await textOf(page, '#ageResult'), 'Enter a whole number from 0 to 120.');
        await page.fill('#ageInput', '');
        await page.locator('.desk-form label', { hasText: 'Adult' }).click();
        assert.equal(await appState(page, () => window.HospitalFinder.state.ageGroup), 'adult');
    });

    await check('the chosen age group is remembered after a reload', async () => {
        await page.locator('.desk-form label', { hasText: 'Child' }).click();
        await page.reload();
        await page.waitForFunction(() => window.HospitalFinder);
        assert.equal(await appState(page, () => window.HospitalFinder.state.ageGroup), 'child');
        assert.match(await textOf(page, '#contactList'), /Useful for a child/);
        await page.locator('.desk-form label', { hasText: 'Adult' }).click();
    });

    await check('describing the problem in Hinglish opens the right guide', async () => {
        await page.fill('#problemInput', 'pet dard');
        const suggestion = page.locator('#problemSuggestions button').first();
        await suggestion.waitFor();
        assert.match(await suggestion.innerText(), /Stomach ache/);
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#guideHeading'), 'Stomach ache');
        await page.locator('#guideBack').click();
    });

    await check('an age in the sentence switches the age group; a vague problem asks instead of guessing', async () => {
        await page.fill('#problemInput', 'my 5 year old has loose motions');
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#guideHeading'), 'Loose motions');
        assert.equal(await appState(page, () => window.HospitalFinder.state.ageGroup), 'child');
        assert.equal(await textOf(page, '#guideDetail .guide-verdict .tag'), 'See a doctor today');
        await page.locator('#guideBack').click();
        await page.locator('.desk-form label', { hasText: 'Adult' }).click();

        await page.fill('#problemInput', 'fever');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#guideDetail').isHidden(), true);
        assert.match(await textOf(page, '#toast'), /How high is the fever\? Pick the guide that fits\./);
        const offered = await page.locator('#guideGrid .guide-name').allInnerTexts();
        assert.ok(offered.includes('Mild fever') && offered.includes('High fever'));
        await page.fill('#guideSearch', '');
        await page.fill('#problemInput', '');
    });

    await check('a quick-problem button opens its guide', async () => {
        await page.locator('#quickProblems button', { hasText: 'Chest pain' }).click();
        assert.equal(await textOf(page, '#guideHeading'), 'Chest pain or heart attack');
        assert.equal(await page.locator('#guideDetail .call-strip a[href="tel:108"]').count(), 1);
        await page.locator('#guideBack').click();
    });

    await check('the emergency sheet: call buttons, the nearest suitable hospital, sending the location', async () => {
        await page.locator('.topbar .btn-sos').click();
        const sheet = page.locator('#sosDialog');
        await sheet.waitFor();
        assert.equal(await sheet.evaluate(dialog => dialog.open), true);
        assert.equal(await sheet.locator('a.sos-call[href="tel:108"]').count(), 1);
        assert.equal(await sheet.locator('a.sos-call[href="tel:112"]').count(), 1);
        const picks = await sheet.locator('.pick strong').allInnerTexts();
        assert.equal(picks[0], 'City General Hospital');
        assert.equal(picks.length, 2);
        assert.ok(!picks.some(name => /Eye|Maternity|Children|name not on the map/.test(name)), `not suitable for an adult emergency: ${picks.join(', ')}`);

        const message = 'I need help. I am near Shivajinagar, Pune (accurate to about 18 m): https://www.google.com/maps/search/?api=1&query=18.520400,73.856700';
        assert.equal(await sheet.locator('a.btn-whatsapp').getAttribute('href'), `https://wa.me/?text=${encodeURIComponent(message)}`);
        assert.equal(await sheet.locator('a', { hasText: 'SMS' }).getAttribute('href'), `sms:?&body=${encodeURIComponent(message)}`);
        await sheet.locator('#sosCopy').click();
        await eventually(async () => assert.equal(await clipboard(page), message));
    });

    await check('Escape closes the emergency sheet and returns to the button that opened it', async () => {
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#sosDialog').evaluate(dialog => dialog.open), false);
        assert.match(await focused(page), /SOS/);
    });

    await check('a life-saving guide starts straight from the emergency sheet', async () => {
        await page.locator('.hero [data-open-sos]').click();
        await page.locator('#sosDialog [data-sos-guide="choking"]').click();
        assert.equal(await page.locator('#sosDialog').evaluate(dialog => dialog.open), false);
        assert.equal(await textOf(page, '#guideHeading'), 'Choking');
        await page.locator('#guideBack').click();
    });

    await check('for a child the emergency sheet prefers the children\'s hospital rule', async () => {
        await page.locator('.desk-form label', { hasText: 'Child' }).click();
        await page.locator('.topbar .btn-sos').click();
        assert.match(await textOf(page, '#sosBody'), /Start first aid for a child/);
        const picks = await page.locator('#sosDialog .pick strong').allInnerTexts();
        assert.ok(!picks.some(name => /Eye|Maternity/.test(name)));
        await page.locator('#sosClose').click();
        await page.locator('.desk-form label', { hasText: 'Adult' }).click();
    });

    await check('emergency numbers: 11 numbers that dial, the right ones highlighted for the age group', async () => {
        const links = await page.locator('#contactList a').evaluateAll(all => all.map(a => a.getAttribute('href')));
        assert.deepEqual(links.slice(0, 2), ['tel:112', 'tel:108']);
        assert.equal(links.length, 11);
        assert.ok(links.includes('tel:1800116117') && links.includes('tel:14416'));
        assert.equal(await page.locator('#contactList .contact-for-age').count(), 0);
        await page.locator('.age-inline label', { hasText: 'Senior citizen' }).click();
        assert.match(await textOf(page, '#contactList .contact-for-age'), /14567\s*Elderline/);
        await page.locator('.age-inline label', { hasText: 'Child' }).click();
        const forChild = await page.locator('#contactList .contact-for-age .contact-number').allInnerTexts();
        assert.deepEqual(forChild.sort(), ['102', '1098']);
        await page.locator('.age-inline label', { hasText: 'Adult' }).click();
    });

    await app.close();
    return app.problems;
}
