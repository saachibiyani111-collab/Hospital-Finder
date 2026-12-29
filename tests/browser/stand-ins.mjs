/*
 * Stand-ins for the public map services (Overpass, Nominatim, OSRM, map tiles).
 *
 * The browser tests must give the same result every time and must not load
 * the free public servers, so every request the page makes to them is
 * answered here instead. The hospitals below are TEST DATA with made-up
 * names and details, placed around the centre of Pune. They include the
 * awkward cases the app has to handle: the same building mapped twice, a
 * veterinary hospital, a record without a name, a name in Devanagari, and a
 * name that contains HTML.
 */

export const HOME = { latitude: 18.5204, longitude: 73.8567, accuracy: 18 };

const hospital = (id, name, lat, lon, tags = {}) => ({ type: 'node', id, lat, lon, tags: { amenity: 'hospital', name, ...tags } });

export const HOSPITALS = [
    hospital(101, 'City General Hospital', 18.5236, 73.8610, {
        emergency: 'yes', phone: '+91 20 5550 0101', opening_hours: '24/7', beds: '320',
        'operator:type': 'government', 'addr:street': 'Station Road', 'addr:city': 'Pune'
    }),
    hospital(102, 'Sunrise Heart Institute', 18.5311, 73.8477, { 'healthcare:speciality': 'cardiology', phone: '020 5550 0102', emergency: 'yes' }),
    hospital(103, 'Little Stars Children Hospital', 18.5122, 73.8504, { 'healthcare:speciality': 'paediatrics', phone: '020-5550-0103' }),
    hospital(104, 'Riverbank Eye Hospital', 18.5167, 73.8689, { 'healthcare:speciality': 'ophthalmology' }),
    hospital(105, 'Deccan Multispeciality Hospital', 18.5089, 73.8412, {
        emergency: 'yes', opening_hours: '24/7', beds: '150', 'addr:street': 'Karve Road', 'addr:suburb': 'Deccan', 'addr:city': 'Pune'
    }),
    hospital(106, 'Shanti Maternity Home', 18.5298, 73.8703, { phone: '9000000106' }),
    hospital(107, 'आरोग्य रुग्णालय', 18.5013, 73.8601, { 'name:en': 'Arogya Hospital', emergency: 'no' }),
    hospital(108, '', 18.5251, 73.8532, {}),                                                   // no name on the map
    hospital(109, 'City General Hospital', 18.52362, 73.86103, {}),                            // the same building mapped twice
    hospital(110, 'Paws Veterinary Hospital', 18.5190, 73.8590, { amenity: 'veterinary' }),    // not for people
    hospital(111, '<img src=x onerror="window.__xss=1">Trust Hospital & Research "Centre"', 18.5275, 73.8421, {
        phone: '020 5550 0111', 'addr:street': '<b>Lane 4</b>'
    }),
    hospital(112, 'Hilltop Orthopaedic Hospital', 18.5381, 73.8650, { 'healthcare:speciality': 'orthopaedics', beds: '60' }),
    hospital(113, 'Lakeside Hospital', 18.4950, 73.8300, { emergency: 'yes' }),
    hospital(114, 'Green Park Hospital', 18.5460, 73.8850, {}),
    hospital(115, 'Far Away Hospital', 18.5900, 73.9400, {})                                   // about 11 km away
];

/** Road distance in the stand-in world: this many times the straight line. */
export const ROAD_FACTOR = 1.38;
const SPEED_M_PER_S = 7.5;        // about 27 km/h

const EARTH_KM = 6371.0088;
const rad = Math.PI / 180;
export function straightKm(a, b) {
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_KM * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

// a 1 x 1 pale grey picture, used for every map tile
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48eYjAAWFAsaIxHAXAAAAAElFTkSuQmCC', 'base64');

const PLACES = [
    { place_id: 1, lat: '18.5074', lon: '73.8077', suburb: 'Kothrud' },
    { place_id: 2, lat: '18.5590', lon: '73.7868', suburb: 'Baner' }
];

/**
 * Installs the stand-ins on a browser context.
 *
 * Returns { calls, fail, hospitals }:
 *   calls      how often each service was asked, and any request to an address nobody expected
 *   fail       a Set; add 'overpass', 'nominatim', 'router' or 'tiles' to make that service stop answering,
 *              or 'nominatim-once' to make the next search fail and the one after it answer
 *   hospitals  the records the hospital services return (replace the array's contents to change them)
 *
 * options.ownHosts names the hosts the app itself is served from (requests to them are not touched).
 */
export async function standIns(context, options = {}) {
    const fail = new Set(options.fail ?? []);
    const ownHosts = options.ownHosts ?? ['127.0.0.1', 'localhost'];
    const hospitals = (options.hospitals ?? HOSPITALS).slice();
    const calls = { overpass: 0, nominatimReverse: 0, nominatimSearch: 0, table: 0, route: 0, tiles: 0, other: [] };
    const json = (route, body) => route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body)
    });

    // Overpass: every hospital record inside the circle that was asked for
    await context.route(/\/api\/interpreter\?/, route => {
        calls.overpass += 1;
        if (fail.has('overpass')) return route.abort();
        const around = decodeURIComponent(route.request().url()).match(/around:(\d+),([\d.-]+),([\d.-]+)/);
        const origin = { lat: Number(around[2]), lng: Number(around[3]) };
        const radiusKm = Number(around[1]) / 1000;
        return json(route, { elements: hospitals.filter(h => straightKm(origin, { lat: h.lat, lng: h.lon }) <= radiusKm) });
    });

    // Nominatim: the name of a place, and searches (for an area, or for hospitals when Overpass is down)
    await context.route(/nominatim\.openstreetmap\.org\/reverse/, route => {
        calls.nominatimReverse += 1;
        if (fail.has('nominatim')) return route.abort();
        const url = new URL(route.request().url());
        const near = (lat, lon) => Math.abs(Number(url.searchParams.get('lat')) - lat) < 0.02 && Math.abs(Number(url.searchParams.get('lon')) - lon) < 0.02;
        const place = PLACES.find(p => near(Number(p.lat), Number(p.lon)));
        const suburb = place ? place.suburb : 'Shivajinagar';
        return json(route, { display_name: `${suburb}, Pune, Maharashtra, India`, address: { suburb, city: 'Pune', state: 'Maharashtra', country: 'India' } });
    });
    await context.route(/nominatim\.openstreetmap\.org\/search/, route => {
        calls.nominatimSearch += 1;
        if (fail.has('nominatim')) return route.abort();
        if (fail.delete('nominatim-once')) return route.abort();        // refuses one request, then answers again
        const params = new URL(route.request().url()).searchParams;
        const query = params.get('q') ?? '';
        if (query === 'hospital') {
            // the backup hospital search: Nominatim's own record format, inside the box that was asked for
            const [west, north, east, south] = (params.get('viewbox') ?? '').split(',').map(Number);
            return json(route, hospitals
                .filter(h => h.lon >= west && h.lon <= east && h.lat <= north && h.lat >= south)
                .map(h => ({
                    osm_type: 'node', osm_id: h.id, lat: String(h.lat), lon: String(h.lon), name: h.tags.name,
                    category: 'amenity', type: h.tags.amenity === 'veterinary' ? 'veterinary' : 'hospital',
                    address: { road: h.tags['addr:street'], city: h.tags['addr:city'] }, extratags: h.tags
                })));
        }
        if (/nowhere/i.test(query)) return json(route, []);
        return json(route, PLACES.map(p => ({
            place_id: p.place_id, lat: p.lat, lon: p.lon, name: query, category: 'place', type: 'suburb',
            display_name: `${query}, ${p.suburb}, Pune, Maharashtra, India`, address: { suburb: p.suburb, city: 'Pune' }
        })));
    });

    // OSRM: distances for a list of hospitals, and one drawn route
    const points = url => decodeURIComponent(new URL(url).pathname).split('/driving/')[1].split(';').map(pair => {
        const [lng, lat] = pair.split(',').map(Number);
        return { lat, lng };
    });
    await context.route(/\/table\/v1\/driving\//, route => {
        calls.table += 1;
        if (fail.has('router')) return route.abort();
        const [origin, ...rest] = points(route.request().url());
        const metres = rest.map(p => Math.round(straightKm(origin, p) * 1000 * ROAD_FACTOR));
        return json(route, { code: 'Ok', distances: [metres], durations: [metres.map(m => Math.round(m / SPEED_M_PER_S))] });
    });
    await context.route(/\/route\/v1\/driving\//, route => {
        calls.route += 1;
        if (fail.has('router')) return route.abort();
        const [from, to] = points(route.request().url());
        const metres = Math.round(straightKm(from, to) * 1000 * ROAD_FACTOR);
        const corner = [to.lng, from.lat];              // an L-shaped "road"
        return json(route, {
            code: 'Ok',
            routes: [{ distance: metres, duration: Math.round(metres / SPEED_M_PER_S), geometry: { type: 'LineString', coordinates: [[from.lng, from.lat], corner, [to.lng, to.lat]] } }]
        });
    });

    await context.route(/tile\.openstreetmap\.org\//, route => {
        calls.tiles += 1;
        if (fail.has('tiles')) return route.abort();
        return route.fulfill({ status: 200, contentType: 'image/png', body: TILE });
    });

    // Anything else that leaves the computer is a surprise: refuse it and write it down.
    await context.route(url => !ownHosts.includes(url.hostname) && !url.protocol.startsWith('file'), route => {
        const url = route.request().url();
        if (/\/api\/interpreter\?|nominatim\.openstreetmap\.org|\/driving\/|tile\.openstreetmap\.org/.test(url)) return route.fallback();
        calls.other.push(url.slice(0, 160));
        return route.abort();
    });

    return { calls, fail, hospitals };
}
