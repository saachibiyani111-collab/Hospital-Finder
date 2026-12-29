/*
 * chatbot.js  —  the built-in first-aid assistant
 *
 * It works without the internet and without any API key: it reads the
 * person's message, decides what they are asking (the "intent"), and builds
 * an answer from the guides in data.js.
 *
 *   HFChat.reply(text, context, action)  →  { blocks, guideId, ageGroup, unknown }
 *
 * "blocks" is a plain description of the answer (text, alert, guide, list of
 * hospitals, phone numbers, buttons). script.js turns blocks into page
 * elements. Keeping the two apart makes this file easy to test.
 *
 * Order of checks (first match wins):
 *   1 button pressed   2 distress / self-harm   3 age mentioned
 *   4 a first-aid problem   5 follow-up on the last guide
 *   6 nearest hospital   7 phone numbers   8 greeting, thanks, help
 *   9 nothing matched → suggestions (script.js may ask Gemini instead)
 */
(function (global) {
    'use strict';

    const D = global.HFData;
    const L = global.HFLogic;

    const has = (text, patterns) => patterns.some(p => p.test(text));

    // ---------------------------------------------------------------
    // Patterns for intents (tested on normalised lower-case text)
    // ---------------------------------------------------------------
    const DISTRESS = [/\bsuicid/, /\bkill myself\b/, /\bend my life\b/, /\bwant to die\b/, /\bdont want to live\b/,
        /\bmarna chaht/, /\bjeena nahi\b/, /\bjina nahi\b/, /\bkhudkushi\b/, /\batmahatya\b/, /\bself harm\b/,
        /\bhurt myself\b/, /\bmar jau\b/, /\bmar jaun\b/];

    const ASK_AVOID = [/\bwhat not\b/, /\bnot to do\b/, /\bshould not\b/, /\bshouldnt\b/, /\bavoid\b/, /\bdont do\b/,
        /\bkya nahi\b/, /\bkya na\b/, /\bnahi karna\b/, /\bmistakes?\b/, /\bkay karu naye\b/];
    const ASK_WHEN = [/\bwhen\b.*\b(doctor|hospital|worry|serious)\b/, /\bdoctor kab\b/, /\bkab dikha/, /\bsee a doctor\b/,
        /\bneed (a )?doctor\b/, /\bshould i go\b/, /\bhospital jana\b/, /\bis it serious\b/, /\bserious hai\b/,
        /\bdanger signs?\b/, /\bwarning signs?\b/, /\bred flags?\b/, /\bdoctor kade\b/];
    const ASK_STEPS = [/\bsteps?\b/, /\bagain\b/, /\brepeat\b/, /\bfull guide\b/, /\bwhat (should|do) i do\b/,
        /\bkya karu\b/, /\bkya kare\b/, /\bkya karna\b/, /\bkay karu\b/, /\bfirst aid\b/];
    const ASK_NUMBERS = [/\b(number|numbers|helpline|helplines|contact|contacts)\b/, /\bwhom to call\b/, /\bwho to call\b/,
        /\bkisko call\b/, /\bkise call\b/, /\bambulance\b/, /\bpolice\b/, /\bfire brigade\b/, /\b(108|112|102)\b/];
    const ASK_HOSPITAL = [/\b(hospitals?|aspatal|haspatal|hospitalat|dawakhana|davakhana|clinic|rugnalay)\b/,
        /\bnearest\b/, /\bnear me\b/, /\bnearby\b/, /\bwhere (to|should i) go\b/, /\bkahan ja/];
    const GREETING = [/^(hi+|hello+|hey+|hii+|namaste|namaskar|hola|good (morning|afternoon|evening))\b/];
    const THANKS = [/\b(thanks?|thank you|thx|shukriya|dhanyavad|dhanyawad|dhanyavaad)\b/];
    const HELP = [/^help$/, /\bwhat can you do\b/, /\bwho are you\b/, /\bhow (do|to) (i )?use\b/, /\bkya kar sakte\b/];

    // Warning signs that need care whatever else was typed.
    const RED_FLAGS = [
        {
            level: 2,
            patterns: [/\bblood in (the |my )?(stool|stools|potty|vomit|urine|cough|latrine)\b/, /\bblack stools?\b/,
                /\bvomit\w* blood\b/, /\bcough\w* (up )?blood\b/, /\bkhoon ki ulti\b/, /\b(potty|latrine|peshab) (me|mein) khoon\b/],
            message: 'Blood in the stool, vomit, urine or cough needs a doctor today. If there is a lot of blood or the person feels faint, call 108.'
        },
        {
            level: 3,
            patterns: [/\bblue lips\b/, /\blips (are |is )?(turning )?blue\b/, /\bturning blue\b/, /\bneela pad\b/],
            message: 'Blue lips or skin mean the body is not getting enough oxygen. Call 108 now.'
        },
        {
            level: 2,
            patterns: [/\bpregnan/, /\bgarbhvati\b/, /\bgarodar\b/, /\bpet se hai\b/],
            message: 'During pregnancy, check any illness, pain, bleeding or injury with a doctor the same day. For heavy bleeding, severe pain or fits, call 108.'
        }
    ];

    const SUGGESTED = ['Mild fever', 'Headache', 'Loose motions', 'Small burn', 'Chest pain', 'Nearest hospital'];

    // ---------------------------------------------------------------
    // Small block builders
    // ---------------------------------------------------------------
    const text = value => ({ type: 'text', text: value });
    const alert = value => ({ type: 'alert', text: value });
    const chips = list => ({ type: 'chips', chips: list });

    /** "a child (0–12 years)", "an adult (13–59 years)", "a senior citizen (60+ years)" */
    function ageLabel(ageGroup, withRange = true) {
        const age = D.AGE_GROUPS[ageGroup];
        const noun = age.label.toLowerCase();
        return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}${withRange ? ` (${age.range})` : ''}`;
    }

    function followUpChips(guide, view) {
        const list = [];
        if (view !== 'summary') list.push({ label: 'Steps again', action: { guideId: guide.id, view: 'summary' } });
        if (view !== 'avoid') list.push({ label: 'What not to do', action: { guideId: guide.id, view: 'avoid' } });
        if (view !== 'when') list.push({ label: 'When to get help', action: { guideId: guide.id, view: 'when' } });
        list.push({ label: 'Nearest hospital', action: { hospitalsFor: guide.id } });
        return chips(list);
    }

    /** The answer for one guide. view = 'summary' | 'avoid' | 'when' */
    function guideBlocks(guide, ageGroup, view, extra) {
        const urgency = L.urgencyFor(guide, ageGroup);
        const blocks = [];
        if (extra && extra.ageChanged) blocks.push(text(`Advice below is for ${ageLabel(ageGroup)}.`));
        if (extra && extra.note) blocks.push(text(extra.note));
        if (urgency.level === 3 && view === 'summary') {
            blocks.push(alert(urgency.escalated
                ? `For ${ageLabel(ageGroup, false)} this needs a hospital now. Call 108 if you cannot get there quickly.`
                : 'This is an emergency. Call 108 now, then follow the steps.'));
        }
        blocks.push({ type: 'guide', guideId: guide.id, ageGroup, view });
        if (extra && extra.related && extra.related.length) {
            blocks.push(chips(extra.related.map(g => ({ label: `Also see: ${g.title}`, action: { guideId: g.id, view: 'summary' } }))));
        }
        blocks.push(followUpChips(guide, view));
        return blocks;
    }

    function contactBlocks(ageGroup) {
        const forAge = D.CONTACTS.filter(c => c.ages && c.ages.includes(ageGroup));
        const main = D.CONTACTS.filter(c => c.main);
        const poison = D.CONTACTS.filter(c => c.number.startsWith('1800'));
        return [
            text('These numbers work across India. Tap one to call.'),
            { type: 'contacts', numbers: main.concat(forAge, poison).map(c => c.number) },
            chips([{ label: 'All emergency numbers', action: { scrollTo: 'numbers' } }])
        ];
    }

    function hospitalBlocks(context, guide) {
        const hospitals = context.hospitals || [];
        if (!context.hasLocation) {
            return [text('I do not have your location yet. Allow location access, or set your area in the Hospitals section, and I will list the nearest ones.'),
                chips([{ label: 'Set my location', action: { scrollTo: 'hospitals' } }])];
        }
        if (hospitals.length === 0) {
            return [text('No hospitals are mapped within your search distance. Try a wider distance in the Hospitals section. In an emergency call 108.'),
                chips([{ label: 'Open hospital list', action: { scrollTo: 'hospitals' } }])];
        }
        let items;
        let intro;
        if (guide) {
            const result = L.recommendHospitals(hospitals, guide, context.ageGroup, context.rankMode);
            items = result.list.slice(0, 3).map(r => ({ id: r.hospital.id, reason: r.reason }));
            intro = `Nearest suitable hospitals for ${guide.title.toLowerCase()}, for ${ageLabel(context.ageGroup, false)}:`;
        } else {
            const ranked = L.rankHospitals(hospitals).sorted;
            items = ranked.slice(0, 3).map(h => ({ id: h.id, reason: '' }));
            intro = 'The three nearest hospitals to you:';
        }
        return [text(intro), { type: 'hospitals', items },
            chips([{ label: 'See all on the map', action: { scrollTo: 'hospitals' } }])];
    }

    function helpBlocks(ageGroup) {
        return [
            text(`Tell me what happened in your own words, in English or Hinglish, for example "halka bukhar hai" or "cut on finger". I answer for ${ageLabel(ageGroup)}. You can change the age group at any time.`),
            text('I can give first-aid steps, tell you when to see a doctor, list the nearest hospitals and show emergency numbers. I cannot diagnose an illness.'),
            chips(SUGGESTED.map(label => ({ label, send: label })))
        ];
    }

    function distressBlocks() {
        return [
            text('I am sorry you are going through this. You do not have to face it alone, and talking to someone trained can help right now.'),
            text('Tele-MANAS is a free Government of India helpline, open day and night, in many languages.'),
            { type: 'contacts', numbers: ['14416', '112'] },
            text('If you have already taken something or hurt yourself, call 112 or 108 now. If you can, stay with someone you trust.')
        ];
    }

    // ---------------------------------------------------------------
    // Main entry point
    // ---------------------------------------------------------------
    /**
     * @param {string} message   what the person typed (may be empty if a button was pressed)
     * @param {object} context   { ageGroup, lastGuideId, hospitals, rankMode, hasLocation }
     * @param {object} [action]  set when a suggestion button was pressed
     */
    function reply(message, context, action) {
        const ctx = Object.assign({ ageGroup: 'adult', lastGuideId: null, hospitals: [], rankMode: 'straight', hasLocation: false }, context);
        const result = { blocks: [], guideId: ctx.lastGuideId, ageGroup: ctx.ageGroup, unknown: false, intent: '' };

        // 1. A button was pressed
        if (action) {
            if (action.guideId) {
                const guide = L.guideById(action.guideId);
                result.intent = `guide:${action.view || 'summary'}`;
                result.guideId = guide.id;
                result.blocks = guideBlocks(guide, ctx.ageGroup, action.view || 'summary');
                return result;
            }
            if (action.hospitalsFor !== undefined) {
                result.intent = 'hospitals';
                result.blocks = hospitalBlocks(ctx, action.hospitalsFor ? L.guideById(action.hospitalsFor) : null);
                return result;
            }
        }

        const norm = L.normalizeText(message);
        if (!norm) {
            result.intent = 'help';
            result.blocks = helpBlocks(ctx.ageGroup);
            return result;
        }

        // 2. Distress comes before everything else
        if (has(norm, DISTRESS)) {
            result.intent = 'distress';
            result.blocks = distressBlocks();
            return result;
        }

        // 3. Age mentioned in the message ("my 5 year old", "dadi", "70 saal")
        const age = L.detectAgeGroup(message);
        let ageChanged = false;
        if (age && age.group !== ctx.ageGroup) {
            ctx.ageGroup = age.group;
            result.ageGroup = age.group;
            ageChanged = true;
        }

        const flags = RED_FLAGS.filter(flag => has(norm, flag.patterns));
        const flagBlocks = flags.map(flag => alert(flag.message));

        // 4. A first-aid problem
        const choice = L.chooseGuide(message);
        const wantsHospital = has(norm, ASK_HOSPITAL);

        if (choice.status === 'ambiguous') {
            const pair = choice.pair;
            result.intent = 'clarify';
            result.blocks = flagBlocks.concat([
                text(pair.question),
                chips([
                    { label: pair.mildLabel, action: { guideId: pair.mild, view: 'summary' } },
                    { label: pair.seriousLabel, action: { guideId: pair.serious, view: 'summary' } }
                ]),
                text('Not sure? Treat it as the more serious one.')
            ]);
            if (ageChanged) result.blocks.unshift(text(`Advice will be for ${ageLabel(ctx.ageGroup)}.`));
            return result;
        }

        if (choice.status === 'match') {
            const guide = choice.guide;
            const view = has(norm, ASK_AVOID) ? 'avoid' : (has(norm, ASK_WHEN) ? 'when' : 'summary');
            result.intent = `guide:${view}`;
            result.guideId = guide.id;
            result.blocks = flagBlocks.concat(
                guideBlocks(guide, ctx.ageGroup, view, { ageChanged, note: choice.note, related: choice.related }));
            if (wantsHospital) result.blocks = result.blocks.concat(hospitalBlocks(ctx, guide));
            return result;
        }

        // 5. Follow-up about the guide we were just talking about
        const lastGuide = ctx.lastGuideId ? L.guideById(ctx.lastGuideId) : null;
        if (lastGuide && !wantsHospital) {
            const view = has(norm, ASK_AVOID) ? 'avoid' : (has(norm, ASK_WHEN) ? 'when' : (has(norm, ASK_STEPS) || ageChanged ? 'summary' : null));
            if (view) {
                result.intent = `guide:${view}`;
                result.blocks = flagBlocks.concat(guideBlocks(lastGuide, ctx.ageGroup, view, { ageChanged }));
                return result;
            }
        }

        // 6. Nearest hospital
        if (wantsHospital) {
            result.intent = 'hospitals';
            result.blocks = flagBlocks.concat(hospitalBlocks(ctx, lastGuide));
            return result;
        }

        // 7. Emergency phone numbers
        if (has(norm, ASK_NUMBERS)) {
            result.intent = 'numbers';
            result.blocks = contactBlocks(ctx.ageGroup);
            return result;
        }

        // A warning sign with no matching guide still gets a clear answer
        if (flagBlocks.length) {
            result.intent = 'red-flag';
            result.blocks = flagBlocks.concat(hospitalBlocks(ctx, null));
            return result;
        }

        // The message only set the age ("for a child", "he is 70")
        if (ageChanged) {
            result.intent = 'age';
            result.blocks = [text(`Okay, advice will be for ${ageLabel(ctx.ageGroup)}. What is the problem?`),
                chips(SUGGESTED.slice(0, 4).map(label => ({ label, send: label })))];
            return result;
        }

        // 8. Small talk
        if (has(norm, GREETING) || has(norm, HELP)) {
            result.intent = 'help';
            result.blocks = [text('Hello. I am the first-aid assistant.')].concat(helpBlocks(ctx.ageGroup));
            return result;
        }
        if (has(norm, THANKS)) {
            result.intent = 'thanks';
            result.blocks = [text('You are welcome. Take care, and call 108 if things get worse.')];
            return result;
        }
        if (has(norm, ASK_STEPS)) {
            result.intent = 'help';
            result.blocks = [text('Tell me what the problem is and I will give the first-aid steps.'),
                chips(SUGGESTED.map(label => ({ label, send: label })))];
            return result;
        }

        // 9. Nothing matched
        result.intent = 'unknown';
        result.unknown = true;
        result.blocks = [
            text('I do not have a first-aid guide for that. Try describing the main symptom in a few words, or pick one of these. If the person looks seriously unwell, call 108.'),
            chips(SUGGESTED.map(label => ({ label, send: label })))
        ];
        return result;
    }

    global.HFChat = { reply, SUGGESTED };
})(typeof globalThis !== 'undefined' ? globalThis : this);
