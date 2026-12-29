/*
 * Accessibility. Every main state of the app is checked with axe-core against
 * WCAG 2.1 level A and AA, in light and dark mode, on a desktop and a phone
 * screen. A few things a tool cannot judge are checked by hand below it.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { assert, check, DESKTOP, focused, openApp, PHONE, suite } from '../lib.mjs';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

async function findings(page, where) {
    await page.waitForTimeout(250);            // let a transition finish, so colours are measured at rest
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.evaluate(axeSource);
    const result = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    return result.violations.map(v => {
        const node = v.nodes[0];
        const contrast = node.any?.[0]?.data?.contrastRatio ? ` (contrast ${node.any[0].data.contrastRatio})` : '';
        return `${where}: ${v.id} on ${node.target.join(' ')}${contrast}${v.nodes.length > 1 ? ` and ${v.nodes.length - 1} more` : ''}`;
    });
}

/** Walks through the states of the app and returns every finding. */
async function walk(page, phone) {
    const found = [];
    const look = async where => found.push(...await findings(page, where));
    const app = () => page.evaluate(() => window.HospitalFinder);

    await look('home');
    await page.locator('#showMore').click();
    await page.locator('#filterChips button[data-filter="emergency"]').click();
    await look('hospital list with a filter');
    await page.locator('#filterChips button[data-filter="emergency"]').click();
    await page.locator('.hospital-row button', { hasText: 'Route' }).first().click();
    await page.locator('#routeBar').waitFor();
    await look('route on the map');
    await page.fill('#hospitalSearch', 'zzzz');
    await look('no hospital matches');
    await page.fill('#hospitalSearch', '');
    await page.locator('#changeLocationButton').click();
    await page.fill('#locationInput', 'Kothrud');
    await page.keyboard.press('Enter');
    await page.locator('#locationResults button').first().waitFor();
    await look('location search with results');
    await page.locator('#changeLocationButton').click();

    await app();
    await page.evaluate(() => window.HospitalFinder.openGuide('severe-bleeding', { scroll: false }));
    await look('emergency guide');
    await page.locator('#timerToggle').click();
    await page.locator('#guideSteps .step-check').first().click();
    await look('guide with a running clock and a ticked step');
    await page.evaluate(() => window.HospitalFinder.openGuide('unresponsive', { scroll: false }));
    await page.locator('#cprToggle').click();
    await look('guide with the compression beat');
    await page.locator('#cprToggle').click();
    await page.evaluate(() => { window.HospitalFinder.setAgeGroup('senior'); window.HospitalFinder.openGuide('mild-fever', { scroll: false }); });
    await look('everyday guide for a senior citizen');
    await page.locator('#guideBack').click();
    await page.locator('#tabEveryday').click();
    await look('everyday guides');
    await page.fill('#guideSearch', 'zzzz');
    await look('no guide matches');
    await page.fill('#guideSearch', '');
    await page.fill('#problemInput', 'pain');
    await page.locator('#problemSuggestions button').first().waitFor();
    await look('problem suggestions');
    await page.fill('#problemInput', '');
    await page.fill('#ageInput', '200');
    await look('age out of range');
    await page.fill('#ageInput', '');

    await page.evaluate(() => window.HospitalFinder.openSos());
    await look('emergency sheet');
    await page.locator('#sosClose').click();

    await page.locator(phone ? '#tabbarChat' : '#chatToggle').click();
    await page.fill('#chatInput', 'chest pain');
    await page.keyboard.press('Enter');
    await page.locator('#chatMessages .chat-guide').waitFor();
    await look('chat with an emergency answer');
    await page.fill('#chatInput', 'nearest hospital');
    await page.keyboard.press('Enter');
    await page.locator('#chatMessages .chat-hospitals').waitFor();
    await page.fill('#chatInput', 'emergency numbers');
    await page.keyboard.press('Enter');
    await page.locator('#chatMessages .chat-contacts').waitFor();
    await look('chat with hospitals and numbers');
    await page.locator('#chatClose').click();

    await page.locator('#themeButton').click();
    await look('colour menu');
    await page.keyboard.press('Escape');
    return found;
}

export default async function accessibility({ browser, appUrl }) {
    suite('Accessibility');
    const problems = [];

    for (const [palette, mode] of [['royal', 'light'], ['royal', 'dark'], ['indigo', 'light'], ['indigo', 'dark'], ['blue', 'light'], ['blue', 'dark']]) {
        for (const viewport of palette === 'royal' ? [DESKTOP, PHONE] : [DESKTOP]) {
            const size = viewport === PHONE ? 'phone' : 'desktop';
            await check(`no WCAG 2.1 A or AA finding in any state: ${palette}, ${mode}, ${size}`, async () => {
                const app = await openApp(browser, appUrl, { viewport, stored: { 'hf.theme': { palette, mode } } });
                try {
                    assert.deepEqual(await walk(app.page, viewport === PHONE), []);
                } finally {
                    problems.push(...app.problems);
                    await app.close();
                }
            });
        }
    }

    const app = await openApp(browser, appUrl);
    const { page } = app;

    await check('the first Tab press offers "Skip to the hospital list"', async () => {
        await page.keyboard.press('Tab');
        assert.match(await focused(page), /Skip to the hospital list/);
        const box = await page.locator('.skip-link').boundingBox();
        assert.ok(box.y >= 0, 'the link is on screen while it has focus');
    });

    await check('opening a guide moves focus to it, so a screen reader starts reading there', async () => {
        await page.locator('#guideGrid [data-guide="choking"]').focus();
        await page.keyboard.press('Enter');
        assert.match(await focused(page), /article#guideDetail/);
        await page.locator('#guideBack').click();
    });

    await check('hospital buttons say which hospital they are for', async () => {
        const row = page.locator('.hospital-row').first();
        assert.equal(await row.locator('a', { hasText: 'Directions' }).getAttribute('aria-label'), 'Directions to City General Hospital');
        assert.equal(await row.locator('button', { hasText: 'Route' }).getAttribute('aria-label'), 'Route to City General Hospital on the map');
        assert.equal(await row.locator('a', { hasText: 'Call' }).getAttribute('aria-label'), 'Call City General Hospital');
        assert.equal(await row.locator('button', { hasText: 'Share' }).getAttribute('aria-label'), 'Share City General Hospital');
    });

    await check('the map adds only a few stops for the Tab key, however many hospitals it shows', async () => {
        const stops = await page.locator('#map [tabindex="0"], #map a[href], #map button').evaluateAll(all => all.map(element => element.className || element.textContent.trim()));
        assert.ok(stops.length <= 6, `${stops.length} stops inside the map: ${stops.join(', ')}`);
        assert.equal(await page.locator('#map .pin-hospital').count(), 12, 'the pins are still drawn, one for each hospital');
        assert.equal(await page.locator('#map .pin-hospital[tabindex]').count(), 0);
    });

    await check('urgency is never shown by colour alone', async () => {
        const tags = await page.locator('#guideGrid .guide-tile .tag').allInnerTexts();
        assert.equal(tags.length, 16);
        assert.ok(tags.every(text => text.trim().length > 0), 'every coloured tag carries words');
    });

    await check('with "reduce motion" switched on in the system, nothing animates or scrolls smoothly', async () => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const moving = await page.evaluate(() => [...document.querySelectorAll('*')].filter(element => {
            const style = getComputedStyle(element);
            const seconds = value => Math.max(...value.split(',').map(part => parseFloat(part) * (part.trim().endsWith('ms') ? 0.001 : 1)));
            return (style.animationName !== 'none' && seconds(style.animationDuration) > 0.01 && style.animationIterationCount === 'infinite') ||
                seconds(style.transitionDuration) > 0.2;
        }).map(element => `${element.tagName.toLowerCase()}.${element.className}`).slice(0, 5));
        assert.deepEqual(moving, []);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
    });

    await app.close();
    return [problems, app.problems].flat();
}
