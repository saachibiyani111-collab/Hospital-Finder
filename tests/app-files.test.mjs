/*
 * Checks that the app's files fit together:   npm test
 *
 * The page works without the internet only if the list of files in sw.js is
 * complete and correct. One missing or misspelt name there and the offline
 * copy is never stored, with no error on screen. These tests compare that
 * list, the page, the stylesheets and the install manifest with the files
 * that really exist.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const exists = file => existsSync(path.join(root, file));

/** The FILES list of sw.js, read from its source. */
function offlineFiles() {
    const list = read('sw.js').match(/const FILES = \[([\s\S]*?)\];/);
    assert.ok(list, 'sw.js has a FILES list');
    return [...list[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
}

/** Local files a stylesheet loads with url(...), as paths from the project folder. */
function urlsIn(cssFile) {
    const folder = path.posix.dirname(cssFile);
    return [...read(cssFile).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]
        .map(match => match[1].split(/[?#]/)[0])
        .filter(url => !/^(data:|https?:|#)/.test(url) && url !== '')
        .map(url => path.posix.normalize(path.posix.join(folder, url)));
}

/** Local files the page itself loads. */
function filesInPage() {
    const html = read('index.html');
    return [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)]
        .map(match => match[1])
        .filter(url => !/^(https?:|#|tel:|mailto:)/.test(url));
}

test('every file in the offline list exists, and is listed once', () => {
    const files = offlineFiles();
    assert.equal(new Set(files).size, files.length, 'a file is listed twice');
    for (const file of files.filter(name => name !== './')) assert.ok(exists(file), `sw.js lists ${file}, which does not exist`);
    assert.ok(files.includes('./') && files.includes('index.html'), 'the page itself is kept, under both of its addresses');
});

test('everything the page loads is in the offline list', () => {
    const kept = new Set(offlineFiles());
    const needed = filesInPage();
    assert.ok(needed.includes('script.js') && needed.includes('style.css') && needed.includes('manifest.webmanifest'));
    for (const file of needed) {
        assert.ok(exists(file), `index.html loads ${file}, which does not exist`);
        assert.ok(kept.has(file), `index.html loads ${file}, but sw.js does not keep it for offline use`);
    }
});

test('every font and picture the stylesheets use is in the offline list', () => {
    const kept = new Set(offlineFiles());
    for (const css of ['style.css', 'vendor/leaflet/leaflet.css', 'vendor/fontawesome/css/all.min.css']) {
        for (const file of urlsIn(css)) {
            // Font Awesome names a .ttf copy of each font as a fallback for very old browsers; only the .woff2 files are shipped
            if (file.endsWith('.ttf')) continue;
            assert.ok(exists(file), `${css} uses ${file}, which does not exist`);
            assert.ok(kept.has(file), `${css} uses ${file}, but sw.js does not keep it for offline use`);
        }
    }
});

test('the offline copy never answers for the map services or the chat helper', () => {
    const source = read('sw.js');
    assert.match(source, /url\.origin !== self\.location\.origin/, 'requests to other servers are left alone');
    assert.match(source, /url\.pathname\.includes\('\/api\/'\)/, 'the chat helper is left alone');
    assert.match(source, /request\.method !== 'GET'/);
});

test('the install manifest is valid and its icons exist', () => {
    const manifest = JSON.parse(read('manifest.webmanifest'));
    assert.equal(manifest.short_name, 'Hospital Finder');
    assert.equal(manifest.start_url, './', 'a relative start address works in any folder of a website');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some(icon => icon.sizes === '192x192') && manifest.icons.some(icon => icon.sizes === '512x512'));
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
    for (const icon of manifest.icons) assert.ok(exists(icon.src), `the manifest names ${icon.src}, which does not exist`);
});

test('the shortcuts in the manifest open guides that exist', () => {
    const manifest = JSON.parse(read('manifest.webmanifest'));
    const app = {};
    vm.createContext(app);
    vm.runInContext(read('data.js'), app, { filename: 'data.js' });
    const ids = app.HFData.GUIDES.map(guide => guide.id);
    for (const shortcut of manifest.shortcuts) {
        const id = shortcut.url.match(/^\.\/#guide\/([a-z-]+)$/)?.[1];
        assert.ok(id, `${shortcut.url} is a guide address`);
        assert.ok(ids.includes(id), `the shortcut "${shortcut.name}" points to a guide that does not exist: ${id}`);
    }
});

test('the page asks for nothing from another website while it loads', () => {
    const html = read('index.html');
    const outside = [...html.matchAll(/<(?:script|link|img|iframe)\b[^>]*?\b(?:src|href)="(https?:[^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(outside, [], 'scripts, styles, fonts and icons are all part of the project');
});

test('no secret is part of the project', () => {
    assert.ok(read('.gitignore').split(/\r?\n/).includes('.env'), '.env is kept out of git');
    assert.match(read('.env.example'), /GEMINI_API_KEY=add_your_gemini_api_key_here/);
    for (const file of ['script.js', 'chatbot.js', 'logic.js', 'data.js', 'index.html', 'sw.js', 'server.mjs']) {
        assert.doesNotMatch(read(file), /AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}|GEMINI_API_KEY\s*[:=]\s*['"][^'"]{12,}/, `${file} holds something that looks like an API key`);
    }
});

test('the security policy allows every outside service the app uses, and no script is written inside the page', () => {
    const html = read('index.html');
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.ok(policy, 'index.html carries a Content-Security-Policy');
    const rule = name => (policy.split(';').map(part => part.trim().split(/\s+/)).find(parts => parts[0] === name) ?? []).slice(1);

    // the addresses in the settings block of script.js
    const script = read('script.js');
    const settings = script.slice(script.indexOf('const CONFIG = {'), script.indexOf('// Quick filters'));
    const origins = [...settings.matchAll(/'(https?:\/\/[^'/]+)/g)].map(match => match[1]);
    assert.ok(origins.length >= 7, `found ${origins.length} service addresses in the settings`);
    for (const origin of origins) {
        const where = origin.includes('tile.') ? 'img-src' : 'connect-src';
        assert.ok(rule(where).includes(origin), `${origin} is used by the app but missing from ${where} in the security policy`);
    }

    assert.deepEqual(rule('script-src'), ["'self'"], 'only the app\'s own script files may run');
    assert.deepEqual(rule('object-src'), ["'none'"]);
    assert.equal([...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/g)].length, 0, 'index.html has a script written inside the page; the policy would block it');
    for (const file of ['index.html', 'script.js']) {
        assert.doesNotMatch(read(file), /<[a-z][^>]*\son[a-z]+\s*=/i, `${file} has an inline event handler (onclick= and the like); the policy would block it`);
    }
});
