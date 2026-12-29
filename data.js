/*
 * data.js  —  the knowledge base (no logic here, only facts)
 *
 * 1. AGE_GROUPS      three age categories: child, adult, senior citizen
 * 2. URGENCY_LEVELS  three urgency levels (triage colours: green, amber, red)
 * 3. SPECIALITIES    hospital specialities and the words that reveal them
 * 4. GUIDES          first-aid guides: 16 emergencies + 20 everyday problems
 * 5. GUIDE_PAIRS     mild / serious versions of the same problem
 * 6. CONTACTS        Indian emergency and helpline numbers
 *
 * Discrete-maths view of this file:
 *   - GUIDES, SPECIALITIES, AGE_GROUPS are finite SETS
 *   - guide.needs       is the RELATION  Needs      ⊆ Conditions × Specialities
 *   - guide.vulnerable  is the RELATION  Vulnerable ⊆ Conditions × AgeGroups
 *   - guide.keywords    is the RELATION  Describes  ⊆ Words × Conditions
 *
 * The first-aid text is general guidance based on standard first-aid practice.
 * It does not replace a doctor. Apart from standard first-aid instructions
 * (one aspirin for a suspected heart attack, reliever-inhaler puffs, the ORS
 * recipe) no medicine doses are given, on purpose.
 */
(function (global) {
    'use strict';

    // ------------------------------------------------------------------
    // 1. Age groups  (a partition of all ages into three classes)
    // ------------------------------------------------------------------
    const AGE_GROUPS = {
        child: { id: 'child', label: 'Child', range: '0–12 years', icon: 'fa-child', min: 0, max: 12 },
        adult: { id: 'adult', label: 'Adult', range: '13–59 years', icon: 'fa-person', min: 13, max: 59 },
        senior: { id: 'senior', label: 'Senior citizen', range: '60+ years', icon: 'fa-person-cane', min: 60, max: 130 }
    };

    // ------------------------------------------------------------------
    // 2. Urgency levels  (level 1 < level 2 < level 3)
    // ------------------------------------------------------------------
    const URGENCY_LEVELS = {
        1: { level: 1, id: 'home', label: 'Home care is usually enough', short: 'Home care', icon: 'fa-house-medical' },
        2: { level: 2, id: 'doctor', label: 'See a doctor today', short: 'Doctor today', icon: 'fa-user-doctor' },
        3: { level: 3, id: 'emergency', label: 'Emergency: call 108 now', short: 'Call 108', icon: 'fa-truck-medical' }
    };

    // Base severity of a condition, before age is considered.
    const SEVERITY_SCORE = { mild: 1, serious: 2, critical: 3 };

    // ------------------------------------------------------------------
    // 3. Specialities
    //    words   : matched against the hospital NAME (lower case). A word must
    //              start a word in the name; a trailing space means it must
    //              also end there ('ent ' matches "ENT" but not "Enterprise")
    //    osm     : values of the OpenStreetMap tag healthcare:speciality
    //    general : true if such a hospital treats all kinds of patients
    //    single  : true if such a hospital treats only that kind of problem
    // ------------------------------------------------------------------
    const SPECIALITIES = {
        general: {
            label: 'General', general: true,
            osm: ['general', 'internal', 'family_medicine', 'community', 'surgery'],
            words: ['multispecial', 'multi special', 'multi-special', 'superspecial', 'super special', 'super-special',
                'general hospital', 'civil hospital', 'district hospital', 'government', 'govt', 'municipal',
                'medical college', 'sarvajanik', 'nursing home', 'polyclinic',
                'सामान्य', 'शासकीय', 'सरकारी']
        },
        emergency: {
            label: 'Emergency', general: true,
            osm: ['emergency', 'intensive', 'anaesthetics'],
            words: ['emergency', 'casualty', 'critical care', 'icu ', 'trauma centre', 'trauma center']
        },
        trauma: {
            label: 'Trauma', general: true, specialist: true,
            osm: ['trauma'],
            words: ['trauma', 'accident']
        },
        cardiology: {
            label: 'Heart', osm: ['cardiology', 'cardiothoracic_surgery'],
            words: ['heart', 'cardiac', 'cardio', 'hriday', 'hruday', 'हृदय']
        },
        neurology: {
            label: 'Brain and nerves', osm: ['neurology', 'neurosurgery'],
            words: ['neuro', 'brain', 'stroke', 'मेंदू']
        },
        orthopaedics: {
            label: 'Bones and joints', osm: ['orthopaedics', 'orthopedics'],
            words: ['ortho', 'bone', 'joint', 'fracture', 'spine', 'asthi', 'अस्थि']
        },
        paediatrics: {
            label: 'Children', osm: ['paediatrics', 'pediatrics', 'neonatology'],
            words: ['child', 'children', 'kids', 'pediatric', 'paediatric', 'neonat', 'balrog', 'bal rugnalaya',
                'shishu', 'बालरोग', 'शिशु']
        },
        pulmonology: {
            label: 'Chest and lungs', osm: ['pulmonology', 'pneumology'],
            words: ['chest', 'lung', 'pulmo', 'respirat', 'asthma']
        },
        burns: {
            label: 'Burns', osm: ['burns', 'plastic_surgery'],
            words: ['burn']
        },
        ent: {
            label: 'Ear, nose, throat', osm: ['otolaryngology', 'ent'],
            words: [' ent ', 'e.n.t', 'ear nose', 'ear, nose']
        },
        gastroenterology: {
            label: 'Stomach and liver', osm: ['gastroenterology', 'hepatology'],
            words: ['gastro', 'liver', 'digest', 'piles']
        },
        ophthalmology: {
            label: 'Eye', single: true, osm: ['ophthalmology', 'optometry'],
            words: ['eye', 'netra', 'nethra', 'ophthal', 'vision', 'lasik', 'drishti', 'नेत्र']
        },
        dental: {
            label: 'Dental', single: true, osm: ['dentistry', 'dental', 'orthodontics'],
            words: ['dental', 'dentist', 'tooth', 'दंत']
        },
        dermatology: {
            label: 'Skin', single: true, osm: ['dermatology'],
            words: ['skin', 'derma', 'cosmet', 'hair']
        },
        maternity: {
            label: 'Maternity and women', single: true, osm: ['gynaecology', 'obstetrics', 'maternity', 'fertility'],
            words: ['maternity', 'women', 'gynec', 'gynaec', 'prasuti', 'stri rog', 'stree rog', 'ivf ', 'fertility', 'matrutva',
                'प्रसूति', 'स्त्री']
        },
        oncology: {
            label: 'Cancer', single: true, osm: ['oncology', 'radiotherapy'],
            words: ['cancer', 'onco']
        },
        nephrology: {
            label: 'Kidney', single: true, osm: ['nephrology', 'urology'],
            words: ['kidney', 'nephro', 'urolog', 'dialysis']
        },
        psychiatry: {
            label: 'Mental health', single: true, osm: ['psychiatry', 'psychology', 'addiction'],
            words: ['psychiat', 'mental', 'de-addiction', 'deaddiction']
        },
        alternative: {
            label: 'Ayurveda / homeopathy', single: true, osm: ['ayurveda', 'homeopathy', 'unani', 'naturopathy', 'siddha', 'acupuncture'],
            words: ['ayurved', 'homeo', 'unani', 'naturopath', 'panchakarma', 'आयुर्वेद']
        },
        veterinary: {
            label: 'Animals', single: true, exclude: true, osm: ['veterinary'],
            words: ['veterinary', 'animal hospital', 'pet clinic', 'pet hospital', 'pashu', 'पशु']
        }
    };

    // Words that make the "burn" guides worse / better (shared by both).
    const BURN_SERIOUS = ['severe', 'large', 'big', 'bada', 'deep', 'face', 'chemical', 'acid', 'electric', 'electrical',
        'fire', 'aag', 'whole', 'body', 'charred', 'white', 'badly', 'bahut', 'zyada', 'jyada'];
    const BURN_MINOR = ['small', 'minor', 'little', 'chhota', 'chota', 'thoda', 'finger', 'ungli', 'tea', 'chai',
        'mild', 'slight', 'iron', 'tawa', 'sunburn', 'halka'];
    const NOT_A_BURN = ['burning', 'jalan', 'urine', 'peshab', 'chest', 'seene', 'stomach', 'pet', 'eyes', 'eye', 'throat'];

    const BLEED_SERIOUS = ['heavy', 'lot', 'bahut', 'zyada', 'jyada', 'deep', 'gehra', 'spurting', 'severe', 'profuse',
        'badly', 'wont', 'nonstop', 'continuous', 'soaked'];
    const BLEED_MINOR = ['small', 'minor', 'little', 'chhota', 'chota', 'thoda', 'paper', 'finger', 'ungli', 'knee',
        'ghutna', 'shaving', 'light', 'halka', 'scrape', 'scratch', 'slightly'];

    const FEVER_HIGH = ['high', 'tez', 'bahut', 'zyada', 'jyada', 'very', 'severe', 'shivering', 'chills', 'burning'];
    const FEVER_MILD = ['mild', 'low', 'slight', 'halka', 'thoda', 'little', 'light', 'viral', 'slightly'];

    // ------------------------------------------------------------------
    // 4. First-aid guides
    //
    //  category   : 'emergency' or 'everyday'   (which tab it appears in)
    //  severity   : 'critical' | 'serious' | 'mild'
    //  vulnerable : age groups for which this problem is riskier
    //  needs      : hospital specialities that suit this problem
    //  timer      : optional clock shown on the guide page ({ label, minutes };
    //               countUp counts upwards, done is the message at the end)
    //  cpr        : true shows the chest-compression rhythm tool
    //  keywords   : words/phrases a person may type (English, Hindi, Marathi
    //               in Roman letters).  A trailing * means "starts with".
    //  strong/weak: words that make this guide more / less likely
    // ------------------------------------------------------------------
    const GUIDES = [
        // ============================ EMERGENCIES ============================
        {
            id: 'severe-bleeding', category: 'emergency', severity: 'critical', vulnerable: [],
            timer: { label: 'Keep pressing on the wound', minutes: 10 },
            title: 'Severe bleeding', aka: 'Deep cut, heavy blood loss', icon: 'fa-droplet',
            needs: ['trauma', 'emergency', 'general'],
            signs: ['Blood soaks through a cloth quickly or flows steadily', 'Blood is spurting', 'A deep or wide wound',
                'The person looks pale, cold, sweaty or dizzy'],
            steps: [
                'Call 108, or ask someone nearby to call.',
                'Press firmly on the wound with a clean cloth or bandage. Keep pressing for at least 10 minutes without lifting to check.',
                'If blood soaks through, put another cloth on top. Do not remove the first one.',
                'Make the person lie down. Raise the injured arm or leg if that does not cause more pain.',
                'If something is stuck in the wound, leave it in and press around it, not on it.',
                'Keep the person warm and still until help arrives.'
            ],
            avoid: ['Do not pull out glass, metal or any object stuck in the wound.',
                'Do not put turmeric, coffee powder, ash or ointment into a deep wound.',
                'Do not give food or drink. Surgery may be needed.',
                'Do not tie a tight band above the wound unless bleeding from an arm or leg is life-threatening and firm pressure has failed.'],
            ageNotes: {
                child: ['A child has much less blood than an adult. Treat steady bleeding as an emergency even if the amount looks small.',
                    'Hold and reassure the child while you keep pressing on the wound.'],
                adult: ['Tell the ambulance staff if the person takes blood-thinning medicine or has a bleeding disorder.'],
                senior: ['Many seniors take blood thinners (aspirin, clopidogrel, warfarin and similar). Bleeding lasts longer, so keep pressing and tell the ambulance staff.',
                    'Older skin tears easily. Press with a flat hand over a wide cloth.']
            },
            keywords: ['bleeding', 'bleed', 'blood', 'khoon', 'khun', 'rakt', 'heavy bleeding', 'bleeding wont stop',
                'bleeding not stopping', 'deep cut', 'deep wound', 'stab*', 'gash', 'khoon beh raha', 'khoon nahi ruk raha',
                'bahut khoon'],
            strong: BLEED_SERIOUS,
            weak: BLEED_MINOR.concat(['nose', 'naak', 'nak', 'gum', 'gums', 'pressure', 'bp', 'sugar', 'stool',
                'stools', 'potty', 'urine', 'vomit', 'vomiting', 'cough', 'coughing', 'test', 'report'])
        },
        {
            id: 'chest-pain', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Chest pain or heart attack', aka: 'Seene me dard, dil ka daura', icon: 'fa-heart-pulse',
            needs: ['cardiology', 'emergency'],
            signs: ['Pressure, tightness or pain in the centre of the chest that lasts more than a few minutes',
                'Pain spreading to the arm, jaw, neck or back', 'Breathlessness, sweating, nausea or light-headedness'],
            steps: [
                'Call 108 immediately. Do not wait to see if the pain passes.',
                'Make the person sit down and rest, half-sitting with the back supported and knees bent.',
                'Loosen tight clothing around the neck, chest and waist.',
                'If the person is an adult, fully awake and not allergic to aspirin, let them slowly chew one regular aspirin tablet (300 mg), unless a doctor has told them not to take it.',
                'If they carry prescribed heart medicine (for example a tablet or spray kept under the tongue), help them take it.',
                'If they become unresponsive and stop breathing normally, start CPR.'
            ],
            avoid: ['Do not let the person walk around or drive to the hospital themselves.',
                'Do not give food or drink.', 'Do not dismiss it as gas or acidity if there is sweating or breathlessness.'],
            ageNotes: {
                child: ['Chest pain in a child is rarely from the heart, but call 108 if it comes with breathing trouble, fainting, blue lips or follows an injury.',
                    'Never give aspirin to a child.'],
                adult: ['Women and people with diabetes may have milder or unusual symptoms such as tiredness, nausea or upper-back pain.'],
                senior: ['In seniors a heart attack may show up without strong chest pain: sudden breathlessness, unusual weakness, confusion or a gas-like discomfort.',
                    'Do not wait at home. Early treatment saves heart muscle.']
            },
            keywords: ['chest pain', 'pain in chest', 'pain in my chest', 'chest tightness', 'chest pressure', 'tight chest',
                'heart attack', 'heart pain', 'heart problem', 'cardiac', 'seene me dard', 'seene mein dard', 'sine me dard',
                'chhati me dard', 'chhati mein dard', 'chati me dard', 'dil ka daura', 'dil me dard', 'heart', 'angina',
                'left arm pain', 'chest is paining', 'chest hurts', 'chhatit dukh*'],
            strong: ['sweating', 'pasina', 'arm', 'jaw', 'crushing', 'tight', 'pressure', 'breathless']
        },
        {
            id: 'stroke', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Stroke', aka: 'Paralysis attack, lakwa', icon: 'fa-brain',
            needs: ['neurology', 'emergency'],
            signs: ['Face: one side of the face droops when they smile', 'Arms: one arm is weak or drifts down when both are raised',
                'Speech: slurred or strange speech, or cannot speak', 'Sudden confusion, loss of balance, loss of vision or a very severe headache'],
            steps: [
                'Call 108 immediately. Say that you suspect a stroke.',
                'Note the time the symptoms started. Doctors need it to choose the treatment.',
                'Help the person lie down with the head and shoulders slightly raised.',
                'Loosen tight clothing and keep them calm.',
                'If they become unresponsive but are breathing, turn them onto their side.'
            ],
            avoid: ['Do not give anything to eat or drink. Swallowing may be affected.',
                'Do not give aspirin. Some strokes are caused by bleeding.',
                'Do not wait for the symptoms to go away, even if they improve.'],
            ageNotes: {
                child: ['Stroke is rare in children but it does happen. The signs and the action are the same: call 108.'],
                adult: ['Risk is higher with high blood pressure, diabetes and smoking, but a stroke can happen at any age.'],
                senior: ['Seniors are the highest-risk group. Symptoms that disappear within minutes (a mini-stroke) still need a hospital the same day.']
            },
            keywords: ['stroke', 'paralysis', 'paralysed', 'paralyzed', 'lakwa', 'lakva', 'face drooping', 'face droop',
                'face is drooping', 'mouth drooping', 'muh tedha', 'munh tedha', 'slurred speech', 'speech slurred',
                'cant speak properly', 'one side weak', 'one side numb', 'arm weakness', 'sudden weakness', 'brain attack',
                'ardhangvayu'],
            weak: ['heat', 'sun', 'loo']
        },
        {
            id: 'choking', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Choking', aka: 'Something stuck in the throat', icon: 'fa-head-side-cough',
            needs: ['emergency', 'ent'],
            signs: ['Cannot speak, cough or breathe', 'Clutching the throat', 'Lips or face turning blue'],
            steps: [
                'If they can cough, tell them to keep coughing. Do not hit the back yet.',
                'If they cannot cough, speak or breathe: lean them forward and give up to 5 firm blows between the shoulder blades with the heel of your hand.',
                'If it is still stuck, give up to 5 abdominal thrusts: stand behind, put a fist just above the navel, hold it with the other hand and pull sharply inwards and upwards.',
                'Repeat 5 back blows and 5 thrusts. Call 108 if the object does not come out.',
                'If the person becomes unresponsive, lay them down and start CPR.'
            ],
            avoid: ['Do not put your fingers in the mouth blindly. You may push the object deeper.',
                'Do not give water while the object is stuck.',
                'After abdominal thrusts, get the person checked by a doctor even if they feel fine.'],
            ageNotes: {
                child: ['Baby under 1 year: lay the baby face-down along your forearm with the head lower than the chest and give 5 back blows. Then turn the baby over and give 5 chest thrusts with two fingers in the centre of the chest.',
                    'Never give abdominal thrusts to a baby under 1 year.',
                    'Child over 1 year: same steps as an adult with less force. Kneel behind a small child.'],
                adult: ['If the person is pregnant or very large, give chest thrusts instead of abdominal thrusts.'],
                senior: ['The steps are the same. Thrusts can hurt the ribs of an older person, so have them checked afterwards.',
                    'If the person cannot stand, give the thrusts from behind the chair.']
            },
            keywords: ['choking', 'choke*', 'choked', 'something stuck in throat', 'stuck in throat', 'stuck in the throat',
                'food stuck', 'gale me atak', 'gale mein atak', 'gale me fas', 'gale me phas', 'atak gaya', 'swallowed coin',
                'swallowed a coin', 'ghashat adakla'],
            strong: ['cant', 'blue', 'breathe']
        },
        {
            id: 'unresponsive', category: 'emergency', severity: 'critical', vulnerable: [],
            cpr: true,
            title: 'Unresponsive or not breathing', aka: 'Unconscious, behosh, CPR', icon: 'fa-bed-pulse',
            needs: ['emergency', 'cardiology'],
            signs: ['Does not respond when you call or tap the shoulders', 'Not breathing, or only gasping'],
            steps: [
                'Check that the place is safe. Tap the shoulders and shout.',
                'No response: shout for help, call 108 and put the phone on speaker.',
                'Look at the chest for up to 10 seconds. If they are breathing normally, turn them onto their side with the head tilted back and keep watching.',
                'If they are not breathing or only gasping, start CPR: put the heel of your hand on the centre of the chest, the other hand on top, and push hard and fast, about 5 to 6 cm deep, 100 to 120 pushes a minute.',
                'If you are trained, give 2 rescue breaths after every 30 pushes. If not, keep pushing without stopping.',
                'Continue until help arrives or the person starts breathing.'
            ],
            avoid: ['Do not give water or food to a drowsy or unresponsive person.',
                'Do not leave the person alone.', 'Do not stop CPR to check again and again.'],
            ageNotes: {
                child: ['Child: use one hand and press about one-third of the depth of the chest. Baby under 1 year: use two fingers.',
                    'If you are trained, start with 5 rescue breaths. In children the cause is often a breathing problem.',
                    'Never shake a baby to wake them.'],
                adult: ['Ask someone to look for an AED (automatic defibrillator) in malls, stations, airports and offices.'],
                senior: ['Ribs may crack during CPR. Keep going. CPR is still the only chance of survival.']
            },
            keywords: ['unconscious', 'unresponsive', 'not breathing', 'no breathing', 'stopped breathing', 'no pulse',
                'collapsed', 'collapse', 'behosh', 'behoshi', 'saans nahi', 'sans nahi', 'saans band', 'cpr', 'not waking',
                'wont wake', 'not responding', 'passed out', 'cardiac arrest', 'drowning', 'drowned', 'doob gaya',
                'shuddh nahi']
        },
        {
            id: 'breathing-difficulty', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Breathing difficulty or asthma attack', aka: 'Saans phoolna, dama', icon: 'fa-lungs',
            needs: ['pulmonology', 'emergency'],
            signs: ['Wheezing or very fast breathing', 'Cannot finish a sentence in one breath', 'Tight chest',
                'Blue lips or extreme tiredness'],
            steps: [
                'Help the person sit upright, leaning slightly forward. Do not make them lie down.',
                'Loosen tight clothing and ask them to breathe slowly.',
                'If they have a reliever inhaler (usually blue), help them take one puff every 30 to 60 seconds, up to 10 puffs. Use a spacer if there is one.',
                'Call 108 if there is no inhaler, no improvement within a few minutes, blue lips, exhaustion, or they cannot speak.',
                'Keep giving the inhaler while you wait for help.'
            ],
            avoid: ['Do not lay the person flat.', 'Keep smoke, dust, incense and strong smells away.',
                'Do not crowd around them.'],
            ageNotes: {
                child: ['Use a spacer with a mask for a young child.',
                    'Emergency signs in a child: skin sucking in between the ribs, grunting, flaring nostrils, too breathless to feed or talk.'],
                adult: ['A first attack of breathlessness with no known asthma needs a hospital, not home treatment.'],
                senior: ['In seniors breathlessness can come from the heart as well as the lungs. New breathlessness at rest means call 108.']
            },
            keywords: ['breathless*', 'breathing difficulty', 'breathing problem', 'difficulty breathing',
                'difficulty in breathing', 'trouble breathing', 'cant breathe', 'cannot breathe', 'not able to breathe',
                'short of breath', 'shortness of breath', 'asthma', 'wheez*', 'dama', 'saans phool*', 'sans phool*',
                'saans lene me', 'saans lene mein', 'sans lene me', 'saans ki taklif', 'saans nahi aa rahi', 'inhaler',
                'gasping', 'suffocat*', 'dam lagla', 'shwas']
        },
        {
            id: 'seizure', category: 'emergency', severity: 'critical', vulnerable: [],
            timer: { label: 'Time the seizure', minutes: 5, countUp: true, done: '5 minutes have passed. Call 108 now.' },
            title: 'Seizure (fits)', aka: 'Mirgi, daura, jhatke', icon: 'fa-bolt',
            needs: ['neurology', 'emergency'],
            signs: ['Sudden stiffness and jerking of the body', 'Not responding, staring or lip-smacking',
                'May bite the tongue or pass urine'],
            steps: [
                'Stay calm and note the time the seizure starts.',
                'Move hard or sharp things away and put something soft under the head.',
                'Loosen anything tight around the neck.',
                'When the jerking stops, turn the person onto their side and stay until they are fully awake.',
                'Call 108 if the seizure lasts more than 5 minutes, repeats, is the first one ever, or the person is injured, pregnant, diabetic or does not wake up.'
            ],
            avoid: ['Do not hold the person down.',
                'Do not put a spoon, cloth, fingers or anything else in the mouth.',
                'Do not make them smell an onion or a shoe. It does not help.',
                'Do not give water or medicine until they are fully alert.'],
            ageNotes: {
                child: ['Children from 6 months to 5 years can have a seizure with fever. The steps are the same.',
                    'After the seizure, remove extra clothing to cool the child and see a doctor the same day. A first seizure needs a hospital.'],
                adult: ['If the person is known to have epilepsy and recovers normally, they may not need an ambulance. Follow their own care plan.'],
                senior: ['A first seizure in a senior needs a hospital urgently. It can be a sign of a stroke or another illness.']
            },
            keywords: ['seizure*', 'fits', 'fit', 'convulsion*', 'mirgi', 'daura', 'daure', 'epilep*', 'jhatke',
                'shaking uncontrollably', 'jerking', 'febrile', 'aakdi', 'fitt']
        },
        {
            id: 'severe-allergy', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Severe allergic reaction', aka: 'Anaphylaxis', icon: 'fa-triangle-exclamation',
            needs: ['emergency'],
            signs: ['Swelling of the lips, tongue, face or throat', 'Difficulty breathing or wheezing',
                'Itchy raised rash over the body', 'Dizziness or collapse soon after a food, sting or medicine'],
            steps: [
                'Call 108 and say it is a severe allergic reaction.',
                'If the person has an adrenaline auto-injector, help them use it on the outer thigh. It can go through clothing.',
                'Lay them flat with the legs raised. If breathing is hard, let them sit up.',
                'If there is no improvement after 5 minutes and a second injector is available, use it.',
                'If they become unresponsive and stop breathing, start CPR.'
            ],
            avoid: ['Do not make the person stand up or walk.',
                'Do not give tablets, food or drink if they have trouble breathing or swallowing.',
                'Do not rely on an anti-allergy tablet alone. It does not treat a severe reaction.'],
            ageNotes: {
                child: ['Children use a lower-dose (junior) injector. Hold the child\'s leg still while it is given.',
                    'Common triggers in children are nuts, egg, milk and insect stings.'],
                adult: ['Remove the trigger if you can: scrape out a bee sting, stop the food or the medicine.'],
                senior: ['Use the injector even if the person has heart disease. Tell the ambulance staff which medicines they take.']
            },
            keywords: ['anaphyla*', 'allergic reaction', 'severe allergy', 'severe allergic reaction', 'swollen lips',
                'lips swelling', 'face swelling', 'swelling of face', 'swelling on face', 'throat swelling', 'throat closing',
                'tongue swelling', 'hives all over', 'allergy', 'allergic', 'epipen'],
            strong: ['breath*', 'breathing', 'swelling', 'swollen', 'sujan', 'face', 'lips', 'tongue', 'throat', 'severe'],
            weak: ['rash', 'itching', 'itchy', 'khujli', 'skin', 'dust', 'sneezing', 'sneeze', 'mild']
        },
        {
            id: 'burns', category: 'emergency', severity: 'critical', vulnerable: [],
            timer: { label: 'Cool the burn under running water', minutes: 20 },
            title: 'Serious burns', aka: 'Large, deep, chemical or electrical burn', icon: 'fa-fire',
            needs: ['burns', 'trauma', 'emergency'],
            signs: ['A burn larger than the person\'s palm', 'White, leathery or charred skin, or many blisters',
                'A burn on the face, hands, feet, joints or private parts', 'Any chemical or electrical burn'],
            steps: [
                'Stop the burning: put out flames, and switch off the electricity before you touch the person.',
                'Cool the burn under cool running water for 20 minutes.',
                'Take off rings, bangles, watches and clothing near the burn, unless they are stuck to the skin.',
                'Cover the burn loosely with cling film or a clean cloth that does not shed fluff.',
                'Call 108. Keep the rest of the body warm while you wait.'
            ],
            avoid: ['Do not use ice or ice-cold water.',
                'Do not apply toothpaste, ghee, butter, oil, turmeric or ink.',
                'Do not burst blisters.', 'Do not pull off clothing that is stuck to the burn.'],
            ageNotes: {
                child: ['Any blistering burn on a child, or one bigger than a coin, needs a hospital.',
                    'Cool the burn but keep the child warm. Small children lose body heat quickly.'],
                adult: ['A burn that goes all the way around an arm, leg or finger is an emergency even if it is small.'],
                senior: ['Older skin is thin, so burns go deeper and heal slowly. A hospital should see all but the smallest burns.',
                    'People with diabetes may not feel a burn on the feet. Check carefully.']
            },
            keywords: ['burn*', 'burnt', 'jal gaya', 'jal gayi', 'jal gya', 'jalna', 'scald*', 'boiling water', 'hot oil',
                'acid', 'chemical burn', 'electric burn', 'electric shock', 'current laga', 'current lag gaya', 'karant',
                'fire', 'aag', 'bhajla', 'bhajle'],
            strong: BURN_SERIOUS, weak: BURN_MINOR.concat(NOT_A_BURN)
        },
        {
            id: 'poisoning', category: 'emergency', severity: 'critical', vulnerable: [],
            timer: { label: 'Rinse the skin or eyes with running water', minutes: 15 },
            title: 'Poisoning', aka: 'Swallowed chemical, wrong medicine, zeher', icon: 'fa-skull-crossbones',
            needs: ['emergency'],
            signs: ['Vomiting, stomach pain or burns around the mouth', 'Drowsiness, confusion or seizures',
                'Breathing difficulty', 'An open bottle, strip of tablets or chemical nearby'],
            steps: [
                'Call 108. You can also call the National Poisons Information Centre on 1800 116 117 (free, day and night).',
                'Find out what was taken, how much and when. Keep the bottle, strip or label to show the doctor.',
                'Poison on the skin or in the eyes: rinse with running water for 15 to 20 minutes.',
                'Poison breathed in: move the person to fresh air.',
                'If they are unresponsive but breathing, turn them onto their side. If they are not breathing, start CPR with chest pushes only.'
            ],
            avoid: ['Do not make the person vomit.',
                'Do not give salt water, milk, oil or any home remedy unless the poison centre tells you to.',
                'Do not wait for symptoms before calling.'],
            ageNotes: {
                child: ['Children usually swallow household products: kerosene, floor or toilet cleaner, mosquito liquid, or an adult\'s tablets.',
                    'Never make a child vomit. Kerosene and cleaners damage the lungs on the way back up.'],
                adult: ['If it may have been taken on purpose, stay with the person and speak calmly. They need medical care first.'],
                senior: ['A common cause is taking a medicine twice by mistake. Take all the medicine strips to the hospital.']
            },
            keywords: ['poison*', 'zeher', 'zehar', 'jahar', 'jeher', 'overdose', 'swallowed', 'kerosene', 'phenyl',
                'phenol', 'toilet cleaner', 'floor cleaner', 'harpic', 'bleach', 'pesticide', 'rat poison', 'insecticide',
                'drank chemical', 'ate tablets', 'too many tablets', 'too many pills', 'mitti ka tel', 'vish'],
            weak: ['food']
        },
        {
            id: 'snake-bite', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Snake bite', aka: 'Saanp ne kata', icon: 'fa-staff-snake',
            needs: ['emergency', 'general'],
            signs: ['Fang marks, pain or swelling at the bite', 'Drooping eyelids, blurred vision or trouble speaking',
                'Bleeding from the gums, vomiting or breathing difficulty'],
            steps: [
                'Move away from the snake. Do not try to catch or kill it.',
                'Keep the person calm and still. Moving spreads the venom faster.',
                'Lay them down and keep the bitten arm or leg still, at or below the level of the heart. Support it with a splint like a broken bone.',
                'Remove rings, bangles, anklets and tight clothing before swelling starts.',
                'Call 108 and reach a hospital that has anti-snake venom as fast as possible. Note the time of the bite.'
            ],
            avoid: ['Do not cut the bite or try to suck out the venom.',
                'Do not tie a tight band or rope above the bite.',
                'Do not apply ice, herbs, chemicals or a hot object.',
                'Do not spend time on a faith healer or home remedy. Only anti-venom at a hospital works.'],
            ageNotes: {
                child: ['A child has a smaller body, so the venom acts faster. Carry the child. Do not let them walk.'],
                adult: ['A photo of the snake from a safe distance can help the doctor, but do not delay to get one.'],
                senior: ['Carry or wheel the person. Tell the hospital about heart, blood-pressure and blood-thinning medicines.']
            },
            keywords: ['snake*', 'snakebite', 'saanp', 'saamp', 'sanp', 'samp', 'cobra', 'krait', 'viper', 'naag',
                'serpent', 'saap chavla']
        },
        {
            id: 'heatstroke', category: 'emergency', severity: 'critical', vulnerable: [],
            title: 'Heatstroke', aka: 'Sunstroke, loo lagna', icon: 'fa-temperature-arrow-up',
            needs: ['emergency', 'general'],
            signs: ['Very hot body, around 40 °C (104 °F) or more', 'Hot skin that may be dry',
                'Confusion, slurred speech, fainting or seizure', 'Fast pulse and fast breathing'],
            steps: [
                'Call 108. Heatstroke can kill within the hour.',
                'Move the person into shade or a cool room and remove extra clothing.',
                'Cool them fast: wet the skin with cool water and fan them, and put wet cloths or ice packs on the neck, armpits and groin.',
                'If they are fully awake, give sips of cool water or ORS.',
                'If they become unresponsive but are breathing, turn them onto their side.'
            ],
            avoid: ['Do not give paracetamol or aspirin. They do not lower this kind of temperature.',
                'Do not give fluids to a drowsy or confused person.', 'Do not wrap the person in a blanket.'],
            ageNotes: {
                child: ['Babies and young children overheat quickly. Never leave a child in a parked vehicle, even for a few minutes.'],
                adult: ['People who work or exercise outdoors in the afternoon are most at risk. Stop all activity at the first signs.'],
                senior: ['Seniors may not feel thirsty and some heart, blood-pressure and water tablets raise the risk. Check on them often in hot weather.']
            },
            keywords: ['heatstroke', 'heat stroke', 'sunstroke', 'sun stroke', 'loo lag*', 'loo lagna', 'lu lag gayi',
                'loo lag gayi', 'very hot body', 'overheated', 'ushmaghat'],
            strong: ['confused', 'confusion', 'unconscious', 'behosh', 'collapsed', 'fainted', 'hot']
        },
        {
            id: 'fracture', category: 'emergency', severity: 'serious', vulnerable: ['senior'],
            timer: { label: 'Cold pack on the injured area', minutes: 15 },
            doctorText: 'Go to a hospital today for an X-ray',
            title: 'Fracture or broken bone', aka: 'Haddi tootna', icon: 'fa-bone',
            needs: ['orthopaedics', 'trauma'],
            signs: ['Strong pain, swelling or bruising after a fall or blow', 'The limb looks bent or out of shape',
                'Cannot move the part or put weight on it'],
            steps: [
                'Keep the injured part still in the position you found it.',
                'Support it: use a sling made from a scarf or dupatta for an arm, or pad between the legs and tie them gently together for a leg.',
                'Put a cold pack wrapped in cloth on the area for 15 to 20 minutes.',
                'If there is a wound, cover it with a clean cloth and press around the bone, not on it.',
                'Go to a hospital for an X-ray. Call 108 if the bone is visible, the limb is bent, or the injury is to the thigh, hip, back or neck.'
            ],
            avoid: ['Do not try to straighten the limb or push a bone back in.',
                'Do not move the person if the neck or back may be injured, unless they are in danger.',
                'Do not give food or drink. An operation may be needed.'],
            emergencyIf: ['Bone is visible through the skin', 'The limb is bent or the fingers or toes are cold, blue or numb',
                'Injury to the thigh, hip, back or neck', 'Heavy bleeding'],
            ageNotes: {
                child: ['A child\'s bone can bend or crack without looking out of shape. If the child will not use the arm or leg, or the pain lasts, get an X-ray.'],
                adult: ['Remove rings and watches from an injured hand or wrist early, before it swells.'],
                senior: ['After a fall, hip or groin pain, being unable to stand, or a leg that looks shorter or turned outwards means a likely hip fracture. Do not help them walk. Call 108.',
                    'Bones are weaker with age, so even a small fall can break one.']
            },
            keywords: ['fracture*', 'broken bone', 'broken arm', 'broken leg', 'broken hand', 'broken wrist', 'bone broke',
                'bone broken', 'haddi toot*', 'haddi tut*', 'haddi', 'toot gaya', 'dislocat*', 'cant move arm',
                'cant move leg', 'bone', 'had modla', 'haad']
        },
        {
            id: 'head-injury', category: 'emergency', severity: 'serious', vulnerable: ['senior'],
            timer: { label: 'Cold pack on the bump', minutes: 15 },
            doctorText: 'Get checked by a doctor today',
            title: 'Head injury', aka: 'Sir pe chot', icon: 'fa-head-side-virus',
            needs: ['neurology', 'trauma', 'emergency'],
            signs: ['A bump, cut or bruise on the head after a fall or blow', 'Headache or dizziness afterwards'],
            steps: [
                'Make the person sit and rest. Hold a cold pack wrapped in cloth on the bump for 15 to 20 minutes.',
                'If the scalp is bleeding, press on it with a clean cloth.',
                'Watch the person closely for the next 24 hours. Someone should stay with them.',
                'Get them checked by a doctor today, even if they seem fine.'
            ],
            avoid: ['Do not leave the person alone for the first 24 hours.',
                'Do not give alcohol or sleeping tablets.',
                'Do not move them if the neck may also be injured.'],
            emergencyIf: ['Lost consciousness, even for a few seconds', 'Vomiting more than once',
                'Headache that keeps getting worse', 'Confusion, unusual sleepiness or strange behaviour',
                'Weakness, numbness, trouble speaking or seeing', 'A seizure', 'Clear fluid or blood from the ear or nose',
                'The person takes blood-thinning medicine'],
            ageNotes: {
                child: ['Crying straight away and then settling is a good sign.',
                    'Go to a hospital if the child is not behaving normally, vomits more than once, is very sleepy, has a soft swelling on the scalp, or fell from more than about 1 metre.',
                    'Any head injury in a baby under 1 year should be seen by a doctor.'],
                adult: ['It is fine to let the person sleep, but wake them every few hours on the first night to check they respond normally.'],
                senior: ['Seniors can bleed slowly inside the skull, especially on blood thinners. Symptoms may appear days later.',
                    'Any head injury in a senior needs a hospital check straight away, even if they feel fine.']
            },
            keywords: ['head injury', 'hit head', 'hit his head', 'hit her head', 'hit my head', 'banged head',
                'fell on head', 'sir pe chot', 'sir par chot', 'sar pe chot', 'sar par chot', 'sir me chot', 'head trauma',
                'concussion', 'bump on head', 'head bump', 'sir phat*', 'head wound', 'fell from bed', 'fell down stairs',
                'dokyala lagla', 'dokyala mar']
        },
        {
            id: 'animal-bite', category: 'emergency', severity: 'serious', vulnerable: [],
            timer: { label: 'Wash the wound with soap and running water', minutes: 15 },
            doctorText: 'Go for the anti-rabies injection today',
            title: 'Dog or animal bite', aka: 'Kutte ne kata, rabies risk', icon: 'fa-dog',
            needs: ['general', 'emergency'],
            signs: ['A bite, scratch or lick on broken skin from a dog, cat, monkey or other animal'],
            steps: [
                'Wash the wound straight away with soap and running water for 15 minutes.',
                'Apply an antiseptic such as povidone-iodine if you have it.',
                'Cover it loosely with a clean cloth. Do not bandage it tightly.',
                'Go to a hospital or clinic the same day for the anti-rabies vaccine and a tetanus injection.',
                'Complete every dose of the vaccine on the dates you are given.'
            ],
            avoid: ['Do not put chilli, turmeric, lime, oil or soil on the wound.',
                'Do not wait to see whether the animal falls ill.',
                'Do not skip the vaccine because the wound is small. Rabies cannot be cured once symptoms start, but the vaccine prevents it.'],
            emergencyIf: ['Heavy bleeding or a deep, torn wound', 'A bite on the face, head or neck'],
            ageNotes: {
                child: ['Children are often bitten on the face, head and hands, which is higher risk. Go at once.',
                    'A child may hide a bite or scratch. Check the skin if they were playing with an animal.'],
                adult: ['Scratches and licks on broken skin also need the vaccine, even from a pet.'],
                senior: ['Wounds heal slowly with age and diabetes. Watch for redness, swelling or pus in the next days.']
            },
            keywords: ['dog bite', 'dog bit', 'bitten by dog', 'bitten by a dog', 'kutte ne kata', 'kutta kata',
                'kutta kaat*', 'kutta', 'kutte', 'cat bite', 'cat scratch', 'billi ne', 'monkey bite', 'bandar',
                'animal bite', 'rabies', 'dog', 'rat bite', 'kutra chavla', 'kutra'],
            weak: ['insect', 'bee', 'mosquito']
        },
        {
            id: 'high-fever', category: 'emergency', severity: 'serious', vulnerable: [],
            title: 'High fever', aka: 'Tez bukhar, 101 °F (38.3 °C) or more', icon: 'fa-temperature-high',
            needs: ['general'],
            signs: ['Temperature of 101 °F (38.3 °C) or more', 'Chills and shivering', 'Headache and body ache',
                'Weakness and loss of appetite'],
            steps: [
                'Let the person rest in a cool, airy room in light cotton clothes.',
                'Give plenty of fluids: water, ORS, coconut water, soup or dal water.',
                'Sponge the forehead, armpits and body with lukewarm water. Do not use cold water.',
                'Paracetamol may be given as written on the pack or as a doctor advises.',
                'Check the temperature every 4 hours and write it down.',
                'See a doctor today to find the cause.'
            ],
            avoid: ['Do not use ice-cold water or pile on blankets.',
                'Do not take aspirin or ibuprofen without a doctor\'s advice. They can cause bleeding in dengue.',
                'Do not start antibiotics on your own. A doctor decides whether they are needed.',
                'Do not ignore a fever that returns after it has gone away.'],
            emergencyIf: ['Stiff neck, severe headache or pain on looking at light', 'Confusion, unusual sleepiness or a seizure',
                'Difficulty breathing', 'A rash that does not fade when pressed', 'Bleeding from the gums or nose, or black stools',
                'Vomiting everything, or no urine for 8 hours', 'Fever of 104 °F (40 °C) that does not come down'],
            ageNotes: {
                child: ['Baby under 3 months with 100.4 °F (38 °C) or more: go to a doctor immediately.',
                    'Go the same day if the child is under 2 years, has a seizure, will not drink, has no wet nappy for 8 hours or is unusually sleepy.',
                    'Never give aspirin to a child. Ask a doctor or pharmacist for the paracetamol dose for the child\'s weight.'],
                adult: ['During the monsoon, fever with body pain or pain behind the eyes should be tested for dengue and malaria.'],
                senior: ['Seniors can have a serious infection with only a modest fever. Confusion, breathlessness or weakness means go to a hospital now.',
                    'Dehydration happens faster with age. Offer fluids often.']
            },
            keywords: ['high fever', 'tez bukhar', 'bahut bukhar', 'zyada bukhar', 'jyada bukhar', 'high temperature',
                'dengue', 'malaria', 'typhoid', 'chills', 'kapkapi', 'thand lag*', 'fever', 'bukhar', 'bukhaar', 'taap',
                'jwar', 'temperature'],
            strong: FEVER_HIGH, weak: FEVER_MILD
        },

        // ========================= EVERYDAY PROBLEMS =========================
        {
            id: 'mild-fever', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            title: 'Mild fever', aka: 'Low fever, halka bukhar, below 101 °F (38.3 °C)', icon: 'fa-temperature-low',
            needs: ['general'],
            signs: ['Temperature between 99.5 °F and 101 °F (37.5 °C to 38.3 °C)', 'Feeling warm, tired or achy',
                'Mild headache'],
            steps: [
                'Rest. Stay home from school or work.',
                'Drink more than usual: water, ORS, coconut water, soup, dal water or nimbu pani.',
                'Wear light cotton clothes and keep the room airy. Do not wrap up in blankets.',
                'If uncomfortable, sponge the forehead and body with lukewarm water.',
                'Eat light, easy food such as khichdi, curd rice, fruit or toast.',
                'Check the temperature morning and evening and write it down.',
                'Paracetamol may be taken for discomfort, as written on the pack or as a doctor advises.'
            ],
            avoid: ['Do not take antibiotics without a prescription. Most mild fevers are viral.',
                'Do not bathe in ice-cold water.',
                'Do not take aspirin or ibuprofen on your own during dengue season.'],
            doctorIf: ['Fever lasts more than 3 days', 'Temperature goes above 101 °F (38.3 °C)',
                'Rash, severe headache, pain behind the eyes or severe body pain',
                'Burning while passing urine, ear pain, or cough with breathlessness',
                'Fever goes away and then comes back'],
            emergencyIf: ['Stiff neck, confusion or a seizure', 'Difficulty breathing', 'Bleeding from the gums or nose'],
            ageNotes: {
                child: ['Baby under 3 months with 100.4 °F (38 °C) or more: see a doctor immediately, even if the fever seems mild.',
                    'A child who is playing and drinking normally is usually doing fine. Keep offering fluids and breastfeeds.',
                    'See a doctor if the fever lasts more than 24 hours in a child under 2 years, or more than 3 days in an older child.',
                    'Never give aspirin to a child.'],
                adult: ['Most mild fevers settle within 2 to 3 days with rest and fluids.',
                    'See a doctor sooner if you are pregnant or have diabetes, asthma or another long-term illness.'],
                senior: ['See a doctor today. In seniors even a low fever can come from a chest or urine infection.',
                    'Watch for confusion, weakness, falls or not eating and drinking. These matter more than the number on the thermometer.']
            },
            keywords: ['mild fever', 'low fever', 'low grade fever', 'slight fever', 'light fever', 'halka bukhar',
                'thoda bukhar', 'halka sa bukhar', 'fever', 'bukhar', 'bukhaar', 'taap', 'jwar', 'temperature',
                'feverish', 'viral fever', 'body warm', 'body is warm', 'kanakani'],
            strong: FEVER_MILD, weak: FEVER_HIGH
        },
        {
            id: 'cold-cough', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Cold and cough', aka: 'Sardi, zukam, khansi', icon: 'fa-head-side-cough',
            needs: ['general', 'ent', 'pulmonology'],
            signs: ['Runny or blocked nose, sneezing', 'Cough, mild sore throat', 'Mild tiredness'],
            steps: [
                'Rest and drink warm fluids: warm water, soup, or ginger and tulsi tea.',
                'Breathe in steam for a few minutes, or sit in a steamy bathroom.',
                'Use salt-water (saline) nose drops for a blocked nose.',
                'A spoon of honey in warm water eases a cough. Not for babies under 1 year.',
                'Sleep with the head slightly raised.',
                'Cover coughs and sneezes, wash hands often and wear a mask around others.'
            ],
            avoid: ['Do not take antibiotics. A cold is caused by a virus.',
                'Do not smoke, and keep away from smoke and dust.',
                'Do not give cough syrup to a young child without a doctor\'s advice.'],
            doctorIf: ['Symptoms last more than 7 to 10 days', 'Fever for more than 3 days',
                'Cough for more than 2 weeks. Get tested for TB.', 'Thick yellow or green phlegm with fever',
                'Ear pain or pain in the face'],
            emergencyIf: ['Difficulty breathing or wheezing', 'Chest pain', 'Coughing up blood'],
            ageNotes: {
                child: ['For a baby, use saline drops and clear the nose gently before feeds.',
                    'Do not let a child bend over a bowl of hot water. Scalds are common. Use a steamy bathroom.',
                    'See a doctor now if the child breathes fast, the chest pulls in with each breath, or the child feeds poorly.'],
                adult: ['A cold usually clears in about a week. Rest helps more than medicine.'],
                senior: ['Seniors get pneumonia more easily. Cough with fever, breathlessness or confusion needs a doctor today.',
                    'Ask a doctor about flu and pneumonia vaccines.']
            },
            keywords: ['cold', 'common cold', 'cough*', 'sardi', 'zukam', 'jukam', 'jukham', 'khansi', 'khasi', 'khaansi',
                'khokla', 'runny nose', 'running nose', 'blocked nose', 'stuffy nose', 'nose block', 'naak beh*',
                'naak band', 'sneez*', 'chheenk', 'kaf', 'kapha', 'congestion', 'flu', 'balgam', 'phlegm', 'dust allergy']
        },
        {
            id: 'sore-throat', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Sore throat', aka: 'Gala kharab, gale me dard', icon: 'fa-head-side-mask',
            needs: ['ent', 'general'],
            signs: ['Pain or scratchiness in the throat', 'Pain on swallowing', 'Hoarse voice'],
            steps: [
                'Gargle with warm salt water (half a teaspoon of salt in a glass) several times a day.',
                'Sip warm fluids: warm water, soup, or honey with ginger.',
                'Rest your voice.',
                'Eat soft food and avoid very spicy or fried food.',
                'Paracetamol may be taken for pain, as written on the pack.'
            ],
            avoid: ['Do not take antibiotics on your own.', 'Do not smoke.',
                'Do not share cups, spoons or water bottles.'],
            doctorIf: ['Sore throat for more than 5 to 7 days', 'Fever above 101 °F with white patches on the tonsils',
                'Swollen, painful glands in the neck', 'A rash along with the sore throat', 'Sore throats that keep coming back'],
            emergencyIf: ['Difficulty breathing', 'Cannot swallow saliva, or drooling', 'Cannot open the mouth fully'],
            ageNotes: {
                child: ['Children under 6 should not gargle or suck lozenges because of the choking risk. Give warm drinks instead.',
                    'A child who drools or cannot swallow needs a hospital now.'],
                adult: ['Teachers, singers and call-centre staff: resting the voice for a day or two speeds recovery.'],
                senior: ['A sore throat or hoarse voice that lasts more than 3 weeks should be examined by a doctor.']
            },
            keywords: ['sore throat', 'throat pain', 'throat infection', 'throat is paining', 'throat hurts',
                'gala kharab', 'gale me dard', 'gale mein dard', 'gala dard', 'gala dukh*', 'gale me kharash', 'kharash',
                'tonsil*', 'throat', 'gala', 'gale', 'hoarse', 'voice gone', 'awaz baith*', 'ghasa dukh*']
        },
        {
            id: 'headache', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            title: 'Headache', aka: 'Sir dard, migraine', icon: 'fa-head-side-virus',
            needs: ['general', 'neurology'],
            signs: ['Dull, tight or throbbing pain in the head', 'May come with tiredness or sensitivity to light'],
            steps: [
                'Drink a glass or two of water.',
                'Rest in a quiet, dim room and close your eyes.',
                'Put a cool cloth on the forehead, or a warm one on the back of the neck.',
                'Eat something if you have missed a meal.',
                'Take a break from phone and computer screens.',
                'Gently massage the temples, neck and shoulders.',
                'Paracetamol may be taken if needed, as written on the pack.'
            ],
            avoid: ['Do not take painkillers on more than 2 or 3 days a week. Overuse causes more headaches.',
                'Do not skip meals or sleep.'],
            doctorIf: ['Headaches more than twice a week', 'Headaches that are getting worse or wake you from sleep',
                'Headache with repeated vomiting', 'Headache that starts after a new medicine'],
            emergencyIf: ['Sudden, severe headache, the worst of your life', 'Headache with fever and a stiff neck',
                'Weakness, numbness, slurred speech, confusion or loss of vision', 'Headache after a head injury',
                'Headache with a seizure'],
            ageNotes: {
                child: ['Common causes are too little water, skipped meals, long screen time and poor sleep. Also get the eyesight tested.',
                    'See a doctor for morning headaches with vomiting, or any headache after a head injury.'],
                adult: ['Notice what triggers your headaches: stress, too little sleep, strong sun, hunger or certain foods.'],
                senior: ['A new kind of headache after the age of 60 should be seen by a doctor today.',
                    'Check the blood pressure. Scalp tenderness, jaw pain while chewing or a change in vision needs urgent care.']
            },
            keywords: ['headache*', 'head ache', 'head pain', 'head is paining', 'head hurts', 'sir dard', 'sar dard',
                'sirdard', 'sardard', 'sir me dard', 'sir mein dard', 'sar me dard', 'sar mein dard', 'migraine',
                'sir dukh*', 'doke dukh*', 'dokedukhi']
        },
        {
            id: 'acidity', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            title: 'Acidity, gas and indigestion', aka: 'Heartburn, seene me jalan', icon: 'fa-fire-flame-curved',
            needs: ['gastroenterology', 'general'],
            signs: ['Burning in the upper stomach or chest after eating', 'Sour taste, burping or bloating', 'Feeling too full'],
            steps: [
                'Sit upright. Do not lie down for 2 to 3 hours after a meal.',
                'Sip plain water slowly.',
                'Loosen a tight belt or waistband.',
                'Eat smaller meals, slowly, at regular times.',
                'An antacid may be taken as written on the pack.',
                'At night, raise the head end of the bed a little.'
            ],
            avoid: ['Avoid spicy, oily and sour food, tea, coffee and fizzy drinks until it settles.',
                'Avoid alcohol and smoking.', 'Do not eat late at night.',
                'Do not take painkillers such as ibuprofen on an empty stomach.'],
            doctorIf: ['Symptoms on most days for more than 2 weeks', 'Trouble swallowing or food sticking',
                'Weight loss without trying', 'Vomiting again and again'],
            emergencyIf: ['Chest pain or pressure with sweating, breathlessness, or pain spreading to the arm or jaw. This may be the heart, not acidity.',
                'Vomiting blood or passing black, tarry stools'],
            ageNotes: {
                child: ['Tummy discomfort after oily or junk food usually settles with water and a light meal.',
                    'A child who complains often, vomits or loses weight should see a doctor.'],
                adult: ['Stress, irregular meals and too much tea or coffee are the usual causes.'],
                senior: ['In seniors a heart attack can feel like gas. If the discomfort is new, comes with sweating or breathlessness, or does not settle in 15 to 20 minutes, call 108.',
                    'Some regular medicines irritate the stomach. Ask a doctor to review them.']
            },
            keywords: ['acidity', 'acid reflux', 'heartburn', 'heart burn', 'gas', 'gas problem', 'gastric', 'indigestion',
                'apach', 'badhazmi', 'khatti dakar', 'dakar', 'burping', 'bloating', 'bloated', 'pet phool*',
                'seene me jalan', 'seene mein jalan', 'chest burning', 'burning in chest', 'burning in stomach',
                'pet me jalan', 'pet mein jalan', 'jalan', 'pitta', 'ambat', 'sour taste', 'jaljal']
        },
        {
            id: 'loose-motions', category: 'everyday', severity: 'mild', vulnerable: ['child', 'senior'],
            title: 'Loose motions', aka: 'Diarrhoea, dast, pet kharab', icon: 'fa-toilet',
            needs: ['gastroenterology', 'general'],
            signs: ['Watery stools three or more times a day', 'Stomach cramps', 'Thirst and tiredness'],
            steps: [
                'Start ORS straight away and sip it after every loose stool.',
                'No ORS packet? Mix 6 level teaspoons of sugar and half a level teaspoon of salt in 1 litre of clean drinking water.',
                'Keep eating: khichdi, curd rice, banana, toast, dal water.',
                'Also good: coconut water, buttermilk, or nimbu pani with salt and sugar.',
                'Wash hands with soap after the toilet and before eating.',
                'Rest.'
            ],
            avoid: ['Do not take tablets that stop the stools if there is fever or blood, and never give them to a child.',
                'Avoid fizzy drinks, packaged juice, and oily or spicy food.',
                'Do not stop eating or drinking.'],
            doctorIf: ['Loose motions for more than 2 days', 'High fever or severe stomach pain',
                'Very thirsty, dry mouth, very little or dark urine, or dizziness', 'Cannot keep fluids down'],
            emergencyIf: ['Blood in the stool', 'No urine for 8 hours, sunken eyes, or very drowsy'],
            ageNotes: {
                child: ['See a doctor today. Young children lose water very quickly.',
                    'Give ORS after each loose stool: about a quarter to half a cup for a child under 2 years, and half to one cup for an older child. Give it in small sips or by spoon.',
                    'Continue breastfeeding and normal feeds.',
                    'Go to a hospital now if there are no tears when crying, no urine for 6 to 8 hours, sunken eyes, or the child is drowsy or refuses to drink.'],
                adult: ['Most cases settle in a day or two. ORS matters more than any tablet.'],
                senior: ['See a doctor today. Loss of water affects the kidneys and blood-pressure medicines in seniors.',
                    'Dizziness on standing up is an early sign of dehydration.']
            },
            keywords: ['loose motion', 'loose motions', 'loosemotion', 'loosemotions', 'diarrhoea', 'diarrhea', 'dast',
                'julab', 'jhulab', 'pet kharab', 'stomach upset', 'upset stomach', 'watery stool', 'watery stools', 'potty',
                'loose stool', 'loose stools', 'food poisoning', 'motions', 'pet chal*', 'hagwan']
        },
        {
            id: 'vomiting', category: 'everyday', severity: 'mild', vulnerable: ['child', 'senior'],
            title: 'Vomiting and nausea', aka: 'Ulti, ji machalna', icon: 'fa-face-dizzy',
            needs: ['gastroenterology', 'general'],
            signs: ['Feeling sick or throwing up', 'Not wanting to eat'],
            steps: [
                'After vomiting, rest the stomach for 30 to 60 minutes.',
                'Then take small sips of ORS or water every 5 to 10 minutes.',
                'When the sips stay down, start bland food: toast, banana, rice or khichdi.',
                'Ginger or lemon in water can ease the sick feeling.',
                'Rest with the head raised and get fresh air.'
            ],
            avoid: ['Do not gulp large amounts of water at once.',
                'Avoid oily, spicy and milky food until you feel better.',
                'Do not lie flat straight after eating.'],
            doctorIf: ['Vomiting for more than 24 hours', 'Cannot keep even sips down for 8 to 12 hours',
                'Very little urine, dry mouth or dizziness', 'You may be pregnant', 'Vomiting started after a new medicine'],
            emergencyIf: ['Blood, green fluid or coffee-coloured bits in the vomit', 'Severe stomach pain',
                'Severe headache or stiff neck', 'Vomiting after a head injury', 'Vomiting with chest pain or sweating'],
            ageNotes: {
                child: ['See a doctor today. Give one spoon (5 ml) of ORS every few minutes.',
                    'Go to a hospital now if a baby vomits for more than 8 hours, refuses all fluids, has no urine for 6 to 8 hours or is very sleepy.'],
                adult: ['A single episode after bad food usually settles on its own within a day.'],
                senior: ['See a doctor today. Seniors dehydrate quickly and may not be able to keep their regular medicines down.',
                    'Vomiting with chest discomfort or sweating can be a heart attack. Call 108.']
            },
            keywords: ['vomit*', 'ulti', 'ultiya', 'ulti ho rahi', 'nausea', 'nauseous', 'ji machal*', 'jee machal*',
                'matli', 'throwing up', 'threw up', 'puke*', 'puking', 'food poisoning', 'ubkai', 'motion sickness',
                'car sick', 'malmal*', 'okari']
        },
        {
            id: 'stomach-ache', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            title: 'Stomach ache', aka: 'Pet dard, cramps', icon: 'fa-person-dots-from-line',
            needs: ['gastroenterology', 'general'],
            signs: ['Pain or cramps in the tummy', 'Gas or bloating'],
            steps: [
                'Rest in a comfortable position.',
                'Put a hot water bag or warm cloth on the tummy.',
                'Sip water, or jeera or ajwain water.',
                'Eat light food in small amounts.',
                'Go to the toilet if you feel the need.'
            ],
            avoid: ['Do not take ibuprofen or aspirin for stomach pain. They irritate the stomach.',
                'Avoid heavy, oily and spicy food.', 'Do not take laxatives for an unexplained pain.'],
            doctorIf: ['Pain lasts more than 24 hours or keeps coming back', 'Pain with fever or vomiting',
                'Pain or burning while passing urine', 'You may be pregnant'],
            emergencyIf: ['Sudden, severe pain', 'Pain that moves to the lower right side of the tummy',
                'A hard, swollen tummy', 'Blood in the stool or vomit', 'Pain with chest pressure or breathlessness'],
            ageNotes: {
                child: ['Go to a hospital if the child cannot be comforted, pulls the knees up, has pain on the lower right side, vomits green fluid, or has pain or swelling in the groin.',
                    'Constipation is a common cause in children. Ask about the last stool.'],
                adult: ['Period cramps: a hot water bag on the lower tummy, a gentle walk and rest usually help. See a doctor if the pain is severe every month.'],
                senior: ['See a doctor today. Stomach pain in seniors has a serious cause more often than in younger people.']
            },
            keywords: ['stomach ache', 'stomachache', 'stomach pain', 'stomach is paining', 'pain in stomach',
                'tummy ache', 'tummy pain', 'pet dard', 'pet me dard', 'pet mein dard', 'pait dard', 'pait me dard',
                'pot dukh*', 'potdukhi', 'abdominal pain', 'abdomen pain', 'belly pain', 'cramps', 'marod',
                'pet me marod', 'period pain', 'period cramps', 'periods pain', 'stomach']
        },
        {
            id: 'constipation', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Constipation', aka: 'Kabz', icon: 'fa-hourglass-half',
            needs: ['gastroenterology', 'general'],
            signs: ['Hard stools or fewer than three stools a week', 'Straining, bloating or a feeling of not being empty'],
            steps: [
                'Drink 8 to 10 glasses of water a day. A glass of warm water in the morning helps.',
                'Eat more fibre: papaya, guava, vegetables, salad, whole grains and dals.',
                'Isabgol with a full glass of water at night can help.',
                'Walk or exercise every day.',
                'Go to the toilet as soon as you feel the urge, and at the same time each day.',
                'Put a small stool under the feet while sitting on a western toilet.'
            ],
            avoid: ['Do not use laxatives every day without a doctor\'s advice.',
                'Do not hold the urge.', 'Cut down on maida, fried food and packaged snacks.'],
            doctorIf: ['Constipation for more than 2 weeks', 'Blood in the stool', 'Weight loss without trying',
                'A recent change in bowel habit that does not settle'],
            emergencyIf: ['Severe pain and a swollen tummy with vomiting', 'Cannot pass stool or gas at all'],
            ageNotes: {
                child: ['Give more water, fruit and vegetables, and make time for the toilet after meals.',
                    'Do not give laxatives or enemas to a child without a doctor\'s advice.'],
                adult: ['Long hours of sitting and low water intake are common causes. Stand up and walk every hour.'],
                senior: ['Iron, calcium and some painkillers cause constipation. Ask a doctor to review your medicines.',
                    'New constipation that lasts in a senior should be checked by a doctor.']
            },
            keywords: ['constipat*', 'kabz', 'kabj', 'qabz', 'cant pass stool', 'hard stool', 'hard stools',
                'not passing stool', 'no motion', 'potty nahi', 'pet saaf nahi', 'latrine nahi', 'toilet nahi ho raha',
                'malavrodh', 'baddhakoshth*']
        },
        {
            id: 'minor-cut', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Small cut or scrape', aka: 'Chot, kharoch', icon: 'fa-bandage',
            needs: ['general'],
            signs: ['A shallow cut or grazed skin', 'Light bleeding that slows on its own'],
            steps: [
                'Wash your hands.',
                'Press on the cut with a clean cloth for 5 to 10 minutes until the bleeding stops.',
                'Rinse the wound under clean running water. Wash the skin around it with soap.',
                'Apply an antiseptic.',
                'Cover it with a plaster or sterile dressing. Change it every day and keep it dry.',
                'Check when the last tetanus injection was. If it was more than 5 years ago or you are not sure, get one.'
            ],
            avoid: ['Do not put turmeric, coffee powder, toothpaste or soil on the wound.',
                'Do not blow on it or lick it.', 'Do not use cotton wool directly on the wound. It sticks.'],
            doctorIf: ['The cut is deep, gaping or longer than about 2 cm. It may need stitches within a few hours.',
                'Dirt or glass cannot be washed out', 'The cut was from a rusty or dirty object, or from a bite',
                'Redness spreading, swelling, pus, more pain or fever in the next days', 'The cut is on the face'],
            emergencyIf: ['Bleeding does not stop after 10 minutes of firm pressure', 'Blood is spurting'],
            ageNotes: {
                child: ['Stay calm and comfort the child first. Children take their cue from you.',
                    'Check the vaccination card for tetanus (DPT) doses.'],
                adult: ['Keep the wound covered at work, especially when handling food, soil or machines.'],
                senior: ['People with diabetes should show a doctor any wound on the foot, however small.',
                    'Thin skin and blood thinners mean more bleeding. Press for longer.']
            },
            keywords: ['cut', 'cuts', 'scrape*', 'scratch*', 'graze*', 'kharoch', 'kat gaya', 'kat gayi', 'kat gya',
                'kat gai', 'chot lag*', 'chot', 'small wound', 'small cut', 'minor cut', 'paper cut', 'knife cut', 'blade',
                'chhil gaya', 'chil gaya', 'kapla', 'kaple', 'wound', 'ghav', 'ghaav', 'zakham', 'jakham', 'bleeding',
                'khoon', 'khun'],
            strong: BLEED_MINOR,
            weak: BLEED_SERIOUS.concat(['head', 'sir', 'sar', 'dog', 'kutta', 'snake', 'nose', 'naak', 'nak', 'stool',
                'vomit', 'urine', 'gums'])
        },
        {
            id: 'minor-burn', category: 'everyday', severity: 'mild', vulnerable: ['child', 'senior'],
            timer: { label: 'Cool the burn under running water', minutes: 20 },
            title: 'Small burn or scald', aka: 'Jal gaya, hot water or tawa burn', icon: 'fa-fire-burner',
            needs: ['burns', 'general'],
            signs: ['Red, painful skin smaller than the palm', 'No blisters, or one small blister'],
            steps: [
                'Hold the burn under cool running water for 20 minutes, straight away.',
                'Take off rings, bangles or a watch near the burn before it swells.',
                'Cover it loosely with cling film or a clean cloth that does not shed fluff.',
                'Paracetamol may be taken for pain, as written on the pack.',
                'After cooling, aloe vera gel or a plain moisturiser soothes a mild red burn.'
            ],
            avoid: ['Do not use ice.', 'Do not apply toothpaste, ghee, butter, oil or turmeric.',
                'Do not burst a blister.'],
            doctorIf: ['The burn is bigger than the person\'s palm', 'There are blisters',
                'The burn is on the face, hands, feet, a joint or private parts',
                'Redness spreading, pus or fever in the next days', 'The pain is not controlled'],
            emergencyIf: ['A chemical or electrical burn', 'White or charred skin', 'Burn inside the mouth or with breathing difficulty'],
            ageNotes: {
                child: ['See a doctor today for any blistered burn, or one bigger than a coin.',
                    'Cool the burn but keep the child warm.',
                    'Keep hot tea, dal and cooker steam out of reach. Most burns in children are scalds.'],
                adult: ['Kitchen burns are the most common. Cooling for the full 20 minutes makes the biggest difference.'],
                senior: ['See a doctor today. Older skin burns deeper and heals slowly.',
                    'People with diabetes should have any burn on the foot checked.']
            },
            keywords: ['burn*', 'burnt', 'jal gaya', 'jal gayi', 'jal gya', 'jalna', 'scald*', 'hot water', 'hot tea',
                'chai gir*', 'hot oil', 'tawa', 'steam burn', 'sunburn', 'bhajla', 'bhajle', 'chhala', 'chhale',
                'blister*', 'haath jal*', 'hath jal*', 'ungli jal*'],
            strong: BURN_MINOR, weak: BURN_SERIOUS.concat(NOT_A_BURN)
        },
        {
            id: 'nosebleed', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            timer: { label: 'Keep pinching the nose', minutes: 10 },
            title: 'Nosebleed', aka: 'Naak se khoon, nakseer', icon: 'fa-droplet',
            needs: ['ent', 'general'],
            signs: ['Bleeding from one or both nostrils'],
            steps: [
                'Sit up and lean slightly forward.',
                'Pinch the soft part of the nose, just below the bony bridge, for 10 to 15 minutes without letting go.',
                'Breathe through the mouth and spit out any blood.',
                'Put a cold pack on the bridge of the nose.',
                'After it stops, do not blow or pick the nose, bend down or lift heavy things for 24 hours.'
            ],
            avoid: ['Do not tilt the head back or lie down. Blood runs into the throat.',
                'Do not push cotton or tissue deep into the nostril.'],
            doctorIf: ['Nosebleeds that keep coming back', 'The person takes blood-thinning medicine',
                'High blood pressure'],
            emergencyIf: ['Bleeding continues after 20 minutes of pinching', 'Bleeding after a blow to the head or face',
                'Heavy bleeding with dizziness or weakness'],
            ageNotes: {
                child: ['Nosebleeds are common in children, usually from dry air or picking the nose. The steps are the same.',
                    'Keep the nails short. A little petroleum jelly inside the nostrils prevents dryness.'],
                adult: ['Hot, dry weather and air-conditioned rooms dry the nose. Saline spray helps.'],
                senior: ['See a doctor today. In seniors nosebleeds are often linked to blood pressure or blood thinners.',
                    'If it has not stopped in 15 to 20 minutes, go to a hospital.']
            },
            keywords: ['nosebleed', 'nosebleeds', 'nose bleed', 'nose bleeds', 'nose bleeding', 'nose is bleeding',
                'bleeding from nose', 'bleeding from the nose', 'bleeding nose', 'blood from nose', 'naak se khoon',
                'nak se khoon', 'naak se khun', 'nakseer', 'naksir', 'nakatun rakt']
        },
        {
            id: 'sprain', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            timer: { label: 'Cold pack on the joint', minutes: 15 },
            title: 'Sprain or muscle strain', aka: 'Moch, twisted ankle', icon: 'fa-person-walking-with-cane',
            needs: ['orthopaedics'],
            signs: ['Pain and swelling around a joint after a twist or fall', 'Bruising', 'Painful to move or put weight on'],
            steps: [
                'Rest the joint. Stop the activity.',
                'Ice: hold a cold pack wrapped in cloth on it for 15 to 20 minutes, every 2 to 3 hours for the first 2 days.',
                'Compress: wrap it with a crepe bandage, firm but not tight.',
                'Elevate: keep it raised on pillows, above the level of the heart when you can.',
                'After 2 to 3 days, start moving it gently.'
            ],
            avoid: ['For the first 3 days avoid heat, alcohol, running and massage. They increase swelling.',
                'Do not tie the bandage so tight that the toes or fingers go numb or blue.'],
            doctorIf: ['Cannot put weight on it or walk four steps', 'The joint looks out of shape',
                'You heard a crack or pop at the time of injury', 'Numbness or tingling',
                'No improvement after 3 to 5 days'],
            ageNotes: {
                child: ['In children an injury near a joint can damage the growing part of the bone and look like a sprain.',
                    'If the child will not use the limb after a day, or presses on the bone and it hurts, get an X-ray.'],
                adult: ['Returning to sport too early is the usual reason sprains come back. Wait until it is pain-free.'],
                senior: ['See a doctor today. After a fall a broken wrist, ankle or hip is more likely than a sprain in seniors.']
            },
            keywords: ['sprain*', 'moch', 'twisted ankle', 'ankle twist', 'ankle twisted', 'twisted', 'ankle',
                'pair mud*', 'pair mudh*', 'paon mud*', 'muscle pull', 'pulled muscle', 'muscle strain', 'strain',
                'ligament', 'swollen ankle', 'wrist pain', 'knee pain', 'murgal*', 'lachak']
        },
        {
            id: 'insect-sting', category: 'everyday', severity: 'mild', vulnerable: [],
            timer: { label: 'Cold pack on the bite', minutes: 10 },
            title: 'Insect bite or sting', aka: 'Bee, wasp, ant, mosquito', icon: 'fa-bug',
            needs: ['general', 'dermatology'],
            signs: ['A red, itchy or painful bump', 'Mild swelling around the bite'],
            steps: [
                'If a sting is left in the skin, scrape it out sideways with a card or fingernail.',
                'Wash the area with soap and water.',
                'Hold a cold pack wrapped in cloth on it for 10 to 15 minutes.',
                'Keep the area raised if you can.',
                'Calamine lotion eases itching. An anti-allergy tablet may be taken as a pharmacist advises.'
            ],
            avoid: ['Do not squeeze the sting with fingers or tweezers. More venom goes in.',
                'Do not scratch.', 'Do not apply kerosene, chuna or hot objects.'],
            doctorIf: ['Redness or swelling that keeps spreading after 2 days', 'Pus or fever', 'A tick attached to the skin',
                'Many bites with a fever a few days later'],
            emergencyIf: ['Swelling of the face, lips or tongue, breathing difficulty, or a rash all over. Call 108.',
                'A sting inside the mouth or throat', 'Many stings at once',
                'A scorpion sting with severe pain, sweating or vomiting'],
            ageNotes: {
                child: ['Take a child with a scorpion sting or many bee stings to a hospital at once. The venom acts more strongly in a small body.',
                    'Use mosquito nets and cover arms and legs in the evening.'],
                adult: ['If you have reacted badly to a sting before, carry your prescribed injector and tell people around you.'],
                senior: ['Many stings at once can strain the heart. Go to a hospital even if you feel fine.']
            },
            keywords: ['insect bite', 'insect sting', 'bee sting', 'bee', 'bees', 'wasp', 'hornet', 'madhumakhi',
                'madhu makkhi', 'sting', 'stung', 'mosquito bite', 'mosquito bites', 'mosquito', 'machhar', 'ant bite',
                'chinti', 'chiti', 'keeda', 'kida', 'keede ne kata', 'scorpion', 'bichhu', 'bichu', 'vinchu',
                'spider bite', 'bug bite', 'tick', 'insect', 'mashi chavli']
        },
        {
            id: 'heat-exhaustion', category: 'everyday', severity: 'mild', vulnerable: ['child', 'senior'],
            timer: { label: 'Rest in the shade and sip fluids', minutes: 30, done: '30 minutes are over. If the person is not better, see a doctor.' },
            title: 'Dehydration and heat exhaustion', aka: 'Pani ki kami, garmi lagna', icon: 'fa-sun',
            needs: ['general'],
            signs: ['Heavy sweating, thirst and tiredness', 'Headache, dizziness or muscle cramps',
                'Dark yellow urine or very little urine'],
            steps: [
                'Move to a cool, shaded place.',
                'Lie down and raise the legs slightly.',
                'Loosen clothing.',
                'Sip ORS, nimbu pani with salt and sugar, coconut water or buttermilk.',
                'Cool the skin with a wet cloth and a fan.',
                'Rest for the rest of the day. You should feel better within 30 minutes.'
            ],
            avoid: ['Do not go back out into the sun or exercise the same day.',
                'Avoid tea, coffee, alcohol and very sugary drinks.'],
            doctorIf: ['Not better after 30 to 60 minutes of rest and fluids', 'Cannot drink because of vomiting',
                'Very little urine for the rest of the day'],
            emergencyIf: ['Confusion, fainting or a seizure', 'Very hot skin that is no longer sweating',
                'Temperature of 104 °F (40 °C) or more. This is heatstroke. Call 108.'],
            ageNotes: {
                child: ['See a doctor today. Children heat up faster and may not say they are thirsty.',
                    'Offer water every 20 minutes during outdoor play.'],
                adult: ['Outdoor work between 12 and 4 pm carries the highest risk. Drink before you feel thirsty.'],
                senior: ['See a doctor today. Seniors feel less thirst, and water tablets and blood-pressure medicines add to the risk.']
            },
            keywords: ['dehydrat*', 'heat exhaustion', 'heat', 'garmi', 'dhoop', 'dhup', 'pani ki kami', 'too much sun',
                'sun exposure', 'muscle cramps', 'heat cramps', 'very thirsty', 'loo', 'thakan', 'unn', 'oon lagla',
                'thirsty']
        },
        {
            id: 'dizziness', category: 'everyday', severity: 'mild', vulnerable: ['senior'],
            title: 'Dizziness or fainting', aka: 'Chakkar aana, weakness', icon: 'fa-face-dizzy',
            needs: ['general', 'neurology', 'cardiology'],
            signs: ['Light-headed, unsteady or a spinning feeling', 'Pale and sweaty', 'A short faint with quick recovery'],
            steps: [
                'Sit or lie down at once so you do not fall.',
                'If lying down, raise the legs on a pillow or chair.',
                'Loosen tight clothing and get fresh air.',
                'Sip water. If a meal was missed, or the person has diabetes and is fully awake, give something sweet such as glucose, juice or sugar.',
                'Get up slowly: sit for a minute before standing.',
                'If someone has fainted, lay them flat and raise the legs. They should wake within a minute.'
            ],
            avoid: ['Do not drive, climb or use machines until you feel normal.',
                'Do not give food or drink to someone who is not fully awake.',
                'Do not make a fainted person sit or stand up quickly.'],
            doctorIf: ['Dizziness that keeps coming back', 'Dizziness with hearing loss or ringing in the ears',
                'It started after a new medicine', 'Any faint, to find the cause'],
            emergencyIf: ['The person does not wake within 1 minute. Turn them onto their side and call 108.',
                'Chest pain, a racing heartbeat or breathlessness',
                'Face drooping, weakness on one side or slurred speech', 'Severe headache',
                'Fainting during exercise', 'A head injury from the fall'],
            ageNotes: {
                child: ['Common causes are a missed breakfast, too little water and standing for a long time in the sun.',
                    'A child who faints during exercise or has chest pain needs a doctor urgently.'],
                adult: ['Low blood pressure, skipped meals, dehydration and standing up too fast are the usual causes.'],
                senior: ['See a doctor today. Dizziness in seniors can come from heart rhythm, blood pressure, medicines or a stroke.',
                    'Falls cause serious injuries. Sit down at the first sign.']
            },
            keywords: ['dizz*', 'chakkar', 'chakar', 'giddiness', 'giddy', 'lightheaded', 'light headed', 'faint*',
                'vertigo', 'weakness', 'kamzori', 'kamjori', 'low bp', 'low blood pressure', 'bp low', 'low sugar',
                'sugar low', 'sir ghoom*', 'sir ghum*', 'head spinning', 'spinning', 'blackout', 'ashaktapana',
                'passed out', 'bhowal', 'chakkar aana']
        },
        {
            id: 'toothache', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Toothache', aka: 'Daant dard', icon: 'fa-tooth',
            needs: ['dental'],
            signs: ['Pain in or around a tooth', 'Pain with hot, cold or sweet food', 'Sore gums'],
            steps: [
                'Rinse the mouth with warm salt water.',
                'Floss gently to remove food stuck between the teeth.',
                'Hold a cold pack on the cheek for 10 to 15 minutes.',
                'Paracetamol may be taken for pain, as written on the pack.',
                'A little clove oil on cotton, placed on the tooth, can dull the pain.',
                'See a dentist within a day or two, even if the pain eases.'
            ],
            avoid: ['Do not place an aspirin tablet on the gum. It burns the tissue.',
                'Do not put heat on the cheek.', 'Avoid very hot, cold or sweet food.'],
            doctorIf: ['Pain for more than 2 days', 'Pain with fever', 'A broken or loose tooth', 'Bad taste or pus near the tooth'],
            emergencyIf: ['Swelling of the face, jaw or under the eye', 'Trouble opening the mouth, swallowing or breathing',
                'A permanent tooth knocked out: hold it by the top, keep it in milk and reach a dentist within 30 to 60 minutes'],
            ageNotes: {
                child: ['Do not try to put back a knocked-out milk tooth. See a dentist.',
                    'Teething babies: a clean, cool teething ring helps. Avoid numbing gels unless a doctor advises.'],
                adult: ['Wisdom-tooth pain with swollen gums at the back of the mouth needs a dentist, not just painkillers.'],
                senior: ['Jaw pain that comes with exertion or chest discomfort may be from the heart. Call 108.',
                    'Badly fitting dentures can cause sores. Have them adjusted.']
            },
            keywords: ['toothache', 'tooth ache', 'tooth pain', 'teeth pain', 'tooth', 'teeth', 'daant dard', 'dant dard',
                'daant me dard', 'dant me dard', 'daant mein dard', 'daant', 'dant', 'dental pain', 'gum pain', 'gums',
                'masoode', 'wisdom tooth', 'cavity', 'knocked out tooth', 'tooth fell', 'daat dukh*']
        },
        {
            id: 'eye-irritation', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Eye irritation', aka: 'Dust in the eye, red or itchy eye', icon: 'fa-eye',
            needs: ['ophthalmology'],
            signs: ['Redness, watering or itching', 'A gritty feeling, as if something is in the eye'],
            steps: [
                'Do not rub the eye. Wash your hands first.',
                'Rinse the eye with clean drinking water for several minutes. Pour gently from the inner corner outwards, or blink into a bowl of water.',
                'Blink several times to let tears wash out dust.',
                'Take out contact lenses.',
                'A cool, clean wet cloth over closed eyes eases itching.'
            ],
            avoid: ['Do not rub.', 'Do not try to remove anything stuck in the eye.',
                'Do not use rose water, honey, or eye drops prescribed for someone else.',
                'Do not use steroid eye drops without a prescription.'],
            doctorIf: ['Redness with sticky discharge for more than 2 days. Use a separate towel; it spreads easily.',
                'The gritty feeling stays after rinsing', 'Eyes sensitive to light'],
            emergencyIf: ['A chemical splashed in the eye: rinse non-stop for 15 to 20 minutes and go to a hospital',
                'Something is stuck in the eye, or the eye was hit or cut', 'Sudden loss of vision or severe eye pain'],
            ageNotes: {
                child: ['Hold the child\'s eye open gently while you pour water from the inner corner.',
                    'Red, sticky eyes spread quickly in school. Keep the child at home until the discharge stops.'],
                adult: ['Long screen hours dry the eyes. Every 20 minutes, look at something far away for 20 seconds.'],
                senior: ['A painful red eye with blurred vision, haloes around lights or headache can be glaucoma. Go to an eye hospital now.']
            },
            keywords: ['eye', 'eyes', 'aankh', 'ankh', 'aankhon', 'aankhen', 'something in eye', 'something in my eye',
                'dust in eye', 'aankh me kuch', 'aankh mein kuch', 'red eye', 'red eyes', 'eye pain', 'itchy eyes',
                'burning eyes', 'eye irritation', 'conjunctivitis', 'pink eye', 'aankh aana', 'aankh lal', 'watery eyes',
                'chemical in eye', 'dole', 'dola', 'stye']
        },
        {
            id: 'skin-rash', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Skin rash or itching', aka: 'Khujli, daane, prickly heat', icon: 'fa-hand-dots',
            needs: ['dermatology', 'general'],
            signs: ['Red, itchy or bumpy skin', 'Raised patches that come and go'],
            steps: [
                'Cool the skin with a cool wet cloth or a cool bath.',
                'Apply calamine lotion or a plain, fragrance-free moisturiser.',
                'Wear loose cotton clothes.',
                'Stop any new soap, cream, cosmetic or food that may have caused it.',
                'Keep nails short and try not to scratch.',
                'An anti-allergy tablet may be taken as a pharmacist advises.'
            ],
            avoid: ['Do not use steroid creams without a prescription.',
                'Do not scratch until the skin breaks.', 'Avoid hot water and strong soap.'],
            doctorIf: ['Rash for more than a week, or spreading', 'Painful rash, or blisters in a band on one side of the body',
                'Pus, crusting or fever', 'Rash that began after a new medicine'],
            emergencyIf: ['Swelling of the lips or face, or breathing difficulty. Call 108.',
                'Rash with fever that does not fade when a glass is pressed on it',
                'Skin blistering or peeling over large areas'],
            ageNotes: {
                child: ['A child with fever and a rash should see a doctor the same day.',
                    'Prickly heat (ghamori): keep the child cool in loose cotton and avoid thick creams or powder in skin folds.'],
                adult: ['New detergents, hair dyes, metal jewellery and plants are common triggers.'],
                senior: ['A painful, blistering band on one side of the body may be shingles. Treatment works best within 3 days, so see a doctor quickly.',
                    'Dry skin itches more with age. Moisturise after bathing.']
            },
            keywords: ['rash*', 'itch*', 'khujli', 'khujali', 'kharish', 'hives', 'pitti', 'daane', 'dane', 'red spots',
                'skin allergy', 'allergy', 'allergic', 'skin', 'ghamori*', 'prickly heat', 'eczema', 'ringworm', 'daad',
                'fungal', 'urticaria', 'khaj', 'pural'],
            weak: ['breathing', 'breathe', 'lips', 'tongue', 'throat', 'swollen', 'swelling']
        },
        {
            id: 'body-ache', category: 'everyday', severity: 'mild', vulnerable: [],
            title: 'Body ache and muscle pain', aka: 'Badan dard, back pain', icon: 'fa-person-rays',
            needs: ['general', 'orthopaedics'],
            signs: ['Aching muscles, stiffness or soreness', 'Tiredness'],
            steps: [
                'Rest, but keep moving gently.',
                'Use a hot water bag or take a warm bath to relax the muscles.',
                'Stretch slowly.',
                'Drink plenty of water.',
                'Get a full night\'s sleep.',
                'Paracetamol may be taken for pain, as written on the pack.'
            ],
            avoid: ['Do not lift heavy weights until the pain settles.',
                'Do not stay in bed for days with back pain. Gentle movement heals it faster.',
                'Do not take painkillers for more than a few days without advice.'],
            doctorIf: ['Body ache with high fever. In the monsoon get tested for dengue and chikungunya.',
                'Pain for more than a week', 'Very dark urine or severe weakness', 'Pain that began after a new medicine',
                'Back pain with numbness or weakness in a leg'],
            emergencyIf: ['Swelling, redness and pain in one calf', 'Back pain with loss of control over urine or stool',
                'Neck stiffness with fever'],
            ageNotes: {
                child: ['Leg pains at night in both legs that are gone by morning are usually growing pains.',
                    'A limp, a swollen joint, or pain with fever needs a doctor.'],
                adult: ['Poor posture and long hours at a desk are common causes. Adjust your chair and take short walks.'],
                senior: ['Tell a doctor about new muscle pain if you take cholesterol tablets.',
                    'Morning stiffness in the shoulders and hips that lasts more than an hour should be checked.']
            },
            keywords: ['body ache', 'bodyache', 'body pain', 'body is paining', 'badan dard', 'badan me dard',
                'badan mein dard', 'sharir dard', 'muscle pain', 'muscle ache', 'sore muscles', 'back pain', 'backache',
                'kamar dard', 'peeth dard', 'joint pain', 'jodon me dard', 'ang dukh*', 'angdukhi', 'leg pain',
                'neck pain']
        }
    ];

    // ------------------------------------------------------------------
    // 5. Mild / serious versions of the same problem.
    //    If a message matches both equally, the chatbot asks which one.
    //    question : what to ask;  mild / serious : button labels
    // ------------------------------------------------------------------
    const GUIDE_PAIRS = [
        {
            mild: 'mild-fever', serious: 'high-fever',
            question: 'How high is the fever?',
            mildLabel: 'Below 101 °F (38.3 °C)', seriousLabel: '101 °F (38.3 °C) or more'
        },
        {
            mild: 'minor-cut', serious: 'severe-bleeding',
            question: 'How bad is the bleeding?',
            mildLabel: 'Small cut, bleeding slows down', seriousLabel: 'Heavy bleeding, will not stop'
        },
        {
            mild: 'minor-burn', serious: 'burns',
            question: 'How big is the burn?',
            mildLabel: 'Small, red, smaller than the palm', seriousLabel: 'Large, blistered, chemical or electrical'
        },
        {
            mild: 'heat-exhaustion', serious: 'heatstroke',
            question: 'How is the person right now?',
            mildLabel: 'Tired and sweating but alert', seriousLabel: 'Confused, fainted or very hot skin'
        },
        {
            mild: 'dizziness', serious: 'unresponsive',
            question: 'Is the person awake now?',
            mildLabel: 'Awake, feeling dizzy or weak', seriousLabel: 'Not responding or not breathing'
        },
        {
            mild: 'skin-rash', serious: 'severe-allergy',
            question: 'What kind of allergic reaction is it?',
            mildLabel: 'Itchy skin or rash only', seriousLabel: 'Swollen face or lips, or trouble breathing'
        }
    ];

    // ------------------------------------------------------------------
    // 6. Emergency numbers in India
    //    ages : age groups for which this number is shown first
    // ------------------------------------------------------------------
    const CONTACTS = [
        { number: '112', title: 'All emergencies', description: 'Police, fire and ambulance through one number, anywhere in India', icon: 'fa-tower-broadcast', main: true },
        { number: '108', title: 'Ambulance', description: 'Free emergency ambulance in most states', icon: 'fa-truck-medical', main: true },
        { number: '102', title: 'Ambulance for mothers and babies', description: 'Free ambulance, mainly for pregnant women and infants', icon: 'fa-baby', ages: ['child'] },
        { number: '1098', title: 'Child helpline', description: 'For a child in danger or distress', icon: 'fa-child-reaching', ages: ['child'] },
        { number: '14567', title: 'Elderline', description: 'National helpline for senior citizens', icon: 'fa-person-cane', ages: ['senior'] },
        { number: '1800 116 117', title: 'Poison information', description: 'National Poisons Information Centre, AIIMS. Free, day and night', icon: 'fa-flask-vial' },
        { number: '100', title: 'Police', description: 'Crime, accidents and safety', icon: 'fa-shield-halved' },
        { number: '101', title: 'Fire brigade', description: 'Fire and rescue', icon: 'fa-fire-extinguisher' },
        { number: '181', title: 'Women helpline', description: 'Support for women in distress', icon: 'fa-person-dress' },
        { number: '14416', title: 'Tele-MANAS', description: 'Free mental-health support from the Government of India, day and night', icon: 'fa-comments' },
        { number: '1070', title: 'Disaster control room', description: 'Floods, earthquakes and other disasters', icon: 'fa-house-flood-water' }
    ];

    global.HFData = {
        AGE_GROUPS, URGENCY_LEVELS, SEVERITY_SCORE, SPECIALITIES, GUIDES, GUIDE_PAIRS, CONTACTS
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
