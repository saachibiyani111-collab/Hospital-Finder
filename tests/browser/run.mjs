/*
 * Runs the browser tests:   npm test   (inside tests/browser)
 *
 * The app's own server is started on a free port, and a real browser is
 * driven through it. The public map services are replaced by the stand-ins
 * in stand-ins.mjs, so the result is the same every time and no outside
 * server is contacted.
 *
 *   node run.mjs                run everything
 *   node run.mjs chat phone     run only the suites whose file name contains one of these words
 *   CHROME_PATH=/path/to/chrome use an installed Chrome instead of the downloaded test browser
 *   E2E_NO_SANDBOX=1            needed when the tests run as the root user (some containers)
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, launchBrowser, report, startApp, startStaticHost, suite } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2);
const files = readdirSync(path.join(here, 'suites')).filter(name => name.endsWith('.mjs')).sort()
    .filter(name => wanted.length === 0 || wanted.some(word => name.includes(word)));

const app = await startApp();
const staticHost = await startStaticHost();
const browser = await launchBrowser(staticHost.origin);
const unexpected = [];

try {
    for (const file of files) {
        const run = (await import(pathToFileURL(path.join(here, 'suites', file)).href)).default;
        try {
            const problems = await run({ browser, appUrl: app.url, staticUrl: staticHost.url, staticHost });
            unexpected.push(...(problems ?? []).map(problem => `${file}: ${problem}`));
        } catch (error) {
            // something between two checks went wrong (a page did not open, for example): that is a failure too
            await check(`${file} ran to its end`, async () => { throw error; });
        }
    }
    suite('Whole run');
    await check('no script error and no console error on any page', async () => {
        if (unexpected.length) throw new Error([...new Set(unexpected)].join('\n'));
    });
} finally {
    await browser.close();
    app.stop();
    await staticHost.stop();
}

process.exitCode = report() ? 0 : 1;
