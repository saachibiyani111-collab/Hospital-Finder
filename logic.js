/*
 * logic.js  —  all the calculations and decisions (no page elements here)
 *
 * Every function is "pure": the same input always gives the same output,
 * so each one can be tested on its own (see tests/logic.test.mjs).
 *
 *   Distance      haversineKm, formatKm, formatDuration
 *   Location      accuracyQuality, bestFix
 *   Age           ageGroupFromAge, detectAgeGroup
 *   Urgency       urgencyFor                (propositional-logic rule)
 *   Hospitals     normalizeHospital, buildHospitalList, applyRoadDistances,
 *                 rankHospitals, recommendHospitals   (sets and relations)
 *   Text          normalizeText, matchGuides, chooseGuide, parseTemperature
 */
(function (global) {
    'use strict';

    const D = global.HFData;
    const EARTH_RADIUS_KM = 6371.0088;      // mean Earth radius
    const RAD = Math.PI / 180;

    // ==================================================================
    // DISTANCE
    // ==================================================================

    /**
     * Haversine formula: straight-line ("as the crow flies") distance
     * between two latitude/longitude points on the Earth's surface.
     * This is the function  d : Location × Location → ℝ≥0.
     * It is never larger than the road distance (it is a lower bound).
     */
    function haversineKm(lat1, lng1, lat2, lng2) {
        const dLat = (lat2 - lat1) * RAD;
        const dLng = (lng2 - lng1) * RAD;
        const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLng / 2) ** 2;
        return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** 0.84 → "840 m",  2.36 → "2.4 km",  12.7 → "13 km" */
    function formatKm(km) {
        if (!Number.isFinite(km)) return '';
        if (km < 0.995) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
        if (km < 9.95) return `${km.toFixed(1)} km`;
        return `${Math.round(km)} km`;
    }

    /** Splits a distance into number and unit, for the milestone marker. */
    function splitKm(km) {
        const text = formatKm(km);
        const space = text.lastIndexOf(' ');
        return { value: text.slice(0, space), unit: text.slice(space + 1) };
    }

    /** 420 seconds → "7 min",  4500 → "1 h 15 min" */
    function formatDuration(seconds) {
        if (!Number.isFinite(seconds)) return '';
        const minutes = Math.max(1, Math.round(seconds / 60));
        if (minutes < 60) return `${minutes} min`;
        const rest = minutes % 60;
        return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
    }

    // ==================================================================
    // LOCATION ACCURACY
    // ==================================================================

    /**
     * The browser reports how accurate its location is, in metres.
     * A phone with GPS gives 5 to 30 m. A laptop without GPS guesses from
     * Wi-Fi or the internet address and can be wrong by several km.
     */
    function accuracyQuality(metres) {
        if (!Number.isFinite(metres)) return 'unknown';
        if (metres <= 100) return 'good';
        if (metres <= 1000) return 'fair';
        return 'poor';
    }

    function formatAccuracy(metres) {
        if (!Number.isFinite(metres)) return '';
        if (metres < 1000) return `${Math.max(1, Math.round(metres))} m`;
        return `${(metres / 1000).toFixed(1)} km`;
    }

    /** From several location readings, keep the most accurate one. */
    function bestFix(fixes) {
        return (fixes || []).reduce(
            (best, fix) => (!best || fix.accuracy < best.accuracy ? fix : best), null);
    }

    // ==================================================================
    // AGE GROUPS
    // ==================================================================

    /**
     * The function  g : Age → {child, adult, senior}.
     * Every valid age maps to exactly one group (it is a total function,
     * onto but not one-to-one).
     */
    function ageGroupFromAge(age) {
        if (typeof age !== 'number' || !Number.isFinite(age) || age < 0 || age > 130) return null;
        if (age <= D.AGE_GROUPS.child.max) return 'child';
        if (age >= D.AGE_GROUPS.senior.min) return 'senior';
        return 'adult';
    }

    const CHILD_WORDS = ['baby', 'babies', 'infant', 'newborn', 'toddler', 'child', 'children', 'kid', 'kids', 'son',
        'daughter', 'beta', 'beti', 'bachcha', 'bachche', 'baccha', 'bacche', 'bacha', 'bachchi', 'bacchi', 'bachhi',
        'mulga', 'mulgi', 'balak', 'shishu', 'nephew', 'niece', 'grandson', 'granddaughter'];
    const SENIOR_WORDS = ['senior', 'seniors', 'elderly', 'grandfather', 'grandmother', 'grandpa', 'grandma', 'dadi',
        'nani', 'dadaji', 'dadiji', 'nanaji', 'naniji', 'ajoba', 'aajoba', 'aaji', 'aji', 'buzurg', 'bujurg', 'budhe',
        'budhi', 'vriddh', 'aged'];
    const SENIOR_PHRASES = ['old man', 'old woman', 'old lady', 'old person', 'old age', 'senior citizen'];

    /**
     * Reads an age group out of a sentence, for example
     * "my 5 year old son has fever" → child,  "dadi ko chakkar" → senior.
     * A number with "years"/"saal" wins over family words.
     */
    function detectAgeGroup(text) {
        const s = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ')} `;

        // "8 months old", "3 mahine ka" → a baby
        if (/ \d{1,2} ?(months?|weeks?|days?) old /.test(s) ||
            / \d{1,2} ?(mahine|mahina|mahinyacha|mahinyachi|hafte) (ka|ki|ke|cha|chi) /.test(s)) {
            return { group: 'child', age: 0, by: 'age' };
        }

        // "age 70", "umar 65 hai"
        const stated = s.match(/ (?:age|aged|umar|umr|vay) (?:is |of |hai )?(\d{1,3}) /);
        if (stated && ageGroupFromAge(Number(stated[1]))) {
            return { group: ageGroupFromAge(Number(stated[1])), age: Number(stated[1]), by: 'age' };
        }

        // "5 year old", "70 saal". Skips durations such as "for 2 years" or "2 saal se".
        const yearPattern = / (\d{1,3}) ?(?:years?|yrs?|yr|yo|saal|sal|varsh|varshacha|varshachi|baras)(?= )/g;
        let found;
        while ((found = yearPattern.exec(s)) !== null) {
            const before = s.slice(0, found.index).trim().split(' ').pop();
            const after = s.slice(found.index + found[0].length).trim().split(' ')[0];
            if (['since', 'for', 'from', 'last', 'past', 'pichle', 'over'].includes(before)) continue;
            if (['se', 'ago', 'pehle', 'back'].includes(after)) continue;
            const group = ageGroupFromAge(Number(found[1]));
            if (group) return { group, age: Number(found[1]), by: 'age' };
        }

        const words = s.trim().split(' ');
        if (SENIOR_PHRASES.some(p => s.includes(` ${p} `)) || words.some(w => SENIOR_WORDS.includes(w))) {
            return { group: 'senior', age: null, by: 'word' };
        }
        if (words.some(w => CHILD_WORDS.includes(w))) return { group: 'child', age: null, by: 'word' };
        if (words.includes('adult') || words.includes('adults')) return { group: 'adult', age: null, by: 'word' };
        return null;
    }

    // ==================================================================
    // URGENCY  (propositional logic)
    // ==================================================================

    /**
     * Decides how urgent a problem is for a given age group.
     *
     *   s = severity score of the condition   (mild 1, serious 2, critical 3)
     *   v = 1 if this age group is vulnerable for this condition, else 0
     *   level = min(3, s + v)
     *
     * As propositions (C = critical, S = serious, M = mild, V = vulnerable):
     *   Emergency    ⇔  C ∨ (S ∧ V)
     *   DoctorToday  ⇔  (S ∧ ¬V) ∨ (M ∧ V)
     *   HomeCare     ⇔  M ∧ ¬V
     */
    function urgencyFor(guide, ageGroup) {
        const s = D.SEVERITY_SCORE[guide.severity];
        const v = guide.vulnerable.includes(ageGroup) ? 1 : 0;
        const level = Math.min(3, s + v);
        const info = D.URGENCY_LEVELS[level];
        const escalated = v === 1 && s < 3;

        let label = info.label;
        let short = info.short;
        if (level === 2 && guide.doctorText && !escalated) label = guide.doctorText;
        if (level === 3 && escalated) { label = 'Go to a hospital now'; short = 'Hospital now'; }

        const age = D.AGE_GROUPS[ageGroup];
        const reason = `${cap(guide.severity)} condition (score ${s})` +
            (v ? `, and a ${age.label.toLowerCase()} is at higher risk (+1)` : ', no extra risk for this age group (+0)') +
            `, so the level is ${level}`;

        return { level, id: info.id, label, short, icon: info.icon, severityScore: s, vulnerable: v === 1, escalated, reason };
    }

    function cap(text) { return text.charAt(0).toUpperCase() + text.slice(1); }

    // ==================================================================
    // HOSPITALS
    // ==================================================================

    const LATIN = /[a-z]/i;

    function firstValue(text) {
        return String(text || '').split(/[;,/]/)[0].trim();
    }

    /**
     * Works out which specialities a hospital offers.
     * This builds the relation  Offers ⊆ Hospitals × Specialities  from
     *   (a) the OpenStreetMap tag healthcare:speciality   → source 'tag'
     *   (b) tell-tale words in the hospital's name        → source 'name'
     */
    function inferSpecialities(tags, names) {
        const found = new Map();
        const tagValues = String(tags['healthcare:speciality'] || tags['healthcare:specialty'] || '')
            .toLowerCase().split(/[;,]/).map(v => v.trim()).filter(Boolean);
        const nameText = ` ${names.filter(Boolean).join(' | ').toLowerCase()} `;

        for (const [key, spec] of Object.entries(D.SPECIALITIES)) {
            if (tagValues.some(v => spec.osm.includes(v))) { found.set(key, 'tag'); continue; }
            const inName = spec.words.some(word => {
                if (/[^\x00-\x7f]/.test(word)) return nameText.includes(word);          // Devanagari
                const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const wholeWord = /\s$/.test(word) ? '([^a-z]|$)' : '';                   // 'ent ' = whole word
                return new RegExp(`(^|[^a-z])${escaped}${wholeWord}`).test(nameText);   // must start a word
            });
            if (inName) found.set(key, 'name');
        }
        if (tags.amenity === 'veterinary' || tags.healthcare === 'veterinary') found.set('veterinary', 'tag');
        return [...found].map(([key, source]) => ({ key, source, label: D.SPECIALITIES[key].label }));
    }

    /**
     * Turns one raw map record into a tidy hospital object.
     * Accepts both formats used by the app:
     *   Overpass   { type, id, lat, lon | center:{lat,lon}, tags:{...} }
     *   Nominatim  { osm_type, osm_id, lat, lon, name, address:{...}, extratags:{...}, category, type }
     * Returns null if the record is not a usable hospital.
     */
    function normalizeHospital(element, origin) {
        if (!element) return null;
        const tags = element.tags || element.extratags || {};
        const lat = Number(element.lat ?? element.center?.lat);
        const lng = Number(element.lon ?? element.center?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

        // Nominatim also returns roads and bus stops with "hospital" in the name
        const osmClass = element.category || element.class;
        if (osmClass && !(element.type === 'hospital' || tags.healthcare === 'hospital' || tags.amenity === 'hospital')) {
            return null;
        }

        // the map sometimes holds several names in one field, separated by ";" ("Munot Hospital;munot clinic"): show the first
        const firstName = text => String(text || '').split(';')[0].trim();
        const localName = firstName(tags.name || element.name || element.namedetails?.name);
        const englishName = firstName(tags['name:en'] || element.namedetails?.['name:en']);
        let name = LATIN.test(localName) ? localName : (englishName || localName);
        name = name || tags.official_name || tags.short_name || tags.operator || '';
        const named = Boolean(name);

        const a = element.address || {};
        const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ') ||
            [a.house_number, a.road].filter(Boolean).join(' ');
        const area = tags['addr:suburb'] || tags['addr:neighbourhood'] || a.suburb || a.neighbourhood || a.residential || '';
        const city = tags['addr:city'] || a.city || a.town || a.village || '';
        const address = tags['addr:full'] || [street, area, city].filter(Boolean)
            .filter((part, i, all) => all.indexOf(part) === i).join(', ');

        const phoneRaw = firstValue(tags.phone || tags['contact:phone'] || tags['contact:mobile'] || tags.mobile);
        const phoneDial = phoneRaw.replace(/[^\d+]/g, '');
        const beds = parseInt(tags.beds, 10);
        const operatorType = String(tags['operator:type'] || '').toLowerCase();
        const specialities = inferSpecialities(tags, [localName, englishName, tags['name:hi'], tags['name:mr'], tags.operator]);
        const keys = specialities.map(s => s.key);
        const generalKeys = keys.filter(k => D.SPECIALITIES[k].general);

        return {
            id: `${element.type || element.osm_type || 'place'}/${element.id || element.osm_id || element.place_id}`,
            name: name || 'Hospital (name not on the map)',
            named,
            address,
            lat, lng,
            straightKm: origin ? haversineKm(origin.lat, origin.lng, lat, lng) : null,
            roadKm: null,
            driveSeconds: null,
            phone: phoneDial.length >= 5 ? { display: phoneRaw, dial: phoneDial } : null,
            emergency: tags.emergency === 'yes' ? 'yes' : (tags.emergency === 'no' ? 'no' : null),
            open24: /24\s*\/\s*7/.test(String(tags.opening_hours || '')),
            beds: Number.isFinite(beds) && beds > 0 ? beds : null,
            government: ['government', 'public'].includes(operatorType),
            website: /^https?:\/\//i.test(tags.website || tags['contact:website'] || '') ? (tags.website || tags['contact:website']) : null,
            specialities,
            // general = treats all kinds of patients (or nothing is known, so we assume so)
            general: keys.length === 0 || generalKeys.length > 0,
            specialityKnown: keys.length > 0,
            excluded: keys.includes('veterinary')
        };
    }

    function sameName(a, b) {
        const clean = t => t.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]/g, '');
        return Boolean(a.named && b.named && clean(a.name) === clean(b.name));
    }

    /**
     * Builds the final hospital list from raw map records:
     *   H = all usable records
     *   N = { h ∈ H : d(user, h) ≤ radius }        (set-builder filter)
     * then removes duplicates (the same hospital mapped twice) and sorts.
     */
    function buildHospitalList(elements, origin, radiusKm) {
        const all = (elements || [])
            .map(el => normalizeHospital(el, origin))
            .filter(h => h && !h.excluded);
        const inRadius = all.filter(h => h.straightKm <= radiusKm)
            .sort((a, b) => a.straightKm - b.straightKm);

        const kept = [];
        for (const h of inRadius) {
            const duplicate = kept.some(k => {
                const gapKm = haversineKm(k.lat, k.lng, h.lat, h.lng);
                const sameOrUnnamed = sameName(k, h) || !k.named || !h.named;
                return (gapKm < 0.04 && sameOrUnnamed) || (gapKm < 0.25 && sameName(k, h));
            });
            if (!duplicate) kept.push(h);
        }
        return { hospitals: kept, fetched: all.length, inRadius: inRadius.length };
    }

    /**
     * Stores road distance and driving time on each hospital.
     * distancesM[i] / durationsS[i] belong to hospitals[i]; null = no route.
     * Road distance can never be shorter than the straight line, so a
     * smaller value (caused by snapping points to the road) is raised to it.
     */
    function applyRoadDistances(hospitals, distancesM, durationsS) {
        let applied = 0;
        hospitals.forEach((h, i) => {
            const metres = distancesM ? distancesM[i] : null;
            const seconds = durationsS ? durationsS[i] : null;
            if (typeof metres === 'number' && Number.isFinite(metres) && metres >= 0) {
                h.roadKm = Math.max(metres / 1000, h.straightKm);
                applied += 1;
            }
            if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) h.driveSeconds = seconds;
        });
        return applied;
    }

    /** The distance used for ordering and for the milestone marker. */
    function travelKm(hospital, mode) {
        return mode === 'road' && Number.isFinite(hospital.roadKm) ? hospital.roadKm : hospital.straightKm;
    }

    /**
     * Sorts hospitals nearest first.
     *   mode 'straight'  no road distance is known → sort by straight line
     *   mode 'road'      sort by road distance. A hospital whose road distance
     *                    is not known is placed by its straight-line distance,
     *                    which is a lower bound for its road distance.
     *
     * Why this is safe: road(h) ≥ straight(h) for every hospital. So a hospital
     * with a known road distance of x km is certainly nearer than any hospital
     * whose straight-line distance alone is already more than x km.
     */
    function rankHospitals(hospitals) {
        const withRoad = hospitals.filter(h => Number.isFinite(h.roadKm)).length;
        const mode = withRoad > 0 ? 'road' : 'straight';
        const sorted = hospitals.slice().sort((a, b) =>
            travelKm(a, mode) - travelKm(b, mode) || a.straightKm - b.straightKm);
        return { sorted, mode, withRoad, complete: hospitals.length > 0 && withRoad === hospitals.length };
    }

    /**
     * Is hospital h suitable for condition c and this age group?
     *
     *   Needs  ⊆ Conditions × Specialities      (guide.needs)
     *   Offers ⊆ Hospitals  × Specialities      (hospital.specialities)
     *
     *   tier 1  specialist match:  ∃ s : (c, s) ∈ Needs ∧ (h, s) ∈ Offers
     *           or a children's hospital when the patient is a child
     *   tier 2  general hospital (or speciality not known)
     *   tier 3  not suitable: single-speciality hospital of another kind,
     *           children-only hospital for an adult, or "no emergency
     *           department" when the case is an emergency
     */
    function suitability(hospital, guide, ageGroup, urgencyLevel) {
        const offered = hospital.specialities.map(s => s.key);
        const label = key => D.SPECIALITIES[key].label.toLowerCase();

        if (urgencyLevel === 3 && hospital.emergency === 'no') {
            return { tier: 3, reason: 'No emergency department listed' };
        }
        if (offered.includes('paediatrics')) {
            if (ageGroup === 'child') return { tier: 1, reason: 'Children\'s hospital' };
            if (!hospital.general) return { tier: 3, reason: 'Children\'s hospital' };
        }
        const match = guide.needs.find(need => offered.includes(need) &&
            (!D.SPECIALITIES[need].general || D.SPECIALITIES[need].specialist));
        if (match) return { tier: 1, reason: `Treats ${label(match)} problems` };
        if (hospital.general) {
            if (hospital.emergency === 'yes') return { tier: 2, reason: 'General hospital with emergency department' };
            return { tier: 2, reason: hospital.specialityKnown ? 'General hospital' : 'Hospital (speciality not listed)' };
        }
        const only = offered.filter(k => k !== 'paediatrics').map(label).join(', ');
        return { tier: 3, reason: `${cap(only || 'specialised')} hospital only` };
    }

    /**
     * Picks the best hospitals for a condition and age group.
     *   Emergency (level 3): nearest suitable hospital first. Minutes matter
     *                        more than the exact speciality.
     *   Otherwise:           specialist matches first, then general hospitals,
     *                        each group nearest first.
     */
    function recommendHospitals(hospitals, guide, ageGroup, mode) {
        const level = urgencyFor(guide, ageGroup).level;
        const rated = hospitals.map(h => Object.assign({ hospital: h, km: travelKm(h, mode) }, suitability(h, guide, ageGroup, level)));
        const suitable = rated.filter(r => r.tier < 3);
        const pool = suitable.length ? suitable : rated;
        // records without a name are low-quality map data, so they go last
        const unnamed = r => (r.hospital.named ? 0 : 1);
        pool.sort((a, b) => (level === 3 ? 0 : a.tier - b.tier) || unnamed(a) - unnamed(b) || a.km - b.km);
        return { list: pool, level, fallback: suitable.length === 0 && rated.length > 0, rejected: rated.length - suitable.length };
    }

    // ==================================================================
    // TEXT MATCHING  (chatbot and first-aid search)
    // ==================================================================

    /** "Can't breathe!!" → "cant breathe" */
    function normalizeText(text) {
        return String(text || '').toLowerCase()
            .replace(/['’`]/g, '')
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    const patternCache = new Map();

    /** Keyword → pattern. "vomit*" matches vomit, vomits, vomiting. */
    function keywordPattern(keyword) {
        let pattern = patternCache.get(keyword);
        if (!pattern) {
            const body = keyword.split(' ')
                .map(word => (word.endsWith('*') ? `${word.slice(0, -1)}[a-z0-9]*` : word))
                .join(' ');
            pattern = new RegExp(`(?:^| )${body}(?= |$)`);
            patternCache.set(keyword, pattern);
        }
        return pattern;
    }

    const SEVERITY_ORDER = { critical: 3, serious: 2, mild: 1 };
    const MIN_SCORE = 3;

    /**
     * Scores one guide against a message.
     *   one-word keyword found      +3
     *   phrase of n words found     +(2n + 1)      longer phrases count more
     *   each "strong" word          +2
     *   each "weak" word            −3
     */
    function scoreGuide(guide, normalized) {
        let score = 0;
        const hits = [];
        for (const keyword of guide.keywords) {
            if (keywordPattern(keyword).test(normalized)) {
                const words = keyword.split(' ').length;
                score += words === 1 ? 3 : 2 * words + 1;
                hits.push(keyword);
            }
        }
        if (score === 0) return { score: 0, hits };
        for (const word of guide.strong || []) if (keywordPattern(word).test(normalized)) score += 2;
        for (const word of guide.weak || []) if (keywordPattern(word).test(normalized)) score -= 3;
        return { score: Math.max(0, score), hits };
    }

    /** All guides that match a message, best first. */
    function matchGuides(text) {
        const normalized = normalizeText(text);
        if (!normalized) return [];
        const matches = [];
        for (const guide of D.GUIDES) {
            const { score, hits } = scoreGuide(guide, normalized);
            if (score >= MIN_SCORE) matches.push({ guide, score, hits });
        }
        matches.sort((a, b) => b.score - a.score ||
            SEVERITY_ORDER[b.guide.severity] - SEVERITY_ORDER[a.guide.severity]);
        return matches;
    }

    /**
     * Finds a body temperature in a sentence.
     *   "fever 102"  → 38.9 °C      "38.5 c" → 38.5 °C
     * Numbers followed by years, days, kg and so on are ignored.
     */
    function parseTemperature(text) {
        const s = String(text || '').toLowerCase();
        const hasFeverWord = /(fever|bukha+r|taap|jwar|temperature|temp\b|thermometer|degree|°)/.test(s);
        const pattern = /(\d{2,3}(?:\.\d{1,2})?)\s*(?:°|degrees?|deg)?\s*(celsius|centigrade|fahrenheit|c\b|f\b)?(?!\s*(?:years?|yrs?|yr|yo|saal|sal|months?|mahine|days?|din|kg|kilos?|hours?|hrs?|ghante|minutes?|mins?|times|baar|bar|mg|ml|baje|bpm|%|\/))/g;
        let match;
        while ((match = pattern.exec(s)) !== null) {
            if (/(age|aged|umar|umr|vay)\s*(is|of|hai)?\s*$/.test(s.slice(0, match.index))) continue;   // "age 40" is not a temperature
            const value = Number(match[1]);
            const unit = (match[2] || '')[0];
            let celsius = null;
            if (unit === 'c' && value >= 34 && value <= 43) celsius = value;
            else if (unit === 'f' && value >= 93 && value <= 110) celsius = (value - 32) * 5 / 9;
            else if (!unit && hasFeverWord && value >= 95 && value <= 108) celsius = (value - 32) * 5 / 9;
            else if (!unit && hasFeverWord && value >= 35 && value <= 42.5) celsius = value;
            if (celsius !== null) {
                const fahrenheit = celsius * 9 / 5 + 32;
                return { celsius: Math.round(celsius * 10) / 10, fahrenheit: Math.round(fahrenheit * 10) / 10 };
            }
        }
        return null;
    }

    const FEVER_LINE_C = 38.3;     // 101 °F: from here on it is the "high fever" guide
    const NORMAL_BELOW_C = 37.5;   // 99.5 °F: below this it is not a fever

    function guideById(id) {
        return D.GUIDES.find(g => g.id === id) || null;
    }

    function pairFor(guideId) {
        return D.GUIDE_PAIRS.find(p => p.mild === guideId || p.serious === guideId) || null;
    }

    /**
     * Decides which guide answers a message.
     * Returns one of
     *   { status: 'none' }
     *   { status: 'match', guide, related, note }
     *   { status: 'ambiguous', pair }        mild and serious version tie
     */
    function chooseGuide(text) {
        const matches = matchGuides(text);
        const temperature = parseTemperature(text);

        // A thermometer reading settles "mild or high fever" directly.
        const feverMentioned = matches.some(m => m.guide.id === 'mild-fever' || m.guide.id === 'high-fever');
        if (temperature && (feverMentioned || matches.length === 0)) {
            const critical = matches.find(m => m.guide.severity === 'critical' && m.score >= 5);
            if (!critical) {
                const reading = `${temperature.fahrenheit} °F (${temperature.celsius} °C)`;
                const id = temperature.celsius >= FEVER_LINE_C ? 'high-fever' : 'mild-fever';
                let note = `${reading} counts as a ${id === 'high-fever' ? 'high' : 'mild'} fever.`;
                if (temperature.celsius < NORMAL_BELOW_C) note = `${reading} is within the normal range. Fever starts at about 99.5 °F (37.5 °C).`;
                if (temperature.celsius >= 40) note = `${reading} is a very high fever. If it does not come down quickly, call 108.`;
                const related = matches.filter(m => !['mild-fever', 'high-fever'].includes(m.guide.id)).slice(0, 2).map(m => m.guide);
                return { status: 'match', guide: guideById(id), related, note, temperature, matches };
            }
        }

        if (matches.length === 0) return { status: 'none', matches };

        // Safety first: a clearly matched critical condition outranks a milder one.
        let top = matches[0];
        if (top.guide.severity !== 'critical') {
            const critical = matches.find(m => m.guide.severity === 'critical' && m.score >= 5);
            if (critical) top = critical;
        }

        // Mild and serious version of the same problem score about the same → ask.
        const pair = pairFor(top.guide.id);
        if (pair) {
            const otherId = pair.mild === top.guide.id ? pair.serious : pair.mild;
            const other = matches.find(m => m.guide.id === otherId);
            if (other && Math.abs(other.score - top.score) <= 1) return { status: 'ambiguous', pair, matches };
        }

        const related = matches.filter(m => m.guide.id !== top.guide.id).slice(0, 2).map(m => m.guide);
        return { status: 'match', guide: top.guide, related, note: '', matches };
    }

    /** Guides for the first-aid search box: keyword matches, then title matches. */
    function searchGuides(query) {
        const q = normalizeText(query);
        if (!q) return D.GUIDES.slice();
        const byKeyword = matchGuides(query).map(m => m.guide);
        const byTitle = D.GUIDES.filter(g => !byKeyword.includes(g) &&
            normalizeText(`${g.title} ${g.aka}`).includes(q));
        return byKeyword.concat(byTitle);
    }

    global.HFLogic = {
        haversineKm, formatKm, splitKm, formatDuration,
        accuracyQuality, formatAccuracy, bestFix,
        ageGroupFromAge, detectAgeGroup,
        urgencyFor,
        inferSpecialities, normalizeHospital, buildHospitalList, applyRoadDistances,
        rankHospitals, travelKm, suitability, recommendHospitals,
        normalizeText, matchGuides, chooseGuide, searchGuides, parseTemperature,
        guideById, pairFor,
        FEVER_LINE_C
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
