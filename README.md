# Hospital Finder and Emergency Guidance System

A web app that finds the nearest hospitals by road distance, gives first-aid steps for a child, an adult or a senior citizen, and has a first-aid chatbot. Built as a Discrete Mathematics course project.

## Run it

You need Node.js 20 or newer. There is nothing to install with npm.

Open a terminal **inside the `Hospital finder` folder** (the one that holds `package.json`) and run:

```powershell
npm start
```

If npm says it cannot find `package.json`, you are one folder too high. Run `cd "Hospital finder"` first.

Then open <http://127.0.0.1:3000> in Chrome or Edge and allow location access.

Open the app through that address, not by double-clicking `index.html`. The map and the location service work best from `http://127.0.0.1`.

VS Code Live Server also works: start Live Server (port 5500). Keep `npm start` running in a terminal only if you want Gemini answers in the chat.

## What the app can do

**Hospitals**
- Finds hospitals within 2, 5 or 10 km and ranks them by road distance, with driving time and the straight-line distance for comparison.
- Shows how accurate your location is. You can drag the pin or type your area to correct it.
- Quick facts: how many hospitals, the nearest by road, the fastest drive, how many list an emergency department.
- Filters (emergency department, open 24 hours, government, has phone, speciality) and sorting (nearest, fastest, name).
- **Route** draws the road route to a hospital on the map. **Directions** opens Google Maps. **Share** sends the hospital's details.

**First aid**
- 16 emergencies and 20 everyday problems, each with separate advice for a child, an adult and a senior citizen.
- On each guide: tick off the steps, **Listen** reads them aloud, **Print**, **Share**.
- A clock on guides that need timing (for example 20 minutes of cooling for a burn, 5 minutes for a seizure) and a 110-beats-a-minute rhythm for chest compressions.

**Emergency help (SOS button)**
- Call 108 or 112, see the nearest suitable hospital, send your location by WhatsApp, SMS or copy, and open the life-saving guides in one tap.

**Chat helper**
- Understands English, Hinglish and some Marathi. Works without the internet. Gemini is an optional extra.

**Look**
- Three colour themes and dark mode from the palette button in the top bar. An app-style bar at the bottom on phones.

## Change the colours

The default theme is Royal blue. To start in another theme, change `data-theme` in the first line of `index.html`:

```html
<html lang="en" data-theme="royal" data-mode="light">
```

Use `royal`, `indigo` or `blue`, and `light` or `dark`. A colour you pick from the palette button is remembered in that browser and wins over this line. All colours are listed once at the top of `style.css` (section 1), so a shade can be changed in one place.

## Run the tests

```powershell
npm test
```

This runs 29 checks on the distance formula, the age and urgency rules, hospital ranking and the chatbot. They need no internet.

## The chatbot works without a key

The chat has two layers.

1. **Built-in assistant** (`chatbot.js`). It answers from the 36 first-aid guides, understands English, Hinglish and some Marathi, picks up the age from the message, lists the nearest hospitals and shows emergency numbers. It needs no internet and no API key.
2. **Gemini** (optional). If `.env` holds a `GEMINI_API_KEY` and `npm start` is running, questions that the built-in assistant has no guide for are sent to Gemini. If Gemini fails, the built-in reply is shown.

To use Gemini, create a key in [Google AI Studio](https://aistudio.google.com/apikey) and put it in `.env`:

```
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=3000
```

Keep `.env` private. Do not upload it to GitHub or share the project folder with the key inside. `.gitignore` already leaves it out of Git.

## Getting an accurate location

- **Laptop or desktop.** These have no GPS. The browser guesses from Wi-Fi or the internet connection and can be wrong by several kilometres. The app shows how accurate the reading is and warns when it is rough.
- **Fix it in two ways.** Drag the blue pin on the map to where you are, or press **Change location** and type your area. The app remembers a location you set for 12 hours.
- **Windows.** Turn on *Settings → Privacy & security → Location*, and keep Wi-Fi on. Without it Chrome only gets a rough position.
- **Phone.** A phone gives a reading accurate to a few metres, but phone browsers share location only on `https` pages. To demo on a phone, host the folder on any https static host (GitHub Pages, Netlify). The app runs as a plain static site; only the Gemini part needs `server.mjs`. Never upload `.env`.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page structure |
| `style.css` | All styling |
| `data.js` | Facts only: age groups, urgency levels, specialities, 36 first-aid guides, emergency numbers |
| `logic.js` | Calculations and decisions: Haversine distance, age function, urgency rule, hospital ranking, text matching |
| `chatbot.js` | The built-in chat assistant |
| `script.js` | Connects everything to the page: location, map, lists, guide pages, chat window |
| `server.mjs` | Small local server. Serves the files and forwards chat questions to Gemini so the key stays on your computer |
| `tests/logic.test.mjs` | Automated tests |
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

OpenStreetMap is edited by volunteers, so some hospitals may be missing or lack details. The app shows only what the map holds. It does not show live bed availability because no public source provides it.

## Before a demo

1. Run `npm start`, open the page and allow location.
2. Read the accuracy line under the place name. If it says more than about 100 m, drag the blue pin to your real position.
3. Check that the first hospital's road distance is close to what Google Maps shows when you press **Directions**.
4. Press **Route** on a hospital to draw the road route on the map.
5. Switch between Child, Adult and Senior citizen and open *Mild fever* to show the change.
6. Open *Small burn or scald*, tick a step and start the 20-minute clock. Open *Unresponsive or not breathing* and start the CPR beat.
7. Press **SOS** to show the emergency sheet.
8. Open the chat and try `halka bukhar hai`, `my 5 year old has loose motions`, `nearest hospital`.

## Privacy

To find hospitals, the app sends your coordinates to the OpenStreetMap services (Overpass, Nominatim) and to the OSRM routing service. Nothing is stored on any server of ours. A location you set by hand, the chosen age group, the colour theme and the last hospital list are kept in this browser only (local storage). Your location is shared with another person only when you press a Share, WhatsApp, SMS or Copy button yourself. Chat messages leave the computer only when Gemini is set up and the built-in assistant has no guide for the question.

## Important

The first-aid text is general guidance based on standard first-aid practice. It is not a diagnosis and does not replace a doctor. In an emergency in India call 108 (ambulance) or 112.
