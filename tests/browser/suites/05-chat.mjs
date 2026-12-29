/* The first-aid chat: the built-in assistant, and the optional Gemini layer (answered by a stand-in here). */
import { appState, assert, check, eventually, focused, openApp, suite, textOf } from '../lib.mjs';

const lastAnswer = page => page.locator('#chatMessages .chat-assistant').last();

async function ask(page, message) {
    const before = await page.locator('#chatMessages .chat-assistant').count();
    await page.fill('#chatInput', message);
    await page.keyboard.press('Enter');
    await eventually(async () => assert.ok(await page.locator('#chatMessages .chat-assistant:not(.chat-typing)').count() > before));
    return lastAnswer(page).innerText();
}

export default async function chat({ browser, appUrl }) {
    suite('First-aid chat');
    const app = await openApp(browser, appUrl);
    const { page } = app;

    await check('the chat opens with a greeting and works without any AI service', async () => {
        await page.locator('#chatToggle').click();
        assert.equal(await page.locator('#chatPanel').isVisible(), true);
        assert.equal(await textOf(page, '#chatMode'), 'Built-in guide, works without internet');
        assert.match(await lastAnswer(page).innerText(), /Hello\. I am the first-aid assistant\./);
        assert.match(await focused(page), /input#chatInput/);
    });

    await check('a problem typed in Hinglish gets its guide; follow-up questions stay on it', async () => {
        const answer = await ask(page, 'halka bukhar hai');
        assert.match(answer, /Mild fever\s*Home care is usually enough/);
        assert.match(answer, /Do this now\s*Rest\. Stay home from school or work\./);
        const avoid = await ask(page, 'what not to do');
        assert.match(avoid, /Mild fever/);
        assert.match(avoid, /Do not\s*Do not take antibiotics without a prescription/);
        await page.locator('#chatMessages .chat-chips button', { hasText: 'When to get help' }).click();
        await eventually(async () => assert.match(await lastAnswer(page).innerText(), /See a doctor if\s*Fever lasts more than 3 days/));
    });

    await check('an age in the message switches the age group for the whole page', async () => {
        const answer = await ask(page, 'my 5 year old has loose motions');
        assert.match(answer, /Advice below is for a child \(0–12 years\)\./);
        assert.match(answer, /Loose motions\s*See a doctor today/);
        assert.equal(await appState(page, () => window.HospitalFinder.state.ageGroup), 'child');
        assert.equal(await page.locator('.chat-age input:checked').getAttribute('value'), 'child');
        await page.locator('.chat-age label', { hasText: 'Adult' }).click();
    });

    await check('an emergency answer starts with "call 108"', async () => {
        const answer = await ask(page, 'chest pain');
        assert.match(answer, /^This is an emergency\. Call 108 now, then follow the steps\./);
        assert.equal(await lastAnswer(page).locator('a[href="tel:108"]').count(), 1);
        const stroke = await ask(page, 'headache and slurred speech');
        assert.match(stroke, /Stroke\s*Emergency: call 108 now/, 'safety first: the critical guide wins over the mild one');
    });

    await check('"nearest hospital" lists hospitals from the live list, with directions', async () => {
        const answer = await ask(page, 'nearest hospital');
        assert.match(answer, /City General Hospital/);
        const rows = lastAnswer(page).locator('.chat-hospitals li');
        assert.equal(await rows.count(), 3);
        assert.match(await rows.first().locator('a').getAttribute('href'), /^https:\/\/www\.google\.com\/maps\/dir\//);
    });

    await check('emergency numbers, and words of distress, get the right helplines', async () => {
        await ask(page, 'emergency numbers');
        assert.deepEqual(await lastAnswer(page).locator('.chat-contacts a').evaluateAll(all => all.map(a => a.getAttribute('href'))), ['tel:112', 'tel:108', 'tel:1800116117']);
        const support = await ask(page, 'I want to die');
        assert.match(support, /You do not have to face it alone/);
        assert.deepEqual(await lastAnswer(page).locator('.chat-contacts a').evaluateAll(all => all.map(a => a.getAttribute('href'))), ['tel:14416', 'tel:112']);
        assert.equal(await lastAnswer(page).locator('.chat-guide').count(), 0, 'no first-aid guide is pushed at someone in distress');
    });

    await check('a question outside the guides gets suggestions; typed HTML is shown as text', async () => {
        const answer = await ask(page, 'how do aeroplanes fly <img src=x onerror="window.__chat=1">');
        assert.match(answer, /I do not have a first-aid guide for that/);
        assert.equal(await page.locator('#chatMessages img').count(), 0);
        assert.equal(await page.evaluate(() => window.__chat), undefined);
        assert.match(await page.locator('#chatMessages .chat-user').last().innerText(), /<img src=x/);
        await page.locator('#chatMessages .chat-chips button', { hasText: 'Small burn' }).click();
        await eventually(async () => assert.match(await lastAnswer(page).innerText(), /Small burn or scald/));
    });

    await check('"Open the full guide" leaves the chat and shows the guide; a new chat starts clean', async () => {
        await lastAnswer(page).locator('.chat-open-guide').click();
        assert.equal(await page.locator('#chatPanel').isHidden(), true);
        assert.equal(await textOf(page, '#guideHeading'), 'Small burn or scald');
        await page.locator('#chatToggle').click();
        await page.locator('#chatClear').click();
        assert.equal(await page.locator('#chatMessages .chat-user').count(), 0);
        assert.equal(await page.locator('#chatMessages .chat-assistant').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#chatPanel').isHidden(), true);
        assert.match(await focused(page), /First-aid chat/);
    });
    await app.close();

    // The optional second layer. No real key is used: the browser's calls to the app's own /api are answered here.
    const withAi = await openApp(browser, appUrl, { wait: false });
    let sent = null;
    let fail = false;
    await withAi.context.route('**/api/health', route => route.fulfill({ json: { ok: true, app: 'hospital-finder', aiConfigured: true, model: 'stand-in' } }));
    await withAi.context.route('**/api/chat', route => {
        sent = route.request().postDataJSON();
        if (fail) return route.fulfill({ status: 502, json: { error: 'Gemini could not answer this request.' } });
        return route.fulfill({ json: { reply: '**Keep** the person calm.\n\n* Call a doctor.\n* <b>Do not</b> wait.' } });
    });
    await withAi.page.reload();
    await check('with Gemini set up, only questions outside the guides are sent to it, and its answer is labelled', async () => {
        const { page: aiPage } = withAi;
        await eventually(async () => assert.equal(await textOf(aiPage, '#chatMode'), 'Built-in guide, plus Gemini AI for other questions'));
        await aiPage.locator('#chatToggle').click();
        await ask(aiPage, 'small cut on finger');
        assert.equal(sent, null, 'a question the guides cover never leaves the computer');
        await aiPage.locator('.chat-age label', { hasText: 'Senior citizen' }).click();
        const answer = await ask(aiPage, 'how do aeroplanes fly');
        assert.equal(sent.ageGroup, 'senior');
        assert.equal(sent.messages.at(-1).content, 'how do aeroplanes fly');
        assert.equal(sent.messages.at(-1).role, 'user');
        assert.match(answer, /^Keep the person calm\.\s*• Call a doctor\.\s*• <b>Do not<\/b> wait\./, 'Markdown marks are removed and HTML stays text');
        assert.match(answer, /Answer from Gemini AI, not from the built-in guides\. Check important advice with a doctor\./);
        assert.equal(await aiPage.locator('#chatMessages b').count(), 0);
    });
    await check('if Gemini fails, the built-in reply is shown instead', async () => {
        fail = true;
        const answer = await ask(withAi.page, 'why is the sky blue');
        assert.match(answer, /I do not have a first-aid guide for that/);
    });
    await withAi.close();

    // the stand-in for a failing Gemini makes the browser log the 502 it was told to produce
    const expected = text => /502 \(Bad Gateway\)/.test(text);
    return [app.problems, withAi.problems.filter(text => !expected(text))].flat();
}
