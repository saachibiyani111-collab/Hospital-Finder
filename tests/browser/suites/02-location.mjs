/* Where the user is: the device reading and its accuracy, refusing to share, typing an area, moving the pin. */
import { appState, assert, check, clipboard, eventually, focused, listReady, openApp, suite, textOf } from '../lib.mjs';

export default async function location({ browser, appUrl }) {
    suite('Location');

    const good = await openApp(browser, appUrl);
    await check('a good device reading shows the place name and its accuracy', async () => {
        const { page } = good;
        await eventually(async () => assert.equal(await textOf(page, '#locationName'), 'Shivajinagar, Pune'));
        assert.equal(await textOf(page, '#locationMeta'), 'From your device, accurate to about 18 m. 18.5204° N, 73.8567° E');
        assert.equal(await textOf(page, '#deskLocationText'), 'Shivajinagar, Pune, accurate to about 18 m');
        assert.equal(await page.locator('#locationWarning').isHidden(), true);
        assert.equal(await page.locator('#locationSearch').isHidden(), true);
    });

    await check('"Share" copies a message with the place, the accuracy and a map link', async () => {
        await good.page.locator('#shareLocationButton').click();
        const message = await eventually(async () => { const text = await clipboard(good.page); assert.match(text, /I need help/); return text; });
        assert.equal(message, 'I need help. I am near Shivajinagar, Pune (accurate to about 18 m): https://www.google.com/maps/search/?api=1&query=18.520400,73.856700');
    });

    await check('typing an area and picking a place moves the search there, and it is remembered', async () => {
        const { page } = good;
        await page.locator('#changeLocationButton').click();
        await page.fill('#locationInput', 'ko');
        await page.keyboard.press('Enter');
        assert.match(await textOf(page, '#locationResults'), /Type at least 3 letters/);
        await page.fill('#locationInput', 'Nowhere at all');
        await page.keyboard.press('Enter');
        await eventually(async () => assert.match(await textOf(page, '#locationResults'), /No place found/));
        await page.fill('#locationInput', 'Kothrud');
        await page.keyboard.press('Enter');
        const place = page.locator('#locationResults button').first();
        await place.waitFor();
        assert.match(await place.innerText(), /Kothrud, Kothrud, Pune/);
        await place.focus();
        await page.keyboard.press('Enter');
        await eventually(async () => assert.equal(await textOf(page, '#locationName'), 'Kothrud, Kothrud'));
        assert.match(await textOf(page, '#locationMeta'), /^Set by you\. 18\.5074° N, 73\.8077° E$/);
        assert.equal(await page.locator('#locationSearch').isHidden(), true);
        assert.match(await focused(page), /Change location/, 'the keyboard returns to the button that opened the box');
        await listReady(page);
        const origin = await appState(page, () => window.HospitalFinder.state.location);
        assert.equal(origin.source, 'manual');
        await page.reload();
        await listReady(page);
        assert.match(await textOf(page, '#locationMeta'), /^Set by you/, 'a place set by hand is kept after a reload');
        await page.locator('#useGpsButton').click();
        await eventually(async () => assert.match(await textOf(page, '#locationMeta'), /^From your device/));
    });

    await check('a place search that fails once is tried again by itself; if it keeps failing, the page says so', async () => {
        const { page, services } = good;
        await page.locator('#changeLocationButton').click();
        services.fail.add('nominatim-once');
        const before = services.calls.nominatimSearch;
        await page.fill('#locationInput', 'Aundh');
        await page.keyboard.press('Enter');
        await page.locator('#locationResults button').first().waitFor();
        assert.equal(services.calls.nominatimSearch - before, 2, 'one refused request, then one that answered');
        services.fail.add('nominatim');
        await page.fill('#locationInput', 'Baner');
        await page.keyboard.press('Enter');
        await eventually(async () => assert.match(await textOf(page, '#locationResults'), /Place search did not respond/), 15000);
        services.fail.delete('nominatim');
        await page.locator('#changeLocationButton').click();
        assert.equal(await page.locator('#locationSearch').isHidden(), true);
    });

    await check('dragging the blue pin sets the location by hand', async () => {
        const { page } = good;
        await listReady(page);
        await page.locator('#map').scrollIntoViewIfNeeded();
        // the map glides to its new position after a location change: wait until the pin has come to rest
        let pin = await page.locator('.pin-you').boundingBox();
        for (let still = 0; still < 3;) {
            await page.waitForTimeout(120);
            const now = await page.locator('.pin-you').boundingBox();
            still = now.x === pin.x && now.y === pin.y ? still + 1 : 0;
            pin = now;
        }
        await page.mouse.move(pin.x + pin.width / 2, pin.y + pin.height / 2);
        await page.mouse.down();
        await page.mouse.move(pin.x + 60, pin.y + 40, { steps: 6 });
        await page.mouse.up();
        await eventually(async () => assert.match(await textOf(page, '#locationMeta'), /^Set by you/));
        const moved = await appState(page, () => window.HospitalFinder.state.location);
        assert.ok(Math.abs(moved.lat - 18.5204) > 0.0005 || Math.abs(moved.lng - 73.8567) > 0.0005, 'the position changed');
    });
    await good.close();

    const rough = await openApp(browser, appUrl, { location: { latitude: 18.5204, longitude: 73.8567, accuracy: 2600 } });
    await check('a rough reading (no GPS) shows a warning and opens the "type your area" box', async () => {
        const { page } = rough;
        assert.match(await textOf(page, '#locationWarning'), /only a rough estimate \(within about 2\.6 km\)/);
        assert.equal(await page.locator('#locationSearch').isVisible(), true);
        assert.equal(await page.locator('#deskLocation').getAttribute('data-quality'), 'poor');
    });
    await rough.close();

    const refused = await openApp(browser, appUrl, { location: null, wait: false });
    await check('when location is refused, the page asks for the area and still works', async () => {
        const { page, services } = refused;
        await eventually(async () => assert.equal(await textOf(page, '#locationName'), 'Location access is blocked'));
        assert.equal(await page.locator('#locationSearch').isVisible(), true);
        assert.match(await textOf(page, '#hospitalList'), /Set your location to see hospitals/);
        assert.equal(services.calls.overpass, 0, 'no hospital search is made without a location');
        await page.fill('#locationInput', 'Baner road');
        await page.keyboard.press('Enter');
        await page.locator('#locationResults button').nth(1).click();
        await listReady(page);
        assert.equal(await textOf(page, '#locationName'), 'Baner road, Baner');
        assert.match(await textOf(page, '#hospitalSummary'), /within 5 km/);
    });
    await refused.close();

    return [good.problems, rough.problems, refused.problems].flat();
}
