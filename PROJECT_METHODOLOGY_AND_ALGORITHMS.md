# Hospital Finder and Emergency Guidance System

## Methodology, algorithms and discrete mathematics

This document describes the project exactly as the code works today. Every formula and rule below can be found in `logic.js`, `data.js` or `chatbot.js`, and the main ones are checked by `npm test`.

---

## 1. What the app does

1. Finds where the user is, shows how accurate that position is, and lets the user correct it.
2. Lists hospitals within 2, 5 or 10 km, nearest by **road distance** first, with the straight-line distance beside it. The list can be filtered and sorted, and the road route to a hospital can be drawn on the map.
3. Gives first-aid guidance for 36 problems (16 emergencies and 20 everyday problems) that changes with the age group: child, adult or senior citizen. Guides have a step checklist, a clock for timed steps, a chest-compression rhythm, and can be read aloud, printed and shared.
4. Recommends hospitals that suit the problem and the age group.
5. Answers questions in a chatbot that works without the internet.
6. Has an emergency sheet (SOS): call 108 or 112, nearest suitable hospital, send your location, life-saving guides.
7. Shows Indian emergency numbers.

## 2. Changes made after the review

| Review comment | What was wrong | What was done |
|---|---|---|
| UI | Heavy inline styles, all-capitals text, no map | New design in `style.css`: royal blue and white, hospital cards with a kilometre-stone distance marker, a live map with the route line, a quick-facts strip, filters and sorting. Triage colours (red, amber, green) always carry words too. Three colour themes and dark mode. On phones there is an app-style bar at the bottom. Icons, fonts and the map library are stored locally |
| Location accuracy | The app used the first reading the browser gave. On a laptop that reading can be several km off, and the page gave no sign of it | The app listens for up to 12 seconds and keeps the most accurate reading. It shows the accuracy in metres, warns when the reading is rough, and lets the user drag a pin or type an area. It also shows the place name so the user can see if it is right |
| Wrong distance | Only the straight-line (Haversine) distance was shown, which is always shorter than the road. It was also measured from an inaccurate position | The list now shows road distance and driving time from the OSRM routing service, and the straight-line distance for comparison. If the routing service fails, the page says clearly that the distances are straight-line |
| Three categories | None | Child (0–12), Adult (13–59), Senior citizen (60+). The choice changes the advice, the urgency level, the hospitals recommended, the helplines highlighted and the chatbot's answers |
| First aid for normal problems | Only 9 emergencies | 20 everyday problems added: mild fever, cold and cough, sore throat, headache, acidity, loose motions, vomiting, stomach ache, constipation, small cut, small burn, nosebleed, sprain, insect bite, dehydration, dizziness, toothache, eye irritation, skin rash, body ache. Each has home-care steps, what not to do, when to see a doctor, and a note for each age group |
| Chatbot | Needed a Gemini key and a running server, so it failed without them | A built-in assistant answers from the guides with no internet. Gemini is used only for questions outside the guides, and the built-in reply is the fallback |

Corrections to the old content:

- The poison helpline is now the National Poisons Information Centre number, 1800 116 117.
- The advice to give activated charcoal was removed. Choking now starts with back blows.
- 112 and the helplines for children (1098) and senior citizens (14567) were added.
- The old page showed a "bed availability" line for every hospital although no such data existed. It was removed. A bed count is shown only when OpenStreetMap lists one.
- The old code labelled every hospital "general, emergency" when the map gave no speciality, so the specialist filter matched every hospital. Now a speciality is shown only when the map lists it or the hospital's name shows it, and unknown is treated as unknown.
- Hospital names were placed into the page without escaping. They are now escaped, so a name containing HTML cannot change the page.

Improvements made before the project was published on GitHub:

- **Clocks keep real time.** The burn and seizure clocks are worked out from the time of day, so they stay right when the phone locks its screen or the tab is in the background. While a clock or the compression beat runs, the screen is kept on. (5.7)
- **The app opens without the internet** after one visit, and can be installed on a phone's home screen. (5.8)
- **The Back button closes a guide** instead of leaving the app, and every guide has an address that can be sent as a link. (5.7)
- **Keyboard and screen readers.** Pressing a button no longer throws the keyboard back to the top of the page: after "Show more", a filter, a ticked step, a closed guide and the like, the focus is where the user needs it. The tabs answer to the arrow keys. Each hospital's buttons say which hospital they are for. The two colour-contrast and labelling findings of an automated accessibility check were fixed.
- **The maths panel always prints the right expression for S.** With a name search or a speciality chosen as well as a quick filter, it used to print only the quick filters next to a count that included all of them. (4.1)
- **A second lock against harmful map data:** a Content-Security-Policy. (5.9)
- **A public copy of the app makes no request to the Gemini helper,** which only ever runs on the user's own computer.
- **Tests:** from 29 to 51, plus 88 checks in a real browser. (8)
- **Published on GitHub Pages,** so the app opens from a link on a phone, where location needs `https`. The real services showed three more cases, all handled now: a hospital stored with several names in one field shows the first name only; when the main hospital service is refused and the shorter backup list is used, the page says that some hospitals may be missing (in one trial the backup gave 42 hospitals where the main service gives 204); and a place search that fails once is tried again by itself.

## 3. How the code is organised

```
index.html     page structure
theme.js       applies the saved colours before the page is drawn
style.css      design
data.js        FACTS       sets and relations as plain data
logic.js       DECISIONS   pure functions, no page access, fully testable
chatbot.js     DIALOGUE    turns a message into an answer description
script.js      PAGE        location, map, lists, guide pages, chat window
sw.js          keeps a copy of the app in the browser, so it opens without the internet
manifest.webmanifest, icons/     let a phone install the app on its home screen
server.mjs     optional local server for the Gemini key
tests/         51 automated tests for the rules, the files and the local server
tests/browser/ 88 checks that drive the page in a real browser
```

Data, logic and page code are kept apart on purpose. `logic.js` never touches the page, so each rule can be tested on its own and explained on its own.

External services used at run time:

| Service | Used for | If it fails |
|---|---|---|
| Browser Geolocation API | Position and its accuracy | The user types an area or drags the pin |
| Overpass API (OpenStreetMap) | Hospitals within the radius | Nominatim search is tried (at most 50 places, so the page says that some hospitals may be missing), then the list saved in the browser |
| OSRM routing service | Road distance and driving time | Straight-line distance, clearly labelled |
| Nominatim | Place name, area search | Coordinates are shown instead |
| Google Gemini (optional) | Chat questions outside the guides | Built-in reply |

---

## 4. Discrete mathematics in the project

The page has a section called "The discrete maths behind these results" that prints the values below live.

### 4.1 Sets

| Symbol | Meaning | In the code |
|---|---|---|
| H | all hospital records received from the map | `built.fetched` |
| N = { h ∈ H : d(u, h) ≤ r } | hospitals within radius r of the user u | `buildHospitalList` |
| S ⊆ N | hospitals left after the name search, the speciality filter and the quick filters | `visibleHospitals` |
| E, O, G, T ⊆ N | quick filters: has an emergency department, open 24 hours, government, has a telephone number | `FILTERS` |
| C | the 36 conditions (guides) | `GUIDES` |
| P | the 20 specialities | `SPECIALITIES` |
| A = { child, adult, senior } | age groups | `AGE_GROUPS` |
| U = { 1, 2, 3 } | urgency levels: home care, doctor today, emergency | `URGENCY_LEVELS` |

S ⊆ N ⊆ H always holds. Switching on quick filters takes an **intersection**: with "Emergency department" and "Open 24 hours" on, S = N ∩ E ∩ O. The maths panel on the page writes this expression out with the live count. A name search and a speciality are sets as well, so the panel writes them into the same expression, for example S = N ∩ { h : name or address contains "city" } ∩ E. The expression printed is therefore always the one that gives the count printed. The emergency and everyday guides form a **partition** of C: the two subsets are disjoint and their union is C (16 + 20 = 36). The three age groups form a partition of all ages.

Removing duplicates is also a set idea. OpenStreetMap often holds the same hospital twice (as a point and as a building outline). Two records count as the same hospital if they have the same name and lie within 250 m, or if they lie within 40 m and one of them has no name.

### 4.2 Relations

Three relations are stored as data in `data.js`.

| Relation | Subset of | Size | Example |
|---|---|---|---|
| Needs | C × P | 68 pairs | (chest pain, cardiology) |
| Vulnerable | C × A | 17 pairs | (mild fever, senior) |
| Describes | Words × C | 742 keyword entries | ("bukhar", mild fever) |

A fourth relation is built at run time from the map data:

- **Offers ⊆ H × P.** A pair (h, p) is added when OpenStreetMap tags the hospital with that speciality, or when the hospital's name contains a tell-tale word ("Heart", "Eye", "Children", "Ortho" and so on).

Suitability is the **composition** of Needs with the inverse of Offers:

```
Suitable(c, h)  ⇔  ∃ p ∈ P : (c, p) ∈ Needs ∧ (h, p) ∈ Offers
```

Needs is a relation and not a function, because one condition can need several specialities and one speciality serves several conditions (many-to-many).

### 4.3 Functions

| Function | Domain → codomain | Notes |
|---|---|---|
| g, age group | { 0, …, 130 } → A | g(a) = child if a ≤ 12, senior if a ≥ 60, otherwise adult. Total, onto, not one-to-one |
| d, Haversine distance | Locations × Locations → ℝ≥0 | Symmetric: d(x, y) = d(y, x). d(x, x) = 0 |
| s, severity score | C → { 1, 2, 3 } | mild 1, serious 2, critical 3 |
| v, vulnerability | C × A → { 0, 1 } | characteristic function of the relation Vulnerable |
| u, urgency level | C × A → U | u(c, a) = min(3, s(c) + v(c, a)) |

Haversine formula, with φ latitude and λ longitude in radians and R = 6371.0088 km:

```
a = sin²(Δφ / 2) + cos φ₁ · cos φ₂ · sin²(Δλ / 2)
d = 2R · atan2(√a, √(1 − a))
```

Check: Pune (18.5204, 73.8567) to Mumbai (19.0760, 72.8777) gives 120.2 km.

### 4.4 Propositional logic

For a condition c and age group a, let

- C = "c is critical", S = "c is serious", M = "c is mild" (exactly one is true)
- V = "age group a is vulnerable for c"

The urgency rule u = min(3, s + v) is equivalent to these three propositions:

```
Emergency    ⇔  C ∨ (S ∧ V)
DoctorToday  ⇔  (S ∧ ¬V) ∨ (M ∧ V)
HomeCare     ⇔  M ∧ ¬V
```

Truth table (the only six possible rows):

| Severity | s | V | v | s + v | Level | Action |
|---|---|---|---|---|---|---|
| mild | 1 | F | 0 | 1 | 1 | Home care is usually enough |
| mild | 1 | T | 1 | 2 | 2 | See a doctor today |
| serious | 2 | F | 0 | 2 | 2 | See a doctor today |
| serious | 2 | T | 1 | 3 | 3 | Go to a hospital now |
| critical | 3 | F | 0 | 3 | 3 | Emergency: call 108 now |
| critical | 3 | T | 1 | 4 → 3 | 3 | Emergency: call 108 now |

Worked examples:

| Condition | Child | Adult | Senior |
|---|---|---|---|
| Mild fever (mild, vulnerable: senior) | 1 | 1 | 2 |
| Loose motions (mild, vulnerable: child, senior) | 2 | 1 | 2 |
| Fracture (serious, vulnerable: senior) | 2 | 2 | 3 |
| Chest pain (critical) | 3 | 3 | 3 |

There are 36 × 3 = 108 (condition, age group) pairs. The rule gives level 1 for 45 of them, level 2 for 25 and level 3 for 38. The test suite checks all 108 pairs against the three propositions above.

The chatbot uses a second rule of the same kind, "safety first": if the best match is not critical but some critical guide matched with a score of 5 or more, the critical guide is answered first. Example: "headache and slurred speech" gives the stroke guide, not the headache guide.

### 4.5 Graphs

The road network is a **weighted graph**: junctions are vertices, road segments are edges, and segment lengths are the weights. The road distance from the user to a hospital is the length of the **shortest path** between the two vertices nearest to them.

What our code does and does not do:

- The shortest paths are computed by the **OSRM routing service** on OpenStreetMap road data. OSRM uses speed-up techniques (contraction hierarchies, multi-level Dijkstra) that build on Dijkstra's shortest-path algorithm. **We did not implement a shortest-path algorithm ourselves.**
- Our code sends the user's position and the hospitals' positions (90 hospitals per request), receives the path lengths, and sorts the hospitals by that weight.
- When the user presses **Route**, the service returns that shortest path as an ordered list of points (a walk through the graph's vertices) and our code draws it on the map as a line. If the service does not answer, a dashed straight line is drawn and labelled as such.
- Our code also enforces one graph fact: a path along roads can never be shorter than the straight line, so road ≥ Haversine. The page checks this for every hospital on screen and reports the average ratio of road distance to straight-line distance.

The user and the hospitals also form a **star graph** K₁,ₙ: one centre (the user), n leaves (the hospitals), each edge weighted by road distance. Ranking is sorting the edges of that star by weight.

The relation Needs can be drawn as a **bipartite graph** between conditions and specialities, with 68 edges.

### 4.6 Counting and complexity

| Step | Time | Why |
|---|---|---|
| Haversine distance | O(1) | fixed number of operations |
| Normalise n map records | O(n) | one pass |
| Radius filter | O(n) | one comparison each |
| Remove duplicates | O(n²) worst case | each record is compared with those already kept; n is a few hundred at most |
| Sort by distance | O(n log n) | comparison sort |
| Recommend for one condition | O(n · k) | n hospitals, k specialities needed (k ≤ 3) |
| Match a message to guides | O(G · K) | G = 36 guides, K keywords per guide, 742 in total |
| Urgency level | O(1) | one addition and a minimum |

---

## 5. Algorithms

### 5.1 Getting the location

```
locateByDevice():
    start watching the device position (high accuracy on)
    on each reading (lat, lng, accuracy):
        if it is the first reading:
            use it at once and load hospitals
            keep listening for 12 more seconds
        else if it is more accurate than the one in use:
            if it moved the position by more than 100 m: use it and reload hospitals
            else: only update the accuracy shown
        if accuracy ≤ 30 m: stop listening
    if the browser reports an error and nothing was received:
        open the "type your area" box
```

Accuracy is graded for the user: up to 100 m is good, up to 1 km is fair, more than 1 km is poor and shows a warning. A position set by hand (pin or area search) is stored in the browser for 12 hours.

### 5.2 Building the hospital list

```
buildHospitalList(records, user, r):
    H ← normalise each record; drop those without coordinates,
        non-hospitals and veterinary hospitals
    N ← { h ∈ H : haversine(user, h) ≤ r }, sorted by straight-line distance
    kept ← empty list
    for h in N:
        if no hospital in kept is the same place as h: append h
    return kept
```

Normalising a record picks the name (English name when the main name is in another script, and the first name when the map holds several in one field), builds an address, reads phone, emergency department, 24-hour opening and bed count when the map has them, and builds the Offers pairs.

### 5.3 Road distance and ranking

```
loadRoadDistances():
    for each group of 90 hospitals, nearest first:
        ask the routing service for distance and time from the user to each one (one request)
        if the first service fails, ask the second one
    if no answer arrives at all: ask for a single route to each of the 8 nearest hospitals
    for each hospital with an answer: road ← max(answer, straight-line)

rankHospitals(list):
    if no road distance is known: sort by straight-line distance
    else: sort by road distance. A hospital without one is placed by its
          straight-line distance, which is a lower bound of its road distance
```

The lower bound makes the top of a partly measured list trustworthy. Since road(h) ≥ straight(h), a hospital with a known road distance of x km is certainly nearer than any hospital whose straight-line distance alone is more than x km.

The page always states which ordering is in use.

### 5.4 Recommending hospitals for a condition

Each hospital is placed in a tier for condition c, age group a and urgency level L:

```
tier 3  if L = 3 and the hospital is tagged "no emergency department"
tier 1  if a = child and the hospital offers paediatrics
tier 3  if a ≠ child and it is a children-only hospital
tier 1  if Suitable(c, h)                      (specialist match)
tier 2  if it is a general hospital, or nothing is known about it
tier 3  otherwise (single-speciality hospital of another kind: eye, dental, maternity ...)
```

Tier 3 hospitals are left out. The rest are ordered like this:

- **Emergency (L = 3):** by distance only. Minutes matter more than the exact speciality.
- **Otherwise:** tier 1 before tier 2, each by distance.

Records without a name go last within their group.

Sorting options change only the order of S, not its members: nearest first (the ranking above), fastest first (driving time, ties broken by distance), or by name.

### 5.5 Matching a message to a guide

```
normalise the message: lower case, remove punctuation
for each guide:
    score ← 0
    for each keyword found: score += 3 for one word, 2n + 1 for a phrase of n words
    if score > 0: add 2 for each "strong" word, subtract 3 for each "weak" word
keep guides with score ≥ 3, highest first (ties: more severe first)
```

Longer phrases score more because they are more specific: "pain in chest" (7) beats "gas" (3). Strong and weak words separate the mild and serious version of the same problem: "small cut on finger" goes to *Small cut*, "deep cut bleeding a lot" goes to *Severe bleeding*.

After scoring:

1. If the message holds a thermometer reading, it decides between the two fever guides. The line is 101 °F (38.3 °C). Numbers followed by "years", "days", "kg" are ignored.
2. Safety first: a clearly matched critical guide replaces a milder top match.
3. If the mild and serious version of one problem score within 1 point, the chatbot asks a question ("How high is the fever?") instead of guessing.

### 5.6 The chatbot's order of decisions

The chatbot is a decision list. The first rule that applies gives the answer.

1. A suggestion button was pressed → show exactly that.
2. Words of distress or self-harm → the Tele-MANAS helpline 14416 and 112.
3. An age is mentioned ("my 5 year old", "dadi", "70 saal") → switch the age group.
4. The message matches a guide → the guide for the current age group. An emergency answer starts with "call 108".
5. A follow-up ("what not to do", "when to see a doctor") → the same guide, other part.
6. Asks for a hospital → the three nearest suitable ones from the live list.
7. Asks for numbers → emergency numbers.
8. Greeting, thanks or help.
9. Nothing matched → suggestions. If Gemini is available, the question is sent there.

Warning signs such as "blood in stool", "blue lips" or pregnancy add a caution at the top of whatever answer is given.

---

### 5.7 Guide tools and the emergency sheet

- **Checklist.** The steps a user has ticked are kept as a set D ⊆ {1, …, n}. Progress is |D| of n.
- **Clock.** A guide may carry `timer: { label, minutes }`. The time shown is worked out from the time of day: seconds on the clock = seconds banked before the last pause + (now − time of the last start). It is not found by counting ticks. A phone that locks its screen, or a tab left in the background, gives the page very few ticks, and a clock that counted them would run slow. The clock beeps at zero. For a seizure it counts up and warns at 5 minutes, because that is when an ambulance must be called.
- **Screen stays on.** While a clock or the compression beat is running, the app asks the phone not to dim or lock its screen, and lets it go when the clock stops.
- **Chest-compression rhythm.** One beat every 60000 / 110 ≈ 545 ms, counted 1 to 30 and then repeated (30 pushes, then 2 breaths if trained).
- **Read aloud.** The browser's speech engine reads the level, the steps and the advice for the age group, one sentence at a time.
- **Guide address and the Back button.** An open guide has its own address, for example `…#guide/choking`. Every page of the browser's history remembers which guide was open on it. Back therefore closes the guide instead of leaving the app, Forward opens it again, and the address can be bookmarked or sent to someone as a link. On a public copy of the app, **Share** adds this link to the steps.
- **Emergency sheet.** It reuses the recommendation rule of 5.4 with urgency level 3, so it never lists an eye or dental hospital, and builds the location message from the coordinates: "I need help. I am near ⟨place⟩ (accurate to about ⟨n⟩ m): ⟨map link⟩".

### 5.8 Working without the internet

`sw.js` is a service worker: a small script that the browser keeps beside the page.

```
first visit:
    store a copy of the app's own 32 files (about 1.2 MB)

every later request for one of the app's own files:
    ask the network
    if it answers: use the answer, and store it as the new copy
    if it fails, or has not answered after 3 seconds: use the stored copy

requests to the map services and to /api/: not touched
```

The network is asked first, so an update (or an edit while developing) shows at once. After one visit the page opens with no connection: the guides, the age groups, the chat helper and the emergency numbers work as usual, and the hospital list is the copy saved in the browser, with the time it was saved. When the connection returns, the list is fetched again.

`tests/app-files.test.mjs` compares the list of files in `sw.js` with the files the page really loads. One wrong name in that list and the copy would never be stored, with no error on screen.

### 5.9 Two locks against a harmful hospital name

OpenStreetMap can be edited by anyone, so a hospital name could contain HTML or a script.

1. Every piece of map data passes through one function (`esc`) before it is placed in the page, so it is shown as plain text.
2. `index.html` carries a Content-Security-Policy. The browser runs only scripts that come from the app's own files, and lets the page talk only to the services listed there. Even if the first lock were forgotten somewhere, a script inside a hospital name would not run.

## 6. First-aid knowledge base

Each guide in `data.js` has the same fields:

```
id, category (emergency | everyday), severity (critical | serious | mild)
vulnerable   age groups at higher risk
needs        specialities that suit the problem
signs        how to recognise it
steps        what to do now, in order
avoid        what not to do
emergencyIf  signs that mean call 108
doctorIf     signs that mean see a doctor
ageNotes     separate advice for child, adult, senior
keywords, strong, weak     for matching typed messages
timer        optional clock for a timed step        cpr   shows the compression rhythm
```

Emergencies (16): severe bleeding, chest pain or heart attack, stroke, choking, unresponsive or not breathing, breathing difficulty or asthma attack, seizure, severe allergic reaction, serious burns, poisoning, snake bite, heatstroke, fracture, head injury, dog or animal bite, high fever.

Everyday problems (20): listed in section 2.

The text follows standard first-aid practice and is general guidance only. No medicine doses are given, apart from three standard first-aid instructions: one aspirin tablet for a suspected heart attack in an adult, puffs of the person's own reliever inhaler in an asthma attack, and the recipe for ORS.

## 7. What happens when something fails

| Situation | What the user sees |
|---|---|
| Location blocked or unavailable | A box to type the area, and the pin can be dragged |
| Location is rough (over 1 km) | A warning that distances may be wrong, with how to fix it |
| Hospital service does not answer | Backup search, with a notice that some hospitals may be missing and "Try again". If that fails too, the list saved in the browser with the time it was saved |
| Place search fails once | It is tried a second time after 1.2 seconds. If it fails again, the page says so |
| No hospital within the radius | A button to search a wider radius |
| Routing service does not answer | Straight-line distances, labelled as such, with "Try again". "Route" draws a dashed straight line and says so |
| Gemini not set up or failing | The built-in assistant answers |
| No internet at all | After one earlier visit the app still opens. A message says that the guides, the chat and the numbers work; the hospital list is the saved copy. When the connection returns the list is fetched again |
| The phone locks its screen while a clock runs | The clock shows the right time when the page is back, because it is worked out from the time of day |
| Port 3000 is already in use | `npm start` says so in one line, and how to choose another port |

## 8. Testing

`npm test` runs 51 automated tests without a browser or the internet, in three files.

`tests/logic.test.mjs` (30 tests) covers the calculations and the chatbot:

- Haversine against known city distances, symmetry, zero distance
- the age function for every age from 0 to 120
- the urgency rule against its truth table for all 108 pairs
- completeness of all 36 guides
- hospital normalisation, speciality detection, duplicate removal, radius filter
- road distance never below the straight line, and both ranking modes
- hospital recommendation for different conditions and age groups
- 27 sample messages in English, Hinglish and Marathi, vague messages, thermometer readings
- chatbot answers: emergencies, age detection, follow-ups, hospitals, numbers, distress

`tests/app-files.test.mjs` (9 tests) checks that the files fit together: every file the page loads exists and is in the offline list of `sw.js`, the install manifest and its icons are valid, the security policy lists every outside service the code uses, and no API key is in the code.

`tests/server.test.mjs` (12 tests) starts the local server and asks it for things over HTTP, the way a browser would. The `.env` file, other hidden files and anything outside the project folder are never served. The chat endpoint refuses malformed requests and requests from other websites before anything is sent to Gemini.

`tests/browser/` holds 88 more checks that drive the page in a real browser (Chromium). The public map services are replaced by stand-ins with made-up hospitals, so the result is the same on every run and no outside server is loaded. They cover:

- the hospital list: ranking by road distance, duplicates, a hospital name that contains HTML, radius, search, filters, sorting, route, sharing
- every service failing in turn: routing, the hospital service, all of them, and no saved list
- location: a good reading, a rough one, a refused one, typing an area, dragging the pin
- all 36 guides for all 3 age groups (108 pages), the checklist, both clocks with the time moved forward as if the phone had been locked, the compression beat, reading aloud
- the front desk, the emergency sheet, the emergency numbers and the chat, including the Gemini layer answered by a stand-in
- guide addresses, Back and Forward, the screen lock
- the app on a plain public file server in a sub-folder, and opening it with the connection cut
- keyboard use: after every press the keyboard focus is where a user needs it
- accessibility: axe-core finds nothing against WCAG 2.1 levels A and AA on 17 states of the app, in 3 colour themes, light and dark, desktop and phone

They need two npm packages, kept apart from the app in `tests/browser/`:

```
cd tests/browser
npm install
npx playwright install chromium
npm test
```

Both sets of tests run on GitHub for every push (`.github/workflows/checks.yml`).

Manual checks to repeat on the page before a demo:

| Try this | Expected |
|---|---|
| Allow location | Place name and "accurate to about … m" appear; hospitals load |
| Block location and reload | The "type your area" box opens; typing an area loads hospitals |
| Drag the blue pin | "Set by you" appears; distances and order update |
| Press Directions on the first hospital | Google Maps opens; its road distance is close to ours |
| Change 5 km to 2 km and 10 km | The count changes; the dashed circle on the map changes |
| Press Route on a hospital | The road route is drawn; a bar on the map gives distance and time |
| Switch on a quick filter | The list shrinks; the maths panel shows S = N ∩ … |
| Press SOS | The sheet shows 108, 112, the nearest suitable hospital and the location buttons |
| Open *Small burn or scald* and start the clock | It counts down from 20:00 |
| Palette button, then dark mode | Colours change and are remembered after a reload |
| Turn off the internet and press Refresh | The saved list appears with the time it was saved |
| Turn off the internet and reload the page | The app still opens; guides, chat and numbers work |
| Open a guide, then press the browser's Back button | The guide closes and the page stays open |
| Start the 20-minute clock, use another tab for a minute, come back | The clock shows a minute less, not the time it had when you left |
| Switch Child, Adult, Senior on *Mild fever* | Senior changes to "See a doctor today" |
| Type 72 in the age box | Senior citizen is selected; the maths panel shows g(72) |
| Chat: "halka bukhar hai", then "what not to do" | Mild fever steps, then its "do not" list |
| Chat: "my 5 year old has loose motions" | Age switches to Child; "See a doctor today" |
| Chat: "chest pain" | Starts with "call 108" |

## 9. Limits of the project

- Hospital data comes from OpenStreetMap, which volunteers edit. Some hospitals are missing, and many have no speciality, phone or emergency tag. Specialities read from a hospital's name are a best guess.
- There is no live bed availability. No public source provides it.
- Driving times assume free-flowing roads. There is no traffic data.
- Shortest paths come from the OSRM service. Our own code does not run Dijkstra's algorithm.
- The public Overpass, Nominatim and OSRM servers are free shared services and can be slow or busy.
- On a laptop the position is only as good as the browser's Wi-Fi or network estimate. The user may need to correct it.
- The first-aid text is general guidance. It has not been reviewed by a doctor for this project.
- The app opens without the internet only in a browser that has opened it once with a connection.
- The browser tests use stand-in map services. They prove that the app handles the answers and the failures correctly, not that the public servers are up. The published copy (<https://saachibiyani111-collab.github.io/Hospital-Finder/>) was tried by hand against the real services for Shivajinagar, Pune: the area search, the hospital list (204 within 5 km), the road distances, the route and the map all answered.

- Reading aloud uses the voices installed in the browser, so the accent and quality differ from one computer to another.

Possible extensions: download the road graph around the user and run our own Dijkstra or A* search; store guides in other Indian languages; add clinics and pharmacies; add an offline map; voice input for the chat.

## 10. Questions likely in the viva

**Why is the road distance different from the straight-line distance?**
The straight line is the Haversine distance over the Earth's surface. Roads bend, and rivers, railway lines and one-way streets force detours. The road distance is the shortest path in the road graph, so it is always at least the straight-line distance.

**Why did the app show a wrong location earlier, and how is it fixed?**
A laptop has no GPS. The browser estimates the position from nearby Wi-Fi or the internet address and may be wrong by kilometres. Earlier the app trusted the first reading. Now it keeps the most accurate of several readings, shows the accuracy, warns when it is poor and lets the user correct the pin.

**Is Needs a function?**
No. One condition relates to several specialities, so it is a many-to-many relation. The age-group mapping g is a function because every age has exactly one group.

**Is g one-to-one? Is it onto?**
Not one-to-one: g(5) = g(7) = child. It is onto: each of the three groups is the image of some age.

**How is urgency decided?**
u = min(3, s + v): severity score plus one if the age group is vulnerable, capped at 3. In logic form, Emergency ⇔ Critical ∨ (Serious ∧ Vulnerable).

**Where is graph theory used? Did you implement Dijkstra?**
The road network is a weighted graph and the road distance is a shortest-path length. The OSRM service computes the shortest paths. We did not implement Dijkstra. We sort the results and check that road ≥ straight line.

**Why are some hospitals left out of a recommendation?**
An eye, dental or maternity hospital cannot treat a heart attack. They fall in tier 3 and are removed. A children's hospital is recommended only for a child.

**Why is the nearest hospital first in an emergency even if it is not a specialist?**
In an emergency, time matters most. Any general hospital can start treatment and refer the patient.

**What is the time complexity of ranking?**
Computing n distances is O(n), sorting is O(n log n). Removing duplicates is O(n²) in the worst case, which is fine for a few hundred records.

**How does the chatbot understand "halka bukhar hai"?**
The message is normalised and compared with each guide's keywords, which include Hindi and Marathi words in Roman letters. "halka bukhar" is a two-word phrase worth 5 points for *Mild fever*, and "halka" is a weak word for *High fever*.

**Does the chatbot use AI?**
The built-in assistant is rule-based: keyword scoring plus a decision list. It works offline. Gemini is an optional second layer for questions outside the 36 guides.

**What if the internet is slow during the demo?**
The page, icons, fonts and map library are local. The guides, age groups, emergency numbers and chatbot work with no internet. The hospital list falls back to the copy saved in the browser. After one visit the browser also keeps a copy of the app itself (`sw.js`), so even reloading the page works with no connection.

**What happens to the set of hospitals when I switch on two filters?**
Each filter is a subset of N. Two filters together give the intersection, for example N ∩ E ∩ O, so the list can only get shorter. The page prints the expression and the count.

**What is the route line on the map?**
It is the shortest path in the road graph from the user to the hospital, returned by the routing service as a sequence of points. We draw it; we do not compute it.

**How do you know the code is correct?**
51 automated tests cover the formulas and rules (including all 108 condition and age pairs of the urgency rule), the app's files and the local server. 88 more checks drive the page in a real browser, with stand-ins for the map services, and include an accessibility check of every screen. All of them run on GitHub for every push.

**Why does the clock not simply count seconds?**
Counting works only while the page gets a tick every second. A locked phone or a background tab gives far fewer ticks, so a counted clock runs slow, and the 5-minute seizure warning would come late. The app stores the time the clock was started and subtracts it from the time now.

**How does the app open without the internet?**
A service worker (`sw.js`) stores a copy of the app's files on the first visit. Later it asks the network first and uses the stored copy when the network does not answer. Hospitals and the map still need the internet.

**Hospital names come from a map anyone can edit. Can a bad name harm the page?**
No. Map data is escaped before it is placed in the page, so it is shown as text. A Content-Security-Policy is a second lock: the browser runs only scripts from the app's own files.
