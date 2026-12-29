# Hospital Finder and Emergency Guidance System

[![checks](https://github.com/saachibiyani111-collab/Hospital-Finder/actions/workflows/checks.yml/badge.svg)](https://github.com/saachibiyani111-collab/Hospital-Finder/actions/workflows/checks.yml)

A web app for the first minutes of a medical problem in India. It finds the nearest hospitals by **road distance**, gives first-aid steps that change for a **child, an adult or a senior citizen**, and has a first-aid chat helper that works **without the internet**.

It was built as a Discrete Mathematics course project. The page shows the sets, relations, functions, logic and graphs behind every result it gives.

**Try it: <https://saachibiyani111-collab.github.io/Hospital-Finder/>** (allow location, or type your area).

![Hospitals near Shivajinagar, Pune: 204 hospitals within 5 km ranked by road distance, with the road route to the third one drawn on the map](docs/screenshots/hospitals.jpg)

*The live site with real map data. The first two hospitals are almost equally near in a straight line (80 m and 90 m), but the second is 400 m away by road.*

![The first-aid guide for severe bleeding: the call strip, a 10-minute clock, the step checklist and the advice for the chosen age group](docs/screenshots/guide.png)

## What it does

- **Hospitals near you.** Hospitals within 2, 5 or 10 km, nearest by road first, with the driving time and the straight-line distance beside it. Filters, sorting, a map, the road route to a hospital, directions and sharing. The page shows how accurate your location is and lets you correct it.
- **First aid for 36 problems.** 16 emergencies and 20 everyday problems. Each has steps to tick off, what not to do, when to see a doctor, and separate advice for a child, an adult and a senior citizen. Guides that need timing have a clock (20 minutes of cooling for a burn, 5 minutes for a seizure), and the CPR guide has a 110-beats-a-minute rhythm.
- **Emergency sheet (SOS).** Call 108 or 112, see the nearest suitable hospital, send your location by WhatsApp, SMS or copy, and start a life-saving guide, all from one sheet.
- **Chat helper.** Understands English, Hinglish and some Marathi ("halka bukhar hai", "pet dard"). It answers from the guides with no internet and no API key. Gemini is an optional extra for questions outside the guides.
- **Emergency numbers in India,** with the ones for children or senior citizens brought forward when that age group is chosen.

<p>
  <img src="docs/screenshots/first-aid.png" width="64%" align="top" alt="The grid of the 16 emergency guides, each with a Call 108 or Doctor today tag for the chosen age group">
  <img src="docs/screenshots/chat.png" width="31%" align="top" alt="The chat helper answering &quot;halka bukhar hai&quot; with the steps of the mild fever guide">
</p>

*Left: the 16 emergencies, with the urgency for the chosen age group. Right: the chat helper answering "halka bukhar hai".*

![Three phone screens: the first-aid guides, the CPR guide with the compression beat running, and the emergency numbers in dark mode](docs/screenshots/phone.png)

## The discrete mathematics inside

The page has a section called *The discrete maths behind these results*. It prints the values below from what is on the screen at that moment.

| Topic | In the app | In the code |
|---|---|---|
| **Sets** | H = hospital records received from the map, N = those within the radius, S = those left after the search and the filters, so S ⊆ N ⊆ H. Every filter is a set. Switching filters on takes an intersection, and the page prints the expression with its count, for example S = N ∩ Emergency department ∩ Open 24 hours | `buildHospitalList` in `logic.js`, `visibleHospitals` in `script.js` |
| **Relations** | Needs ⊆ Conditions × Specialities (68 pairs, stored as data). Offers ⊆ Hospitals × Specialities (built from the map). A hospital suits a condition when some speciality links the two: Suitable(c, h) ⇔ ∃ s : (c, s) ∈ Needs ∧ (h, s) ∈ Offers | `data.js`, `suitability` in `logic.js` |
| **Functions** | g : Age → { Child, Adult, Senior citizen }, which is total and onto but not one-to-one. d, the Haversine straight-line distance. u, the urgency level | `ageGroupFromAge`, `haversineKm`, `urgencyFor` |
| **Propositional logic** | Urgency level = min(3, severity + vulnerable), which is the same as Emergency ⇔ Critical ∨ (Serious ∧ Vulnerable). The tests check the rule against its truth table for all 108 pairs of condition and age group | `urgencyFor`, `tests/logic.test.mjs` |
| **Graphs** | The road network is a weighted graph, and the road distance to a hospital is the length of a shortest path in it. The OSRM routing service computes the shortest paths. This project does not implement a shortest-path algorithm itself: it sorts the hospitals by that weight and checks that the road is never shorter than the straight line | `rankHospitals`, `applyRoadDistances` |

![The maths panel of the live site: the sets H, N and S with their sizes, the relations, the functions, the urgency truth table and the graph fact, all with live values](docs/screenshots/maths.jpg)

*The maths panel on the live site, for the hospital list shown above: 228 records received, 204 hospitals after removing duplicates. The road is on average 1.86 times the straight line there.*

![The mild fever guide for a senior citizen, marked "See a doctor today"](docs/screenshots/age-rule.png)

*The urgency rule at work. Mild fever is a mild condition (score 1). For an adult the level stays 1, home care. A senior citizen is at higher risk (+1), so the level is 2: see a doctor today.*

The full write-up, with every algorithm and the questions likely in a viva, is in [PROJECT_METHODOLOGY_AND_ALGORITHMS.md](PROJECT_METHODOLOGY_AND_ALGORITHMS.md).

## Run it

You need Node.js 20 or newer. There is nothing to install with npm.

Open a terminal **inside the project folder** (the one that holds `package.json`) and run:

```powershell
npm start
```

If npm says it cannot find `package.json`, you are one folder too high. Go into the project folder with `cd` first.

Then open <http://127.0.0.1:3000> in Chrome or Edge and allow location access.

Open the app through that address, not by double-clicking `index.html`. The map and the location service work best from `http://127.0.0.1`.

If the terminal says that port 3000 is already in use, the app may already be running in another terminal. To use another port, put `PORT=3001` in a file named `.env` and start again.

VS Code Live Server also works: start Live Server (port 5500). Keep `npm start` running in a terminal only if you want Gemini answers in the chat.

## On a phone, and without the internet

- **A phone needs https.** Phone browsers share location only on `https` pages, so on a phone use the live link at the top of this page. The app is a plain static site: GitHub Pages serves this repository as it is. Only the optional Gemini part needs `server.mjs`.
- **It opens without the internet after one visit.** The browser keeps a copy of the app (`sw.js`). With no connection the guides, the chat helper and the emergency numbers work as usual. Hospitals and the map need the internet; the page shows the hospital list it saved earlier and says when it was saved.
- **It can be installed.** On a phone, choose *Add to Home screen* in the browser menu. On Android, pressing and holding the icon offers shortcuts to the CPR, choking and severe bleeding guides.
- **Every guide has its own address,** for example `…/#guide/choking`, so a guide can be bookmarked or sent to someone. The Back button closes a guide instead of leaving the app.
- **The clocks keep real time.** They are worked out from the time of day, so they stay right if the phone locks its screen or you switch to another app. While a clock or the compression beat is running, the app asks the phone to keep the screen on.

## How it is checked

| Command | What it checks | Size |
|---|---|---|
| `npm test` | The distance formula, the age and urgency rules, hospital ranking and recommendation, the chatbot. That the app's files fit together (the offline list, the install manifest, the security policy). The local server: the `.env` file and anything outside the project folder are never served, and the chat endpoint refuses malformed requests | 51 tests, no browser and no internet needed |
| `npm run test:browser` | Every screen in a real browser: the hospital list with each map service failing in turn, location, all 36 guides for all 3 age groups, both clocks with the time moved forward as if the phone had been locked, the emergency sheet, the chat, the Back button, the app on a public file server and with the connection cut, keyboard use, and an accessibility check (axe-core, WCAG 2.1 levels A and AA) of 17 states in every colour theme, light and dark, desktop and phone | 88 checks |

Both run on GitHub for every push (the badge at the top).

The browser tests need two npm packages, kept apart from the app in `tests/browser/`. To run them yourself:

```powershell
cd tests/browser
npm install
npx playwright install chromium
npm test
```

The browser tests replace the public map services with stand-ins that return made-up hospitals, so the result is the same on every run and no outside server is loaded. They show that the app handles the answers and the failures correctly. They do not show that the public servers are up. The live site was checked by hand against the real services: the area search, the hospital list, road distances, the route and the map.

## When something fails

| Situation | What the user sees |
|---|---|
| Location blocked or unavailable | A box to type the area, and a pin that can be dragged |
| Location is rough (a laptop with no GPS) | A warning that distances may be wrong, and how to fix it |
| The hospital service does not answer | A backup search, with a notice that some hospitals may be missing and "Try again". If that fails too, the list saved in the browser with the time it was saved |
| The place search fails once | It is tried a second time by itself. If it fails again, the page says so |
| The routing service does not answer | Straight-line distances, labelled as such, with "Try again" |
| No hospital within the radius | A button to search a wider radius |
| No internet at all | The app still opens (after one earlier visit). Guides, chat and numbers work |
| Gemini not set up, or failing | The built-in assistant answers |

## The chatbot works without a key

The chat has two layers.

1. **Built-in assistant** (`chatbot.js`). It answers from the 36 first-aid guides, understands English, Hinglish and some Marathi, picks up the age from the message, lists the nearest hospitals and shows emergency numbers. It needs no internet and no API key.
2. **Gemini** (optional). If `.env` holds a `GEMINI_API_KEY` and `npm start` is running, questions that the built-in assistant has no guide for are sent to Gemini. If Gemini fails, the built-in reply is shown.

To use Gemini, create a key in [Google AI Studio](https://aistudio.google.com/apikey), copy `.env.example` to a new file named `.env`, and put the key in it:

```
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=3000
```

Keep `.env` private. Do not upload it to GitHub or share the project folder with the key inside. `.gitignore` already leaves it out of Git, and the server never sends that file to a browser. The Gemini helper is only looked for when the page is opened on your own computer; a public copy of the app makes no such request.

## Getting an accurate location

- **Laptop or desktop.** These have no GPS. The browser guesses from Wi-Fi or the internet connection and can be wrong by several kilometres. The app shows how accurate the reading is and warns when it is rough.
- **Fix it in two ways.** Drag the blue pin on the map to where you are, or press **Change location** and type your area. The app remembers a location you set for 12 hours.
- **Windows.** Turn on *Settings → Privacy & security → Location*, and keep Wi-Fi on. Without it Chrome only gets a rough position.
- **Phone.** A phone gives a reading accurate to a few metres. See *On a phone, and without the internet* above.

## Change the colours

The default theme is Royal blue. To start in another theme, change `data-theme` in the first line of `index.html`:

```html
<html lang="en" data-theme="royal" data-mode="light">
```

Use `royal`, `indigo` or `blue`, and `light` or `dark`. A colour you pick from the palette button is remembered in that browser and wins over this line. All colours are listed once at the top of `style.css` (section 1), so a colour can be changed in one place.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page structure, and the security policy that says which scripts may run and which services the page may talk to |
| `style.css` | All styling |
| `theme.js` | Applies the saved colours before the page is drawn |
| `data.js` | Facts only: age groups, urgency levels, specialities, 36 first-aid guides, emergency numbers |
| `logic.js` | Calculations and decisions: Haversine distance, age function, urgency rule, hospital ranking, text matching |
| `chatbot.js` | The built-in chat assistant |
| `script.js` | Connects everything to the page: location, map, lists, guide pages, chat window |
| `sw.js` | Keeps a copy of the app in the browser so it opens without the internet |
| `manifest.webmanifest`, `icons/` | Let a phone install the app on its home screen |
| `server.mjs` | Small local server. Serves the files and forwards chat questions to Gemini so the key stays on your computer |
| `tests/` | `logic.test.mjs`, `app-files.test.mjs` and `server.test.mjs` (run by `npm test`), and the browser tests in `tests/browser/` |
| `vendor/` | Leaflet map library, Font Awesome icons and the two fonts, stored locally so the page does not depend on a CDN |
| `PROJECT_METHODOLOGY_AND_ALGORITHMS.md` | Methods, algorithms and the discrete mathematics used |

## Where the data comes from

| Data | Source |
|---|---|
| Hospitals (name, position, speciality, phone) | OpenStreetMap, read through the Overpass API. Nominatim is the backup |
| Road distance, driving time and the route line | OSRM routing service, which runs on OpenStreetMap roads |
| Place names and area search | Nominatim |
| Map picture | OpenStreetMap tiles shown with Leaflet |
| Directions | Opens Google Maps with your position and the hospital |

OpenStreetMap is edited by volunteers, so some hospitals may be missing or lack details. The app shows only what the map holds. It does not show live bed availability because no public source provides it. Driving times assume free-flowing roads; there is no traffic data.

The public Overpass, Nominatim and OSRM servers are free shared services. They can be slow or busy, and they are meant for light use such as a demo.

## Before a demo

1. Run `npm start`, open the page and allow location.
2. Read the accuracy line under the place name. If it says more than about 100 m, drag the blue pin to your real position.
3. Check that the first hospital's road distance is close to what Google Maps shows when you press **Directions**.
4. Press **Route** on a hospital to draw the road route on the map.
5. Switch between Child, Adult and Senior citizen and open *Mild fever* to show the change.
6. Open *Small burn or scald*, tick a step and start the 20-minute clock. Open *Unresponsive or not breathing* and start the CPR beat.
7. Press **SOS** to show the emergency sheet.
8. Open the chat and try `halka bukhar hai`, `my 5 year old has loose motions`, `nearest hospital`.
9. Open a guide and press the browser's Back button: the guide closes and the page stays.
10. Switch on two filters and scroll to the maths panel: it prints S = N ∩ … with the count.

To show a clock reaching zero without waiting 20 minutes, open the browser console (F12) and type `HospitalFinder.CONFIG.TIMER_SPEED = 60` before starting the clock. A minute then passes every second. Reload the page to go back to real time.

## Privacy

To find hospitals, the app sends your coordinates to the OpenStreetMap services (Overpass, Nominatim) and to the OSRM routing service. Nothing is stored on any server of ours. A location you set by hand, the chosen age group, the colour theme and the last hospital list are kept in this browser only (local storage), and so is the copy of the app that lets it open without the internet. Your location is shared with another person only when you press a Share, WhatsApp, SMS or Copy button yourself. Chat messages leave the computer only when Gemini is set up and the built-in assistant has no guide for the question.

## Important

The first-aid text is general guidance based on standard first-aid practice. It has not been reviewed by a doctor for this project. It is not a diagnosis and does not replace a doctor. In an emergency in India call 108 (ambulance) or 112.

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database Licence. Routing by [OSRM](https://project-osrm.org/).
- [Leaflet](https://leafletjs.com/) map library, [Font Awesome Free](https://fontawesome.com/) icons, and the Barlow Semi Condensed and Mukta fonts. Their licences are in `vendor/`.
