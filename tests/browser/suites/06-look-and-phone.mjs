/* Colours and dark mode, and the phone layout with its bar at the bottom. */
import { assert, check, eventually, focused, listReady, openApp, PHONE, suite, textOf } from '../lib.mjs';

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const theme = page => page.evaluate(() => ({ ...document.documentElement.dataset }));

export default async function lookAndPhone({ browser, appUrl }) {
    suite('Colours, dark mode and phone layout');

    const desktop = await openApp(browser, appUrl);
    await check('a colour theme and dark mode can be chosen, and are remembered after a reload', async () => {
        const { page } = desktop;
        assert.deepEqual(await theme(page), { theme: 'royal', mode: 'light' });
        await page.locator('#themeButton').click();
        await page.locator('#themeSwatches [data-palette="indigo"]').click();
        await page.locator('.theme-menu .switch').click();
        assert.deepEqual(await theme(page), { theme: 'indigo', mode: 'dark' });
        assert.equal(await page.locator('#themeSwatches [data-palette="indigo"]').getAttribute('aria-pressed'), 'true');
        const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        await page.reload();
        await listReady(page);
        assert.deepEqual(await theme(page), { theme: 'indigo', mode: 'dark' });
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), dark);
        assert.equal(await page.locator('#darkModeSwitch').isChecked(), true);
    });

    await check('Escape closes the colour menu and returns the keyboard to its button', async () => {
        const { page } = desktop;
        await page.locator('#themeButton').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#themeMenu').isVisible(), true);
        await page.locator('#darkModeSwitch').focus();
        await page.keyboard.press('Space');
        assert.equal((await theme(page)).mode, 'light');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#themeMenu').isHidden(), true);
        assert.match(await focused(page), /Colours and dark mode/);
    });
    await desktop.close();

    const phone = await openApp(browser, appUrl, { viewport: PHONE });
    await check('on a phone nothing is wider than the screen, in any of the main states', async () => {
        const { page } = phone;
        assert.equal(await overflow(page), 0, 'home');
        await page.locator('#showMore').click();
        assert.equal(await overflow(page), 0, 'full hospital list');
        await page.locator('.hospital-row button', { hasText: 'Route' }).first().click();
        await page.locator('#routeBar').waitFor();
        assert.equal(await overflow(page), 0, 'route on the map');
        await page.locator('#changeLocationButton').click();
        assert.equal(await overflow(page), 0, 'location box');
        await page.evaluate(() => window.HospitalFinder.openGuide('unresponsive'));
        assert.equal(await overflow(page), 0, 'guide with the compression beat');
        await page.evaluate(() => window.HospitalFinder.openGuide('minor-burn'));
        assert.equal(await overflow(page), 0, 'guide with a clock');
        await page.locator('#maths').scrollIntoViewIfNeeded();
        assert.equal(await overflow(page), 0, 'maths panel');
    });

    await check('the bar at the bottom opens the emergency sheet and the chat', async () => {
        const { page } = phone;
        assert.equal(await page.locator('.tabbar').isVisible(), true);
        assert.equal(await page.locator('.topnav').isHidden(), true);
        await page.locator('.tabbar [data-open-sos]').click();
        assert.equal(await page.locator('#sosDialog').evaluate(dialog => dialog.open), true);
        assert.equal(await overflow(page), 0, 'emergency sheet');
        const sheet = await page.locator('#sosDialog').boundingBox();
        assert.ok(sheet.width <= PHONE.width, 'the sheet fits the screen');
        await page.locator('#sosClose').click();
        await page.locator('#tabbarChat').click();
        assert.equal(await page.locator('#chatPanel').isVisible(), true);
        const panel = await page.locator('#chatPanel').boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= PHONE.width, 'the chat fits the screen');
        await page.fill('#chatInput', 'nosebleed');
        await page.keyboard.press('Enter');
        await eventually(async () => assert.match(await textOf(page, '#chatMessages'), /Nosebleed/));
        await page.locator('#chatClose').click();
    });

    await check('on a phone, opening a guide scrolls to it and "Call 108" stays on screen', async () => {
        const { page } = phone;
        await page.evaluate(() => window.HospitalFinder.openGuide('choking'));
        await eventually(async () => {
            const top = await page.locator('#guideDetail').evaluate(element => element.getBoundingClientRect().top);
            assert.ok(top >= 0 && top < 200, `the guide starts ${Math.round(top)} px from the top`);
        });
        const call = await page.locator('.topbar .call-108').boundingBox();
        assert.ok(call && call.y >= 0 && call.y < 80);
    });
    await phone.close();

    return [desktop.problems, phone.problems].flat();
}
