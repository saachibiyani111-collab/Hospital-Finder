/*
 * Shared helpers for the browser tests: start the app, open it in a browser
 * with the stand-in map services, and record what each check found.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { HOME, standIns } from './stand-ins.mjs';

export { assert, HOME };
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------- servers

/** Starts the app's own server (npm start) on a free port, without a Gemini key. */
export async function startApp() {
    const port = await freePort();
    const child = spawn(process.execPath, ['server.mjs'], {
        cwd: root,
        env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GEMINI_API_KEY: '' },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`The app did not start.\n${output}`)), 10000);
        const read = chunk => {
            output += chunk;
            if (output.includes('running at')) { clearTimeout(timer); resolve(); }
        };
        child.stdout.on('data', read);
        child.stderr.on('data', read);
        child.once('exit', code => { clearTimeout(timer); reject(new Error(`The app stopped with code ${code}.\n${output}`)); });
    });
    return { url: `http://127.0.0.1:${port}/`, stop: () => child.kill() };
}

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json', '.md': 'text/markdown; charset=utf-8'
};

/** The made-up public address of the plain file server below. The test browser is told that this name is this computer. */
export const PUBLIC_HOST = 'hospital-finder.test';

/**
 * A plain file server that knows nothing about the app, with the project in a
 * sub-folder of the site: the way GitHub Pages serves it. The tests open it
 * under a public-looking name, so the app behaves as it would on the web.
 */
export async function startStaticHost(folder = '/Hospital-Finder/') {
    const port = await freePort();
    let reachable = true;
    const server = createServer(async (request, response) => {
        if (!reachable) { request.socket.destroy(); return; }          // as if the connection were gone
        const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        const inside = pathname.startsWith(folder) ? pathname.slice(folder.length) || 'index.html' : null;
        const file = inside === null ? null : path.normalize(path.join(root, inside));
        try {
            if (!file || !file.startsWith(root + path.sep) || inside.split('/').some(part => part.startsWith('.'))) throw new Error('outside');
            const body = await readFile(file);
            response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
            response.end(body);
        } catch {
            response.writeHead(404, { 'Content-Type': 'text/plain' });
            response.end('Not found');
        }
    });
    await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
    return {
        url: `http://${PUBLIC_HOST}:${port}${folder}`,
        origin: `http://${PUBLIC_HOST}:${port}`,
        /** false = the server stops answering, the way a website does when the internet is gone */
        setReachable(value) { reachable = value; if (!value) server.closeAllConnections(); },
        stop: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })
    };
}

function freePort() {
    return new Promise((resolve, reject) => {
        const probe = createServer();
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const { port } = probe.address();
            probe.close(() => resolve(port));
        });
    });
}

// ---------------------------------------------------------------- browser

/**
 * staticOrigin is the address of the plain file server. The browser is told to find that
 * made-up name on this computer, and to treat it like an https site (location, the offline
 * copy and the clipboard only work on https or on this computer).
 */
export function launchBrowser(staticOrigin) {
    return chromium.launch({
        executablePath: process.env.CHROME_PATH || undefined,
        // The full Chromium, not the cut-down "headless shell" that is the default for tests:
        // the shell ignores the switch below that makes the made-up address count as secure.
        channel: process.env.CHROME_PATH ? undefined : 'chromium',
        args: [
            `--host-resolver-rules=MAP ${PUBLIC_HOST} 127.0.0.1`,
            `--unsafely-treat-insecure-origin-as-secure=${staticOrigin}`,
            ...(process.env.E2E_NO_SANDBOX ? ['--no-sandbox'] : [])
        ]
    });
}

export const DESKTOP = { width: 1280, height: 900 };
export const PHONE = { width: 390, height: 844 };

/**
 * Opens the app in a fresh browser profile with the stand-in services.
 *
 * options:
 *   viewport        DESKTOP (default) or PHONE
 *   location        the position the "device" reports; null = the user refuses to share it
 *   fail            services that do not answer: 'overpass', 'nominatim', 'router', 'tiles'
 *   hospitals       other hospital records than the usual stand-ins
 *   clock           true = the test moves the time itself (page.clock)
 *   stored          values to place in the browser's storage before the page loads
 *   serviceWorkers  'allow' for the offline test; blocked otherwise so every test starts clean
 *   wait            false = do not wait for the hospital list
 */
export async function openApp(browser, base, options = {}) {
    const phone = options.viewport === PHONE;
    const context = await browser.newContext({
        viewport: options.viewport ?? DESKTOP,
        isMobile: phone,
        hasTouch: phone,
        geolocation: options.location === null ? undefined : (options.location ?? HOME),
        permissions: options.location === null ? ['clipboard-read', 'clipboard-write'] : ['geolocation', 'clipboard-read', 'clipboard-write'],
        serviceWorkers: options.serviceWorkers ?? 'block',
        colorScheme: 'light'
    });
    const services = await standIns(context, { fail: options.fail, hospitals: options.hospitals, ownHosts: ['127.0.0.1', 'localhost', PUBLIC_HOST] });
    if (options.stored) {
        await context.addInitScript(values => {
            if (sessionStorage.getItem('test.stored')) return;       // only before the first page load
            sessionStorage.setItem('test.stored', '1');
            for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
        }, options.stored);
    }
    const page = await context.newPage();
    const problems = watchForProblems(page);
    const requests = [];                                   // every address the page asked for
    page.on('request', request => requests.push(request.url()));
    if (options.clock) await page.clock.install({ time: new Date('2026-12-29T10:00:00+05:30') });
    await page.goto(base + (options.path ?? ''));
    if (options.wait !== false) await listReady(page);
    return { context, page, services, problems, requests, close: () => context.close() };
}

/** Collects script errors and console errors. A request that a stand-in refuses on purpose is not a problem. */
export function watchForProblems(page) {
    const problems = [];
    page.on('pageerror', error => problems.push(`script error: ${error.message}`));
    page.on('console', message => {
        if (message.type() !== 'error') return;
        const text = message.text();
        if (/net::ERR_FAILED|net::ERR_INTERNET_DISCONNECTED/.test(text)) return;
        problems.push(`console error: ${text}`);
    });
    return problems;
}

/** Waits until the hospital list is on the page and its road distances have arrived (or failed). */
export async function listReady(page) {
    await page.waitForFunction(() => {
        const state = window.HospitalFinder && window.HospitalFinder.state;
        return state && state.listStatus === 'ready' && ['ok', 'partial', 'failed', 'idle'].includes(state.roadStatus) &&
            (state.hospitals.length === 0 || state.roadStatus !== 'idle');
    }, null, { timeout: 20000 });
}

/** Repeats a check until it passes or the time runs out. Returns the value it produced. */
export async function eventually(produce, timeout = 6000) {
    const end = Date.now() + timeout;
    for (;;) {
        try {
            return await produce();
        } catch (error) {
            if (Date.now() > end) throw error;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }
}

export const textOf = (page, selector) => page.locator(selector).first().innerText();
export const allTexts = (page, selector) => page.locator(selector).allInnerTexts();
export const appState = (page, read) => page.evaluate(read);

/** What has the keyboard focus, in words a person can read in a failure message. */
export const focused = page => page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return 'nothing';
    const name = (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''} "${name}"`;
});

export const clipboard = page => page.evaluate(() => navigator.clipboard.readText());

// ---------------------------------------------------------------- results

const results = [];
let currentSuite = '';

export function suite(name) {
    currentSuite = name;
    console.log(`\n${name}`);
}

/** One check may take this long. A check that hangs is a failed check, not a test run that never ends. */
const CHECK_LIMIT_MS = 90000;

export async function check(title, run) {
    const started = Date.now();
    let timer;
    try {
        await Promise.race([
            run(),
            new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(`not finished after ${CHECK_LIMIT_MS / 1000} seconds`)), CHECK_LIMIT_MS); })
        ]);
        results.push({ suite: currentSuite, title, ok: true });
        console.log(`  ok    ${title} (${Date.now() - started} ms)`);
    } catch (error) {
        results.push({ suite: currentSuite, title, ok: false, error });
        const message = String(error && error.message ? error.message : error).split('\n').slice(0, 12).join('\n          ');
        console.log(`  FAIL  ${title}\n          ${message}`);
    } finally {
        clearTimeout(timer);
    }
}

export function report() {
    const failed = results.filter(result => !result.ok);
    console.log(`\n${results.length} checks, ${results.length - failed.length} passed, ${failed.length} failed.`);
    for (const result of failed) console.log(`  FAILED: ${result.suite}: ${result.title}`);
    return failed.length === 0;
}
