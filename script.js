/*
 * script.js  —  everything the user sees and touches
 *
 * The facts live in data.js, the calculations in logic.js and the chatbot's
 * thinking in chatbot.js. This file only connects them to the page:
 *
 *   1. Settings and state
 *   2. Small helpers
 *   3. Age group            (child / adult / senior)
 *   4. Location             (GPS, accuracy, manual correction, sharing)
 *   5. Map                  (pins, circles, route line)
 *   6. Hospitals            (fetch, road distance, filters, list)
 *   7. First aid            (grid of guides, guide page, timer, CPR beat)
 *   8. Emergency numbers and the emergency sheet
 *   9. Maths panel
 *  10. Chat
 *  11. Colours and dark mode
 *  12. Without the internet
 *  13. Start-up
 */
(function () {
    'use strict';

    const D = window.HFData;
    const Logic = window.HFLogic;
    const Chat = window.HFChat;
    const Leaflet = window.L;

    // Is the page opened from this computer (a file, or npm start), and not from a public web address?
    const ON_THIS_COMPUTER = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

    // ==================================================================
    // 1. SETTINGS AND STATE
    // ==================================================================
    const CONFIG = {
        RADII_KM: [2, 5, 10],
        DEFAULT_RADIUS_KM: 5,
        PAGE_SIZE: 6,
        GOOD_FIX_M: 30,                 // stop listening once the reading is this accurate
        REFINE_MS: 12000,               // keep listening for better readings this long
        LOCATE_TIMEOUT_MS: 20000,
        MANUAL_LOCATION_HOURS: 12,      // a location set by hand is remembered this long
        OVERPASS: [
            'https://overpass-api.de/api/interpreter',
            'https://overpass.kumi.systems/api/interpreter',
            'https://overpass.private.coffee/api/interpreter'
        ],
        NOMINATIM: 'https://nominatim.openstreetmap.org',
        ROUTERS: [
            'https://router.project-osrm.org',
            'https://routing.openstreetmap.de/routed-car'
        ],
        ROUTE_GROUP: 90,                // hospitals per routing request
        MAX_ROUTED: 450,                // at most five requests
        TILE_URL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        CHAT_BACKENDS: ['', 'http://127.0.0.1:3000'],
        TIMER_TICK_MS: 250,             // how often a running clock is checked against the time of day
        TIMER_SPEED: 1,                 // 60 makes a clock run a minute a second: handy to show a 20-minute clock in a demo
        CPR_BEATS_PER_MINUTE: 110,      // chest compressions: 100 to 120 a minute
        THEMES: [                       // the first one is the default
            { id: 'royal', label: 'Royal blue', colors: ['#0a2468', '#1a56db'] },
            { id: 'indigo', label: 'Indigo', colors: ['#1b1847', '#4f46e5'] },
            { id: 'blue', label: 'Classic blue', colors: ['#04284d', '#0a5aa6'] }
        ],
        QUICK_PROBLEMS: [
            ['mild-fever', 'Mild fever'], ['headache', 'Headache'], ['loose-motions', 'Loose motions'],
            ['minor-cut', 'Small cut'], ['minor-burn', 'Small burn'], ['chest-pain', 'Chest pain']
        ],
        SOS_GUIDES: ['unresponsive', 'choking', 'severe-bleeding', 'chest-pain', 'stroke', 'seizure', 'burns', 'poisoning']
    };

    // Quick filters above the hospital list. Each one is a set: { h : test(h) }.
    const FILTERS = [
        { id: 'emergency', label: 'Emergency department', icon: 'fa-truck-medical', test: h => h.emergency === 'yes' },
        { id: 'open24', label: 'Open 24 hours', icon: 'fa-clock', test: h => h.open24 },
        { id: 'government', label: 'Government', icon: 'fa-landmark', test: h => h.government },
        { id: 'phone', label: 'Has phone number', icon: 'fa-phone', test: h => Boolean(h.phone) }
    ];

    const state = {
        ageGroup: 'adult',
        typedAge: null,
        radiusKm: CONFIG.DEFAULT_RADIUS_KM,

        location: null,             // { lat, lng, accuracy, source: 'gps' | 'manual', label }
        locationStatus: 'idle',     // idle | locating | ready | denied | unavailable | insecure
        watchId: null,

        hospitals: [],              // within the radius, sorted by straight line
        ranked: [],                 // the same hospitals in display order
        rankMode: 'straight',       // 'road' or 'straight'
        fetched: 0,                 // |H|  records received from the map service
        inRadius: 0,                // |N|  records within the radius, before duplicates are removed
        listStatus: 'idle',         // idle | loading | ready | error
        roadStatus: 'idle',         // idle | loading | ok | partial | failed
        cachedAt: null,
        listSource: 'main',     // 'main' = Overpass, 'backup' = the Nominatim search, which returns at most 50 places
        requestId: 0,
        router: null,               // the routing service that answered last
        shown: CONFIG.PAGE_SIZE,
        hospitalQuery: '',
        speciality: '',
        sort: 'distance',           // distance | time | name
        filters: new Set(),         // ids from FILTERS that are switched on
        routeId: null,              // hospital whose route is drawn on the map

        guideTab: 'emergency',
        guideQuery: '',
        openGuideId: null,
        guideDone: new Set(),       // steps ticked off on the open guide
        timer: null,                // { running, elapsed, total, countUp, finished }
        cpr: { running: false, count: 0, sets: 0 },
        speaking: false,

        ai: { available: false, baseUrl: '' },
        chat: { lastGuideId: null, history: [], busy: false, greeted: false }
    };

    // ==================================================================
    // 2. SMALL HELPERS
    // ==================================================================
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    /** Makes text safe to place inside HTML (hospital names come from a public map). */
    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function readStore(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    }

    function writeStore(key, value) {
        try {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(value));
        } catch { /* storage may be blocked; the app works without it */ }
    }

    let toastTimer = null;
    function toast(message) {
        const box = $('#toast');
        box.textContent = message;
        box.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { box.hidden = true; }, 3800);
    }

    /** fetch() that gives up after a time limit and always returns parsed JSON. */
    async function fetchJson(url, timeoutMs, controller = new AbortController()) {
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.json();
        } finally {
            clearTimeout(timer);
        }
    }

    function formatCoords(location) {
        const ns = location.lat >= 0 ? 'N' : 'S';
        const ew = location.lng >= 0 ? 'E' : 'W';
        return `${Math.abs(location.lat).toFixed(4)}° ${ns}, ${Math.abs(location.lng).toFixed(4)}° ${ew}`;
    }

    function directionsUrl(hospital) {
        const destination = `${hospital.lat},${hospital.lng}`;
        const origin = state.location ? `&origin=${encodeURIComponent(`${state.location.lat},${state.location.lng}`)}` : '';
        return `https://www.google.com/maps/dir/?api=1${origin}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
    }

    /** A Google Maps link that opens a pin at this point. */
    function placeUrl(lat, lng) {
        return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
    }

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            const before = document.activeElement;
            const area = document.createElement('textarea');       // older browsers and plain-file pages
            area.value = text;
            area.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(area);
            area.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch { /* nothing more to try */ }
            area.remove();
            if (before && before.isConnected) before.focus({ preventScroll: true });     // selecting the text took the focus
            return copied;
        }
    }

    /** Opens the phone's share sheet if there is one, otherwise copies the text. */
    async function shareText(title, text) {
        if (navigator.share) {
            try { await navigator.share({ title, text }); return; } catch (error) { if (error.name === 'AbortError') return; }
        }
        toast(await copyText(text) ? 'Copied. Paste it into WhatsApp or a message.' : 'Could not copy. Select the text and copy it by hand.');
    }

    let audio = null;
    /** Short beeps for the timer and the CPR beat. Sound is optional, so errors are ignored. */
    function beep(times = 1, frequency = 880, seconds = 0.12) {
        try {
            audio = audio || new (window.AudioContext || window.webkitAudioContext)();
            if (audio.state === 'suspended') audio.resume();
            for (let i = 0; i < times; i += 1) {
                const tone = audio.createOscillator();
                const volume = audio.createGain();
                tone.frequency.value = frequency;
                volume.gain.value = 0.15;
                tone.connect(volume).connect(audio.destination);
                tone.start(audio.currentTime + i * 0.3);
                tone.stop(audio.currentTime + i * 0.3 + seconds);
            }
        } catch { /* no sound on this device */ }
    }

    function scrollToSection(id, instant = false) {
        const element = document.getElementById(id);
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;     // respect the system setting
        if (element) element.scrollIntoView({ behavior: calm || instant ? 'instant' : 'smooth', block: 'start' });
    }

    /**
     * Parts of the page are redrawn by replacing their HTML, and that also replaces the button the
     * keyboard was on. This remembers which control had the focus and puts it on the new copy, so a
     * keyboard or screen-reader user is not thrown back to the top of the page.
     */
    function keepFocus(container, redraw) {
        const before = document.activeElement;
        const mark = container && container.contains(before) ? focusMark(before) : '';
        redraw();
        if (mark && !before.isConnected) {
            const again = container.querySelector(mark);
            if (again) again.focus({ preventScroll: true });
        }
    }

    /** A selector that finds the same control again after its HTML was replaced. */
    function focusMark(element) {
        if (element.id) return `#${CSS.escape(element.id)}`;
        const row = element.closest('[data-id]');
        const scope = row ? `[data-id="${CSS.escape(row.dataset.id)}"] ` : '';
        const attribute = ['data-filter', 'data-route', 'data-share', 'data-step', 'data-sos-guide', 'data-sos-goto', 'data-guide', 'href']
            .find(name => element.hasAttribute(name));
        return attribute ? `${scope}${element.localName}[${attribute}="${CSS.escape(element.getAttribute(attribute))}"]` : '';
    }

    function ageNoun(ageGroup) {
        const noun = D.AGE_GROUPS[ageGroup].label.toLowerCase();
        return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
    }

    function tagHtml(urgency) {
        return `<span class="tag tag-${urgency.level}"><i class="fas ${urgency.icon}" aria-hidden="true"></i> ${esc(urgency.short)}</span>`;
    }

    // ==================================================================
    // 3. AGE GROUP
    // ==================================================================
    function renderAgeControls() {
        $$('[data-age-control]').forEach((box, index) => {
            box.innerHTML = Object.values(D.AGE_GROUPS).map(age => `
                <label class="age-option">
                    <input type="radio" name="ageGroup${index}" value="${age.id}" ${age.id === state.ageGroup ? 'checked' : ''}>
                    <span class="age-option-body">
                        <i class="fas ${age.icon}" aria-hidden="true"></i>
                        <span class="age-option-name">${esc(age.label)}</span>
                        <span class="age-option-range">${esc(age.range)}</span>
                    </span>
                </label>`).join('');
            box.addEventListener('change', event => {
                if (event.target.matches('input[type="radio"]')) {
                    state.typedAge = null;
                    $('#ageInput').value = '';
                    $('#ageResult').textContent = '';
                    setAgeGroup(event.target.value);
                }
            });
        });
    }

    /** Changes the age group everywhere: controls, first aid, numbers, chat, maths. */
    function setAgeGroup(ageGroup, options = {}) {
        if (!D.AGE_GROUPS[ageGroup]) return;
        const changed = ageGroup !== state.ageGroup;
        state.ageGroup = ageGroup;
        writeStore('hf.ageGroup', ageGroup);
        $$('[data-age-control] input').forEach(input => { input.checked = input.value === ageGroup; });
        renderGuideGrid();
        if (state.openGuideId) renderGuideDetail();
        renderContacts();
        renderMaths();
        if ($('#sosDialog').open) renderSos();
        if (changed && options.announce) toast(`Advice is now for ${ageNoun(ageGroup)} (${D.AGE_GROUPS[ageGroup].range}).`);
    }

    function setupAgeInput() {
        const input = $('#ageInput');
        const result = $('#ageResult');
        input.addEventListener('input', () => {
            if (input.value.trim() === '') { state.typedAge = null; result.textContent = ''; renderMaths(); return; }
            const age = Number(input.value);
            const group = Number.isInteger(age) ? Logic.ageGroupFromAge(age) : null;
            if (!group) {
                state.typedAge = null;
                result.textContent = 'Enter a whole number from 0 to 120.';
                return;
            }
            state.typedAge = age;
            result.textContent = `${age} ${age === 1 ? 'year' : 'years'} is in the group ${D.AGE_GROUPS[group].label} (${D.AGE_GROUPS[group].range}).`;
            setAgeGroup(group);
        });
    }

    // ==================================================================
    // 4. LOCATION
    // ==================================================================

    /** Start-up: reuse a location the user set by hand, otherwise ask the device. */
    function startLocation() {
        const saved = readStore('hf.manualLocation');
        const fresh = saved && Date.now() - saved.savedAt < CONFIG.MANUAL_LOCATION_HOURS * 3600 * 1000;
        if (fresh && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) {
            setLocation({ lat: saved.lat, lng: saved.lng, accuracy: null, source: 'manual', label: saved.label || '' });
        } else {
            locateByDevice();
        }
    }

    function stopWatching() {
        if (state.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(state.watchId);
        state.watchId = null;
        clearTimeout(stopWatching.refineTimer);
        clearTimeout(stopWatching.giveUpTimer);
    }

    /**
     * Asks the device where it is.
     *
     * One reading is often poor, so we keep listening for up to 12 seconds
     * and always keep the most accurate reading. The list appears after the
     * first reading and is refreshed only if a better reading moves the
     * position by more than 100 m.
     */
    function locateByDevice() {
        stopWatching();
        if (!('geolocation' in navigator)) return locationFailed('unavailable');
        if (window.isSecureContext === false) return locationFailed('insecure');

        state.locationStatus = 'locating';
        renderLocation();

        let applied = null;         // the reading currently used by the app
        const finish = () => {
            stopWatching();
            if (!applied) locationFailed('unavailable');
        };

        state.watchId = navigator.geolocation.watchPosition(position => {
            const fix = {
                lat: position.coords.latitude,
                lng: position.coords.longitude,
                accuracy: position.coords.accuracy
            };
            if (!applied) {
                applied = fix;
                stopWatching.refineTimer = setTimeout(finish, CONFIG.REFINE_MS);
                setLocation(Object.assign({ source: 'gps', label: '' }, fix));
                // a rough reading: put the "type your area" box in front of the user straight away
                if (Logic.accuracyQuality(fix.accuracy) === 'poor') openLocationSearch(true, false);
            } else if (fix.accuracy < applied.accuracy) {
                const movedM = Logic.haversineKm(applied.lat, applied.lng, fix.lat, fix.lng) * 1000;
                applied = fix;
                if (movedM > 100) {
                    setLocation(Object.assign({ source: 'gps', label: '' }, fix));
                } else {
                    Object.assign(state.location, fix);     // same place, better accuracy
                    renderLocation();
                    updateMapLocation(false);
                }
            }
            if (Logic.accuracyQuality(applied.accuracy) === 'good' && $('#locationInput').value === '') openLocationSearch(false);
            if (applied.accuracy <= CONFIG.GOOD_FIX_M) finish();
        }, error => {
            if (applied) return;                             // we already have a usable reading
            stopWatching();
            locationFailed(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable');
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: CONFIG.LOCATE_TIMEOUT_MS });

        stopWatching.giveUpTimer = setTimeout(() => { if (!applied) finish(); }, CONFIG.LOCATE_TIMEOUT_MS + 2000);
    }

    function locationFailed(reason) {
        state.locationStatus = reason;
        renderLocation();
        if (state.location) {
            toast('Your device did not give a new reading, so the current location is kept.');
            return;
        }
        openLocationSearch(true);
        state.listStatus = 'idle';
        renderHospitals();
    }

    /** Every change of position goes through here. */
    function setLocation(location) {
        state.location = location;
        state.locationStatus = 'ready';
        if (location.source === 'manual') {
            writeStore('hf.manualLocation', { lat: location.lat, lng: location.lng, label: location.label || '', savedAt: Date.now() });
        }
        renderLocation();
        updateMapLocation(true);
        if (!location.label) lookUpPlaceName(location);
        loadHospitals();
    }

    /** Turns coordinates into a readable place name such as "Bibwewadi, Pune". */
    async function lookUpPlaceName(location) {
        try {
            const data = await fetchJson(
                `${CONFIG.NOMINATIM}/reverse?format=jsonv2&zoom=16&addressdetails=1&lat=${location.lat}&lon=${location.lng}`, 8000);
            const a = data.address || {};
            const parts = [a.neighbourhood || a.suburb || a.village || a.town || a.road, a.city || a.state_district || a.county || a.state]
                .filter(Boolean).filter((part, i, all) => all.indexOf(part) === i);
            if (state.location === location && parts.length) {
                location.label = parts.join(', ');
                if (location.source === 'manual') {
                    writeStore('hf.manualLocation', { lat: location.lat, lng: location.lng, label: location.label, savedAt: Date.now() });
                }
                renderLocation();
            }
        } catch { /* the name is a nicety; coordinates are still shown */ }
    }

    function renderLocation() {
        const name = $('#locationName');
        const meta = $('#locationMeta');
        const dot = $('#locationDot');
        const warning = $('#locationWarning');
        const desk = $('#deskLocationText');
        const loc = state.location;
        warning.hidden = true;
        // the small dot in the heading area shows the same quality: good, fair, poor or off
        $('#deskLocation').dataset.quality = !loc ? 'off'
            : (loc.source === 'manual' ? 'good' : Logic.accuracyQuality(loc.accuracy));

        if (state.locationStatus === 'locating' && !loc) {
            dot.className = 'location-dot is-locating';
            name.textContent = 'Finding your location';
            meta.textContent = 'Allow location access when the browser asks.';
            desk.textContent = 'Finding your location';
            return;
        }

        if (!loc) {
            const reasons = {
                denied: ['Location access is blocked', 'Type your area below, or allow location for this page in the browser\'s site settings and press "Use my current location".'],
                insecure: ['The browser will not share location here', 'Location only works on https or on localhost. Open the app at http://127.0.0.1:3000, or type your area below.'],
                unavailable: ['Your device could not find its location', 'Type your area below to continue.'],
                idle: ['Location not set', 'Press "Use my current location" or type your area.']
            };
            const [title, detail] = reasons[state.locationStatus] || reasons.idle;
            dot.className = 'location-dot is-off';
            name.textContent = title;
            meta.textContent = detail;
            desk.textContent = `${title}. Set it in the hospital section.`;
            return;
        }

        const place = loc.label || 'Your location';
        name.textContent = place;

        if (loc.source === 'manual') {
            dot.className = 'location-dot is-manual';
            meta.textContent = `Set by you. ${formatCoords(loc)}`;
            desk.textContent = `${place} (set by you)`;
            return;
        }

        const quality = Logic.accuracyQuality(loc.accuracy);
        const within = Logic.formatAccuracy(loc.accuracy);
        dot.className = `location-dot is-${quality}`;
        meta.textContent = `From your device, accurate to about ${within}. ${formatCoords(loc)}`;
        desk.textContent = `${place}, accurate to about ${within}`;

        if (quality === 'poor') {
            warning.hidden = false;
            warning.innerHTML = `<i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
                <span><strong>This location is only a rough estimate (within about ${esc(within)}).</strong>
                Laptops and desktops have no GPS, so the browser guesses from Wi-Fi or the internet connection.
                Distances may be wrong until you correct it: drag the blue pin on the map, or use Change location.
                A phone gives a much better reading.</span>`;
        } else if (quality === 'fair') {
            warning.hidden = false;
            warning.innerHTML = `<i class="fas fa-circle-info" aria-hidden="true"></i>
                <span>This reading may be off by up to ${esc(within)}. If the pin is not where you are, drag it to the right spot.</span>`;
        }
    }

    /** The message sent when the user shares where they are. */
    function locationMessage() {
        const loc = state.location;
        const where = loc.label ? `near ${loc.label}` : 'at this spot';
        const accuracy = loc.source === 'gps' && Number.isFinite(loc.accuracy)
            ? ` (accurate to about ${Logic.formatAccuracy(loc.accuracy)})` : '';
        return `I need help. I am ${where}${accuracy}: ${placeUrl(loc.lat, loc.lng)}`;
    }

    function openLocationSearch(open, focus = true) {
        const form = $('#locationSearch');
        const hadFocus = form.contains(document.activeElement);
        form.hidden = !open;
        $('#changeLocationButton').setAttribute('aria-expanded', String(open));
        if (open && focus && state.location) $('#locationInput').focus({ preventScroll: true });
        if (!open && hadFocus) $('#changeLocationButton').focus({ preventScroll: true });     // the box that held the focus is gone
    }

    /** Lets the user type an area name and pick the right place from a short list. */
    function setupLocationControls() {
        $('#useGpsButton').addEventListener('click', () => {
            writeStore('hf.manualLocation', null);
            openLocationSearch(false);
            toast('Asking your device for its location.');
            locateByDevice();
        });
        $('#changeLocationButton').addEventListener('click', () => openLocationSearch($('#locationSearch').hidden));
        $('#shareLocationButton').addEventListener('click', () => {
            if (!state.location) { toast('Set your location first.'); return; }
            shareText('My location', locationMessage());
        });

        $('#locationSearch').addEventListener('submit', async event => {
            event.preventDefault();
            const query = $('#locationInput').value.trim();
            const results = $('#locationResults');
            if (query.length < 3) { results.innerHTML = '<li class="location-empty">Type at least 3 letters.</li>'; return; }
            results.innerHTML = '<li class="location-empty">Searching</li>';

            const params = new URLSearchParams({ format: 'jsonv2', q: query, limit: '5', addressdetails: '1' });
            if (state.location) {                     // prefer places near the current position
                const { lat, lng } = state.location;
                params.set('viewbox', [lng - 0.5, lat + 0.5, lng + 0.5, lat - 0.5].join(','));
            }
            try {
                // The public server now and then refuses a single request. One more try, a second later, usually works.
                const places = await fetchJson(`${CONFIG.NOMINATIM}/search?${params}`, 10000).catch(async () => {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                    return fetchJson(`${CONFIG.NOMINATIM}/search?${params}`, 10000);
                });
                if (!Array.isArray(places) || places.length === 0) {
                    results.innerHTML = '<li class="location-empty">No place found. Try a nearby landmark or the PIN code.</li>';
                    return;
                }
                results.innerHTML = places.map((place, i) => `
                    <li><button type="button" data-place="${i}">
                        <i class="fas fa-location-dot" aria-hidden="true"></i>
                        <span>${esc(place.display_name)}</span>
                    </button></li>`).join('');
                $$('button[data-place]', results).forEach(button => {
                    button.addEventListener('click', () => {
                        const place = places[Number(button.dataset.place)];
                        const short = String(place.display_name).split(',').slice(0, 2).map(part => part.trim()).join(', ');
                        stopWatching();
                        setLocation({ lat: Number(place.lat), lng: Number(place.lon), accuracy: null, source: 'manual', label: short });
                        openLocationSearch(false);          // first, while the pressed button still holds the keyboard
                        results.innerHTML = '';
                        $('#locationInput').value = '';
                        toast(`Location set to ${short}.`);
                    });
                });
            } catch {
                results.innerHTML = '<li class="location-empty">Place search did not respond. Check the internet connection, or drag the pin on the map.</li>';
            }
        });
    }

    // ==================================================================
    // 5. MAP
    // ==================================================================
    const map = { view: null, you: null, accuracy: null, radius: null, hospitals: null, route: null, markers: new Map() };

    function setupMap() {
        if (!Leaflet) { $('.map-column').hidden = true; return; }
        map.view = Leaflet.map('map', { scrollWheelZoom: false }).setView([20.6, 79.0], 4);     // India
        Leaflet.tileLayer(CONFIG.TILE_URL, { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map.view);
        map.hospitals = Leaflet.layerGroup().addTo(map.view);
        // the wheel scrolls the page until the user clicks the map
        map.view.on('click', () => map.view.scrollWheelZoom.enable());
        map.view.on('mouseout', () => map.view.scrollWheelZoom.disable());
    }

    /** Draws the "you" pin, the accuracy circle and the search-radius circle. */
    function updateMapLocation(refit) {
        if (!map.view || !state.location) return;
        const loc = state.location;
        const point = [loc.lat, loc.lng];

        if (!map.you) {
            map.you = Leaflet.marker(point, {
                draggable: true,
                keyboard: false,            // it can only be dragged with a pointer; keyboard users have "Change location"
                zIndexOffset: 1000,
                title: 'You are here. Drag to correct.',
                icon: Leaflet.divIcon({ className: 'pin-you', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 13] })
            }).addTo(map.view);
            map.you.on('dragend', () => {
                const moved = map.you.getLatLng();
                stopWatching();
                setLocation({ lat: moved.lat, lng: moved.lng, accuracy: null, source: 'manual', label: '' });
                toast('Location moved to the pin. Distances are being updated.');
            });
        } else {
            map.you.setLatLng(point);
        }

        if (map.accuracy) { map.accuracy.remove(); map.accuracy = null; }
        if (Number.isFinite(loc.accuracy) && loc.accuracy > 15) {
            map.accuracy = Leaflet.circle(point, { radius: loc.accuracy, className: 'circle-accuracy', interactive: false }).addTo(map.view);
        }

        if (map.radius) map.radius.remove();
        map.radius = Leaflet.circle(point, { radius: state.radiusKm * 1000, className: 'circle-radius', interactive: false }).addTo(map.view);
        if (refit) map.view.fitBounds(map.radius.getBounds(), { padding: [10, 10] });
    }

    function updateMapHospitals(list) {
        if (!map.view) return;
        map.hospitals.clearLayers();
        map.markers.clear();
        list.slice(0, 60).forEach((hospital, index) => {
            const marker = Leaflet.marker([hospital.lat, hospital.lng], {
                title: hospital.name,
                keyboard: false,            // up to 60 pins would be 60 stops for the Tab key; the list beside the map has the same hospitals
                icon: Leaflet.divIcon({
                    className: `pin-hospital${hospital.id === state.routeId ? ' is-target' : ''}`,
                    html: `<span>${index + 1}</span>`, iconSize: [28, 28], iconAnchor: [14, 14]
                })
            });
            marker.bindPopup(`
                <strong>${esc(hospital.name)}</strong><br>
                ${esc(distanceSentence(hospital))}<br>
                <a href="${esc(directionsUrl(hospital))}" target="_blank" rel="noopener noreferrer">Directions</a>`);
            marker.on('click', () => showRoute(hospital.id, { scroll: false }));
            marker.addTo(map.hospitals);
            map.markers.set(hospital.id, marker);
        });
    }

    function clearRoute() {
        if (map.route) { map.route.remove(); map.route = null; }
        state.routeId = null;
        $('#routeBar').hidden = true;
        $$('.pin-hospital.is-target').forEach(pin => pin.classList.remove('is-target'));
    }

    /**
     * Draws the road route from the user to one hospital.
     * The routing service returns the shortest path as a list of points.
     * If it does not answer, a dashed straight line is drawn instead and the
     * bar on the map says so.
     */
    async function showRoute(hospitalId, options = {}) {
        const hospital = state.hospitals.find(h => h.id === hospitalId);
        const origin = state.location;
        if (!hospital || !origin) return;
        highlightRow(hospitalId);
        if (!map.view) { window.open(directionsUrl(hospital), '_blank', 'noopener'); return; }

        clearRoute();
        state.routeId = hospitalId;
        const marker = map.markers.get(hospitalId);
        if (marker && marker.getElement()) marker.getElement().classList.add('is-target');

        const bar = $('#routeBar');
        bar.hidden = false;
        bar.innerHTML = `<div class="route-bar-text"><strong>${esc(hospital.name)}</strong><span>Finding the route</span></div>`;

        const point = p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;
        const routers = state.router ? [state.router].concat(CONFIG.ROUTERS.filter(r => r !== state.router)) : CONFIG.ROUTERS;
        let path = null;
        let found = null;
        for (const router of routers) {
            try {
                const data = await fetchJson(
                    `${router}/route/v1/driving/${point(origin)};${point(hospital)}?overview=full&geometries=geojson`, 10000);
                const coordinates = data.routes?.[0]?.geometry?.coordinates;
                if (data.code !== 'Ok' || !Array.isArray(coordinates) || coordinates.length < 2) throw new Error('no route');
                path = coordinates.map(([lng, lat]) => [lat, lng]);
                found = data.routes[0];
                break;
            } catch (error) {
                console.warn(`Route from ${router} failed.`, error);
            }
        }
        if (state.routeId !== hospitalId) return;          // the user picked another hospital meanwhile

        const ends = [[origin.lat, origin.lng], [hospital.lat, hospital.lng]];
        const group = Leaflet.layerGroup();
        if (path) {
            Leaflet.polyline(path, { className: 'route-line-casing', interactive: false }).addTo(group);
            Leaflet.polyline(path, { className: 'route-line', interactive: false }).addTo(group);
        } else {
            Leaflet.polyline(ends, { className: 'route-line-straight', interactive: false }).addTo(group);
        }
        group.addTo(map.view);
        map.route = group;
        map.view.fitBounds(Leaflet.latLngBounds(path || ends), { padding: [44, 44] });

        let detail = 'The road route could not be loaded. The dashed line is a straight line.';
        if (path) {
            const km = Number.isFinite(hospital.roadKm) ? hospital.roadKm : found.distance / 1000;
            const seconds = Number.isFinite(hospital.driveSeconds) ? hospital.driveSeconds : found.duration;
            detail = `${Logic.formatKm(km)} by road, about ${Logic.formatDuration(seconds)} drive`;
        }
        bar.innerHTML = `
            <div class="route-bar-text"><strong>${esc(hospital.name)}</strong><span>${esc(detail)}</span></div>
            <a class="btn btn-primary" href="${esc(directionsUrl(hospital))}" target="_blank" rel="noopener noreferrer">Directions</a>
            <button type="button" class="icon-button" id="routeClear" aria-label="Remove the route from the map"><i class="fas fa-xmark" aria-hidden="true"></i></button>`;
        $('#routeClear').addEventListener('click', () => {
            clearRoute();
            updateMapLocation(true);
            // the button that was pressed is gone: go back to this hospital's Route button, or to the map
            const again = $(`.hospital-row[data-id="${CSS.escape(hospitalId)}"] [data-route]`);
            (again || $('#map')).focus({ preventScroll: true });
        });
        if (options.scroll !== false && window.matchMedia('(max-width: 960px)').matches) scrollToSection('map');
    }

    function highlightRow(hospitalId) {
        $$('.hospital-row.is-active').forEach(row => row.classList.remove('is-active'));
        const row = $(`.hospital-row[data-id="${CSS.escape(hospitalId)}"]`);
        if (row) row.classList.add('is-active');
    }

    // ==================================================================
    // 6. HOSPITALS
    // ==================================================================

    /** Source 1: Overpass API. Returns every hospital within the radius. */
    async function fetchFromOverpass(location, radiusKm) {
        const metres = Math.round(radiusKm * 1000);
        const around = `(around:${metres},${location.lat},${location.lng})`;
        const query = `[out:json][timeout:25];(nwr["amenity"="hospital"]${around};nwr["healthcare"="hospital"]${around};);out center tags;`;
        const controllers = CONFIG.OVERPASS.map(() => new AbortController());
        try {
            // ask all mirrors at once and use whichever answers first
            return await Promise.any(CONFIG.OVERPASS.map(async (endpoint, i) => {
                const data = await fetchJson(`${endpoint}?data=${encodeURIComponent(query)}`, 20000, controllers[i]);
                if (!Array.isArray(data.elements) || data.remark) throw new Error('Overpass gave an incomplete answer');
                return data.elements;
            }));
        } finally {
            controllers.forEach(controller => controller.abort());
        }
    }

    /** Source 2 (backup): Nominatim search inside a box around the user. */
    async function fetchFromNominatim(location, radiusKm) {
        const dLat = radiusKm / 111.32;
        const dLng = radiusKm / (111.32 * Math.max(Math.cos(location.lat * Math.PI / 180), 0.01));
        const params = new URLSearchParams({
            format: 'jsonv2', q: 'hospital', bounded: '1', limit: '50', addressdetails: '1', extratags: '1',
            viewbox: [location.lng - dLng, location.lat + dLat, location.lng + dLng, location.lat - dLat].join(',')
        });
        const data = await fetchJson(`${CONFIG.NOMINATIM}/search?${params}`, 12000);
        if (!Array.isArray(data)) throw new Error('Nominatim gave an invalid answer');
        return data;
    }

    /** Finds hospitals for the current location and radius, then measures road distances. */
    async function loadHospitals() {
        const location = state.location;
        if (!location) return;
        const requestId = ++state.requestId;       // lets us ignore answers to older requests
        const radiusKm = state.radiusKm;

        state.listStatus = 'loading';
        state.roadStatus = 'idle';
        state.cachedAt = null;
        state.shown = CONFIG.PAGE_SIZE;
        clearRoute();
        renderHospitals();

        let elements = null;
        let source = 'main';
        try {
            elements = await fetchFromOverpass(location, radiusKm);
        } catch (error) {
            console.warn('Overpass did not answer, trying Nominatim.', error);
            source = 'backup';
            try { elements = await fetchFromNominatim(location, radiusKm); } catch (second) { console.warn('Nominatim did not answer either.', second); }
        }
        if (requestId !== state.requestId) return;

        if (elements) {
            const built = Logic.buildHospitalList(elements, location, radiusKm);
            state.hospitals = built.hospitals;
            state.fetched = built.fetched;
            state.inRadius = built.inRadius;
            state.listSource = source;
            writeStore('hf.hospitalCache', {
                lat: location.lat, lng: location.lng, radiusKm, savedAt: Date.now(), source,
                fetched: built.fetched, inRadius: built.inRadius, hospitals: built.hospitals
            });
        } else {
            // no service answered: fall back to the list saved in this browser, if it is for the same place
            const cache = readStore('hf.hospitalCache');
            const usable = cache && cache.radiusKm === radiusKm && Array.isArray(cache.hospitals) &&
                Logic.haversineKm(cache.lat, cache.lng, location.lat, location.lng) < 0.3;
            if (!usable) {
                state.hospitals = [];
                state.ranked = [];
                state.listStatus = 'error';
                renderHospitals();
                return;
            }
            state.hospitals = cache.hospitals.map(h => Object.assign({}, h, {
                straightKm: Logic.haversineKm(location.lat, location.lng, h.lat, h.lng), roadKm: null, driveSeconds: null
            })).sort((a, b) => a.straightKm - b.straightKm);
            state.fetched = cache.fetched;
            state.inRadius = cache.inRadius;
            state.cachedAt = cache.savedAt;
            state.listSource = cache.source === 'backup' ? 'backup' : 'main';
        }

        applyRanking();
        state.listStatus = 'ready';
        renderSpecialityFilter();
        renderHospitals();
        await loadRoadDistances(requestId);
    }

    function applyRanking() {
        const ranking = Logic.rankHospitals(state.hospitals);
        state.ranked = ranking.sorted;
        state.rankMode = ranking.mode;
        return ranking;
    }

    /**
     * Asks a routing service for the road distance and driving time from the
     * user to a group of hospitals (one request, one-to-many).
     * Tries each service in turn. Returns null if none gives distances.
     */
    async function fetchRoadTable(origin, hospitals) {
        const point = p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;
        const coords = [origin].concat(hospitals).map(point).join(';');
        const destinations = hospitals.map((_, i) => i + 1).join(';');
        const routers = state.router
            ? [state.router].concat(CONFIG.ROUTERS.filter(r => r !== state.router))      // the one that worked last time first
            : CONFIG.ROUTERS;
        for (const router of routers) {
            try {
                const data = await fetchJson(
                    `${router}/table/v1/driving/${coords}?sources=0&destinations=${destinations}&annotations=duration,distance`, 12000);
                if (data.code !== 'Ok') throw new Error(`router answered ${data.code}`);
                if (!Array.isArray(data.distances?.[0])) throw new Error('router sent no distances');
                state.router = router;
                return { distances: data.distances[0], durations: Array.isArray(data.durations?.[0]) ? data.durations[0] : [] };
            } catch (error) {
                console.warn(`Road distances from ${router} failed.`, error);
            }
        }
        return null;
    }

    /** Backup: one route request per hospital, for the nearest few only. */
    async function fetchRoadRoutes(origin, hospitals, requestId) {
        const point = p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;
        const distances = [];
        const durations = [];
        let failures = 0;
        for (let i = 0; i < hospitals.length && failures < 2; i += 1) {
            try {
                const data = await fetchJson(
                    `${CONFIG.ROUTERS[0]}/route/v1/driving/${point(origin)};${point(hospitals[i])}?overview=false`, 8000);
                if (data.code !== 'Ok' || !data.routes?.[0]) throw new Error('no route');
                distances[i] = data.routes[0].distance;
                durations[i] = data.routes[0].duration;
            } catch {
                failures += 1;
            }
            if (requestId !== state.requestId) break;
        }
        return { distances, durations };
    }

    /**
     * Road distance and driving time from the user to every hospital.
     *
     * Hospitals are sent to the routing service in groups of 90, nearest
     * first, so the top of the list is ready first. If the service gives no
     * answer at all, single routes are requested for the nearest 8. If that
     * fails too, the app keeps the straight-line distances and says so.
     */
    async function loadRoadDistances(requestId) {
        const origin = state.location;
        const targets = state.hospitals.slice(0, CONFIG.MAX_ROUTED);
        if (targets.length === 0) return;

        state.roadStatus = 'loading';
        renderDistanceNote();

        let applied = 0;
        for (let start = 0; start < targets.length; start += CONFIG.ROUTE_GROUP) {
            const group = targets.slice(start, start + CONFIG.ROUTE_GROUP);
            const table = await fetchRoadTable(origin, group);
            if (requestId !== state.requestId) return;
            if (!table) break;
            applied += Logic.applyRoadDistances(group, table.distances, table.durations);
            if (start + CONFIG.ROUTE_GROUP < targets.length) {
                applyRanking();                                  // show what we have so far
                renderHospitals();
                await new Promise(resolve => setTimeout(resolve, 300));   // be gentle with the free service
                if (requestId !== state.requestId) return;
            }
        }

        if (applied === 0) {
            const nearest = targets.slice(0, 8);
            const routes = await fetchRoadRoutes(origin, nearest, requestId);
            if (requestId !== state.requestId) return;
            applied = Logic.applyRoadDistances(nearest, routes.distances, routes.durations);
        }

        const ranking = applyRanking();
        state.roadStatus = applied === 0 ? 'failed' : (ranking.complete ? 'ok' : 'partial');
        renderHospitals();
        holdGuideInView = false;            // the list has its final height now
        if (state.openGuideId) renderGuideWhere();
        if ($('#sosDialog').open) renderSos();
    }

    /**
     * Hospitals left after the name search, the speciality filter and the
     * quick filters, in the chosen order.
     *   S = N ∩ { name matches } ∩ { speciality matches } ∩ F₁ ∩ F₂ ...
     */
    function visibleHospitals() {
        const query = state.hospitalQuery.trim().toLowerCase();
        const active = FILTERS.filter(filter => state.filters.has(filter.id));
        const list = state.ranked.filter(hospital =>
            (!query || `${hospital.name} ${hospital.address}`.toLowerCase().includes(query)) &&
            (!state.speciality || hospital.specialities.some(s => s.key === state.speciality)) &&
            active.every(filter => filter.test(hospital)));

        if (state.sort === 'name') return list.slice().sort((a, b) => a.name.localeCompare(b.name));
        if (state.sort === 'time') {
            const time = h => (Number.isFinite(h.driveSeconds) ? h.driveSeconds : Infinity);
            const km = h => Logic.travelKm(h, state.rankMode);
            return list.slice().sort((a, b) => (time(a) === time(b) ? km(a) - km(b) : time(a) - time(b)));
        }
        return list;          // already nearest first
    }

    function hospitalMessage(hospital) {
        return `${hospital.name}${hospital.address ? `, ${hospital.address}` : ''}. ` +
            `${distanceSentence(hospital)} from me. Map: ${placeUrl(hospital.lat, hospital.lng)}`;
    }

    function distanceSentence(hospital) {
        if (Number.isFinite(hospital.roadKm)) {
            const drive = Number.isFinite(hospital.driveSeconds) ? `, about ${Logic.formatDuration(hospital.driveSeconds)} drive` : '';
            return `${Logic.formatKm(hospital.roadKm)} by road${drive}`;
        }
        return `${Logic.formatKm(hospital.straightKm)} in a straight line`;
    }

    function milestoneHtml(hospital, small) {
        const byRoad = Number.isFinite(hospital.roadKm);
        const parts = Logic.splitKm(byRoad ? hospital.roadKm : hospital.straightKm);
        return `<div class="milestone ${byRoad ? 'milestone-road' : 'milestone-straight'}${small ? ' milestone-small' : ''}"
                    title="${byRoad ? 'Distance by road' : 'Straight-line distance'}">
                    <span class="milestone-cap" aria-hidden="true"></span>
                    <span class="milestone-value">${esc(parts.value)}</span>
                    <span class="milestone-unit">${esc(parts.unit)}</span>
                </div>`;
    }

    function hospitalRowHtml(hospital, index) {
        const byRoad = Number.isFinite(hospital.roadKm);
        const facts = [];
        hospital.specialities.forEach(s => facts.push(
            `<li title="${s.source === 'tag' ? 'Listed on the map' : 'Suggested by the hospital name'}">${esc(s.label)}</li>`));
        if (hospital.emergency === 'yes') facts.push('<li class="fact-strong">Emergency department</li>');
        if (hospital.open24) facts.push('<li>Open 24 hours</li>');
        if (hospital.government) facts.push('<li>Government</li>');
        if (hospital.beds) facts.push(`<li>${hospital.beds} beds</li>`);

        const drive = byRoad && Number.isFinite(hospital.driveSeconds)
            ? `<span>about ${esc(Logic.formatDuration(hospital.driveSeconds))} drive without traffic</span>` : '';
        const distanceLine = byRoad
            ? `<strong>${esc(Logic.formatKm(hospital.roadKm))} by road</strong>${drive}
               <span class="distance-straight">${esc(Logic.formatKm(hospital.straightKm))} in a straight line</span>`
            : `<strong>${esc(Logic.formatKm(hospital.straightKm))} in a straight line</strong>
               <span>${state.roadStatus === 'loading' ? 'measuring the road distance' : 'road distance not available'}</span>`;

        return `
            <li class="hospital-row" data-id="${esc(hospital.id)}">
                ${milestoneHtml(hospital)}
                <div class="hospital-body">
                    <h3 tabindex="-1"><span class="hospital-rank">${index + 1}</span> ${esc(hospital.name)}</h3>
                    <p class="hospital-address">${hospital.address ? esc(hospital.address) : 'Address not on the map. Use Directions to reach it.'}</p>
                    <p class="hospital-distance">${distanceLine}</p>
                    ${facts.length ? `<ul class="hospital-facts">${facts.join('')}</ul>` : ''}
                </div>
                <div class="hospital-actions">
                    <a class="btn btn-primary" href="${esc(directionsUrl(hospital))}" target="_blank" rel="noopener noreferrer"
                        aria-label="Directions to ${esc(hospital.name)}">
                        <i class="fas fa-diamond-turn-right" aria-hidden="true"></i> Directions</a>
                    <div class="action-row">
                        <button type="button" data-route="${esc(hospital.id)}" aria-label="Route to ${esc(hospital.name)} on the map"><i class="fas fa-route" aria-hidden="true"></i>Route</button>
                        ${hospital.phone
                            ? `<a href="tel:${esc(hospital.phone.dial)}" title="${esc(hospital.phone.display)}" aria-label="Call ${esc(hospital.name)}"><i class="fas fa-phone" aria-hidden="true"></i>Call</a>`
                            : '<span class="is-off" title="No phone number on the map" aria-label="No phone number on the map"><i class="fas fa-phone-slash" aria-hidden="true"></i>Call</span>'}
                        <button type="button" data-share="${esc(hospital.id)}" aria-label="Share ${esc(hospital.name)}"><i class="fas fa-share-nodes" aria-hidden="true"></i>Share</button>
                    </div>
                </div>
            </li>`;
    }

    function renderDistanceNote() {
        const note = $('#distanceNote');
        if (state.listStatus !== 'ready' || state.hospitals.length === 0) { note.innerHTML = ''; return; }
        const saved = state.cachedAt
            ? `The map service did not respond, so this is the list saved in this browser at ${esc(new Date(state.cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}. ` : '';
        // The backup search returns at most 50 places, so a nearer hospital can be missing from it. Never show it silently.
        const backup = state.listSource === 'backup'
            ? `<strong>Some hospitals may be missing.</strong> The main map service did not answer, so this ${state.cachedAt ? 'was' : 'is'} a shorter backup list. <button type="button" class="btn btn-link" id="retryList">Try again</button> `
            : '';
        const withRoad = state.hospitals.filter(h => Number.isFinite(h.roadKm)).length;
        const messages = {
            idle: 'Sorted by straight-line distance.',
            loading: withRoad > 0
                ? `Measuring road distances: ${withRoad} of ${state.hospitals.length} done.`
                : 'Sorted by straight-line distance for now. Measuring road distances.',
            ok: 'Nearest by road first. The yellow marker is the driving distance. The straight-line distance is shown under it for comparison. It is never longer than the road.',
            partial: `Road distance is known for ${withRoad} of ${state.hospitals.length} hospitals. A grey marker shows a straight-line distance, and the road will be longer than that.`,
            failed: 'Road distances could not be loaded, so these are straight-line distances. The road will be longer than that. <button type="button" class="btn btn-link" id="retryRoads">Try again</button>'
        };
        note.innerHTML = saved + backup + messages[state.roadStatus];
        const retry = $('#retryRoads');
        if (retry) retry.addEventListener('click', () => loadRoadDistances(state.requestId));
        const retryList = $('#retryList');
        if (retryList) retryList.addEventListener('click', () => { $('#refreshButton').focus(); loadHospitals(); });
    }

    /** Four quick facts about the result, above the list. */
    function renderHospitalStats() {
        const box = $('#hospitalStats');
        if (state.listStatus !== 'ready' || state.hospitals.length === 0) { box.innerHTML = ''; return; }
        const total = state.hospitals.length;
        const nearest = state.ranked[0];
        const byRoad = Number.isFinite(nearest.roadKm);
        const timed = state.hospitals.filter(h => Number.isFinite(h.driveSeconds));
        const fastest = timed.length ? timed.reduce((best, h) => (h.driveSeconds < best.driveSeconds ? h : best)) : null;
        const emergency = state.hospitals.filter(h => h.emergency === 'yes').length;
        const cells = [
            ['fa-hospital', '', `Within ${state.radiusKm} km`, String(total), total === 1 ? 'hospital on the map' : 'hospitals on the map'],
            ['fa-road', 'tone-green', byRoad ? 'Nearest by road' : 'Nearest, straight line', Logic.formatKm(Logic.travelKm(nearest, state.rankMode)), nearest.name],
            ['fa-stopwatch', 'tone-amber', 'Fastest drive', fastest ? Logic.formatDuration(fastest.driveSeconds) : 'Not known', fastest ? fastest.name : 'Driving times are not loaded'],
            ['fa-truck-medical', 'tone-red', 'Emergency department', String(emergency), emergency ? 'listed on the map' : 'none listed on the map']
        ];
        box.innerHTML = cells.map(([icon, tone, label, value, note]) => `
            <li class="stat">
                <span class="tone ${tone}"><i class="fas ${icon}" aria-hidden="true"></i></span>
                <span class="stat-label">${esc(label)}</span>
                <strong class="stat-value">${esc(value)}</strong>
                <span class="stat-note" title="${esc(note)}">${esc(note)}</span>
            </li>`).join('');
    }

    function renderFilterChips() {
        const box = $('#filterChips');
        if (state.listStatus !== 'ready' || state.hospitals.length === 0) { box.innerHTML = ''; return; }
        box.innerHTML = FILTERS.map(filter => {
            const count = state.hospitals.filter(filter.test).length;
            const on = state.filters.has(filter.id);
            return `<button type="button" data-filter="${filter.id}" aria-pressed="${on}" ${count === 0 && !on ? 'disabled' : ''}>
                <i class="fas ${filter.icon}" aria-hidden="true"></i> ${esc(filter.label)} <span class="chip-count">${count}</span></button>`;
        }).join('');
    }

    function renderSpecialityFilter() {
        const select = $('#specialityFilter');
        const counts = new Map();
        state.hospitals.forEach(h => h.specialities.forEach(s => counts.set(s.key, (counts.get(s.key) || 0) + 1)));
        const options = [...counts].sort((a, b) => b[1] - a[1])
            .map(([key, count]) => `<option value="${esc(key)}">${esc(D.SPECIALITIES[key].label)} (${count})</option>`);
        if (!counts.has(state.speciality)) state.speciality = '';
        select.innerHTML = '<option value="">Any speciality</option>' + options.join('');
        select.value = state.speciality;
    }

    function renderHospitals() {
        keepFocus($('#hospitals'), drawHospitals);
        if (holdGuideInView && state.openGuideId) scrollToSection(guideAnchor(), true);
    }

    function drawHospitals() {
        const list = $('#hospitalList');
        const more = $('#hospitalMore');
        const summary = $('#hospitalSummary');
        more.innerHTML = '';
        renderHospitalStats();
        renderFilterChips();

        if (state.listStatus === 'loading') {
            summary.textContent = `Looking for hospitals within ${state.radiusKm} km.`;
            list.innerHTML = Array.from({ length: 3 }, () => '<li class="hospital-row is-loading" aria-hidden="true"><div class="milestone"></div><div class="hospital-body"><span></span><span></span><span></span></div></li>').join('');
            renderDistanceNote();
            return;
        }

        if (state.listStatus === 'error') {
            summary.textContent = 'The hospital list could not be loaded.';
            list.innerHTML = `<li class="list-message">
                <h3>The map service did not respond</h3>
                <p>Check the internet connection and try again. In an emergency call 108.</p>
                <button type="button" class="btn btn-primary" id="retryHospitals">Try again</button></li>`;
            $('#retryHospitals').addEventListener('click', loadHospitals);
            updateMapHospitals([]);
            renderDistanceNote();
            renderMaths();
            return;
        }

        if (state.listStatus === 'idle') {
            summary.textContent = 'Waiting for your location.';
            list.innerHTML = '<li class="list-message"><h3>Set your location to see hospitals</h3><p>Use the location box above.</p></li>';
            renderDistanceNote();
            renderMaths();
            return;
        }

        const visible = visibleHospitals();
        const total = state.hospitals.length;
        summary.textContent = total === 0
            ? `No hospitals are mapped within ${state.radiusKm} km of this spot.`
            : `${total} ${total === 1 ? 'hospital' : 'hospitals'} within ${state.radiusKm} km` +
              (visible.length !== total ? `, ${visible.length} ${visible.length === 1 ? 'matches' : 'match'} your search.` : '.');

        if (total === 0) {
            const wider = CONFIG.RADII_KM.find(r => r > state.radiusKm);
            list.innerHTML = `<li class="list-message">
                <h3>No hospital is mapped this close</h3>
                <p>The map may be missing some hospitals, or the location may be wrong. Check the pin on the map. In an emergency call 108.</p>
                ${wider ? `<button type="button" class="btn btn-primary" id="widenRadius">Search within ${wider} km</button>` : ''}</li>`;
            const widen = $('#widenRadius');
            if (widen) widen.addEventListener('click', () => setRadius(wider));
        } else if (visible.length === 0) {
            list.innerHTML = `<li class="list-message">
                <h3>No hospital matches that search</h3>
                <button type="button" class="btn btn-quiet" id="clearFilters">Clear the search</button></li>`;
            $('#clearFilters').addEventListener('click', () => {
                state.hospitalQuery = '';
                state.speciality = '';
                state.filters.clear();
                $('#hospitalSearch').value = '';
                $('#specialityFilter').value = '';
                renderHospitals();
            });
        } else {
            const page = visible.slice(0, state.shown);
            list.innerHTML = page.map(hospitalRowHtml).join('');
            const left = visible.length - page.length;
            if (left > 0) {
                more.innerHTML = `<button type="button" class="btn btn-quiet" id="showMore">Show ${Math.min(CONFIG.PAGE_SIZE, left)} more</button>
                    <span>Showing ${page.length} of ${visible.length}</span>`;
                $('#showMore').addEventListener('click', () => {
                    const firstNew = state.shown;
                    state.shown += CONFIG.PAGE_SIZE;
                    renderHospitals();
                    // continue from the first hospital that was added, not from the top of the page
                    const heading = $$('#hospitalList .hospital-row h3')[firstNew];
                    if (heading) heading.focus();
                });
            }
        }

        updateMapHospitals(visible);
        renderDistanceNote();
        renderMaths();
    }

    function setRadius(radiusKm) {
        state.radiusKm = radiusKm;
        writeStore('hf.radiusKm', radiusKm);
        $$('#radiusControl input').forEach(input => { input.checked = Number(input.value) === radiusKm; });
        updateMapLocation(true);
        loadHospitals();
    }

    function setupHospitalControls() {
        $('#radiusControl').innerHTML = CONFIG.RADII_KM.map(km => `
            <label><input type="radio" name="radius" value="${km}" ${km === state.radiusKm ? 'checked' : ''}><span>${km} km</span></label>`).join('');
        $('#radiusControl').addEventListener('change', event => setRadius(Number(event.target.value)));

        $('#hospitalSearch').addEventListener('input', event => {
            state.hospitalQuery = event.target.value;
            state.shown = CONFIG.PAGE_SIZE;
            renderHospitals();
        });
        $('#specialityFilter').addEventListener('change', event => {
            state.speciality = event.target.value;
            state.shown = CONFIG.PAGE_SIZE;
            renderHospitals();
        });
        $('#refreshButton').addEventListener('click', () => {
            if (state.location && state.location.source === 'manual') loadHospitals();
            else locateByDevice();
        });
        $('#sortSelect').addEventListener('change', event => {
            state.sort = event.target.value;
            state.shown = CONFIG.PAGE_SIZE;
            renderHospitals();
        });
        $('#filterChips').addEventListener('click', event => {
            const chip = event.target.closest('[data-filter]');
            if (!chip || chip.disabled) return;
            if (state.filters.has(chip.dataset.filter)) state.filters.delete(chip.dataset.filter);
            else state.filters.add(chip.dataset.filter);
            state.shown = CONFIG.PAGE_SIZE;
            renderHospitals();
        });
        $('#hospitalList').addEventListener('click', event => {
            const route = event.target.closest('[data-route]');
            if (route) { showRoute(route.dataset.route); return; }
            const share = event.target.closest('[data-share]');
            const hospital = share && state.hospitals.find(h => h.id === share.dataset.share);
            if (hospital) shareText(hospital.name, hospitalMessage(hospital));
        });
    }

    // ==================================================================
    // 7. FIRST AID
    // ==================================================================
    function renderGuideGrid() {
        const grid = $('#guideGrid');
        const query = state.guideQuery.trim();
        const guides = query
            ? Logic.searchGuides(query)
            : D.GUIDES.filter(guide => guide.category === state.guideTab);

        $$('.tabs [role="tab"]').forEach(tab => {
            const count = D.GUIDES.filter(guide => guide.category === tab.dataset.tab).length;
            tab.textContent = `${tab.dataset.tab === 'emergency' ? 'Emergencies' : 'Everyday problems'} (${count})`;
            tab.setAttribute('aria-selected', String(!query && tab.dataset.tab === state.guideTab));
            tab.tabIndex = tab.dataset.tab === state.guideTab ? 0 : -1;       // Tab reaches one of them, the arrow keys the other
        });
        $('#triageKeyNote').textContent = `Shown for ${ageNoun(state.ageGroup)}, ${D.AGE_GROUPS[state.ageGroup].range}.`;

        if (guides.length === 0) {
            grid.innerHTML = `<p class="guide-empty">No guide matches "${esc(query)}". Try one word such as fever, cut or burn, or ask the first-aid chat.</p>`;
            return;
        }
        grid.innerHTML = guides.map(guide => {
            const urgency = Logic.urgencyFor(guide, state.ageGroup);
            return `<button type="button" class="guide-tile level-${urgency.level}" data-guide="${esc(guide.id)}">
                    <span class="guide-icon"><i class="fas ${esc(guide.icon)}" aria-hidden="true"></i></span>
                    <span class="guide-name">${esc(guide.title)}</span>
                    <span class="guide-aka">${esc(guide.aka)}</span>
                    ${tagHtml(urgency)}
                </button>`;
        }).join('');
    }

    function listHtml(items, ordered) {
        if (!items || items.length === 0) return '';
        const tag = ordered ? 'ol' : 'ul';
        return `<${tag}>${items.map(item => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
    }

    function recommendedHospitalsHtml(guide, urgency) {
        if (!state.location) {
            return '<p class="guide-note">Set your location in the hospital section to see where to go.</p>';
        }
        if (state.listStatus === 'loading') return '<p class="guide-note">Looking for hospitals near you.</p>';
        if (state.hospitals.length === 0) {
            return `<p class="guide-note">No hospital is mapped within ${state.radiusKm} km. Widen the search in the hospital section, or call 108.</p>`;
        }
        const result = Logic.recommendHospitals(state.hospitals, guide, state.ageGroup, state.rankMode);
        const rows = result.list.slice(0, 3).map(item => `
            <li class="pick">
                ${milestoneHtml(item.hospital, true)}
                <div class="pick-body">
                    <strong>${esc(item.hospital.name)}</strong>
                    <span>${esc(item.reason)}. ${esc(distanceSentence(item.hospital))}.</span>
                </div>
                <a class="btn btn-primary" href="${esc(directionsUrl(item.hospital))}" target="_blank" rel="noopener noreferrer"
                    aria-label="Directions to ${esc(item.hospital.name)}">Directions</a>
            </li>`).join('');
        const rule = urgency.level === 3
            ? 'In an emergency the nearest suitable hospital comes first.'
            : 'Hospitals that treat this kind of problem come first, then general hospitals, each nearest first.';
        const skipped = result.rejected > 0 && !result.fallback
            ? ` ${result.rejected} nearby ${result.rejected === 1 ? 'hospital was' : 'hospitals were'} left out as unsuitable.` : '';
        const fallback = result.fallback ? ' No clearly suitable hospital is mapped nearby, so the nearest ones are shown.' : '';
        return `<ol class="pick-list">${rows}</ol><p class="guide-note">${rule}${skipped}${fallback}</p>`;
    }

    // ----- tools on the guide page: read aloud, checklist, timer, CPR beat -----

    /** What "Listen" reads out, as short pieces: the level, the steps, then the advice for the age group. */
    function guideSpeech(guide) {
        const urgency = Logic.urgencyFor(guide, state.ageGroup);
        return [`${guide.title}. ${urgency.label}.`, 'Do this now.']
            .concat(guide.steps.map((step, i) => `Step ${i + 1}. ${step}`))
            .concat([`For ${ageNoun(state.ageGroup)}.`], guide.ageNotes[state.ageGroup]);
    }

    let speechRun = 0;          // changes whenever reading is stopped, so late events are ignored

    function stopSpeaking() {
        speechRun += 1;
        const voice = window.speechSynthesis;
        if (voice && (voice.speaking || voice.pending)) voice.cancel();
        state.speaking = false;
    }

    function toggleListen() {
        const guide = Logic.guideById(state.openGuideId);
        if (!guide || !('speechSynthesis' in window)) return;
        const wasSpeaking = state.speaking;
        stopSpeaking();
        if (!wasSpeaking) {
            const run = speechRun;
            const pieces = guideSpeech(guide);
            const finish = () => {
                if (run !== speechRun) return;      // this reading was already stopped
                stopSpeaking();                     // after an error, also drops the pieces still waiting
                updateListenButton();
            };
            state.speaking = true;
            // one short piece at a time: some browsers cut off a single long speech
            pieces.forEach((piece, index) => {
                const speech = new SpeechSynthesisUtterance(piece);
                speech.lang = 'en-IN';
                speech.rate = 0.95;
                if (index === pieces.length - 1) speech.onend = finish;
                speech.onerror = finish;
                window.speechSynthesis.speak(speech);
            });
        }
        updateListenButton();
    }

    function updateListenButton() {
        const button = $('#guideListen');
        if (!button) return;
        button.setAttribute('aria-pressed', String(state.speaking));
        button.innerHTML = state.speaking
            ? '<i class="fas fa-stop" aria-hidden="true"></i> Stop reading'
            : '<i class="fas fa-volume-high" aria-hidden="true"></i> Listen';
    }

    function updateStepsProgress(guide) {
        const done = state.guideDone.size;
        $('#stepsProgress').textContent = done === 0
            ? 'Tap a number when the step is done'
            : (done === guide.steps.length ? 'All steps done' : `${done} of ${guide.steps.length} steps done`);
    }

    function stepHtml(step, index) {
        const done = state.guideDone.has(index);
        return `<li class="step${done ? ' is-done' : ''}">
                <button type="button" class="step-check" data-step="${index}" aria-pressed="${done}"
                    aria-label="Step ${index + 1}${done ? ', done' : ''}. Tap when done.">${done ? '<i class="fas fa-check" aria-hidden="true"></i>' : index + 1}</button>
                <span class="step-text">${esc(step)}</span>
            </li>`;
    }

    // ----- timer -----
    // The clock is worked out from the time of day, not by counting ticks. A phone that locks its
    // screen, or a tab left in the background, gives the page very few ticks or none at all, and a
    // clock that counted them would run slow: the 5-minute seizure warning would come late.
    let timerHandle = null;

    function resetTimer(guide) {
        clearInterval(timerHandle);
        state.timer = guide && guide.timer
            ? { running: false, elapsed: 0, banked: 0, startedAt: 0, total: guide.timer.minutes * 60, countUp: Boolean(guide.timer.countUp), finished: false }
            : null;
        keepScreenOn();
    }

    /** Whole seconds on the clock at this moment: what was banked before the last pause, plus the time since the start. */
    function timerSeconds(timer) {
        const sinceStart = timer.running ? (Date.now() - timer.startedAt) / 1000 * CONFIG.TIMER_SPEED : 0;
        const seconds = Math.floor(timer.banked + sinceStart);
        return timer.countUp ? seconds : Math.min(seconds, timer.total);
    }

    function clockText(seconds) {
        const whole = Math.max(0, Math.round(seconds));
        return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
    }

    function timerNote(guide) {
        const timer = state.timer;
        if (timer.finished) return guide.timer.done || 'Time is up.';
        if (timer.countUp) return `Start the clock when it begins. Call 108 if it passes ${guide.timer.minutes} minutes.`;
        return timer.running ? 'Keep going until the clock reaches zero.' : 'The clock counts down and beeps at the end.';
    }

    function timerHtml(guide) {
        if (!guide.timer || !state.timer) return '';
        const timer = state.timer;
        const shown = timer.countUp ? timer.elapsed : timer.total - timer.elapsed;
        const label = timer.running ? 'Pause' : (timer.elapsed > 0 && !timer.finished ? 'Continue' : `Start the ${guide.timer.minutes}-minute clock`);
        return `<section class="tool-box${timer.finished ? ' is-done' : ''}" id="timerBox" aria-label="Timer">
                <div class="tool-clock" id="timerClock" role="timer">${clockText(shown)}</div>
                <p class="tool-title">${esc(guide.timer.label)}</p>
                <p class="tool-note" id="timerNote">${esc(timerNote(guide))}</p>
                <div>
                    <div class="tool-track"><div class="tool-fill" id="timerFill" style="width: ${Math.min(100, timer.elapsed / timer.total * 100)}%"></div></div>
                    <div class="tool-buttons">
                        <button type="button" class="btn btn-primary" id="timerToggle">${esc(label)}</button>
                        <button type="button" class="btn btn-quiet" id="timerReset">Reset</button>
                    </div>
                </div>
            </section>`;
    }

    /** Redraws the tools. Done only when a clock or the beat is started, paused, finished or reset. */
    function renderGuideTools() {
        const guide = Logic.guideById(state.openGuideId);
        const box = $('#guideTools');
        if (!guide || !box) return;
        keepFocus(box, () => { box.innerHTML = cprHtml(guide) + timerHtml(guide); });
        box.hidden = box.innerHTML === '';
    }

    /**
     * Runs a few times a second while a clock is going. Only the numbers are
     * changed, so the Pause button stays where it is under the finger or the keyboard.
     */
    function tickTimer() {
        const timer = state.timer;
        const guide = Logic.guideById(state.openGuideId);
        if (!timer || !timer.running || !guide) return;
        const seconds = timerSeconds(timer);
        if (seconds === timer.elapsed) return;
        timer.elapsed = seconds;

        if (seconds >= timer.total && !timer.finished) {
            timer.finished = true;
            beep(3);
            toast(guide.timer.done || `${guide.timer.label}: time is up.`);
            if (!timer.countUp) {                       // a count-down stops at zero; a count-up clock keeps going
                timer.running = false;
                timer.banked = timer.total;
                clearInterval(timerHandle);
                keepScreenOn();
            }
            renderGuideTools();                         // the box changes colour and the button its words
            return;
        }
        const clock = $('#timerClock');
        if (!clock) return;
        clock.textContent = clockText(timer.countUp ? seconds : timer.total - seconds);
        $('#timerFill').style.width = `${Math.min(100, seconds / timer.total * 100)}%`;
    }

    function toggleTimer() {
        const guide = Logic.guideById(state.openGuideId);
        if (!guide || !state.timer) return;
        if (state.timer.running) {
            state.timer.banked = timerSeconds(state.timer);
            state.timer.elapsed = state.timer.banked;
            state.timer.running = false;
            clearInterval(timerHandle);
        } else {
            if (state.timer.finished) resetTimer(guide);
            state.timer.running = true;
            state.timer.startedAt = Date.now();
            beep(1, 660);
            timerHandle = setInterval(tickTimer, CONFIG.TIMER_TICK_MS);
        }
        keepScreenOn();
        renderGuideTools();
    }

    // ----- keep the screen on -----
    let screenLock = null;
    let screenLockAsked = false;

    /**
     * Asks the phone not to dim or lock its screen while a clock or the
     * compression beat is running, and lets it go again afterwards.
     */
    async function keepScreenOn() {
        const wanted = () => Boolean((state.timer && state.timer.running) || state.cpr.running);
        if (!('wakeLock' in navigator)) return;             // older browsers: nothing to ask
        try {
            if (wanted() && !screenLock && !screenLockAsked && document.visibilityState === 'visible') {
                screenLockAsked = true;
                const lock = await navigator.wakeLock.request('screen');
                screenLockAsked = false;
                lock.addEventListener('release', () => { if (screenLock === lock) screenLock = null; });
                screenLock = lock;
            }
            if (!wanted() && screenLock) {                  // also covers a clock that was stopped while we were asking
                const lock = screenLock;
                screenLock = null;
                await lock.release();
            }
        } catch {
            screenLockAsked = false;                        // the phone said no (battery saver, for example); the clock still works
        }
    }

    // Back on the page after the screen was locked or another app was open:
    // show the right time at once, and ask for the screen again (the phone lets go of it when the page is hidden).
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        tickTimer();
        keepScreenOn();
    });

    // ----- CPR beat -----
    let cprHandle = null;

    function cprHtml(guide) {
        if (!guide.cpr) return '';
        const cpr = state.cpr;
        const note = cpr.running
            ? `Set ${cpr.sets + 1}. Push down hard on every beat. After 30 pushes give 2 breaths if you are trained, then carry on.`
            : `${CONFIG.CPR_BEATS_PER_MINUTE} pushes a minute. Start the beat and push down on the chest each time it sounds.`;
        return `<section class="tool-box" id="cprBox" aria-label="Chest-compression rhythm">
                <div class="cpr-beat" id="cprBeat">${cpr.running && cpr.count ? cpr.count : '<i class="fas fa-heart-pulse" aria-hidden="true"></i>'}</div>
                <p class="tool-title">Chest-compression rhythm</p>
                <p class="tool-note" id="cprNote">${esc(note)}</p>
                <div class="tool-buttons">
                    <button type="button" class="btn btn-danger" id="cprToggle">${cpr.running ? 'Stop the beat' : 'Start the beat'}</button>
                </div>
            </section>`;
    }

    function stopCpr() {
        clearInterval(cprHandle);
        state.cpr = { running: false, count: 0, sets: 0 };
        keepScreenOn();
    }

    function toggleCpr() {
        if (state.cpr.running) {
            stopCpr();
            renderGuideTools();
            return;
        }
        state.cpr = { running: true, count: 0, sets: 0 };
        keepScreenOn();
        renderGuideTools();
        cprHandle = setInterval(() => {
            const cpr = state.cpr;
            if (cpr.count === 30) { cpr.count = 0; cpr.sets += 1; }
            cpr.count += 1;
            beep(1, cpr.count === 30 ? 1200 : 700, 0.06);
            const beat = $('#cprBeat');
            if (!beat) return;
            beat.textContent = cpr.count;
            beat.classList.add('is-push');
            setTimeout(() => beat.classList.remove('is-push'), 160);
            if (cpr.count === 1) $('#cprNote').textContent =
                `Set ${cpr.sets + 1}. Push down hard on every beat. After 30 pushes give 2 breaths if you are trained, then carry on.`;
        }, Math.round(60000 / CONFIG.CPR_BEATS_PER_MINUTE));
    }

    /** The "where to go" box. Redrawn on its own when road distances arrive. */
    function renderGuideWhere() {
        const guide = Logic.guideById(state.openGuideId);
        const box = $('#guideWhere');
        if (!guide || !box) return;
        const urgency = Logic.urgencyFor(guide, state.ageGroup);
        const clinicUrl = state.location
            ? `https://www.google.com/maps/search/${encodeURIComponent('doctor clinic')}/@${state.location.lat},${state.location.lng},15z` : '';
        keepFocus(box, () => { box.innerHTML = `
            <h4>${urgency.level === 1 ? 'If it does not improve, where to go' : 'Where to go'}</h4>
            ${recommendedHospitalsHtml(guide, urgency)}
            ${urgency.level < 3 && clinicUrl ? `<p class="guide-note"><a href="${esc(clinicUrl)}" target="_blank" rel="noopener noreferrer">Find a doctor or clinic near you on Google Maps</a></p>` : ''}`; });
    }

    function renderGuideDetail() {
        const guide = Logic.guideById(state.openGuideId);
        const detail = $('#guideDetail');
        if (!guide) { closeGuide(); return; }
        const urgency = Logic.urgencyFor(guide, state.ageGroup);
        const age = D.AGE_GROUPS[state.ageGroup];
        const canSpeak = 'speechSynthesis' in window;

        const callStrip = urgency.level === 3 ? `
            <div class="call-strip">
                <a class="btn btn-danger" href="tel:108"><i class="fas fa-truck-medical" aria-hidden="true"></i> Call 108 ambulance</a>
                <a class="btn btn-danger-quiet" href="tel:112">Call 112</a>
                <span>${urgency.escalated ? `For ${ageNoun(state.ageGroup)} this needs a hospital now.` : 'Call first, then follow the steps while help is on the way.'}</span>
            </div>` : '';

        const whenParts = [];
        if (guide.emergencyIf) whenParts.push(`<h4 class="when-red"><i class="fas fa-truck-medical" aria-hidden="true"></i> Call 108 or go to a hospital now if</h4>${listHtml(guide.emergencyIf)}`);
        if (guide.doctorIf) whenParts.push(`<h4 class="when-amber"><i class="fas fa-user-doctor" aria-hidden="true"></i> See a doctor if</h4>${listHtml(guide.doctorIf)}`);
        const whenHtml = whenParts.length ? `<section class="guide-box">${whenParts.join('')}</section>` : '';

        detail.innerHTML = `
            <div class="guide-bar">
                <button type="button" class="btn btn-quiet guide-back" id="guideBack"><i class="fas fa-arrow-left" aria-hidden="true"></i> All first-aid guides</button>
                <div class="guide-toolbar">
                    ${canSpeak ? '<button type="button" class="btn btn-quiet" id="guideListen" aria-pressed="false"></button>' : ''}
                    <button type="button" class="btn btn-quiet" id="guidePrint"><i class="fas fa-print" aria-hidden="true"></i> Print</button>
                    <button type="button" class="btn btn-quiet" id="guideShare"><i class="fas fa-share-nodes" aria-hidden="true"></i> Share</button>
                </div>
            </div>

            <header class="guide-head level-${urgency.level}">
                <span class="guide-icon"><i class="fas ${esc(guide.icon)}" aria-hidden="true"></i></span>
                <div class="guide-head-text">
                    <h3 id="guideHeading">${esc(guide.title)}</h3>
                    <p>${esc(guide.aka)}</p>
                </div>
                <div class="guide-verdict">
                    <span class="tag tag-large tag-${urgency.level}"><i class="fas ${urgency.icon}" aria-hidden="true"></i> ${esc(urgency.label)}</span>
                    <span class="guide-reason">For ${ageNoun(state.ageGroup)}: ${esc(urgency.reason)}</span>
                </div>
            </header>
            ${callStrip}

            <div class="guide-stack" id="guideTools" hidden></div>

            <div class="guide-columns">
                <section class="guide-box guide-steps">
                    <div class="steps-head">
                        <h4>Do this now</h4>
                        <span class="steps-progress" id="stepsProgress"></span>
                    </div>
                    <ol id="guideSteps">${guide.steps.map(stepHtml).join('')}</ol>
                </section>
                <div class="guide-stack">
                    <section class="guide-box guide-age">
                        <h4><i class="fas ${age.icon}" aria-hidden="true"></i> For ${ageNoun(state.ageGroup)} (${esc(age.range)})</h4>
                        ${listHtml(guide.ageNotes[state.ageGroup])}
                    </section>
                    <section class="guide-box">
                        <h4>How to recognise it</h4>
                        ${listHtml(guide.signs)}
                    </section>
                </div>
            </div>

            <div class="guide-columns">
                <section class="guide-box guide-avoid">
                    <h4><i class="fas fa-ban" aria-hidden="true"></i> Do not</h4>
                    ${listHtml(guide.avoid)}
                </section>
                ${whenHtml}
            </div>

            <section class="guide-box guide-where" id="guideWhere"></section>

            <p class="guide-disclaimer">General first-aid guidance, not a diagnosis. If you are worried, see a doctor or call 108.</p>`;

        renderGuideTools();
        renderGuideWhere();
        updateStepsProgress(guide);
        updateListenButton();
    }

    /** One set of listeners for the whole guide page, so redrawing parts of it is safe. */
    function setupGuidePage() {
        $('#guideDetail').addEventListener('click', event => {
            const guide = Logic.guideById(state.openGuideId);
            if (!guide) return;
            const target = event.target.closest('button');
            if (!target) return;

            if (target.id === 'guideBack') closeGuide();
            else if (target.id === 'guideListen') toggleListen();
            else if (target.id === 'guidePrint') window.print();
            else if (target.id === 'guideShare') {
                const urgency = Logic.urgencyFor(guide, state.ageGroup);
                const link = guideLink(guide);
                shareText(guide.title, `${guide.title} (${urgency.label})\n` + guide.steps.map((step, i) => `${i + 1}. ${step}`).join('\n') +
                    (link ? `\nFull guide: ${link}` : ''));
            } else if (target.id === 'timerToggle') toggleTimer();
            else if (target.id === 'timerReset') { resetTimer(guide); renderGuideTools(); }
            else if (target.id === 'cprToggle') toggleCpr();
            else if (target.dataset.step !== undefined) {
                const index = Number(target.dataset.step);
                if (state.guideDone.has(index)) state.guideDone.delete(index);
                else state.guideDone.add(index);
                keepFocus($('#guideSteps'), () => { target.closest('.step').outerHTML = stepHtml(guide.steps[index], index); });
                updateStepsProgress(guide);
            }
        });
    }

    function openGuide(guideId, options = {}) {
        const guide = Logic.guideById(guideId);
        if (!guide) return;
        if (guideId !== state.openGuideId) {             // a different guide: start its tools afresh
            stopSpeaking();
            stopCpr();
            resetTimer(guide);
            state.guideDone = new Set();
        }
        state.openGuideId = guideId;
        document.body.classList.add('guide-open');
        $('#guideBrowser').hidden = true;
        $('#guideDetail').hidden = false;
        renderGuideDetail();
        renderMaths();
        // give the guide its own address, unless we are here because the address already changed
        if (options.history !== false && guideIdFromAddress() !== guideId) {
            setAddress('push', guideId, GUIDE_ADDRESS + encodeURIComponent(guideId));
        }
        if (options.scroll !== false) {
            scrollToSection(guideAnchor(), options.instant);
            $('#guideDetail').focus({ preventScroll: true });
        }
    }

    /** Where the page scrolls to for a guide: on a phone straight to the guide, on a wide screen so the age control stays in view. */
    function guideAnchor() {
        return window.matchMedia('(max-width: 720px)').matches ? 'guideDetail' : 'first-aid';
    }

    function closeGuide(options = {}) {
        const hadFocus = $('#guideDetail').contains(document.activeElement);
        const guideId = state.openGuideId;
        holdGuideInView = false;
        // this page of the history no longer shows a guide; a guide address goes back to the section's address
        if (guideId && options.history !== false) setAddress('replace', null, guideIdFromAddress() ? '#first-aid' : undefined);
        stopSpeaking();
        stopCpr();
        resetTimer(null);
        state.guideDone = new Set();
        state.openGuideId = null;
        document.body.classList.remove('guide-open');
        $('#guideDetail').hidden = true;
        $('#guideDetail').innerHTML = '';
        $('#guideBrowser').hidden = false;
        renderMaths();
        if (hadFocus) {
            // the guide that held the keyboard is gone: go back to its tile, or to the tabs if the tile is not on show
            const tile = guideId ? $(`#guideGrid [data-guide="${CSS.escape(guideId)}"]`) : null;
            (tile || $('.tabs [tabindex="0"]') || $('#tabEmergency')).focus();
        }
    }

    // ----- the address bar and the Back button -----
    // An open guide has its own address (…#guide/choking). The Back button of the phone or the
    // browser then closes the guide instead of leaving the app, and a guide can be bookmarked or
    // sent to someone as a link. Every page of the history remembers which guide was open on it.
    const GUIDE_ADDRESS = '#guide/';
    let holdGuideInView = false;        // after a link straight to a guide: keep it on screen while the hospital list above it loads

    function guideIdFromAddress() {
        if (!location.hash.startsWith(GUIDE_ADDRESS)) return null;
        let id = '';
        try { id = decodeURIComponent(location.hash.slice(GUIDE_ADDRESS.length)); } catch { /* not a valid address */ }
        return Logic.guideById(id) ? id : null;
    }

    function setAddress(how, guideId, url) {
        try {
            if (how === 'push') history.pushState({ hfGuide: guideId }, '', url);
            else history.replaceState({ hfGuide: guideId }, '', url);
        } catch { /* a page inside a frame may not be allowed to; the guide still opens */ }
    }

    /** Runs when the address changes by Back, Forward, a link in the page or typing. Shows the guide that belongs there. */
    function syncGuideWithAddress() {
        const seenBefore = Boolean(history.state && Object.hasOwn(history.state, 'hfGuide'));
        // A guide address always wins. Otherwise a page seen before shows what it showed then,
        // and a new page (a link such as "Hospitals" was pressed) keeps what is open now.
        const wanted = guideIdFromAddress() || (seenBefore ? history.state.hfGuide : state.openGuideId);
        if (!seenBefore) setAddress('replace', wanted || null);
        if (wanted && wanted !== state.openGuideId) openGuide(wanted, { history: false });
        else if (!wanted && state.openGuideId) closeGuide({ history: false });
    }

    /** Start-up: a link straight to a guide opens it. */
    function setupAddress() {
        const linked = guideIdFromAddress();
        setAddress('replace', linked);
        if (linked) {
            openGuide(linked, { history: false, instant: true });
            holdGuideInView = true;
            // the hold ends as soon as the user moves the page themselves
            ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(type =>
                window.addEventListener(type, () => { holdGuideInView = false; }, { once: true, passive: true, capture: true }));
        }
        window.addEventListener('popstate', syncGuideWithAddress);
        window.addEventListener('hashchange', syncGuideWithAddress);
    }

    /** The web address of a guide, when the app is on the public web. On this computer there is no address worth sending. */
    function guideLink(guide) {
        return ON_THIS_COMPUTER ? '' : `${location.origin}${location.pathname}${GUIDE_ADDRESS}${encodeURIComponent(guide.id)}`;
    }

    function setupGuides() {
        $$('.tabs [role="tab"]').forEach(tab => {
            tab.addEventListener('click', () => {
                state.guideTab = tab.dataset.tab;
                state.guideQuery = '';
                $('#guideSearch').value = '';
                renderGuideGrid();
            });
        });
        // Arrow keys move between the tabs, as in any tab list.
        $('.tabs').addEventListener('keydown', event => {
            const tabs = $$('.tabs [role="tab"]');
            const index = tabs.indexOf(document.activeElement);
            const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
            if (index === -1 || target === undefined) return;
            event.preventDefault();
            const tab = tabs[(target + tabs.length) % tabs.length];
            tab.click();
            tab.focus();
        });
        $('#guideSearch').addEventListener('input', event => {
            state.guideQuery = event.target.value;
            renderGuideGrid();
        });
        $('#guideGrid').addEventListener('click', event => {
            const tile = event.target.closest('[data-guide]');
            if (tile) openGuide(tile.dataset.guide);
        });
    }

    /** The "What is the problem?" box at the top of the page. */
    function setupProblemBox() {
        const input = $('#problemInput');
        const box = $('#problemSuggestions');

        const showSuggestions = () => {
            const query = input.value.trim();
            const guides = query ? Logic.searchGuides(query).slice(0, 6) : [];
            box.hidden = guides.length === 0;
            box.innerHTML = guides.map(guide => {
                const urgency = Logic.urgencyFor(guide, state.ageGroup);
                return `<li><button type="button" data-guide="${esc(guide.id)}">
                    <span>${esc(guide.title)}</span>${tagHtml(urgency)}</button></li>`;
            }).join('');
        };

        $('#quickProblems').innerHTML = CONFIG.QUICK_PROBLEMS.map(([id, label]) => {
            const guide = Logic.guideById(id);
            return `<button type="button" data-guide="${id}"><i class="fas ${guide.icon}" aria-hidden="true"></i> ${esc(label)}</button>`;
        }).join('');
        $('#quickProblems').addEventListener('click', event => {
            const button = event.target.closest('[data-guide]');
            if (button) openGuide(button.dataset.guide);
        });

        input.addEventListener('input', showSuggestions);
        box.addEventListener('click', event => {
            const button = event.target.closest('[data-guide]');
            if (!button) return;
            box.hidden = true;
            openGuide(button.dataset.guide);
        });

        $('#deskForm').addEventListener('submit', event => {
            event.preventDefault();
            const query = input.value.trim();
            if (!query) { scrollToSection('first-aid'); return; }

            const age = Logic.detectAgeGroup(query);              // "my 5 year old has fever"
            if (age) setAgeGroup(age.group, { announce: true });

            const choice = Logic.chooseGuide(query);
            box.hidden = true;
            if (choice.status === 'match') {
                openGuide(choice.guide.id);
                if (choice.note) toast(choice.note);
                return;
            }
            // several possible guides, or none: show the filtered grid and let the user pick
            closeGuide();
            state.guideQuery = query;
            $('#guideSearch').value = query;
            renderGuideGrid();
            scrollToSection('first-aid');
            toast(choice.status === 'ambiguous' ? `${choice.pair.question} Pick the guide that fits.` : 'No exact guide found. Try the first-aid chat.');
        });
    }

    // ==================================================================
    // 8. EMERGENCY NUMBERS AND THE EMERGENCY SHEET
    // ==================================================================
    function renderContacts() {
        const forAge = contact => Boolean(contact.ages && contact.ages.includes(state.ageGroup));
        const order = contact => (contact.main ? 0 : (forAge(contact) ? 1 : 2));
        const contacts = D.CONTACTS.slice().sort((a, b) => order(a) - order(b));
        $('#contactList').innerHTML = contacts.map(contact => `
            <li class="contact${contact.main ? ' contact-main' : ''}${forAge(contact) ? ' contact-for-age' : ''}">
                <a href="tel:${esc(contact.number.replace(/\s/g, ''))}">
                    <span class="contact-icon"><i class="fas ${esc(contact.icon)}" aria-hidden="true"></i></span>
                    <span class="contact-number">${esc(contact.number)}</span>
                    <span class="contact-title">${esc(contact.title)}</span>
                    <span class="contact-text">${esc(contact.description)}</span>
                    ${forAge(contact) ? `<span class="contact-flag">Useful for ${esc(ageNoun(state.ageGroup))}</span>` : ''}
                </a>
            </li>`).join('');
    }

    /**
     * The emergency sheet: call, nearest suitable hospital, tell someone where
     * you are, and the life-saving guides. Built fresh each time it opens.
     */
    function renderSos() {
        const loc = state.location;

        let hospitalsHtml = '<p>Set your location to see the nearest hospital.</p><div class="sos-buttons"><button type="button" class="btn btn-quiet" data-sos-goto="hospitals">Set my location</button></div>';
        if (loc && state.listStatus === 'loading') hospitalsHtml = '<p>Looking for hospitals near you.</p>';
        if (loc && state.listStatus === 'ready') {
            const picks = Logic.recommendHospitals(state.hospitals, Logic.guideById('unresponsive'), state.ageGroup, state.rankMode).list.slice(0, 2);
            hospitalsHtml = picks.length === 0
                ? `<p>No hospital is mapped within ${state.radiusKm} km. Call 108.</p>`
                : `<ol class="pick-list">${picks.map(item => `
                    <li class="pick">
                        ${milestoneHtml(item.hospital, true)}
                        <div class="pick-body"><strong>${esc(item.hospital.name)}</strong><span>${esc(item.reason)}. ${esc(distanceSentence(item.hospital))}.</span></div>
                        <a class="btn btn-primary" href="${esc(directionsUrl(item.hospital))}" target="_blank" rel="noopener noreferrer"
                            aria-label="Directions to ${esc(item.hospital.name)}">Directions</a>
                    </li>`).join('')}</ol>`;
        }

        let shareHtml = '<p>Set your location first, then you can send it to someone.</p>';
        if (loc) {
            const message = encodeURIComponent(locationMessage());
            shareHtml = `
                <p>${esc(loc.label || formatCoords(loc))}. Send it to family or a friend so they can find you.</p>
                <div class="sos-buttons">
                    <a class="btn btn-whatsapp" href="https://wa.me/?text=${message}" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp</a>
                    <a class="btn btn-quiet" href="sms:?&body=${message}"><i class="fas fa-comment-sms" aria-hidden="true"></i> SMS</a>
                    <button type="button" class="btn btn-quiet" id="sosCopy"><i class="fas fa-copy" aria-hidden="true"></i> Copy</button>
                </div>`;
        }

        keepFocus($('#sosBody'), () => { $('#sosBody').innerHTML = `
            <div class="sos-calls">
                <a class="sos-call" href="tel:108"><strong>108</strong><span>Call an ambulance</span></a>
                <a class="sos-call is-second" href="tel:112"><strong>112</strong><span>Police, fire, ambulance</span></a>
            </div>
            <section class="sos-section">
                <h3>Nearest hospital for an emergency</h3>
                ${hospitalsHtml}
            </section>
            <section class="sos-section">
                <h3>Tell someone where you are</h3>
                ${shareHtml}
            </section>
            <section class="sos-section">
                <h3>Start first aid for ${esc(ageNoun(state.ageGroup))}</h3>
                <div class="sos-buttons">
                    ${CONFIG.SOS_GUIDES.map(id => {
                        const guide = Logic.guideById(id);
                        return `<button type="button" class="btn btn-quiet" data-sos-guide="${id}"><i class="fas ${guide.icon}" aria-hidden="true"></i> ${esc(guide.title)}</button>`;
                    }).join('')}
                </div>
            </section>`; });
    }

    function openSos() {
        const dialog = $('#sosDialog');
        renderSos();
        if (dialog.open) return;
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
    }

    function closeSos() {
        const dialog = $('#sosDialog');
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
    }

    function setupSos() {
        const dialog = $('#sosDialog');
        $$('[data-open-sos]').forEach(button => button.addEventListener('click', openSos));
        $('#sosClose').addEventListener('click', closeSos);
        dialog.addEventListener('click', event => {
            if (event.target === dialog) { closeSos(); return; }          // a click on the dark area around the sheet
            const guide = event.target.closest('[data-sos-guide]');
            if (guide) { closeSos(); openGuide(guide.dataset.sosGuide); return; }
            const go = event.target.closest('[data-sos-goto]');
            if (go) { closeSos(); scrollToSection(go.dataset.sosGoto); openLocationSearch(true); return; }
            if (event.target.closest('#sosCopy')) {
                copyText(locationMessage()).then(copied => toast(copied ? 'Location copied. Paste it into a message.' : 'Could not copy the location.'));
            }
        });
    }

    // ==================================================================
    // 9. MATHS PANEL  (live values for the Discrete Mathematics review)
    // ==================================================================
    function renderMaths() {
        const panel = $('#mathsPanel');
        if (!panel) return;
        const hospitals = state.hospitals;
        const visible = state.listStatus === 'ready' ? visibleHospitals() : [];
        const guide = Logic.guideById(state.openGuideId) || Logic.guideById('mild-fever');
        const ready = state.listStatus === 'ready';
        const activeFilters = FILTERS.filter(filter => state.filters.has(filter.id));
        const narrowing = [];                       // every set that N is intersected with to give S
        if (state.hospitalQuery.trim()) narrowing.push(`{ h : name or address contains "${esc(state.hospitalQuery.trim())}" }`);
        if (state.speciality) narrowing.push(`{ h : offers ${esc(D.SPECIALITIES[state.speciality].label)} }`);
        activeFilters.forEach(filter => narrowing.push(esc(filter.label)));

        // --- Sets ---
        const sets = ready
            ? `<p><span class="m">H</span> = hospital records received from the map: <b>|H| = ${state.fetched}</b></p>
               <p><span class="m">N</span> = { h ∈ H : d(you, h) ≤ ${state.radiusKm} km }: <b>|N| = ${state.inRadius}</b>, and ${hospitals.length} after removing duplicates</p>
               <p><span class="m">S</span> = ${narrowing.length
                    ? `N ∩ ${narrowing.join(' ∩ ')}`
                    : 'hospitals left after your search and filters'}: <b>|S| = ${visible.length}</b></p>
               <p class="maths-fact">S ⊆ N ⊆ H</p>`
            : '<p>Set your location to fill in the sets H (all hospitals found), N (within the radius) and S (after your filters).</p>';

        // --- Relations ---
        const needsPairs = D.GUIDES.reduce((sum, g) => sum + g.needs.length, 0);
        const offersPairs = hospitals.reduce((sum, h) => sum + h.specialities.length, 0);
        let suitabilityLine = '';
        if (ready && hospitals.length) {
            const level = Logic.urgencyFor(guide, state.ageGroup).level;
            const tiers = [0, 0, 0, 0];
            hospitals.forEach(h => { tiers[Logic.suitability(h, guide, state.ageGroup, level).tier] += 1; });
            suitabilityLine = `<p>For <b>${esc(guide.title)}</b> and ${esc(ageNoun(state.ageGroup))}: ${tiers[1]} specialist ${tiers[1] === 1 ? 'match' : 'matches'}, ${tiers[2]} general, ${tiers[3]} not suitable.</p>`;
        }
        const relations = `
            <p><span class="m">Needs</span> ⊆ Conditions × Specialities: <b>${needsPairs} pairs</b> over ${D.GUIDES.length} conditions</p>
            <p><span class="m">Offers</span> ⊆ Hospitals × Specialities: <b>${offersPairs} pairs</b> for the hospitals near you</p>
            <p class="maths-fact">Suitable(c, h) ⇔ ∃ s : (c, s) ∈ Needs ∧ (h, s) ∈ Offers</p>
            ${suitabilityLine}`;

        // --- Functions ---
        const nearest = ready && hospitals.length ? hospitals[0] : null;
        const ageLine = state.typedAge !== null
            ? `<p><b>g(${state.typedAge}) = ${esc(D.AGE_GROUPS[state.ageGroup].label)}</b></p>`
            : '<p>g(0…12) = Child, g(13…59) = Adult, g(60+) = Senior citizen. Type an age at the top to try it.</p>';
        const functions = `
            <p><span class="m">g</span> : Age → { Child, Adult, Senior citizen }. Every age has exactly one group, so g is a function. It is onto but not one-to-one.</p>
            ${ageLine}
            <p><span class="m">d</span> : Locations × Locations → ℝ≥0, the Haversine straight-line distance.</p>
            ${nearest ? `<p><b>d(you, ${esc(nearest.name)}) = ${nearest.straightKm.toFixed(2)} km</b></p>` : ''}`;

        // --- Logic ---
        const rows = Object.values(D.AGE_GROUPS).map(age => {
            const u = Logic.urgencyFor(guide, age.id);
            return `<tr${age.id === state.ageGroup ? ' class="is-current"' : ''}>
                <th scope="row">${esc(age.label)}</th><td>${u.severityScore}</td><td>${u.vulnerable ? 1 : 0}</td>
                <td>${u.level}</td><td>${tagHtml(u)}</td></tr>`;
        }).join('');
        const logic = `
            <p>Urgency level = min(3, s + v), where s is the severity score of the condition and v = 1 if the age group is vulnerable for it.</p>
            <p class="maths-fact">Emergency ⇔ Critical ∨ (Serious ∧ Vulnerable)</p>
            <table class="maths-table">
                <caption>${esc(guide.title)}${state.openGuideId ? '' : ' (open any guide to see its table)'}</caption>
                <thead><tr><th scope="col">Age group</th><th scope="col">s</th><th scope="col">v</th><th scope="col">Level</th><th scope="col">Action</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>`;

        // --- Graphs ---
        const routed = hospitals.filter(h => Number.isFinite(h.roadKm) && h.straightKm > 0.05);
        let graphLine = '<p>Road distances are not loaded right now, so the list uses the straight-line function d.</p>';
        if (routed.length) {
            const ratio = routed.reduce((sum, h) => sum + h.roadKm / h.straightKm, 0) / routed.length;
            const holds = routed.every(h => h.roadKm >= h.straightKm - 1e-9);
            graphLine = `<p><b>Shortest path ≥ straight line for ${holds ? 'all' : 'most of'} ${routed.length} hospitals.</b> On average the road is ${ratio.toFixed(2)} times the straight line here.</p>`;
        }
        const graphs = `
            <p>Roads form a weighted graph: junctions are vertices, road pieces are edges and their lengths are the weights.</p>
            <p>The road distance to a hospital is the length of the shortest path in that graph. The OSRM routing service computes it for us. Our own code then sorts the hospitals by that weight.</p>
            ${graphLine}`;

        const card = (title, icon, body) => `
            <section class="maths-card">
                <h3><i class="fas ${icon}" aria-hidden="true"></i> ${title}</h3>
                ${body}
            </section>`;
        panel.innerHTML =
            card('Sets', 'fa-circle-nodes', sets) +
            card('Relations', 'fa-diagram-project', relations) +
            card('Functions', 'fa-arrow-right-arrow-left', functions) +
            card('Logic', 'fa-code-branch', logic) +
            card('Graphs', 'fa-route', graphs);
    }

    // ==================================================================
    // 10. CHAT
    // ==================================================================
    function chatContext() {
        return {
            ageGroup: state.ageGroup,
            lastGuideId: state.chat.lastGuideId,
            hospitals: state.listStatus === 'ready' ? state.hospitals : [],
            rankMode: state.rankMode,
            hasLocation: Boolean(state.location)
        };
    }

    function el(tag, className, textContent) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (textContent !== undefined) node.textContent = textContent;
        return node;
    }

    function listNode(items, ordered) {
        const list = el(ordered ? 'ol' : 'ul');
        items.forEach(item => list.appendChild(el('li', '', item)));
        return list;
    }

    /** One guide inside a chat bubble. */
    function guideNode(block) {
        const guide = Logic.guideById(block.guideId);
        const urgency = Logic.urgencyFor(guide, block.ageGroup);
        const age = D.AGE_GROUPS[block.ageGroup];
        const box = el('div', `chat-guide level-${urgency.level}`);

        const head = el('div', 'chat-guide-head');
        head.appendChild(el('strong', '', guide.title));
        const tag = el('span', `tag tag-${urgency.level}`, urgency.label);
        head.appendChild(tag);
        box.appendChild(head);

        if (block.view === 'avoid') {
            box.appendChild(el('p', 'chat-label', 'Do not'));
            box.appendChild(listNode(guide.avoid, false));
        } else if (block.view === 'when') {
            if (guide.emergencyIf) {
                box.appendChild(el('p', 'chat-label', 'Call 108 or go to a hospital now if'));
                box.appendChild(listNode(guide.emergencyIf, false));
            }
            if (guide.doctorIf) {
                box.appendChild(el('p', 'chat-label', 'See a doctor if'));
                box.appendChild(listNode(guide.doctorIf, false));
            }
            if (!guide.emergencyIf && !guide.doctorIf) {
                box.appendChild(el('p', '', 'This is always an emergency. Call 108 now. The signs are:'));
                box.appendChild(listNode(guide.signs, false));
            }
        } else {
            box.appendChild(el('p', 'chat-label', 'Do this now'));
            box.appendChild(listNode(guide.steps, true));
            box.appendChild(el('p', 'chat-label', `For ${ageNoun(block.ageGroup)} (${age.range})`));
            box.appendChild(listNode(guide.ageNotes[block.ageGroup].slice(0, 2), false));
        }

        const open = el('button', 'chat-open-guide', 'Open the full guide');
        open.type = 'button';
        open.addEventListener('click', () => { setChatOpen(false); openGuide(guide.id); });
        box.appendChild(open);
        return box;
    }

    function hospitalsNode(block) {
        const list = el('ol', 'chat-hospitals');
        block.items.forEach(item => {
            const hospital = state.hospitals.find(h => h.id === item.id);
            if (!hospital) return;
            const row = el('li');
            row.appendChild(el('strong', '', hospital.name));
            row.appendChild(el('span', '', `${item.reason ? `${item.reason}. ` : ''}${distanceSentence(hospital)}.`));
            const link = el('a', '', 'Directions');
            link.setAttribute('aria-label', `Directions to ${hospital.name}`);
            link.href = directionsUrl(hospital);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            row.appendChild(link);
            list.appendChild(row);
        });
        return list;
    }

    function contactsNode(block) {
        const box = el('div', 'chat-contacts');
        block.numbers.forEach(number => {
            const contact = D.CONTACTS.find(c => c.number === number);
            if (!contact) return;
            const link = el('a');
            link.href = `tel:${number.replace(/\s/g, '')}`;
            link.appendChild(el('strong', '', number));
            link.appendChild(el('span', '', contact.title));
            box.appendChild(link);
        });
        return box;
    }

    /** Draws the assistant's answer: a bubble, then a row of suggestion buttons. */
    function renderAssistant(blocks, source) {
        const messages = $('#chatMessages');
        const bubble = el('div', 'chat-message chat-assistant');
        const chipRows = [];
        blocks.forEach(block => {
            if (block.type === 'text') bubble.appendChild(el('p', '', block.text));
            else if (block.type === 'alert') {
                const alertBox = el('p', 'chat-alert');
                alertBox.appendChild(el('span', '', block.text));
                const call = el('a', '', 'Call 108');
                call.href = 'tel:108';
                alertBox.appendChild(call);
                bubble.appendChild(alertBox);
            } else if (block.type === 'guide') bubble.appendChild(guideNode(block));
            else if (block.type === 'hospitals') bubble.appendChild(hospitalsNode(block));
            else if (block.type === 'contacts') bubble.appendChild(contactsNode(block));
            else if (block.type === 'chips') chipRows.push(block.chips);
        });
        if (source) bubble.appendChild(el('p', 'chat-source', source));
        messages.appendChild(bubble);

        if (chipRows.length) {
            const row = el('div', 'chat-chips');
            chipRows.flat().forEach(chip => {
                const button = el('button', '', chip.label);
                button.type = 'button';
                button.addEventListener('click', () => {
                    if (chip.action && chip.action.scrollTo) { setChatOpen(false); scrollToSection(chip.action.scrollTo); return; }
                    if (chip.send) sendChat(chip.send);
                    else sendChat('', chip.action, chip.label);
                });
                row.appendChild(button);
            });
            messages.appendChild(row);
        }
        // Show the question and the start of the answer, not the end of a long answer.
        const questions = $$('.chat-user', messages);
        const anchor = questions.length ? questions[questions.length - 1] : bubble;
        messages.scrollTop = anchor.offsetTop - messages.offsetTop - 8;
    }

    /** Gemini sometimes adds Markdown marks; show plain text. */
    function plainText(text) {
        return String(text).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s*/gm, '').replace(/^\s*[*-]\s+/gm, '• ').trim();
    }

    async function askGemini() {
        const response = await fetch(`${state.ai.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: state.chat.history.slice(-7), ageGroup: state.ageGroup })
        });
        const result = await response.json();
        if (!response.ok || typeof result.reply !== 'string' || !result.reply.trim()) {
            throw new Error(result.error || 'empty reply');
        }
        return plainText(result.reply);
    }

    /**
     * Handles one message from the user (typed text, or a pressed button).
     * The built-in assistant answers first. Only when it has no guide for the
     * question, and Gemini is set up, is the question sent to Gemini.
     */
    async function sendChat(message, action, label) {
        const shown = (label || message || '').trim();
        if ((!shown && !action) || state.chat.busy) return;
        const messages = $('#chatMessages');
        $$('.chat-chips', messages).forEach(row => row.remove());       // old suggestions no longer apply
        messages.appendChild(el('div', 'chat-message chat-user', shown));
        $('#chatInput').value = '';

        const result = Chat.reply(message, chatContext(), action);
        if (result.ageGroup !== state.ageGroup) setAgeGroup(result.ageGroup);
        state.chat.lastGuideId = result.guideId;
        state.chat.history.push({ role: 'user', content: shown });

        if (result.unknown && state.ai.available) {
            state.chat.busy = true;
            const waiting = el('div', 'chat-message chat-assistant chat-typing', 'Asking Gemini');
            messages.appendChild(waiting);
            messages.scrollTop = messages.scrollHeight;
            try {
                const answer = await askGemini();
                waiting.remove();
                state.chat.history.push({ role: 'assistant', content: answer });
                renderAssistant(answer.split(/\n{2,}/).map(part => ({ type: 'text', text: part })),
                    'Answer from Gemini AI, not from the built-in guides. Check important advice with a doctor.');
            } catch (error) {
                console.warn('Gemini did not answer; using the built-in reply.', error);
                waiting.remove();
                state.chat.history.push({ role: 'assistant', content: 'No guide found.' });
                renderAssistant(result.blocks);
            } finally {
                state.chat.busy = false;
            }
        } else {
            const guide = result.guideId ? Logic.guideById(result.guideId) : null;
            state.chat.history.push({ role: 'assistant', content: guide ? `Showed the built-in first-aid guide: ${guide.title}.` : 'Answered from the built-in assistant.' });
            renderAssistant(result.blocks);
        }
        state.chat.history = state.chat.history.slice(-12);
    }

    function setChatOpen(open) {
        const panel = $('#chatPanel');
        const toggle = $('#chatToggle');
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) {
            if (!state.chat.greeted) {
                state.chat.greeted = true;
                renderAssistant(Chat.reply('hello', chatContext()).blocks);
            }
            $('#chatInput').focus();
        } else {
            toggle.focus({ preventScroll: true });
        }
    }

    function setupChat() {
        $('#chatToggle').addEventListener('click', () => setChatOpen($('#chatPanel').hidden));
        // the button shows its words at the top of the page and shrinks to the icon once the page is scrolled
        const shrinkButton = () => $('#chatToggle').classList.toggle('is-compact', window.scrollY > 160);
        window.addEventListener('scroll', shrinkButton, { passive: true });
        shrinkButton();
        $('#chatClose').addEventListener('click', () => setChatOpen(false));
        $('#tabbarChat').addEventListener('click', () => setChatOpen($('#chatPanel').hidden));
        $('#chatClear').addEventListener('click', () => {
            $('#chatMessages').innerHTML = '';
            state.chat = { lastGuideId: null, history: [], busy: false, greeted: true };
            renderAssistant(Chat.reply('hello', chatContext()).blocks);
            $('#chatInput').focus();
        });
        $('#chatForm').addEventListener('submit', event => {
            event.preventDefault();
            sendChat($('#chatInput').value);
        });
        $('#chatPanel').addEventListener('keydown', event => { if (event.key === 'Escape') setChatOpen(false); });
    }

    /** Is the optional Gemini helper (npm start, with a key) running on this computer? */
    async function detectGemini() {
        // The helper only ever runs on the user's own computer. A public copy of the app (on GitHub
        // Pages, for example) has nothing to look for, so it makes no request at all.
        const backends = !ON_THIS_COMPUTER ? []
            : (location.protocol === 'file:' ? CONFIG.CHAT_BACKENDS.slice(1) : CONFIG.CHAT_BACKENDS);
        for (const baseUrl of backends) {
            try {
                const health = await fetchJson(`${baseUrl}/api/health`, 2500);
                if (health && health.app === 'hospital-finder') {
                    state.ai = { available: Boolean(health.aiConfigured), baseUrl };
                    break;
                }
            } catch { /* not running there */ }
        }
        $('#chatMode').textContent = state.ai.available
            ? 'Built-in guide, plus Gemini AI for other questions'
            : 'Built-in guide, works without internet';
    }

    // ==================================================================
    // 11. COLOURS AND DARK MODE
    // ==================================================================

    /** The theme lives on the <html> tag; style.css does the rest with its colour tokens. */
    /** Sets the colours. A choice made by the user is remembered; the page's own default is not. */
    function applyTheme(palette, mode, remember = true) {
        const root = document.documentElement;
        if (!CONFIG.THEMES.some(theme => theme.id === palette)) palette = CONFIG.THEMES[0].id;
        if (mode !== 'dark') mode = 'light';
        root.dataset.theme = palette;
        root.dataset.mode = mode;
        if (remember) writeStore('hf.theme', { palette, mode });
        $$('#themeSwatches button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.palette === palette)));
        $('#darkModeSwitch').checked = mode === 'dark';
    }

    function setupTheme() {
        const root = document.documentElement;
        const button = $('#themeButton');
        const menu = $('#themeMenu');
        $('#themeSwatches').innerHTML = CONFIG.THEMES.map(theme => `
            <button type="button" data-palette="${theme.id}" aria-pressed="false">
                <span class="theme-swatch" style="background: linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})"></span>
                <span>${esc(theme.label)}</span>
            </button>`).join('');
        applyTheme(root.dataset.theme, root.dataset.mode, false);

        const setOpen = open => {
            const hadFocus = menu.contains(document.activeElement);
            menu.hidden = !open;
            button.setAttribute('aria-expanded', String(open));
            if (!open && hadFocus) button.focus({ preventScroll: true });
        };
        button.addEventListener('click', event => { event.stopPropagation(); setOpen(menu.hidden); });
        document.addEventListener('click', event => { if (!menu.hidden && !menu.contains(event.target)) setOpen(false); });
        document.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false); });
        $('#themeSwatches').addEventListener('click', event => {
            const swatch = event.target.closest('[data-palette]');
            if (swatch) applyTheme(swatch.dataset.palette, root.dataset.mode);
        });
        $('#darkModeSwitch').addEventListener('change', event => applyTheme(root.dataset.theme, event.target.checked ? 'dark' : 'light'));
    }

    // ==================================================================
    // 12. WITHOUT THE INTERNET
    // ==================================================================

    /**
     * Keeps a copy of the app in the browser (see sw.js), so that after one visit it opens with no
     * connection. Tells the user when the connection goes and comes back.
     */
    function setupOffline() {
        if ('serviceWorker' in navigator && location.protocol !== 'file:') {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('sw.js').catch(error => console.warn('The offline copy could not be set up.', error));
            });
        }
        window.addEventListener('offline', () => toast('No internet. The first-aid guides, the chat and the emergency numbers still work.'));
        window.addEventListener('online', () => {
            toast('Back online.');
            // a list that could not be loaded, or came from the saved copy, is fetched again
            if (state.location && (state.listStatus === 'error' || state.cachedAt)) loadHospitals();
        });
    }

    // ==================================================================
    // 13. START-UP
    // ==================================================================
    document.addEventListener('DOMContentLoaded', () => {
        const savedAge = readStore('hf.ageGroup');
        if (D.AGE_GROUPS[savedAge]) state.ageGroup = savedAge;
        const savedRadius = readStore('hf.radiusKm');
        if (CONFIG.RADII_KM.includes(savedRadius)) state.radiusKm = savedRadius;

        setupTheme();
        renderAgeControls();
        setupAgeInput();
        setupLocationControls();
        setupHospitalControls();
        setupGuides();
        setupGuidePage();
        setupProblemBox();
        setupSos();
        setupChat();
        setupMap();

        renderLocation();
        renderHospitals();
        renderGuideGrid();
        renderContacts();
        renderMaths();

        setupAddress();
        setupOffline();
        startLocation();
        detectGemini();
    });

    // Handy in the browser console during a demo or viva:  HospitalFinder.state
    window.HospitalFinder = { state, CONFIG, openGuide, setAgeGroup, sendChat, loadHospitals, showRoute, openSos, applyTheme };
})();
