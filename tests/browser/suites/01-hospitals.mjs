/* The hospital list: loading, ranking, filters, sorting, route, sharing, and what happens when a service is down. */
import { HOSPITALS, ROAD_FACTOR, straightKm } from '../stand-ins.mjs';
import { allTexts, appState, assert, check, clipboard, eventually, focused, HOME, listReady, openApp, suite, textOf } from '../lib.mjs';

const home = { lat: HOME.latitude, lng: HOME.longitude };
/** Worked out here, independently of the app: stand-in hospitals within a radius, without the vet and the double entry. */
const expectedWithin = km => HOSPITALS.filter(h => ![109, 110].includes(h.id) && straightKm(home, { lat: h.lat, lng: h.lon }) <= km);
const ranked = page => appState(page, () => window.HospitalFinder.state.ranked.map(h => ({ name: h.name, roadKm: h.roadKm, straightKm: h.straightKm, seconds: h.driveSeconds })));
const shownNames = async page => (await allTexts(page, '.hospital-row h3')).map(text => text.replace(/^\d+\s*/, '').trim());

export default async function hospitals({ browser, appUrl }) {
    suite('Hospitals');
    const app = await openApp(browser, appUrl);
    const { page, services } = app;

    await check('nearby hospitals are listed, nearest by road first', async () => {
        const expected = expectedWithin(5);
        assert.equal(await textOf(page, '#hospitalSummary'), `${expected.length} hospitals within 5 km.`);
        const list = await ranked(page);
        assert.equal(list.length, expected.length);
        for (let i = 1; i < list.length; i += 1) assert.ok(list[i].roadKm >= list[i - 1].roadKm, `${list[i].name} is listed after a hospital that is farther by road`);
        for (const h of list) {
            assert.ok(h.roadKm >= h.straightKm, `${h.name}: the road distance is shorter than the straight line`);
            assert.ok(Math.abs(h.roadKm / h.straightKm - ROAD_FACTOR) < 0.02, `${h.name}: road distance is not the one the routing service gave`);
        }
        assert.deepEqual(await shownNames(page), list.slice(0, 6).map(h => h.name), 'the page shows the first six in ranked order');
        assert.match(await textOf(page, '#distanceNote'), /Nearest by road first/);
        assert.match(await textOf(page, '.hospital-row .hospital-distance'), /by road.*drive without traffic.*in a straight line/s);
    });

    await check('a building mapped twice appears once, and the veterinary hospital is left out', async () => {
        const names = (await ranked(page)).map(h => h.name);
        assert.equal(names.filter(name => name === 'City General Hospital').length, 1);
        assert.ok(!names.some(name => /veterinary/i.test(name)));
        assert.ok(names.includes('Arogya Hospital'), 'a Devanagari name falls back to the English name on the map');
        assert.ok(names.includes('Hospital (name not on the map)'));
    });

    await check('"Show more" adds the next hospitals and takes the keyboard to the first new one', async () => {
        await page.locator('#showMore').focus();
        await page.keyboard.press('Enter');
        await eventually(async () => assert.equal(await page.locator('.hospital-row').count(), 12));
        assert.equal(await page.locator('#showMore').count(), 0, 'nothing is left to show');
        const seventh = (await ranked(page))[6].name;
        assert.match(await focused(page), new RegExp(seventh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 20)), 'focus is on the first hospital that was added');
    });

    await check('a hospital name that contains HTML is shown as text', async () => {
        const names = await shownNames(page);
        assert.ok(names.some(name => name.startsWith('<img src=x onerror=')), 'the name is printed letter for letter');
        assert.equal(await page.locator('#hospitalList img').count(), 0);
        assert.equal(await page.locator('.hospital-address b').count(), 0, 'HTML in an address is not turned into formatting');
        assert.equal(await page.evaluate(() => window.__xss), undefined, 'the script inside the name did not run');
        assert.equal(await page.locator('.leaflet-marker-icon img').count(), 0);
    });

    await check('each hospital has directions, a call link when the map has a number, and share', async () => {
        const first = page.locator('.hospital-row').first();
        const href = await first.locator('a', { hasText: 'Directions' }).getAttribute('href');
        const url = new URL(href);
        assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
        assert.equal(url.searchParams.get('origin'), `${home.lat},${home.lng}`);
        assert.equal(url.searchParams.get('destination'), '18.5236,73.861');
        assert.equal(await first.locator('a', { hasText: 'Call' }).getAttribute('href'), 'tel:+912055500101');
        const noPhone = page.locator('.hospital-row', { hasText: 'Riverbank Eye Hospital' });
        assert.equal(await noPhone.locator('a', { hasText: 'Call' }).count(), 0);
        await first.locator('button', { hasText: 'Share' }).click();
        const copied = await eventually(async () => { const text = await clipboard(page); assert.match(text, /City General Hospital/); return text; });
        assert.match(copied, /City General Hospital, Station Road, Pune\. 800 m by road, about 2 min drive from me\. Map: https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=18\.523600,73\.861000/);
    });

    await check('the radius control searches a smaller and a larger circle', async () => {
        await page.locator('#radiusControl label', { hasText: '2 km' }).click();
        await eventually(async () => assert.equal(await textOf(page, '#hospitalSummary'), `${expectedWithin(2).length} hospitals within 2 km.`));
        await page.locator('#radiusControl label', { hasText: '10 km' }).click();
        await eventually(async () => assert.equal(await textOf(page, '#hospitalSummary'), `${expectedWithin(10).length} hospitals within 10 km.`));
        await page.reload();
        await listReady(page);
        assert.match(await textOf(page, '#hospitalSummary'), /within 10 km/, 'the chosen radius is remembered');
        await page.locator('#radiusControl label', { hasText: '5 km' }).click();
        await eventually(async () => assert.equal(await textOf(page, '#hospitalSummary'), `${expectedWithin(5).length} hospitals within 5 km.`));
        await listReady(page);
    });

    await check('name search and the speciality list narrow the list', async () => {
        await page.fill('#hospitalSearch', 'heart');
        assert.equal(await textOf(page, '#hospitalSummary'), '12 hospitals within 5 km, 1 matches your search.');
        assert.deepEqual(await shownNames(page), ['Sunrise Heart Institute']);
        await page.fill('#hospitalSearch', 'karve');
        assert.deepEqual(await shownNames(page), ['Deccan Multispeciality Hospital'], 'the address is searched too');
        await page.fill('#hospitalSearch', 'zzzz');
        assert.match(await textOf(page, '#hospitalList'), /No hospital matches that search/);
        await page.locator('#clearFilters').click();
        assert.equal(await page.locator('.hospital-row').count(), 6);
        await page.selectOption('#specialityFilter', 'paediatrics');
        assert.deepEqual(await shownNames(page), ['Little Stars Children Hospital']);
        await page.selectOption('#specialityFilter', '');
    });

    await check('quick filters are intersections, and the maths panel writes the same expression', async () => {
        const chip = id => page.locator(`#filterChips button[data-filter="${id}"]`);
        await chip('emergency').focus();
        await page.keyboard.press('Enter');
        assert.equal(await chip('emergency').getAttribute('aria-pressed'), 'true');
        assert.match(await focused(page), /Emergency department/, 'the keyboard stays on the filter that was pressed');
        const emergency = expectedWithin(5).filter(h => h.tags.emergency === 'yes').map(h => h.tags.name);
        assert.deepEqual((await shownNames(page)).sort(), emergency.slice().sort());
        await chip('open24').click();
        const both = expectedWithin(5).filter(h => h.tags.emergency === 'yes' && h.tags.opening_hours === '24/7').map(h => h.tags.name);
        assert.deepEqual((await shownNames(page)).sort(), both.slice().sort());
        const sets = await textOf(page, '#mathsPanel .maths-card');
        assert.match(sets, /S = N ∩ Emergency department ∩ Open 24 hours: \|S\| = 2/);
        assert.match(sets, /\|H\| = 13.*\|N\| = 13, and 12 after removing duplicates/s);

        // with a name search on top, the expression must still describe exactly the hospitals counted
        await page.fill('#hospitalSearch', 'deccan');
        const narrowed = await textOf(page, '#mathsPanel .maths-card');
        assert.match(narrowed, /\|S\| = 1/);
        assert.match(narrowed, /S = N ∩ \{ h : name or address contains "deccan" \} ∩ Emergency department ∩ Open 24 hours/);
        await page.fill('#hospitalSearch', '');
        await chip('open24').click();
        await chip('emergency').click();
        assert.equal(await page.locator('.hospital-row').count(), 6);
    });

    await check('sorting: fastest to reach, and by name', async () => {
        await page.selectOption('#sortSelect', 'name');
        const byName = await shownNames(page);
        assert.deepEqual(byName, byName.slice().sort((a, b) => a.localeCompare(b)));
        await page.selectOption('#sortSelect', 'time');
        const list = await ranked(page);
        const fastest = list.slice().sort((a, b) => a.seconds - b.seconds)[0].name;
        assert.equal((await shownNames(page))[0], fastest);
        await page.selectOption('#sortSelect', 'distance');
    });

    await check('"Route" draws the road route on the map and says how far it is', async () => {
        const row = page.locator('.hospital-row', { hasText: 'Sunrise Heart Institute' });
        await row.locator('button', { hasText: 'Route' }).focus();
        await page.keyboard.press('Enter');
        await eventually(async () => assert.match(await textOf(page, '#routeBar'), /Sunrise Heart Institute\s*2\.1 km by road, about 5 min drive/));
        assert.equal(await page.locator('#map path.route-line').count(), 1);
        assert.equal(services.calls.route, 1);
        await page.locator('#routeClear').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#routeBar').isHidden(), true);
        assert.equal(await page.locator('#map path.route-line').count(), 0);
        assert.match(await focused(page), /Route/, 'the keyboard goes back to the Route button');
    });

    await check('if the routing service is down, distances are labelled as straight-line, and "Try again" recovers', async () => {
        services.fail.add('router');
        await page.locator('#refreshButton').click();
        await eventually(async () => assert.match(await textOf(page, '#distanceNote'), /Road distances could not be loaded, so these are straight-line distances/), 15000);
        assert.match(await textOf(page, '.hospital-row .hospital-distance'), /in a straight line\s*road distance not available/);
        const list = await ranked(page);
        for (let i = 1; i < list.length; i += 1) assert.ok(list[i].straightKm >= list[i - 1].straightKm);
        await page.locator('.hospital-row').first().locator('button', { hasText: 'Route' }).click();
        await eventually(async () => assert.match(await textOf(page, '#routeBar'), /The road route could not be loaded\. The dashed line is a straight line\./), 15000);
        assert.equal(await page.locator('#map path.route-line-straight').count(), 1);
        services.fail.delete('router');
        await page.locator('#retryRoads').click();
        await eventually(async () => assert.match(await textOf(page, '#distanceNote'), /Nearest by road first/));
    });

    await check('if the hospital service is down, the backup search is used', async () => {
        services.fail.add('overpass');
        const before = services.calls.nominatimSearch;
        await page.locator('#refreshButton').click();
        await eventually(async () => assert.ok(services.calls.nominatimSearch > before));
        await listReady(page);
        assert.equal(await textOf(page, '#hospitalSummary'), '12 hospitals within 5 km.');
        assert.equal((await shownNames(page))[0], 'City General Hospital');
    });

    await check('a backup list says that hospitals may be missing, and "Try again" brings the full list back', async () => {
        assert.match(await textOf(page, '#distanceNote'), /Some hospitals may be missing\. The main map service did not answer, so this is a shorter backup list\./);
        services.fail.delete('overpass');
        await page.locator('#retryList').click();
        await eventually(async () => assert.doesNotMatch(await textOf(page, '#distanceNote'), /may be missing/));
        await listReady(page);
        assert.equal(await textOf(page, '#hospitalSummary'), '12 hospitals within 5 km.');
        assert.match(await focused(page), /Refresh/, 'the keyboard is not left on a button that has gone');
    });

    await check('if no service answers, the list saved in this browser is shown with its time', async () => {
        services.fail.add('overpass');
        services.fail.add('nominatim');
        services.fail.add('router');
        await page.locator('#refreshButton').click();
        await eventually(async () => assert.match(await textOf(page, '#distanceNote'), /The map service did not respond, so this is the list saved in this browser at \d/), 15000);
        assert.equal(await page.locator('.hospital-row').count(), 6);
        services.fail.clear();
    });

    await app.close();

    const blank = await openApp(browser, appUrl, { fail: ['overpass', 'nominatim', 'router'], wait: false });
    await check('with no service and nothing saved, the page says so and offers "Try again"', async () => {
        await eventually(async () => assert.match(await textOf(blank.page, '#hospitalList'), /The map service did not respond/), 30000);
        assert.match(await textOf(blank.page, '#hospitalList'), /In an emergency call 108/);
        blank.services.fail.clear();
        await blank.page.locator('#retryHospitals').click();
        await listReady(blank.page);
        assert.equal(await textOf(blank.page, '#hospitalSummary'), '12 hospitals within 5 km.');
    });
    await blank.close();

    const empty = await openApp(browser, appUrl, { hospitals: HOSPITALS.filter(h => h.id === 115) });
    await check('when no hospital is mapped nearby, a wider search is one press away', async () => {
        assert.equal(await textOf(empty.page, '#hospitalSummary'), 'No hospitals are mapped within 5 km of this spot.');
        await empty.page.locator('#widenRadius').click();
        await eventually(async () => assert.match(await textOf(empty.page, '#hospitalSummary'), /No hospitals are mapped within 10 km/));
        assert.equal(await empty.page.locator('#widenRadius').count(), 0, '10 km is the widest search');
    });
    await empty.close();

    return [app.problems, blank.problems, empty.problems].flat();
}
