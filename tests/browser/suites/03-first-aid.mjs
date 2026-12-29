/* First-aid guides: the grid, every guide for every age group, the checklist, the clocks and the chest-compression beat. */
import { appState, assert, check, clipboard, eventually, focused, openApp, suite, textOf } from '../lib.mjs';

const clockText = page => textOf(page, '#timerClock');

export default async function firstAid({ browser, appUrl }) {
    suite('First aid');
    const app = await openApp(browser, appUrl, { clock: true });
    const { page } = app;

    await check('the two tabs hold the 16 emergencies and the 20 everyday problems', async () => {
        assert.equal(await textOf(page, '#tabEmergency'), 'Emergencies (16)');
        assert.equal(await page.locator('#guideGrid .guide-tile').count(), 16);
        await page.locator('#tabEveryday').click();
        assert.equal(await page.locator('#guideGrid .guide-tile').count(), 20);
        assert.equal(await page.locator('#tabEveryday').getAttribute('aria-selected'), 'true');
    });

    await check('the tabs can be changed with the arrow keys', async () => {
        await page.locator('#tabEveryday').focus();
        await page.keyboard.press('ArrowLeft');
        assert.match(await focused(page), /Emergencies/);
        assert.equal(await page.locator('#tabEmergency').getAttribute('aria-selected'), 'true');
        assert.equal(await page.locator('#guideGrid .guide-tile').count(), 16);
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('#tabEveryday').getAttribute('aria-selected'), 'true');
        await page.keyboard.press('Home');
        assert.equal(await page.locator('#tabEmergency').getAttribute('aria-selected'), 'true');
    });

    await check('guides can be searched in English and in Hinglish', async () => {
        await page.fill('#guideSearch', 'bukhar');
        const titles = await page.locator('#guideGrid .guide-name').allInnerTexts();
        assert.ok(titles.includes('Mild fever') && titles.includes('High fever'), `found: ${titles.join(', ')}`);
        await page.fill('#guideSearch', 'zzzz');
        assert.match(await textOf(page, '#guideGrid'), /No guide matches "zzzz"/);
        await page.fill('#guideSearch', '<b>x</b>');
        assert.equal(await page.locator('#guideGrid b').count(), 0, 'what is typed is shown as text');
        await page.fill('#guideSearch', '');
    });

    await check('all 36 guides open for all 3 age groups, with the urgency the rule gives', async () => {
        const result = await page.evaluate(() => {
            const { openGuide, setAgeGroup } = window.HospitalFinder;
            const wrong = [];
            let opened = 0;
            for (const guide of window.HFData.GUIDES) {
                for (const age of Object.keys(window.HFData.AGE_GROUPS)) {
                    setAgeGroup(age);
                    openGuide(guide.id, { scroll: false });
                    opened += 1;
                    // worked out here from the guide's own data, not with the app's function
                    const expected = Math.min(3, { mild: 1, serious: 2, critical: 3 }[guide.severity] + (guide.vulnerable.includes(age) ? 1 : 0));
                    const tag = document.querySelector('#guideDetail .guide-verdict .tag');
                    const steps = document.querySelectorAll('#guideSteps .step').length;
                    const callStrip = Boolean(document.querySelector('#guideDetail .call-strip'));
                    if (!tag.classList.contains(`tag-${expected}`)) wrong.push(`${guide.id}/${age}: shows "${tag.textContent.trim()}", expected level ${expected}`);
                    if (!tag.textContent.trim()) wrong.push(`${guide.id}/${age}: the urgency tag has no words`);
                    if (steps !== guide.steps.length) wrong.push(`${guide.id}/${age}: ${steps} steps shown`);
                    if (callStrip !== (expected === 3)) wrong.push(`${guide.id}/${age}: the "Call 108" strip is ${callStrip ? 'shown' : 'missing'}`);
                    if (document.querySelector('#guideHeading').textContent !== guide.title) wrong.push(`${guide.id}: wrong heading`);
                }
            }
            setAgeGroup('adult');
            document.querySelector('#guideBack').click();
            return { opened, wrong };
        });
        assert.equal(result.opened, 108);
        assert.deepEqual(result.wrong, []);
    });

    await check('the age group changes the advice and the urgency: mild fever for an adult and for a senior citizen', async () => {
        await page.locator('#tabEveryday').click();
        await page.locator('#guideGrid [data-guide="mild-fever"]').click();
        assert.equal(await textOf(page, '#guideDetail .guide-verdict .tag'), 'Home care is usually enough');
        assert.match(await textOf(page, '#guideDetail .guide-age'), /For an adult \(13–59 years\)/);
        await page.locator('.age-inline label', { hasText: 'Senior citizen' }).click();
        assert.equal(await textOf(page, '#guideDetail .guide-verdict .tag'), 'See a doctor today');
        assert.match(await textOf(page, '#guideDetail .guide-reason'), /a senior citizen is at higher risk \(\+1\), so the level is 2/);
        assert.match(await textOf(page, '#guideDetail .guide-age'), /For a senior citizen \(60\+ years\)/);
        assert.match(await textOf(page, '#mathsPanel'), /Mild fever/);
        await page.locator('.age-inline label', { hasText: 'Adult' }).click();
    });

    await check('ticking a step keeps the keyboard on it and counts the progress', async () => {
        const first = page.locator('#guideSteps .step-check').first();
        await first.focus();
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#stepsProgress'), '1 of 7 steps done');
        assert.match(await focused(page), /Step 1, done/);
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#stepsProgress'), 'Tap a number when the step is done');
        assert.match(await focused(page), /Step 1\./);
    });

    await check('"Where to go" lists suitable hospitals for the problem', async () => {
        const where = await textOf(page, '#guideWhere');
        assert.match(where, /If it does not improve, where to go/);
        assert.match(where, /City General Hospital/);
        assert.ok(!/Eye Hospital|Maternity|Orthopaedic/.test(where), 'single-speciality hospitals of another kind are left out');
        assert.equal(await page.locator('#guideWhere .pick').count(), 3);
    });

    await check('share copies the steps; print asks the browser to print', async () => {
        await page.locator('#guideShare').click();
        const copied = await eventually(async () => { const text = await clipboard(page); assert.match(text, /Mild fever/); return text; });
        assert.match(copied, /^Mild fever \(Home care is usually enough\)\n1\. Rest\. Stay home from school or work\.\n2\. /);
        await page.evaluate(() => { window.printed = 0; window.print = () => { window.printed += 1; }; });
        await page.locator('#guidePrint').click();
        assert.equal(await page.evaluate(() => window.printed), 1);
    });

    await check('"All first-aid guides" goes back to the grid and returns the keyboard to the guide that was open', async () => {
        await page.locator('#guideBack').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#guideDetail').isHidden(), true);
        assert.equal(await page.locator('#guideBrowser').isVisible(), true);
        assert.match(await focused(page), /Mild fever/);
    });

    await check('a count-down clock runs on real time: 20 minutes for cooling a burn', async () => {
        await page.locator('#guideGrid [data-guide="minor-burn"]').click();
        assert.equal(await clockText(page), '20:00');
        await page.locator('#timerToggle').focus();
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#timerToggle'), 'Pause');
        await page.clock.runFor(3000);
        assert.equal(await clockText(page), '19:57');
        assert.match(await focused(page), /Pause/, 'the keyboard stays on the button while the clock runs');
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#timerToggle'), 'Continue');
        await page.clock.runFor(5000);
        assert.equal(await clockText(page), '19:57', 'a paused clock does not move');
        await page.keyboard.press('Enter');

        // The phone is locked, or the tab is left in the background: time passes but the page gets almost no ticks.
        await page.clock.fastForward('10:00');
        assert.equal(await clockText(page), '09:57', 'the clock did not lose the ten minutes');
        await page.clock.fastForward('10:00');
        await eventually(async () => assert.equal(await clockText(page), '00:00'));
        assert.equal(await textOf(page, '#timerNote'), 'Time is up.');
        assert.equal(await textOf(page, '#toast'), 'Cool the burn under running water: time is up.');
        assert.equal(await textOf(page, '#timerToggle'), 'Start the 20-minute clock');
        await page.locator('#timerReset').click();
        assert.equal(await clockText(page), '20:00');

        // the demo switch described in the README: a minute passes every second
        await page.evaluate(() => { window.HospitalFinder.CONFIG.TIMER_SPEED = 60; });
        await page.locator('#timerToggle').click();
        await page.clock.runFor(2000);
        assert.equal(await clockText(page), '18:00');
        await page.locator('#timerReset').click();
        await page.evaluate(() => { window.HospitalFinder.CONFIG.TIMER_SPEED = 1; });
    });

    await check('the seizure clock counts up and says when 5 minutes have passed, even if the phone was locked meanwhile', async () => {
        await page.locator('#guideBack').click();
        await page.locator('#tabEmergency').click();
        await page.locator('#guideGrid [data-guide="seizure"]').click();
        assert.equal(await clockText(page), '00:00');
        await page.locator('#timerToggle').click();
        await page.clock.runFor(2000);
        assert.equal(await clockText(page), '00:02');
        await page.clock.fastForward('04:00');
        assert.equal(await clockText(page), '04:02');
        assert.equal(await page.locator('#timerBox.is-done').count(), 0);
        await page.clock.fastForward('01:00');
        assert.equal(await clockText(page), '05:02');
        assert.equal(await textOf(page, '#timerNote'), '5 minutes have passed. Call 108 now.');
        assert.equal(await page.locator('#timerBox.is-done').count(), 1);
        await page.clock.runFor(3000);
        assert.equal(await clockText(page), '05:05', 'it keeps counting after the warning');
        await page.locator('#guideBack').click();
        assert.equal(await appState(page, () => window.HospitalFinder.state.timer), null, 'leaving the guide stops its clock');
    });

    await check('the chest-compression beat counts 30 pushes at 110 a minute, then starts the next set', async () => {
        await page.locator('#guideGrid [data-guide="unresponsive"]').click();
        await page.locator('#cprToggle').focus();
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#cprToggle'), 'Stop the beat');
        const beat = Math.round(60000 / 110);
        await page.clock.runFor(beat * 10 + 20);
        assert.equal(await textOf(page, '#cprBeat'), '10');
        assert.match(await textOf(page, '#cprNote'), /^Set 1\./);
        assert.match(await focused(page), /Stop the beat/);
        await page.clock.runFor(beat * 21);
        assert.equal(await textOf(page, '#cprBeat'), '1');
        assert.match(await textOf(page, '#cprNote'), /^Set 2\./);
        await page.keyboard.press('Enter');
        assert.equal(await textOf(page, '#cprToggle'), 'Start the beat');
        assert.match(await focused(page), /Start the beat/);
        await page.locator('#guideBack').click();
    });

    await check('"Listen" reads the guide aloud and can be stopped', async () => {
        // a stand-in voice, because a test browser has none installed
        await page.evaluate(() => {
            window.spoken = [];
            const voice = { speaking: false, pending: false, speak(piece) { this.speaking = true; window.spoken.push(piece.text); }, cancel() { this.speaking = false; } };
            Object.defineProperty(window, 'speechSynthesis', { value: voice, configurable: true });
        });
        await page.locator('#guideGrid [data-guide="choking"]').click();
        await page.locator('#guideListen').click();
        assert.equal(await textOf(page, '#guideListen'), 'Stop reading');
        const spoken = await page.evaluate(() => window.spoken);
        assert.equal(spoken[0], 'Choking. Emergency: call 108 now.');
        assert.match(spoken[2], /^Step 1\. If they can cough/);
        assert.equal(spoken.at(-1), 'If the person is pregnant or very large, give chest thrusts instead of abdominal thrusts.');
        await page.locator('#guideListen').click();
        assert.equal(await textOf(page, '#guideListen'), 'Listen');
        await page.locator('#guideBack').click();
    });

    await app.close();
    return app.problems;
}
