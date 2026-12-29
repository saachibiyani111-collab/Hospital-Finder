/*
 * Guide addresses and the Back button, keeping the screen on, the app on a
 * public website, and use without the internet.
 */
import { appState, assert, check, clipboard, eventually, listReady, openApp, PHONE, suite, textOf } from '../lib.mjs';

const hash = page => new URL(page.url()).hash;
const openGuideId = page => appState(page, () => window.HospitalFinder.state.openGuideId);

export default async function addressesAndOffline({ browser, appUrl, staticUrl, staticHost }) {
    suite('Guide addresses, the Back button and use without the internet');
    const app = await openApp(browser, appUrl);
    const { page } = app;

    await check('an open guide has its own address; Back closes it and Forward opens it again', async () => {
        await page.locator('#guideGrid [data-guide="choking"]').click();
        assert.equal(hash(page), '#guide/choking');
        await page.goBack();
        await eventually(async () => assert.equal(await openGuideId(page), null));
        assert.equal(await page.locator('#guideBrowser').isVisible(), true);
        assert.equal(hash(page), '');
        await page.goForward();
        await eventually(async () => assert.equal(await openGuideId(page), 'choking'));
        assert.equal(await textOf(page, '#guideHeading'), 'Choking');
    });

    await check('"All first-aid guides" leaves no guide behind in the history', async () => {
        await page.locator('#guideBack').click();
        assert.equal(hash(page), '#first-aid');
        assert.equal(await openGuideId(page), null);
        await page.goBack();
        await page.waitForTimeout(200);
        assert.equal(await openGuideId(page), null, 'Back does not bring the closed guide back');
    });

    await check('links inside the page keep an open guide and its running clock', async () => {
        await page.locator('#tabEveryday').click();
        await page.locator('#guideGrid [data-guide="minor-burn"]').click();
        await page.locator('#timerToggle').click();
        await page.locator('.topnav a[href="#hospitals"]').click();
        await eventually(async () => assert.equal(hash(page), '#hospitals'));
        assert.equal(await openGuideId(page), 'minor-burn');
        assert.equal(await appState(page, () => window.HospitalFinder.state.timer.running), true);
        await page.goBack();
        await eventually(async () => assert.equal(hash(page), '#guide/minor-burn'));
        assert.equal(await openGuideId(page), 'minor-burn');
        assert.equal(await appState(page, () => window.HospitalFinder.state.timer.running), true, 'the clock was not reset on the way');
        await page.goBack();
        await eventually(async () => assert.equal(await openGuideId(page), null));
    });

    await check('a second guide opened from the chat: Back returns to the first one', async () => {
        await page.locator('#guideGrid [data-guide="headache"]').click();
        await page.locator('#chatToggle').click();
        await page.fill('#chatInput', 'nosebleed');
        await page.keyboard.press('Enter');
        await page.locator('#chatMessages .chat-open-guide').last().click();
        assert.equal(hash(page), '#guide/nosebleed');
        assert.equal(await textOf(page, '#guideHeading'), 'Nosebleed');
        await page.goBack();
        await eventually(async () => assert.equal(await openGuideId(page), 'headache'));
        assert.equal(await textOf(page, '#guideHeading'), 'Headache');
    });

    await check('a guide address typed by hand opens that guide; an unknown one changes nothing', async () => {
        await page.evaluate(() => { location.hash = '#guide/stroke'; });
        await eventually(async () => assert.equal(await openGuideId(page), 'stroke'));
        await page.evaluate(() => { location.hash = '#guide/no-such-guide'; });
        await page.waitForTimeout(200);
        assert.equal(await openGuideId(page), 'stroke');
        await page.evaluate(() => { location.hash = '#guide/%E0%A4%A'; });           // not even a valid address
        await page.waitForTimeout(200);
        assert.equal(await openGuideId(page), 'stroke');
        await page.locator('#guideBack').click();
    });

    await check('the screen is kept on while a clock or the compression beat runs, and released afterwards', async () => {
        // a stand-in for the phone's screen lock, so the requests can be counted
        await page.evaluate(() => {
            window.screenLocks = { asked: 0, released: 0, kind: '' };
            const request = async kind => {
                window.screenLocks.asked += 1;
                window.screenLocks.kind = kind;
                const lock = new EventTarget();
                lock.release = async () => { window.screenLocks.released += 1; lock.dispatchEvent(new Event('release')); };
                return lock;
            };
            Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
        });
        const locks = () => page.evaluate(() => window.screenLocks);
        await page.evaluate(() => window.HospitalFinder.openGuide('minor-burn', { scroll: false }));
        await page.locator('#timerToggle').click();
        await eventually(async () => assert.deepEqual(await locks(), { asked: 1, released: 0, kind: 'screen' }));
        await page.locator('#timerToggle').click();
        await eventually(async () => assert.equal((await locks()).released, 1, 'released when the clock is paused'));
        await page.evaluate(() => window.HospitalFinder.openGuide('unresponsive', { scroll: false }));
        await page.locator('#cprToggle').click();
        await eventually(async () => assert.equal((await locks()).asked, 2));
        await page.locator('#guideBack').click();
        await eventually(async () => assert.equal((await locks()).released, 2, 'released when the guide is left'));
    });
    await app.close();

    const linked = await openApp(browser, appUrl, { path: '#guide/seizure', viewport: PHONE });
    await check('a link straight to a guide opens it, and it stays on screen while the hospital list loads above it', async () => {
        assert.equal(await textOf(linked.page, '#guideHeading'), 'Seizure (fits)');
        const top = await linked.page.locator('#guideDetail').evaluate(element => Math.round(element.getBoundingClientRect().top));
        assert.ok(top >= 0 && top < 200, `the guide starts ${top} px from the top of the screen`);
        assert.equal(await linked.page.locator('.hospital-row').count(), 6, 'the hospital list did load');
        await linked.page.locator('#guideBack').click();
        assert.equal(hash(linked.page), '#first-aid');
    });
    await linked.close();

    // ---- the app as a public website: a plain file server, in a sub-folder, under a public-looking name
    const site = await openApp(browser, staticUrl, { serviceWorkers: 'allow' });
    await check('on a public website the app works from a sub-folder and never looks for the chat helper', async () => {
        assert.equal(await textOf(site.page, '#hospitalSummary'), '12 hospitals within 5 km.');
        assert.equal(await textOf(site.page, '#chatMode'), 'Built-in guide, works without internet');
        const stray = site.requests.filter(url => /\/api\/(health|chat)/.test(url) || url.startsWith('http://127.0.0.1:3000'));
        assert.deepEqual(stray, [], 'no request to a chat helper');
        assert.deepEqual(site.services.calls.other, [], 'no request to an address nobody expected');
        assert.ok(site.services.calls.overpass > 0 && site.services.calls.table > 0, 'the map services were asked through the stand-ins');
    });

    await check('a guide shared from the public site carries its link', async () => {
        await site.page.evaluate(() => window.HospitalFinder.openGuide('choking', { scroll: false }));
        await site.page.locator('#guideShare').click();
        const copied = await eventually(async () => { const text = await clipboard(site.page); assert.match(text, /^Choking/); return text; });
        assert.ok(copied.endsWith(`\nFull guide: ${staticUrl}#guide/choking`), copied.split('\n').at(-1));
        await site.page.locator('#guideBack').click();
    });

    await check('the app can be installed: the manifest and icons load, and the offline copy is complete', async () => {
        const manifestUrl = await site.page.locator('link[rel="manifest"]').evaluate(link => link.href);
        assert.equal(manifestUrl, `${staticUrl}manifest.webmanifest`);
        const manifest = await site.page.evaluate(url => fetch(url).then(response => response.json()), manifestUrl);
        assert.equal(manifest.short_name, 'Hospital Finder');
        for (const icon of manifest.icons) {
            const status = await site.page.evaluate(url => fetch(url).then(response => response.status), new URL(icon.src, manifestUrl).href);
            assert.equal(status, 200, icon.src);
        }
        await site.page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 })
            .catch(() => { throw new Error('the page has no offline copy looking after it'); });
        const kept = await eventually(async () => {
            const count = await site.page.evaluate(async () => (await (await caches.open('hospital-finder-v1')).keys()).length);
            assert.ok(count >= 32, `${count} files kept so far`);
            return count;
        }, 15000);
        assert.ok(kept >= 32);
    });

    await check('after one visit the app opens without the internet: guides, chat and numbers work', async () => {
        const { page: sitePage, services } = site;
        staticHost.setReachable(false);                                       // the website cannot be reached
        ['overpass', 'nominatim', 'router', 'tiles'].forEach(name => services.fail.add(name));
        await site.context.setOffline(true);
        await eventually(async () => assert.equal(await textOf(sitePage, '#toast'), 'No internet. The first-aid guides, the chat and the emergency numbers still work.'));

        await sitePage.reload();
        await sitePage.waitForFunction(() => window.HospitalFinder && window.L);
        assert.equal(await sitePage.title(), 'Hospital Finder and Emergency Guidance System');
        assert.equal(await sitePage.evaluate(() => getComputedStyle(document.querySelector('.topbar')).position), 'sticky', 'the stylesheet loaded from the kept copy');
        assert.equal(await sitePage.evaluate(() => document.fonts.check('700 20px "Barlow Semi Condensed"')), true, 'the fonts loaded from the kept copy');
        assert.equal(await sitePage.locator('#guideGrid .guide-tile').count(), 16);
        assert.equal(await sitePage.locator('#contactList a').count(), 11);

        await sitePage.locator('#guideGrid [data-guide="choking"]').click();
        assert.equal(await textOf(sitePage, '#guideHeading'), 'Choking');
        assert.equal(await sitePage.locator('#guideSteps .step').count(), 5);
        await sitePage.locator('#guideBack').click();

        await sitePage.locator('#chatToggle').click();
        await sitePage.fill('#chatInput', 'bee sting');
        await sitePage.keyboard.press('Enter');
        await eventually(async () => assert.match(await textOf(sitePage, '#chatMessages'), /Insect bite or sting/));
        await sitePage.locator('#chatClose').click();

        // hospitals need the internet: the list saved on the earlier visit is shown, and the page says so
        await eventually(async () => assert.match(await textOf(sitePage, '#distanceNote'), /this is the list saved in this browser at \d/), 20000);
        assert.equal(await sitePage.locator('.hospital-row').count(), 6);
    });

    await check('when the connection returns, the hospital list is fetched again', async () => {
        const { page: sitePage, services } = site;
        staticHost.setReachable(true);
        services.fail.clear();
        await site.context.setOffline(false);
        await eventually(async () => assert.match(await textOf(sitePage, '#distanceNote'), /Nearest by road first/), 20000);
        await listReady(sitePage);
        assert.equal(await appState(sitePage, () => window.HospitalFinder.state.cachedAt), null);
    });
    await site.close();
    staticHost.setReachable(true);

    // offline, the browser itself logs that the page's own files could not be fetched afresh; that is the situation under test
    const expected = text => /Failed to load resource|ERR_CONNECTION|ERR_EMPTY_RESPONSE|ERR_INTERNET_DISCONNECTED/.test(text);
    return [app.problems, linked.problems, site.problems.filter(text => !expected(text))].flat();
}
