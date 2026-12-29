/*
 * Tests for the calculations (logic.js) and the chatbot (chatbot.js).
 * They run without a browser and without the internet.
 *
 *   Run with:   npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = {};
vm.createContext(app);
for (const file of ['data.js', 'logic.js', 'chatbot.js']) {
    vm.runInContext(readFileSync(join(root, file), 'utf8'), app, { filename: file });
}
const { HFData: D, HFLogic: L, HFChat: Chat } = app;
const guide = id => L.guideById(id);
// The app's scripts run in their own sandbox, so lists are compared by value.
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
const near = (actual, expected, tolerance) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// ------------------------------------------------------------------ distance
test('Haversine: known distances', () => {
    near(L.haversineKm(18.5204, 73.8567, 19.0760, 72.8777), 120.2, 0.5);    // Pune to Mumbai
    near(L.haversineKm(28.6139, 77.2090, 19.0760, 72.8777), 1148, 5);       // Delhi to Mumbai
    near(L.haversineKm(0, 0, 0, 1), 111.19, 0.05);                          // 1 degree on the equator
    assert.equal(L.haversineKm(18.5, 73.8, 18.5, 73.8), 0);                 // same point
});

test('Haversine is symmetric: d(a, b) = d(b, a)', () => {
    assert.equal(L.haversineKm(18.46, 73.86, 18.52, 73.85), L.haversineKm(18.52, 73.85, 18.46, 73.86));
});

test('Distances and times are written for people', () => {
    assert.equal(L.formatKm(0.84), '840 m');
    assert.equal(L.formatKm(2.36), '2.4 km');
    assert.equal(L.formatKm(12.7), '13 km');
    assert.equal(L.formatDuration(420), '7 min');
    assert.equal(L.formatDuration(4500), '1 h 15 min');
    assert.equal(L.formatDuration(20), '1 min');
});

// ------------------------------------------------------------------ location
test('Location accuracy is graded', () => {
    assert.equal(L.accuracyQuality(12), 'good');
    assert.equal(L.accuracyQuality(400), 'fair');
    assert.equal(L.accuracyQuality(3500), 'poor');
    same(L.bestFix([{ accuracy: 900 }, { accuracy: 35 }, { accuracy: 120 }]), { accuracy: 35 });
});

// ------------------------------------------------------------------ age function
test('Age function g: every age maps to exactly one group', () => {
    assert.equal(L.ageGroupFromAge(0), 'child');
    assert.equal(L.ageGroupFromAge(12), 'child');
    assert.equal(L.ageGroupFromAge(13), 'adult');
    assert.equal(L.ageGroupFromAge(59), 'adult');
    assert.equal(L.ageGroupFromAge(60), 'senior');
    assert.equal(L.ageGroupFromAge(95), 'senior');
    assert.equal(L.ageGroupFromAge(-1), null);
    assert.equal(L.ageGroupFromAge(200), null);
    for (let age = 0; age <= 120; age += 1) assert.ok(['child', 'adult', 'senior'].includes(L.ageGroupFromAge(age)));
});

test('Age is read from a sentence', () => {
    assert.equal(L.detectAgeGroup('my 5 year old son has fever').group, 'child');
    assert.equal(L.detectAgeGroup('dadi ko chakkar aa raha hai').group, 'senior');
    assert.equal(L.detectAgeGroup('he is 70 years old').group, 'senior');
    assert.equal(L.detectAgeGroup('8 months old baby').group, 'child');
    assert.equal(L.detectAgeGroup('I am 25 years old').group, 'adult');
    assert.equal(L.detectAgeGroup('cough since 2 weeks'), null);            // a duration, not an age
    assert.equal(L.detectAgeGroup('diabetes for 10 years'), null);
    assert.equal(L.detectAgeGroup('headache'), null);
});

// ------------------------------------------------------------------ urgency rule
test('Urgency rule: level = min(3, severity + vulnerable)', () => {
    assert.equal(L.urgencyFor(guide('mild-fever'), 'adult').level, 1);       // mild, not vulnerable
    assert.equal(L.urgencyFor(guide('mild-fever'), 'senior').level, 2);      // mild + vulnerable
    assert.equal(L.urgencyFor(guide('loose-motions'), 'child').level, 2);
    assert.equal(L.urgencyFor(guide('fracture'), 'adult').level, 2);         // serious
    assert.equal(L.urgencyFor(guide('fracture'), 'senior').level, 3);        // serious + vulnerable
    assert.equal(L.urgencyFor(guide('chest-pain'), 'child').level, 3);       // critical for everyone
});

test('Urgency rule matches its truth table for every guide and age group', () => {
    for (const g of D.GUIDES) {
        for (const age of Object.keys(D.AGE_GROUPS)) {
            const critical = g.severity === 'critical', serious = g.severity === 'serious', mild = g.severity === 'mild';
            const vulnerable = g.vulnerable.includes(age);
            const level = L.urgencyFor(g, age).level;
            assert.equal(level === 3, critical || (serious && vulnerable), `${g.id}/${age} emergency`);
            assert.equal(level === 2, (serious && !vulnerable) || (mild && vulnerable), `${g.id}/${age} doctor`);
            assert.equal(level === 1, mild && !vulnerable, `${g.id}/${age} home`);
        }
    }
});

// ------------------------------------------------------------------ knowledge base
test('Every guide is complete', () => {
    assert.equal(D.GUIDES.filter(g => g.category === 'emergency').length, 16);
    assert.equal(D.GUIDES.filter(g => g.category === 'everyday').length, 20);
    const ids = new Set();
    for (const g of D.GUIDES) {
        assert.ok(!ids.has(g.id), `duplicate id ${g.id}`);
        ids.add(g.id);
        assert.ok(g.steps.length >= 4, `${g.id} steps`);
        assert.ok(g.avoid.length >= 2, `${g.id} avoid`);
        for (const age of ['child', 'adult', 'senior']) assert.ok(g.ageNotes[age].length >= 1, `${g.id} note for ${age}`);
        for (const need of g.needs) assert.ok(D.SPECIALITIES[need], `${g.id} needs unknown speciality ${need}`);
        if (g.severity === 'mild') assert.ok(g.doctorIf.length >= 2, `${g.id} doctorIf`);
    }
});

// ------------------------------------------------------------------ hospitals
const origin = { lat: 18.4636, lng: 73.8686 };
const node = (id, dLat, dLng, tags) => ({ type: 'node', id, lat: origin.lat + dLat, lon: origin.lng + dLng, tags });

test('A map record becomes a tidy hospital', () => {
    const h = L.normalizeHospital(node(1, 0.01, 0, {
        name: 'City Heart Institute', 'addr:street': 'Satara Road', 'addr:city': 'Pune', phone: '+91 20 1234 5678; +91 98xxxx',
        emergency: 'yes', beds: '120', opening_hours: '24/7', 'operator:type': 'private'
    }), origin);
    assert.equal(h.name, 'City Heart Institute');
    assert.equal(h.address, 'Satara Road, Pune');
    assert.equal(h.phone.dial, '+912012345678');
    assert.equal(h.emergency, 'yes');
    assert.equal(h.beds, 120);
    assert.equal(h.open24, true);
    same(h.specialities.map(s => s.key), ['cardiology']);
    near(h.straightKm, 1.11, 0.02);
});

test('Specialities come from the map tag or from the name', () => {
    const keys = (tags) => L.normalizeHospital(node(1, 0, 0.001, tags), origin).specialities.map(s => s.key);
    same(keys({ name: 'Sai Hospital', 'healthcare:speciality': 'orthopaedics;trauma' }).sort(), ['orthopaedics', 'trauma']);
    same(keys({ name: 'Rainbow Children Hospital' }), ['paediatrics']);
    same(keys({ name: 'Drishti Eye Care' }), ['ophthalmology']);
    same(keys({ name: 'Sharma ENT Hospital' }), ['ent']);
    same(keys({ name: 'Enterprise Hospital' }), []);              // "Ent" inside a word is not ENT
    same(keys({ name: 'Balaji Hospital' }), []);                  // not a children's hospital
    same(keys({ name: 'Station Street Hospital' }), []);
    same(keys({ name: 'Government General Hospital' }), ['general']);
    same(keys({ name: 'हृदय रुग्णालय', 'name:en': 'Hriday Hospital' }), ['cardiology']);
});

test('A name in another script falls back to the English name', () => {
    const h = L.normalizeHospital(node(1, 0, 0.001, { name: 'ससून रुग्णालय', 'name:en': 'Sassoon Hospital' }), origin);
    assert.equal(h.name, 'Sassoon Hospital');
});

test('A record with several names in one field shows the first one', () => {
    const h = L.normalizeHospital({ type: 'node', id: 7, lat: 18.52, lon: 73.85, tags: { amenity: 'hospital', name: 'Alliance Munot Hospital;munot hospital' } }, null);
    assert.equal(h.name, 'Alliance Munot Hospital');
    const plain = L.normalizeHospital({ type: 'node', id: 8, lat: 18.52, lon: 73.85, tags: { amenity: 'hospital', name: 'Naik Hospital, Pune' } }, null);
    assert.equal(plain.name, 'Naik Hospital, Pune', 'a comma is part of the name');
});

test('Records that are not hospitals are rejected', () => {
    assert.equal(L.normalizeHospital({ category: 'highway', type: 'bus_stop', lat: '18.46', lon: '73.86', name: 'Hospital Stop' }, origin), null);
    assert.equal(L.normalizeHospital({ type: 'node', id: 1, tags: { name: 'No coordinates' } }, origin), null);
    assert.ok(L.normalizeHospital({ category: 'amenity', type: 'hospital', osm_type: 'way', osm_id: 5, lat: '18.47', lon: '73.87', name: 'Real Hospital' }, origin));
});

test('List building: radius filter, duplicates and vets removed, nearest first', () => {
    const elements = [
        node(1, 0.020, 0, { name: 'Far Hospital' }),                                   // 2.2 km
        node(2, 0.005, 0, { name: 'Near Hospital' }),                                  // 0.56 km
        { type: 'way', id: 3, center: { lat: origin.lat + 0.0051, lon: origin.lng }, tags: { name: 'Near Hospital' } },   // duplicate
        node(4, 0.060, 0, { name: 'Outside Hospital' }),                               // 6.7 km
        node(5, 0.010, 0, { name: 'Pet Clinic and Animal Hospital' }),                 // veterinary
        node(6, 0.012, 0, {})                                                          // no name
    ];
    const built = L.buildHospitalList(elements, origin, 5);
    same(built.hospitals.map(h => h.name), ['Near Hospital', 'Hospital (name not on the map)', 'Far Hospital']);
    assert.equal(built.fetched, 5);         // the vet is not counted
    assert.equal(built.inRadius, 4);        // before the duplicate is removed
    assert.ok(built.hospitals.every(h => h.straightKm <= 5));
});

test('Road distance: applied, never below the straight line, used for sorting', () => {
    const { hospitals } = L.buildHospitalList([
        node(1, 0.010, 0, { name: 'A' }),       // 1.11 km straight
        node(2, 0.015, 0, { name: 'B' }),       // 1.67 km straight
        node(3, 0.020, 0, { name: 'C' })        // 2.22 km straight
    ], origin, 5);
    // A is behind a railway line: 3.9 km by road. C's snapped value is too small and is raised.
    const applied = L.applyRoadDistances(hospitals, [3900, 2100, 1000], [600, 300, 200]);
    assert.equal(applied, 3);
    const ranking = L.rankHospitals(hospitals);
    assert.equal(ranking.mode, 'road');
    same(ranking.sorted.map(h => h.name), ['B', 'C', 'A']);
    assert.ok(hospitals.every(h => h.roadKm >= h.straightKm));
    near(hospitals[2].roadKm, hospitals[2].straightKm, 1e-9);
});

test('Without road distances the list stays in straight-line order', () => {
    const { hospitals } = L.buildHospitalList([node(1, 0.02, 0, { name: 'A' }), node(2, 0.01, 0, { name: 'B' })], origin, 5);
    L.applyRoadDistances(hospitals, [null, null], null);
    const ranking = L.rankHospitals(hospitals);
    assert.equal(ranking.mode, 'straight');
    same(ranking.sorted.map(h => h.name), ['B', 'A']);
});

test('Partly measured list: unknown road distances are placed by their lower bound', () => {
    const { hospitals } = L.buildHospitalList([
        node(1, 0.010, 0, { name: 'A' }),       // 1.11 km straight, 3.9 km by road
        node(2, 0.015, 0, { name: 'B' }),       // 1.67 km straight, 2.1 km by road
        node(3, 0.030, 0, { name: 'C' })        // 3.34 km straight, road not measured
    ], origin, 5);
    L.applyRoadDistances(hospitals, [3900, 2100, null], [600, 300, null]);
    const ranking = L.rankHospitals(hospitals);
    assert.equal(ranking.mode, 'road');
    assert.equal(ranking.complete, false);
    // B (2.1) is certainly nearer than C (at least 3.34). A (3.9) may or may not be, so C keeps its lower bound.
    same(ranking.sorted.map(h => h.name), ['B', 'C', 'A']);
});

test('Recommendation: suitable hospitals for the condition and the age group', () => {
    const { hospitals } = L.buildHospitalList([
        node(1, 0.004, 0, { name: 'Netra Eye Hospital' }),
        node(2, 0.008, 0, { name: 'Sunrise Multispeciality Hospital', emergency: 'yes' }),
        node(3, 0.012, 0, { name: 'City Heart Institute' }),
        node(4, 0.006, 0, { name: 'Little Stars Children Hospital' }),
        node(5, 0.010, 0, { name: 'Bone and Joint Clinic Hospital' })
    ], origin, 5);
    const names = result => result.list.map(r => r.hospital.name);

    // Emergency: nearest suitable first; the eye, children's and bone hospitals are left out for an adult
    const heartAdult = L.recommendHospitals(hospitals, guide('chest-pain'), 'adult', 'straight');
    same(names(heartAdult), ['Sunrise Multispeciality Hospital', 'City Heart Institute']);

    // For a child the children's hospital is suitable and is the nearest
    const heartChild = L.recommendHospitals(hospitals, guide('chest-pain'), 'child', 'straight');
    assert.equal(names(heartChild)[0], 'Little Stars Children Hospital');

    // Not an emergency: the specialist comes before the nearer general hospital
    const sprain = L.recommendHospitals(hospitals, guide('sprain'), 'adult', 'straight');
    same(names(sprain).slice(0, 2), ['Bone and Joint Clinic Hospital', 'Sunrise Multispeciality Hospital']);

    const eye = L.recommendHospitals(hospitals, guide('eye-irritation'), 'adult', 'straight');
    assert.equal(names(eye)[0], 'Netra Eye Hospital');
});

// ------------------------------------------------------------------ text matching
test('Messages are matched to the right guide (English, Hinglish, Marathi)', () => {
    const expected = {
        'halka bukhar hai': 'mild-fever',
        'mild fever since morning': 'mild-fever',
        'tez bukhar aur kapkapi': 'high-fever',
        'sir dard ho raha hai': 'headache',
        'pet dard': 'stomach-ache',
        'loose motions since yesterday': 'loose-motions',
        'ulti ho rahi hai': 'vomiting',
        'cut on finger bleeding a little': 'minor-cut',
        'deep cut bleeding a lot': 'severe-bleeding',
        'chai gir gayi haath jal gaya': 'minor-burn',
        'nose bleeding': 'nosebleed',
        'chest pain and sweating': 'chest-pain',
        'gas pain in chest': 'chest-pain',                 // chest pain is never treated as only gas
        'burning in chest after food': 'acidity',
        'headache and slurred speech': 'stroke',           // the dangerous reading wins
        'saanp ne kata': 'snake-bite',
        'kutte ne kata': 'animal-bite',
        'chakkar aa raha hai': 'dizziness',
        'low blood pressure': 'dizziness',
        'heat stroke': 'heatstroke',
        'swollen lips after eating peanuts allergy': 'severe-allergy',
        'skin allergy itching': 'skin-rash',
        'doke dukhte': 'headache',
        'daant dard': 'toothache',
        'kabz': 'constipation',
        'moch aa gayi': 'sprain',
        'madhumakhi ne kata': 'insect-sting'
    };
    for (const [message, id] of Object.entries(expected)) {
        const choice = L.chooseGuide(message);
        assert.equal(choice.status, 'match', `"${message}" should match`);
        assert.equal(choice.guide.id, id, `"${message}"`);
    }
});

test('A vague message asks a clarifying question instead of guessing', () => {
    for (const [message, pair] of [['fever', 'mild-fever'], ['bleeding', 'minor-cut'], ['burn', 'minor-burn'], ['allergy', 'skin-rash']]) {
        const choice = L.chooseGuide(message);
        assert.equal(choice.status, 'ambiguous', `"${message}"`);
        assert.equal(choice.pair.mild, pair);
    }
    assert.equal(L.chooseGuide('tap water').status, 'none');
    assert.equal(L.chooseGuide('').status, 'none');
});

test('A thermometer reading decides between mild and high fever', () => {
    assert.equal(L.chooseGuide('fever 100').guide.id, 'mild-fever');
    assert.equal(L.chooseGuide('my son has 102 fever').guide.id, 'high-fever');
    assert.equal(L.chooseGuide('temperature 38.6 c').guide.id, 'high-fever');
    assert.equal(L.chooseGuide('bukhar 101').guide.id, 'high-fever');           // the line is 101 °F
    same(L.parseTemperature('fever 104'), { celsius: 40, fahrenheit: 104 });
    assert.equal(L.parseTemperature('my 38 year old father has fever'), null);  // an age, not a temperature
    assert.equal(L.parseTemperature('age 40 fever'), null);
    assert.equal(L.parseTemperature('fever for 3 days'), null);
});

// ------------------------------------------------------------------ chatbot
const ask = (message, context, action) => Chat.reply(message, Object.assign({ ageGroup: 'adult' }, context), action);
const types = result => result.blocks.map(b => b.type);

test('Chatbot: a problem gets its guide, with follow-up buttons', () => {
    const result = ask('halka bukhar hai');
    assert.equal(result.guideId, 'mild-fever');
    same(types(result), ['guide', 'chips']);
});

test('Chatbot: an emergency starts with "call 108"', () => {
    const result = ask('chest pain');
    assert.equal(result.blocks[0].type, 'alert');
    assert.match(result.blocks[0].text, /108/);
    assert.equal(result.guideId, 'chest-pain');
});

test('Chatbot: the age group is picked up from the message', () => {
    const result = ask('my 5 year old son has loose motions');
    assert.equal(result.ageGroup, 'child');
    assert.equal(result.blocks.find(b => b.type === 'guide').ageGroup, 'child');
    assert.equal(ask('dadi ko chakkar aa raha hai').ageGroup, 'senior');
});

test('Chatbot: follow-up questions use the previous guide', () => {
    const avoid = ask('what not to do', { lastGuideId: 'minor-burn' });
    assert.equal(avoid.blocks[0].view, 'avoid');
    const when = ask('when should i see a doctor', { lastGuideId: 'headache' });
    assert.equal(when.blocks[0].view, 'when');
    const senior = ask('for a senior', { lastGuideId: 'mild-fever' });
    assert.equal(senior.ageGroup, 'senior');
    assert.equal(senior.blocks.find(b => b.type === 'guide').guideId, 'mild-fever');
});

test('Chatbot: nearest hospitals, phone numbers, unknown questions', () => {
    const { hospitals } = L.buildHospitalList([node(1, 0.01, 0, { name: 'A Hospital' }), node(2, 0.02, 0, { name: 'B Hospital' })], origin, 5);
    const nearest = ask('nearest hospital', { hospitals, hasLocation: true });
    assert.equal(nearest.blocks.find(b => b.type === 'hospitals').items[0].id, hospitals[0].id);
    assert.match(ask('nearest hospital', { hasLocation: false }).blocks[0].text, /location/);
    same(ask('ambulance number').blocks.find(b => b.type === 'contacts').numbers.slice(0, 2), ['112', '108']);
    const unknown = ask('asdf qwer');
    assert.equal(unknown.unknown, true);
});

test('Chatbot: distress gets a helpline, not a first-aid guide', () => {
    const result = ask('i want to die');
    assert.equal(result.intent, 'distress');
    assert.ok(result.blocks.find(b => b.type === 'contacts').numbers.includes('14416'));
});

test('Chatbot: warning signs are flagged even without a matching guide', () => {
    const result = ask('blood in stool');
    assert.equal(result.blocks[0].type, 'alert');
});

test('Chatbot: a pressed button opens exactly that guide', () => {
    const result = ask('', {}, { guideId: 'burns', view: 'summary' });
    assert.equal(result.guideId, 'burns');
    assert.equal(result.blocks[0].type, 'alert');
});
