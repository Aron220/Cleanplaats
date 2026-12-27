/**
 * The search assistant ("Zoekhulp"): you say what you want in your own words,
 * and it reads the advertisements and shows the best three.
 *
 * This file does the looking up: the searches and the ad pages are fetched
 * here, from the site the user is already on. The server only gets texts to
 * judge, a handful of calls per question (see src/assistant.js there): `plan`
 * turns the question into a search
 * (`refine` changes it), `pick` says which results are worth
 * opening, `read` judges one advertisement.
 *
 * What it says about an advertisement is one of the user's own wishes with a
 * literal quote next to it, or a judgement from laying them side by side, and
 * then it says that it is an estimate.
 *
 * After the results the user can go on ("no plastic"). That runs the same steps
 * again with a changed plan, reusing what was fetched and read: see
 * `session` in runAssistant().
 *
 * Only for accounts the server lets in. The panel stores that when it loads
 * (rememberAssistantAccess), so nobody else's browser asks the server anything.
 */

var CLEANPLAATS_ASSISTANT_KEY = 'cleanplaatsAssistant';
// The last results, only in this browser. After a day most of it is old news.
var CLEANPLAATS_ASSISTANT_LAST_KEY = 'cleanplaatsAssistantLast';
var CLEANPLAATS_ASSISTANT_KEEP_MS = 24 * 60 * 60 * 1000;
// The server forgets a question after an hour, and then it can't be changed.
var CLEANPLAATS_ASSISTANT_CHANGE_MS = 55 * 60 * 1000;
// A page of 100 holds at most 30 advertisements from private sellers; the
// others are web shops, which most people have hidden. Hence several pages.
var CLEANPLAATS_ASSISTANT_PAGE = 100;
var CLEANPLAATS_ASSISTANT_MAX_PAGES = 5;
var CLEANPLAATS_ASSISTANT_MAX_ADS = 150;
var CLEANPLAATS_ASSISTANT_LIST = 25;
var CLEANPLAATS_ASSISTANT_ENOUGH = 40;
var CLEANPLAATS_ASSISTANT_MAX_READ = 18;
var CLEANPLAATS_ASSISTANT_MAX_READ_AGAIN = 12;
// Ad pages at a time. The same restraint as the bid filter: this is the user's
// own connection to a site with bot protection.
var CLEANPLAATS_ASSISTANT_CONCURRENCY = 4;
var CLEANPLAATS_ASSISTANT_TIMEOUT_MS = 10 * 1000;
var CLEANPLAATS_ASSISTANT_MAX_QUESTION = 300;
// The server allows about this many rounds per question; see CALLS_PER_QUESTION.
var CLEANPLAATS_ASSISTANT_MAX_CHANGES = 4;

// So many of the ads that dropped out are shown right away.
var CLEANPLAATS_ASSISTANT_CLOSEST = 3;

// The waiting hedgehog does something small this often, and falls asleep when
// nobody has done anything after a few of those.
var CLEANPLAATS_ASSISTANT_IDLE_MS = 16 * 1000;
var CLEANPLAATS_ASSISTANT_IDLES_AWAKE = 6;

// How the server words the number someone wants, among the other wishes.
var ASSISTANT_COUNT_WISH = /^\d+ stuks?$/;

var ASSISTANT_TEXT = {
    name: 'Zoekhulp',
    title: 'Zeg wat je zoekt, wij lezen de advertenties',
    intro: 'Ook wat filters niet kunnen, zoals wat de verkoper in de tekst schrijft.',
    label: 'Wat zoek je precies?',
    // Typed into the empty field one after the other. With a slip, that is
    // typed first and put right.
    typed: [
        { text: 'ThinkPad met 16 GB, tot € 400', slip: 'ThinkPda' },
        { text: 'kinderfiets 16 inch, bijna nieuw' },
        { text: 'bankstel uit een huis zonder huisdieren', slip: 'bankstel uit een hius' }
    ],
    typedStart: 'Bijv. ',
    search: 'Zoek de beste',
    open: 'Laat ons zoeken',
    examples: 'Bijvoorbeeld',
    exampleList: ['Racefiets maat 56, geen aluminium frame, tot € 600', 'Eiken eettafel van 2 meter, ophalen in Gelderland'],
    left: count => (count === 1 ? 'Nog 1 vraag deze maand' : `Nog ${count} vragen deze maand`),
    small: 'Een computer leest mee en kan zich vergissen. Je vraag en de advertenties worden in de EU gelezen, zonder je naam of e-mailadres.',
    close: 'Sluiten',
    hideBar: 'Verberg de zoekhulp',
    barHidden: 'Zoekhulp verborgen. Je opent hem nu in het Cleanplaats-paneel.',
    change: 'Wijzig',
    starting: 'Even kijken wat er staat',
    reading: (done, total) => `${done} van de ${total} gelezen`,
    stageQuestion: 'We zetten je vraag om in een zoekopdracht.',
    stageSearch: 'We halen de advertenties op.',
    stageTitles: 'We kiezen welke het lezen waard zijn.',
    stageCompare: 'We leggen de advertenties naast elkaar.',
    stepSearch: 'Advertenties zoeken op Marktplaats',
    stepSearched: count => `${assistantAds(count)} bekeken op ${getAlertsSiteName()}`,
    stepRead: count => (count ? `De ${count} die lijken te passen lezen we helemaal` : 'Lezen wat lijkt te passen'),
    stepChoose: 'De beste drie kiezen',
    stepCompare: 'Met elkaar vergelijken',
    stop: 'Stop met zoeken',
    found: count => ['', 'Deze past het best', 'Deze twee passen het best', 'Deze drie passen het best'][count],
    foundFrom: count => `Uit ${assistantAds(count)}.`,
    best: count => ['', 'Dit is de beste', 'Dit zijn de beste twee', 'Dit zijn de beste drie'][count],
    bestFrom: (count, read) => `Uit ${assistantAds(count)}. We vergeleken er ${read} met elkaar, niet met prijzen in de winkel.`,
    near: 'Niets voldoet zeker aan alles',
    nearFrom: count => `Uit ${assistantAds(count)}. Dit komt het dichtst in de buurt. Vraag na wat er niet bij staat.`,
    labelNear: 'Komt in de buurt',
    estimate: 'Onze inschatting',
    labelBest: 'Beste keus',
    labelCheapest: 'Voordeligste',
    bestFit: 'hoe goed ze bij de eisen passen',
    dropped: 'Wat afviel',
    droppedOther: 'andere passen nu beter',
    droppedPrice: price => `${price} valt buiten je budget`,
    changeLabel: 'Nog iets aanpassen?',
    changePlaceholder: 'Bijvoorbeeld: geen plastic, of tot € 300',
    changeButton: 'Pas aan',
    changesUsed: 'Wil je iets heel anders? Stel dan een nieuwe vraag.',
    newQuestion: 'Nieuwe vraag',
    changeExpired: 'Aanpassen kan tot een uur na je vraag. Daarna stel je een nieuwe.',
    lastQuestion: 'Je vorige vraag',
    lastOpen: 'Bekijk resultaten',
    stillSearching: 'We zijn nog aan het zoeken',
    stillOpen: 'Kijk mee',
    searchedAt: when => `Gezocht ${when}. Er kan intussen iets verkocht zijn.`,
    adjusting: 'Even aanpassen',
    how: 'Hoe kiest de zoekhulp?',
    howList: [
        ['De advertenties zelf', 'We lezen wat verkopers schrijven. Wat tussen aanhalingstekens staat, staat letterlijk in de advertentie.'],
        ['Onze inschatting', 'De computer vergelijkt de advertenties met elkaar en gebruikt wat hij over het artikel weet, zoals hoe oud een model is. Dat kan fout zijn.'],
        ['Geen tests of reviews', 'We hebben niets zelf geprobeerd en kennen de verkopers niet. Vraag dus altijd nog even na wat voor jou belangrijk is.']
    ],
    nothing: 'Vandaag staat er niets dat echt past',
    nothingClosest: count => `We bekeken ${assistantAds(count)}. Deze kwam het dichtst in de buurt.`,
    nothingAtAll: count => (count ? `We bekeken ${assistantAds(count)}.` : 'Op deze zoekopdracht staan geen advertenties.'),
    wishes: (met, total) => `${met} van ${total} ${total === 1 ? 'eis' : 'eisen'}`,
    notSaid: 'staat er niet bij',
    notMet: 'klopt niet',
    beware: 'Let op',
    view: 'Bekijk advertentie',
    rest: 'Waarom de rest afviel',
    restFrom: count => (count === 1 ? 'We vonden 1 advertentie:' : `We vonden ${count} advertenties:`),
    restSkipped: count => `${count === 1 ? 'viel' : 'vielen'} meteen af op titel en eerste regels`,
    restUnread: count => `${count === 1 ? 'kon' : 'konden'} we niet openen`,
    restRead: count => `${count === 1 ? 'viel' : 'vielen'} af toen we de hele tekst lazen`,
    restBest: count => `${count === 1 ? 'past' : 'passen'} het best`,
    restNearest: count => `${count === 1 ? 'kwam' : 'kwamen'} het dichtst in de buurt`,
    restClosest: count => (count === 1 ? 'Deze kwam in de buurt' : 'Deze kwamen het dichtst in de buurt'),
    restNext: 'Daarna kwam',
    restAll: count => `Toon de andere ${count}`,
    restWrong: 'Is iets anders dan je zoekt',
    restDearer: 'Past ook, maar is duurder',
    restCompared: price => `${price}. Past ook, maar we vonden andere beter.`,
    watch: 'Houd nieuwe in de gaten',
    watchTitle: 'Zullen wij blijven kijken?',
    watchBody: 'Je krijgt een bericht zodra er iets nieuws op deze zoekopdracht komt. De eisen controleer je dan nog zelf.',
    watchYes: 'Ja, houd het in de gaten',
    changeQuestion: 'Pas mijn vraag aan',
    usedUp: 'Je vragen van deze maand zijn op',
    usedUpBody: 'Op de eerste van de maand krijg je weer nieuwe. Zelf zoeken en filteren blijft gewoon werken.',
    usedUpClose: 'Verder zonder',
    failed: 'Het zoeken lukte niet',
    offline: 'Je hebt geen internet',
    offlineBody: 'Zodra je weer verbinding hebt, kun je het opnieuw proberen.',
    failedBody: 'Marktplaats of onze server gaf geen antwoord. Probeer het zo opnieuw.',
    again: 'Probeer opnieuw',
    maxPrice: euros => `hoogstens € ${euros.toLocaleString('nl-NL')}`,
    minPrice: euros => `minstens € ${euros.toLocaleString('nl-NL')}`,
    hedgehog: {
        rest: 'Een egel wacht op je vraag',
        think: 'Een egel denkt na over je vraag',
        search: 'Een egel verzamelt advertenties op zijn stekels',
        read: 'Een egel leest een advertentie',
        compare: 'Een egel legt twee advertenties naast elkaar',
        found: 'Een blije egel met een advertentie op zijn stekels',
        proud: 'Een blije egel',
        nothing: 'Een opgerolde egel',
        failed: 'Een egel met een stekker die nergens in zit',
        sleep: 'Een slapende egel'
    }
};

function assistantAds(count) {
    return `${count.toLocaleString('nl-NL')} ${count === 1 ? 'advertentie' : 'advertenties'}`;
}

var cleanplaatsAssistant = {
    allowed: false,
    left: null,
    question: '',
    // The question being worked on, with everything fetched and read for it.
    session: null,
    // The search that is running; replaced and aborted by the next one.
    controller: null,
    // Closed is not the same as stopped: it goes on out of sight.
    running: false,
    closed: true,
    // What the panel shows, or would show.
    view: [],
    // The last search with results (see keepAssistantLast).
    last: null,
    returnFocusTo: null,
    fontsLoaded: false
};

/* ===== Drawing and building ===== */

function assistantNode(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => {
        if (value === null || value === undefined || value === false) return;
        if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
        else node.setAttribute(name, value === true ? '' : value);
    });
    node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return node;
}

function assistantSvg(tag, attributes = {}, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    node.append(...children.flat(Infinity));
    return node;
}

function assistantDrawing(drawing) {
    return Object.entries(drawing).map(([fill, d]) => assistantSvg('path', { fill, d }));
}

function assistantIcon(name) {
    const [width, height, d] = CLEANPLAATS_ASSISTANT_ICONS[name];
    return assistantSvg('svg', {
        class: `cpz-icon cpz-icon-${name}`, viewBox: `0 0 ${width} ${height}`,
        width: width * 2, height: height * 2, 'aria-hidden': 'true'
    }, assistantSvg('path', { d, fill: 'currentColor' }));
}

// The four frames of a mood lie on top of each other; the stylesheet shows
// them in turn, or only the first for who wants less motion.
function assistantFrames(mood) {
    return CLEANPLAATS_ASSISTANT_HEDGEHOG[mood].map(frame => assistantSvg('g', { class: 'cpz-frame' },
        frame.map(([part, x, y]) => assistantSvg('g', { transform: `translate(${x} ${y})` },
            assistantDrawing(CLEANPLAATS_ASSISTANT_PARTS[part])))));
}

function assistantHedgehog(mood, x = 0, y = 0) {
    return assistantSvg('g', { transform: `translate(${x} ${y})` },
        assistantSvg('g', { class: `cpz-hedgehog cpz-is-${mood}` }, assistantFrames(mood)));
}

function assistantWantsLessMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Lets the hedgehog of a scene change its mood. It finishes the movement it is
 * in first, so it never jumps from the middle of one thing into another. Who
 * clicks it gets a small sign of life back.
 */
function directAssistantHedgehog(scene, mood) {
    const hedgehog = scene.querySelector('.cpz-hedgehog');
    // What it does now, what it keeps doing, and what it does once in between.
    let now = mood;
    let steady = mood;
    let once = null;
    const show = next => {
        now = next;
        hedgehog.setAttribute('class', `cpz-hedgehog cpz-alive cpz-is-${next}`);
        hedgehog.replaceChildren(...assistantFrames(next));
    };
    const turn = () => {
        const next = once || steady;
        once = null;
        if (next !== now) show(next);
    };
    hedgehog.classList.add('cpz-alive');
    hedgehog.addEventListener('animationiteration', event => {
        if (event.target === hedgehog.firstElementChild) turn();
    });
    const director = {
        keep(next) {
            steady = next;
            scene.setAttribute('aria-label', ASSISTANT_TEXT.hedgehog[next]);
            if (assistantWantsLessMotion()) turn();
        },
        once(next, atOnce = false) {
            if (assistantWantsLessMotion()) return;
            once = next;
            if (atOnce) turn();
        }
    };
    hedgehog.addEventListener('click', () => director.once('hello', true));
    return director;
}

/** Something small to do now and then while it waits, and a nap after a while. */
function livenAssistantScene(scene, field) {
    const hedgehog = directAssistantHedgehog(scene, 'rest');
    let idles = 0;
    let timer = null;
    const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (!scene.isConnected) return;
            // Nobody is looking, so nothing happens and no time passes.
            if (!document.hidden) {
                if (idles === CLEANPLAATS_ASSISTANT_IDLES_AWAKE) {
                    hedgehog.keep('sleep');
                    return;
                }
                hedgehog.once(['leaf', 'snack'][idles++ % 2]);
            }
            wait();
        }, CLEANPLAATS_ASSISTANT_IDLE_MS);
    };
    const wake = () => {
        // Someone is there again: it wakes up at once, not after its dream.
        if (idles === CLEANPLAATS_ASSISTANT_IDLES_AWAKE) hedgehog.once('hello', true);
        idles = 0;
        hedgehog.keep('rest');
        wait();
    };
    scene.querySelector('.cpz-hedgehog').addEventListener('click', wake);
    ['focus', 'input', 'pointerdown'].forEach(event => field.addEventListener(event, wake));
    if (!assistantWantsLessMotion()) wait();
    return scene;
}

/* ===== The example that types itself ===== */

/** Everything the field shows in turn while one example is typed: [text, pause after it in ms]. */
function assistantTypingSteps({ text, slip = '' }) {
    const steps = [];
    const type = (from, to) => {
        for (let i = from.length + 1; i <= to.length; i++) {
            // Not like a machine: a comma and a new word take a little longer.
            steps.push([to.slice(0, i), 50 + (i * 37) % 45 + (/[ ,]/.test(to[i - 1]) ? 60 : 0)]);
        }
    };
    let right = 0;
    while (right < slip.length && slip[right] === text[right]) right++;
    type('', slip);
    if (slip) {
        steps[steps.length - 1][1] = 420;
        for (let i = slip.length - 1; i >= right; i--) steps.push([slip.slice(0, i), 90]);
        steps[steps.length - 1][1] = 220;
    }
    type(slip.slice(0, right), text);
    return steps;
}

/**
 * Types examples into an empty field, as its placeholder, so they can never be
 * sent. It stops on the last one, and at once when someone types, clicks in
 * the field or picks an example. Screen readers get one fixed example.
 */
function typeAssistantExamples(field, id, moves = true) {
    const { typed, typedStart } = ASSISTANT_TEXT;
    const last = typedStart + typed[typed.length - 1].text;
    const fixed = assistantNode('span', { id, class: 'cpz-hidden-text' }, last);
    field.setAttribute('aria-describedby', id);
    let timer = null;
    const stop = placeholder => {
        clearTimeout(timer);
        timer = null;
        field.placeholder = placeholder;
    };
    field.addEventListener('pointerdown', () => stop(''));
    field.addEventListener('input', () => stop(''));
    field.addEventListener('blur', () => stop(last));

    const steps = typed.flatMap((example, i) => {
        const typing = assistantTypingSteps(example);
        if (i === typed.length - 1) return typing;
        typing[typing.length - 1][1] = 1700;
        // Wiped faster than it was typed.
        for (let end = example.text.length - 3; end > 0; end -= 3) typing.push([example.text.slice(0, end), 28]);
        typing.push(['', 350]);
        return typing;
    });
    const next = i => {
        if (!field.isConnected) return;
        // On a phone the bar has no field, only a button.
        if (field.getClientRects().length === 0) {
            stop(last);
            return;
        }
        if (document.hidden) {
            timer = setTimeout(next, 500, i);
            return;
        }
        const [text, pause] = steps[i];
        field.placeholder = typedStart + text;
        timer = i + 1 < steps.length ? setTimeout(next, pause, i + 1) : null;
    };
    if (!moves || field.value || assistantWantsLessMotion()) {
        field.placeholder = last;
        return fixed;
    }
    timer = setTimeout(next, 700, 0);
    // The other field may still be typing: two at once is one too many.
    cleanplaatsAssistant.stopTyping?.();
    cleanplaatsAssistant.stopTyping = () => {
        if (timer) stop(last);
    };
    return fixed;
}

function assistantScene(mood, width, height, ...things) {
    return assistantSvg('svg', {
        class: 'cpz-scene', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': ASSISTANT_TEXT.hedgehog[mood]
    }, things);
}

function assistantShelf(width, height) {
    return [
        assistantSvg('rect', { x: 0, y: height - 3, width, height: 1, fill: '#8c4a2a' }),
        assistantSvg('rect', { x: 0, y: height - 2, width, height: 2, fill: '#6f3a24' })
    ];
}

function assistantRestScene(width) {
    const shelf = 28;
    return assistantScene('rest', width, 31, assistantShelf(width, 31),
        assistantSvg('g', { transform: `translate(4 ${shelf - 19})` }, assistantDrawing(CLEANPLAATS_ASSISTANT_PROPS.laptop)),
        assistantHedgehog('rest', 37, shelf - 21),
        width > 76 ? assistantSvg('g', { transform: `translate(70 ${shelf - 8})` }, assistantDrawing(CLEANPLAATS_ASSISTANT_PROPS.chair)) : []);
}

function assistantButton(label, kind, icon, attributes = {}) {
    return assistantNode('button', { type: 'button', class: `cpz-button cpz-button-${kind}`, ...attributes },
        assistantNode('span', {}, label), icon ? assistantIcon(icon) : null);
}

function loadAssistantFonts() {
    if (cleanplaatsAssistant.fontsLoaded || typeof FontFace !== 'function') return;
    cleanplaatsAssistant.fontsLoaded = true;
    [['Cleanplaats Display', 'wix-madefor-display'], ['Cleanplaats Text', 'wix-madefor-text']].forEach(([family, file]) => {
        const font = new FontFace(family, `url("${browserAPI.runtime.getURL(`fonts/${file}.woff2`)}")`, { weight: '400 800' });
        // Without it the site's own letter does the job.
        font.load().then(loaded => document.fonts.add(loaded)).catch(() => {});
    });
}

/* ===== Access ===== */

function rememberAssistantAccess(me) {
    const allowed = Boolean(me?.assistant);
    cleanplaatsAssistant.left = allowed ? me.assistant.left : null;
    if (allowed === cleanplaatsAssistant.allowed) return;
    cleanplaatsAssistant.allowed = allowed;
    browserAPI.storage.local.set({ [CLEANPLAATS_ASSISTANT_KEY]: allowed });
    // Logged out: what the last person searched for is nobody else's business.
    if (!allowed) {
        cleanplaatsAssistant.last = null;
        browserAPI.storage.local.remove(CLEANPLAATS_ASSISTANT_LAST_KEY);
    }
    ensureAssistantBar();
    updateAssistantEntry();
}

function setupAssistant() {
    if (!getAssistantSite()) return Promise.resolve();
    return new Promise(resolve => {
        // A search in another tab shows up here too.
        browserAPI.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes[CLEANPLAATS_ASSISTANT_LAST_KEY]) return;
            cleanplaatsAssistant.last = readAssistantLast(changes[CLEANPLAATS_ASSISTANT_LAST_KEY].newValue);
            updateAssistantLast();
        });
        browserAPI.storage.local.get([CLEANPLAATS_ASSISTANT_KEY, CLEANPLAATS_ASSISTANT_LAST_KEY], items => {
            cleanplaatsAssistant.allowed = Boolean(items?.[CLEANPLAATS_ASSISTANT_KEY]);
            cleanplaatsAssistant.last = readAssistantLast(items?.[CLEANPLAATS_ASSISTANT_LAST_KEY]);
            ensureAssistantBar();
            updateAssistantEntry();
            resolve();
        });
    });
}

/* ===== The last results ===== */

/** What is kept of a finished search: enough to show it again and to go on from it. */
function writeAssistantLast(session) {
    const { question, changes, askedAt, foundAt, plan, pageParams, outcome, shown } = session;
    return JSON.stringify({
        question, changes, askedAt, foundAt, plan, pageParams, outcome, shown,
        reads: [...session.reads].map(([key, read]) => [key, { ...read, wishes: [...read.wishes] }])
    });
}

/** The other way around. Null when there is nothing, or nothing recent. */
function readAssistantLast(kept, now = Date.now()) {
    try {
        const session = JSON.parse(kept);
        if (!session?.outcome || !(now - session.foundAt < CLEANPLAATS_ASSISTANT_KEEP_MS)) return null;
        const reads = session.reads.map(([key, read]) => [key, { ...read, wishes: new Map(read.wishes) }]);
        // The ads themselves are searched again when someone goes on.
        return { ...session, searches: new Map(), reads: new Map(reads), found: [] };
    } catch {
        return null;
    }
}

function keepAssistantLast(session) {
    cleanplaatsAssistant.last = session;
    browserAPI.storage.local.set({ [CLEANPLAATS_ASSISTANT_LAST_KEY]: writeAssistantLast(session) });
}

function getAssistantLast() {
    const { last } = cleanplaatsAssistant;
    return last && Date.now() - last.foundAt < CLEANPLAATS_ASSISTANT_KEEP_MS ? last : null;
}

/** Opens what was closed: the search that is still going, or the last results. False when there is neither. */
function reopenAssistant() {
    const last = getAssistantLast();
    if (!cleanplaatsAssistant.running && !last) return false;
    cleanplaatsAssistant.closed = false;
    if (cleanplaatsAssistant.running) {
        openAssistantPanel(...cleanplaatsAssistant.view);
        return true;
    }
    cleanplaatsAssistant.question = last.question;
    cleanplaatsAssistant.session = last;
    showAssistantOutcome(last.outcome, last);
    return true;
}

/** The line that leads back to them, in the bar and above a new question. */
function assistantLastLine() {
    const last = getAssistantLast();
    const { running, question } = cleanplaatsAssistant;
    if (!running && !last) return null;
    return assistantNode('div', { class: 'cpz-last' },
        assistantNode('p', { role: 'status' },
            assistantNode('span', { class: 'cpz-soft' }, running ? ASSISTANT_TEXT.stillSearching : ASSISTANT_TEXT.lastQuestion),
            running ? question : last.question),
        assistantNode('button', { type: 'button', class: 'cpz-link', onclick: reopenAssistant },
            running ? ASSISTANT_TEXT.stillOpen : ASSISTANT_TEXT.lastOpen));
}

function updateAssistantLast() {
    updateAssistantEntryText();
    const bar = document.getElementById('cleanplaats-assistant-bar');
    if (!bar) return;
    bar.querySelector('.cpz-last')?.remove();
    const line = assistantLastLine();
    if (line) bar.append(line);
}

function assistantWhen(time, now = new Date()) {
    const date = new Date(time);
    const clock = date.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
    return `${date.toDateString() === now.toDateString() ? 'vandaag' : 'gisteren'} om ${clock}`;
}

// Dutch only for now, so not on 2ememain.
function getAssistantSite() {
    return isAlertsSiteSupported() && !is2ememainLocale();
}

/* ===== In the Cleanplaats panel ===== */

// The way in on every page, and the way back for who hid the bar.
function setupAssistantEntry() {
    const entry = document.getElementById('cleanplaats-open-assistant');
    if (!entry) return;
    entry.querySelector('.cleanplaats-card-title').append(assistantIcon('arrow'));
    // All three are there; content/panel.css shows the one that fits.
    entry.append(panelScene(
        assistantSvg('g', { class: 'cleanplaats-entry-rest' }, assistantHedgehog('rest')),
        assistantSvg('g', { class: 'cleanplaats-entry-sniff' }, assistantHedgehog('sniff')),
        assistantSvg('g', { class: 'cleanplaats-entry-laptop', transform: 'translate(2 2)' }, assistantDrawing(CLEANPLAATS_ASSISTANT_PROPS.laptop))));
    entry.addEventListener('click', event => {
        event.stopPropagation();
        if (!reopenAssistant()) showAssistantAsk();
    });
    updateAssistantEntry();
}

function updateAssistantEntry() {
    ['cleanplaats-open-assistant', 'cleanplaats-assistant-option'].forEach(id => {
        const element = document.getElementById(id);
        if (element) element.hidden = !cleanplaatsAssistant.allowed || !getAssistantSite();
    });
    updateAssistantEntryText();
}

/** The entry opens the last search when there is one, so it says which one. */
function updateAssistantEntryText() {
    const text = document.querySelector('#cleanplaats-open-assistant .cleanplaats-card-text');
    if (!text) return;
    const last = getAssistantLast();
    text.textContent = cleanplaatsAssistant.running ? ASSISTANT_TEXT.stillSearching
        : last ? `${ASSISTANT_TEXT.lastQuestion}: ${last.question}` : ASSISTANT_TEXT.title;
}

/* ===== The bar above the results ===== */

function setAssistantBarShown(shown) {
    CLEANPLAATS.settings.showAssistantBar = shown;
    const checkbox = document.getElementById('showAssistantBar');
    if (checkbox) checkbox.checked = shown;
    ensureAssistantBar();
    return saveSettings().catch(error => console.error('Cleanplaats: Could not keep the assistant setting', error));
}

function hideAssistantBar() {
    setAssistantBarShown(false);
    showBubbleNotification(ASSISTANT_TEXT.barHidden, () => {
        setAssistantBarShown(true);
        clearBubbleNotification();
    });
}

function ensureAssistantBar() {
    const existing = document.getElementById('cleanplaats-assistant-bar');
    const results = document.querySelector('.hz-Listings, .hz-ContentCards');
    if (!cleanplaatsAssistant.allowed || !CLEANPLAATS.settings.showAssistantBar || !getAssistantSite() || !isSearchResultsPage()) {
        existing?.remove();
        return;
    }
    if (existing || !results || !isPageHydrated()) return;

    loadAssistantFonts();
    const input = assistantNode('input', {
        id: 'cleanplaats-assistant-input', type: 'text', maxlength: CLEANPLAATS_ASSISTANT_MAX_QUESTION,
        autocomplete: 'off', 'aria-label': ASSISTANT_TEXT.label
    });
    input.value = cleanplaatsAssistant.question;
    const form = assistantNode('form', {
        class: 'cpz-bar-form',
        onsubmit: event => {
            event.preventDefault();
            askAssistant(input.value);
        }
    }, input, assistantButton(ASSISTANT_TEXT.search, 'main', 'arrow', { type: 'submit' }));

    results.insertAdjacentElement('beforebegin', assistantNode('section', {
        id: 'cleanplaats-assistant-bar', class: 'cpz', 'aria-label': ASSISTANT_TEXT.name
    },
    assistantNode('button', { type: 'button', class: 'cpz-close cpz-bar-hide', 'aria-label': ASSISTANT_TEXT.hideBar, title: ASSISTANT_TEXT.hideBar, onclick: hideAssistantBar }, assistantIcon('close')),
    assistantNode('div', { class: 'cpz-bar-top' },
        assistantNode('div', { class: 'cpz-bar-text' },
            assistantNode('h2', { class: 'cpz-title' }, ASSISTANT_TEXT.title),
            assistantNode('p', { class: 'cpz-soft' }, ASSISTANT_TEXT.intro)),
        assistantNode('div', { class: 'cpz-bar-scene' }, livenAssistantScene(assistantRestScene(72), input))),
    form,
    // On a phone the whole question goes in the sheet; the bar only opens it.
    assistantButton(ASSISTANT_TEXT.open, 'main', 'arrow', { class: 'cpz-button cpz-button-main cpz-bar-open', onclick: showAssistantAsk })));
    // While the panel is open, that field does the typing.
    form.append(typeAssistantExamples(input, 'cleanplaats-assistant-example', !document.getElementById('cleanplaats-assistant')));
    updateAssistantLast();
}

/* ===== The panel ===== */

function openAssistantPanel(...content) {
    cleanplaatsAssistant.view = content;
    // Closed while it was still searching: ready for when it opens again.
    if (cleanplaatsAssistant.closed) return;
    let panel = document.getElementById('cleanplaats-assistant');
    if (!panel) {
        cleanplaatsAssistant.returnFocusTo = document.activeElement;
        loadAssistantFonts();
        panel = assistantNode('aside', { id: 'cleanplaats-assistant', class: 'cpz', role: 'dialog', tabindex: -1, 'aria-label': ASSISTANT_TEXT.name },
            assistantNode('div', { class: 'cpz-head' },
                assistantNode('img', { src: browserAPI.runtime.getURL('icons/icon.svg'), alt: '', width: 32, height: 32 }),
                assistantNode('p', { class: 'cpz-name' }, ASSISTANT_TEXT.name),
                assistantNode('button', { type: 'button', class: 'cpz-close', 'aria-label': ASSISTANT_TEXT.close, onclick: closeAssistant }, assistantIcon('close'))),
            assistantNode('div', { class: 'cpz-body' }));
        document.body.append(panel);
        document.documentElement.classList.add('cleanplaats-assistant-open');
        document.addEventListener('keydown', handleAssistantKeydown);
        panel.focus();
    }
    const body = panel.querySelector('.cpz-body');
    body.replaceChildren(...content.flat().filter(Boolean));
    body.scrollTop = 0;
}

/** Closing only hides it: a search that is going on finishes, and results stay. */
function closeAssistant() {
    cleanplaatsAssistant.closed = true;
    document.getElementById('cleanplaats-assistant')?.remove();
    document.documentElement.classList.remove('cleanplaats-assistant-open');
    document.removeEventListener('keydown', handleAssistantKeydown);
    if (cleanplaatsAssistant.returnFocusTo?.isConnected) cleanplaatsAssistant.returnFocusTo.focus();
    cleanplaatsAssistant.returnFocusTo = null;
    updateAssistantLast();
}

function handleAssistantKeydown(event) {
    // The alerts window can lie on top; then Escape is for that one.
    if (event.key !== 'Escape' || document.documentElement.classList.contains('cleanplaats-alerts-modal-open')) return;
    closeAssistant();
}

function assistantAsked(when = '') {
    return assistantNode('div', { class: 'cpz-asked' },
        assistantNode('div', {},
            assistantNode('p', {}, cleanplaatsAssistant.question),
            (cleanplaatsAssistant.session?.changes || []).map(change => assistantNode('p', { class: 'cpz-change-said' }, `+ ${change}`)),
            when ? assistantNode('p', { class: 'cpz-soft cpz-searched-at' }, ASSISTANT_TEXT.searchedAt(when)) : null),
        assistantNode('button', { type: 'button', class: 'cpz-link', onclick: showAssistantAsk }, ASSISTANT_TEXT.change));
}

function assistantSmallPrint() {
    return assistantNode('div', { class: 'cpz-small' },
        Number.isFinite(cleanplaatsAssistant.left) ? assistantNode('p', { class: 'cpz-left' }, ASSISTANT_TEXT.left(cleanplaatsAssistant.left)) : null,
        assistantNode('p', { class: 'cpz-soft' }, ASSISTANT_TEXT.small));
}

function assistantHow() {
    return assistantNode('details', { class: 'cpz-rest' },
        assistantNode('summary', {}, ASSISTANT_TEXT.how, assistantIcon('down')),
        assistantNode('ul', {}, ASSISTANT_TEXT.howList.map(([title, text]) => assistantNode('li', {},
            assistantNode('strong', {}, title), assistantNode('span', { class: 'cpz-soft' }, text)))));
}

/** Going on after the results: at most one question back, and a field of your own. */
function assistantChangeForm(session, problem = '') {
    const expired = Date.now() - session.askedAt > CLEANPLAATS_ASSISTANT_CHANGE_MS;
    if (expired || session.changes.length >= CLEANPLAATS_ASSISTANT_MAX_CHANGES) {
        return assistantNode('div', { class: 'cpz-change' },
            assistantNode('p', {}, expired ? ASSISTANT_TEXT.changeExpired : ASSISTANT_TEXT.changesUsed),
            assistantButton(ASSISTANT_TEXT.newQuestion, 'main', 'arrow', { onclick: showAssistantAsk }));
    }
    const input = assistantNode('input', {
        id: 'cleanplaats-assistant-change', type: 'text', maxlength: CLEANPLAATS_ASSISTANT_MAX_QUESTION,
        placeholder: ASSISTANT_TEXT.changePlaceholder, autocomplete: 'off', 'aria-describedby': problem ? 'cleanplaats-assistant-change-problem' : null
    });
    const ask = session.changes.length === 0 ? session.plan.ask : null;
    return assistantNode('div', { class: 'cpz-change' },
        ask ? assistantNode('div', { class: 'cpz-ask-back', role: 'group', 'aria-label': ask.text },
            assistantNode('p', { class: 'cpz-ask-text' }, ask.text),
            ask.answers.map(answer => assistantNode('button', {
                type: 'button', class: 'cpz-answer', onclick: () => changeAssistantQuestion(`${ask.text} ${answer}`, answer)
            }, answer))) : null,
        assistantNode('form', {
            onsubmit: event => {
                event.preventDefault();
                if (input.value.trim().length > 1) changeAssistantQuestion(input.value);
                else input.focus();
            }
        },
        assistantNode('label', { for: 'cleanplaats-assistant-change' }, ASSISTANT_TEXT.changeLabel),
        assistantNode('div', { class: 'cpz-change-field' }, input,
            assistantButton(ASSISTANT_TEXT.changeButton, 'main', 'arrow', { type: 'submit' })),
        problem ? assistantNode('p', { id: 'cleanplaats-assistant-change-problem', class: 'cpz-problem', role: 'alert' }, problem) : null));
}

/** The results from before that are no longer among the best, and why. */
function assistantDropped(outcome) {
    if (outcome.dropped.length === 0) return null;
    return assistantNode('div', { class: 'cpz-dropped' },
        assistantNode('h3', {}, ASSISTANT_TEXT.dropped),
        assistantNode('ul', {}, outcome.dropped.map(({ ad, reason, estimate }) => assistantNode('li', {},
            assistantNode('strong', {}, `${ad.title}: `), reason, estimate ? ` (${ASSISTANT_TEXT.estimate.toLowerCase()})` : null))));
}

function showAssistantAsk() {
    cleanplaatsAssistant.controller?.abort();
    cleanplaatsAssistant.running = false;
    cleanplaatsAssistant.closed = false;
    updateAssistantLast();
    const field = assistantNode('textarea', {
        id: 'cleanplaats-assistant-question', rows: 3, maxlength: CLEANPLAATS_ASSISTANT_MAX_QUESTION,
        onkeydown: event => {
            if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            askAssistant(field.value);
        }
    });
    field.value = cleanplaatsAssistant.question;
    openAssistantPanel(
        livenAssistantScene(assistantRestScene(78), field),
        assistantNode('div', { class: 'cpz-pad' },
            assistantNode('div', {},
                assistantNode('h2', { class: 'cpz-title' }, ASSISTANT_TEXT.title),
                assistantNode('p', { class: 'cpz-soft' }, ASSISTANT_TEXT.intro)),
            assistantNode('form', {
                class: 'cpz-ask',
                onsubmit: event => {
                    event.preventDefault();
                    askAssistant(field.value);
                }
            },
            assistantNode('label', { for: 'cleanplaats-assistant-question' }, ASSISTANT_TEXT.label),
            field,
            typeAssistantExamples(field, 'cleanplaats-assistant-question-example'),
            assistantButton(ASSISTANT_TEXT.search, 'main', 'arrow', { type: 'submit' })),
            assistantLastLine(),
            assistantNode('div', { class: 'cpz-examples' },
                assistantNode('p', {}, ASSISTANT_TEXT.examples),
                ASSISTANT_TEXT.exampleList.map(example => assistantNode('button', {
                    type: 'button',
                    onclick: () => {
                        field.value = example;
                        field.dispatchEvent(new Event('input'));
                        field.focus();
                    }
                }, example))),
            assistantSmallPrint()));
    // So one can type right away; the example goes on until then.
    field.focus({ preventScroll: true });
}

/** The reading screen. Returns what the search calls to move it along. */
function showAssistantReading(start = ASSISTANT_TEXT.starting) {
    const cards = Array.from({ length: CLEANPLAATS_ASSISTANT_MAX_READ }, (_, i) =>
        assistantSvg('g', { class: 'cpz-card', transform: `translate(${3 + i * 4} 4)`, style: `--i: ${i}` },
            assistantSvg('rect', { width: 3, height: 5, class: 'cpz-card-paper' }),
            assistantSvg('rect', { x: 0, y: 0, width: 3, height: 3, class: `cpz-card-picture cpz-tone-${i % 4}` })));
    const title = assistantNode('h2', { class: 'cpz-title', role: 'status' }, start);
    // Changes several times a second at times, so it is not read out.
    const now = assistantNode('p', { class: 'cpz-soft cpz-reading-now' }, ASSISTANT_TEXT.stageQuestion);
    const list = assistantNode('ol', { class: 'cpz-steps' });
    const steps = [ASSISTANT_TEXT.stepSearch, ASSISTANT_TEXT.stepRead(0), ASSISTANT_TEXT.stepChoose].map(text => {
        const label = assistantNode('span', {}, text);
        list.append(assistantNode('li', {},
            assistantNode('span', { class: 'cpz-step-mark', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => assistantNode('i'))), label));
        return label;
    });
    const setStep = current => steps.forEach((step, i) => {
        step.parentElement.className = i < current ? 'cpz-done' : (i === current ? 'cpz-now' : '');
    });
    const scene = assistantScene('think', 78, 40, assistantShelf(78, 40), cards, assistantHedgehog('think', 22, 16));
    const hedgehog = directAssistantHedgehog(scene, 'think');
    // Until there is something to count, a light runs along the empty cards.
    scene.classList.add('cpz-waiting');

    openAssistantPanel(
        assistantAsked(),
        scene,
        assistantNode('div', { class: 'cpz-pad' },
            assistantNode('div', {}, title, now),
            list,
            assistantButton(ASSISTANT_TEXT.stop, 'line', 'close', { onclick: showAssistantAsk })));
    setStep(0);

    return {
        planned(compares) {
            now.textContent = ASSISTANT_TEXT.stageSearch;
            hedgehog.keep('search');
            if (compares) steps[2].textContent = ASSISTANT_TEXT.stepCompare;
        },
        searched(count) {
            steps[0].textContent = ASSISTANT_TEXT.stepSearched(count);
            now.textContent = ASSISTANT_TEXT.stageTitles;
            setStep(1);
        },
        opened(ad) {
            now.textContent = ad.title;
            hedgehog.keep('read');
        },
        reading(done, busy, total) {
            scene.classList.remove('cpz-waiting');
            title.textContent = ASSISTANT_TEXT.reading(done, total);
            steps[1].textContent = ASSISTANT_TEXT.stepRead(total);
            cards.forEach((card, i) => {
                card.classList.toggle('cpz-hidden', i >= total);
                card.classList.toggle('cpz-read', i < done);
                card.classList.toggle('cpz-busy', i >= done && i < done + busy);
            });
            if (done === total) setStep(2);
        },
        comparing() {
            hedgehog.keep('compare');
            now.textContent = ASSISTANT_TEXT.stageCompare;
        }
    };
}

function assistantHero(mood, title, text) {
    const scene = assistantScene(mood, mood === 'failed' ? 38 : 32, 21, assistantHedgehog(mood));
    const hedgehog = directAssistantHedgehog(scene, mood);
    // One small hop, and then it lets you read.
    if (mood === 'found') hedgehog.keep('proud');
    return assistantNode('div', { class: `cpz-hero cpz-hero-${mood}` },
        assistantNode('div', {},
            assistantNode('h2', { class: 'cpz-title', role: 'status' }, title),
            assistantNode('p', { class: 'cpz-soft' }, text)),
        scene);
}

function assistantSentence(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function assistantFact(kind, icon, ...text) {
    return assistantNode('li', { class: `cpz-fact-${kind}` }, assistantIcon(icon), assistantNode('span', {}, ...text));
}

function assistantAdCard(result) {
    const { ad, judged, met } = result;
    const facts = judged.map(({ wish, meets, quote, price, why }) => {
        const start = `${assistantSentence(wish)}: `;
        if (price) return assistantFact(meets, { yes: 'check', no: 'cross', unknown: 'question' }[meets], start, quote);
        if (why) return assistantFact('yes', 'check', start, `${why} (${ASSISTANT_TEXT.estimate.toLowerCase()})`);
        if (meets === 'yes') return assistantFact('yes', 'check', start, `“${quote}”`);
        if (meets === 'no') return assistantFact('no', 'cross', start, quote ? `“${quote}”` : ASSISTANT_TEXT.notMet);
        return assistantFact('unknown', 'question', start, ASSISTANT_TEXT.notSaid);
    });
    if (result.warning && !judged.some(({ quote }) => quote === result.warning)) {
        facts.push(assistantFact('unknown', 'question', `${ASSISTANT_TEXT.beware}: `, `“${result.warning}”`));
    }
    return assistantNode('article', { class: 'cpz-ad' },
        result.label ? assistantNode('p', { class: 'cpz-label' }, result.label) : null,
        assistantNode('div', { class: 'cpz-ad-top' },
            assistantNode('div', { class: 'cpz-ad-photo' }, ad.image ? assistantNode('img', {
                src: ad.image, alt: '', loading: 'lazy', onerror: event => event.target.remove()
            }) : null),
            assistantNode('div', {},
                assistantNode('h3', {}, ad.title),
                assistantNode('p', {}, assistantNode('strong', {}, ad.price), ' ', assistantNode('span', { class: 'cpz-soft' }, ad.place)),
                judged.length > 0 ? assistantNode('p', { class: `cpz-met ${met === judged.length ? 'cpz-met-all' : ''}` },
                    assistantNode('span', { class: 'cpz-blocks', 'aria-hidden': 'true' },
                        [...judged].sort((a, b) => (b.meets === 'yes') - (a.meets === 'yes')).map(({ meets }, i) =>
                            assistantNode('i', { class: meets === 'yes' ? 'cpz-block-met' : '', style: `--i: ${i}` }))),
                    ASSISTANT_TEXT.wishes(met, judged.length)) : null)),
        result.reason ? assistantNode('p', { class: 'cpz-reason' }, assistantNode('strong', {}, `${ASSISTANT_TEXT.estimate}: `), result.reason) : null,
        result.quotes?.length > 0 ? assistantNode('ul', { class: 'cpz-quotes' }, result.quotes.map(quote => assistantNode('li', {}, `“${quote}”`))) : null,
        facts.length > 0 ? assistantNode('ul', { class: 'cpz-facts' }, facts) : null,
        // A new tab: the three results are gone once this page is left.
        assistantNode('a', { class: 'cpz-link', href: ad.url, target: '_blank', rel: 'noopener' }, ASSISTANT_TEXT.view, assistantIcon('arrow')));
}

/** How many ads went where. The numbers add up to everything that was found. */
function assistantRestCounts(outcome, shown) {
    const read = outcome.results.length - shown.length;
    return {
        found: outcome.seen,
        skipped: outcome.seen - outcome.results.length - outcome.unread,
        unread: outcome.unread,
        read,
        shown: shown.length
    };
}

/** "Waarom de rest afviel": first the answer, then the ads that came closest, the others on request. */
function assistantRest(outcome, shown, isBest) {
    const why = result => {
        const dropped = outcome.dropped.find(({ ad }) => ad.id === result.ad.id);
        if (dropped) return assistantSentence(dropped.reason);
        if (!result.rightItem) return ASSISTANT_TEXT.restWrong;
        const missed = result.judged.find(({ meets }) => meets === 'no');
        if (missed) return `${assistantSentence(missed.wish)}: ${missed.quote ? `“${missed.quote}”` : ASSISTANT_TEXT.notMet}`;
        const unknown = result.judged.find(({ meets }) => meets === 'unknown');
        if (unknown) return `${assistantSentence(unknown.wish)}: ${unknown.price ? unknown.quote : ASSISTANT_TEXT.notSaid}`;
        if (outcome.compared) return ASSISTANT_TEXT.restCompared(result.ad.price);
        return result.warning ? `${ASSISTANT_TEXT.beware}: “${result.warning}”` : ASSISTANT_TEXT.restDearer;
    };
    const counts = assistantRestCounts(outcome, shown);
    if (counts.skipped + counts.unread + counts.read <= 0) return null;
    const rest = outcome.results.filter(({ ad }) => !shown.some(result => result.ad === ad))
        .sort((a, b) => b.rightItem - a.rightItem || a.missed - b.missed || b.met - a.met);
    const row = (count, text) => (count > 0 ? assistantNode('li', {}, assistantNode('strong', {}, String(count)), assistantNode('span', {}, text(count))) : null);
    const item = result => assistantNode('li', {},
        assistantNode('a', { href: result.ad.url, target: '_blank', rel: 'noopener' }, result.ad.title),
        assistantNode('span', { class: 'cpz-soft' }, why(result)));
    // A button for one more ad is no shorter than that ad.
    const first = rest.length <= CLEANPLAATS_ASSISTANT_CLOSEST + 1 ? rest.length : CLEANPLAATS_ASSISTANT_CLOSEST;
    const list = assistantNode('ul', { class: 'cpz-rest-ads' }, rest.slice(0, first).map(item));
    const more = first < rest.length ? assistantNode('button', {
        type: 'button', class: 'cpz-link cpz-rest-more',
        onclick: () => {
            const others = rest.slice(first).map(item);
            list.append(...others);
            more.remove();
            others[0].querySelector('a').focus({ preventScroll: true });
        }
    }, ASSISTANT_TEXT.restAll(rest.length - first)) : null;
    return assistantNode('details', { class: 'cpz-rest' },
        assistantNode('summary', {}, ASSISTANT_TEXT.rest, assistantIcon('down')),
        assistantNode('p', {}, ASSISTANT_TEXT.restFrom(counts.found)),
        assistantNode('ul', { class: 'cpz-counts' },
            row(counts.skipped, ASSISTANT_TEXT.restSkipped),
            row(counts.unread, ASSISTANT_TEXT.restUnread),
            row(counts.read, ASSISTANT_TEXT.restRead),
            row(counts.shown, isBest ? ASSISTANT_TEXT.restBest : ASSISTANT_TEXT.restNearest)),
        rest.length > 0 ? assistantNode('h3', { class: 'cpz-rest-title' }, isBest ? ASSISTANT_TEXT.restClosest(first) : ASSISTANT_TEXT.restNext) : null,
        rest.length > 0 ? list : null,
        more);
}

/** Only as many are called the best as are known to fit. */
function assistantOutcomeHero({ seen, compared }, fitting) {
    if (fitting === 0) return assistantHero('nothing', ASSISTANT_TEXT.near, ASSISTANT_TEXT.nearFrom(seen));
    return compared
        ? assistantHero('found', ASSISTANT_TEXT.best(fitting), ASSISTANT_TEXT.bestFrom(seen, compared.read))
        : assistantHero('found', ASSISTANT_TEXT.found(fitting), ASSISTANT_TEXT.foundFrom(seen));
}

function showAssistantOutcome(outcome, session, problem) {
    const { best, closest } = rankAssistantResults(outcome.results, outcome.compared);
    session.outcome = outcome;
    session.plan = outcome.plan;
    session.shown = best.length > 0 ? best.map(({ ad }) => ad) : [closest?.ad].filter(Boolean);
    const watch = () => watchAssistantSearch(outcome.searchParams);
    const form = assistantChangeForm(session, problem);
    // Fresh results need no time; those from before do.
    const asked = assistantAsked(Date.now() - session.foundAt > 5 * 60 * 1000 ? assistantWhen(session.foundAt) : '');
    if (best.length > 0) {
        openAssistantPanel(asked,
            assistantOutcomeHero(outcome, best.filter(isAssistantFit).length),
            assistantDropped(outcome),
            best.map(assistantAdCard),
            form,
            assistantRest(outcome, best, best.every(isAssistantFit)),
            assistantHow(),
            assistantNode('div', { class: 'cpz-pad' },
                assistantButton(ASSISTANT_TEXT.watch, 'line', 'bell', { onclick: watch }), assistantSmallPrint()));
    } else {
        openAssistantPanel(asked,
            assistantHero('nothing', ASSISTANT_TEXT.nothing, (closest ? ASSISTANT_TEXT.nothingClosest : ASSISTANT_TEXT.nothingAtAll)(outcome.seen)),
            assistantDropped(outcome),
            closest ? assistantAdCard(closest) : null,
            form,
            assistantRest(outcome, closest ? [closest] : [], false),
            assistantHow(),
            assistantNode('div', { class: 'cpz-pad' },
                assistantNode('div', {},
                    assistantNode('h3', { class: 'cpz-subtitle' }, ASSISTANT_TEXT.watchTitle),
                    assistantNode('p', {}, ASSISTANT_TEXT.watchBody)),
                assistantButton(ASSISTANT_TEXT.watchYes, 'line', 'bell', { onclick: watch }),
                assistantSmallPrint()));
    }
    if (problem) document.getElementById('cleanplaats-assistant-change')?.focus();
}

function showAssistantProblem(error, retry) {
    const usedUp = error?.status === 429 && cleanplaatsAssistant.left === 0;
    const offline = navigator.onLine === false;
    openAssistantPanel(
        usedUp ? null : assistantAsked(),
        usedUp
            ? assistantHero('sleep', ASSISTANT_TEXT.usedUp, ASSISTANT_TEXT.usedUpBody)
            : assistantHero('failed', offline ? ASSISTANT_TEXT.offline : ASSISTANT_TEXT.failed,
                offline ? ASSISTANT_TEXT.offlineBody : alertsErrorText(error, ASSISTANT_TEXT.failedBody)),
        assistantNode('div', { class: 'cpz-pad' }, usedUp
            ? assistantButton(ASSISTANT_TEXT.usedUpClose, 'dark', 'arrow', { onclick: closeAssistant })
            : assistantNode('div', { class: 'cpz-buttons' },
                assistantButton(ASSISTANT_TEXT.again, 'main', 'arrow', { onclick: retry }),
                assistantButton(ASSISTANT_TEXT.changeQuestion, 'line', 'arrow', { onclick: showAssistantAsk }))));
}

/** The create box of the alerts window, filled in with this search. */
function watchAssistantSearch(searchParams) {
    closeAssistant();
    resetAlertCreateDraft();
    cleanplaatsAlertsRuntime.createFrom = { searchParams, searchUrl: '' };
    cleanplaatsAlertsRuntime.view = 'alerts';
    cleanplaatsAlertsRuntime.createOpen = true;
    showAlertsModal();
}

/* ===== The search itself ===== */

function askAssistant(raw) {
    const question = String(raw || '').replace(/\s+/g, ' ').trim();
    if (question.length < 3) {
        showAssistantAsk();
        return Promise.resolve();
    }
    cleanplaatsAssistant.question = question;
    const session = {
        question, askedAt: Date.now(), changes: [], plan: null, shown: [], outcome: null,
        // What was fetched and read, for the rounds after the first.
        searches: new Map(), reads: new Map()
    };
    cleanplaatsAssistant.session = session;
    return startAssistantRound(session, null, () => askAssistant(question));
}

/** `said` is what the header shows, when that differs from what the server gets. */
function changeAssistantQuestion(raw, said = raw) {
    const change = String(raw || '').replace(/\s+/g, ' ').trim();
    const session = cleanplaatsAssistant.session;
    session.changes.push(said.trim());
    return startAssistantRound(session, change, () => changeAssistantQuestion(raw, said));
}

function startAssistantRound(session, change, retry) {
    cleanplaatsAssistant.controller?.abort();
    const controller = new AbortController();
    cleanplaatsAssistant.controller = controller;
    cleanplaatsAssistant.running = true;
    cleanplaatsAssistant.closed = false;
    const progress = showAssistantReading(change ? ASSISTANT_TEXT.adjusting : ASSISTANT_TEXT.starting);

    return initAlertsRuntime()
        .then(() => runAssistant(session, change, progress, controller.signal))
        .then(outcome => {
            if (controller.signal.aborted) return;
            cleanplaatsAssistant.running = false;
            session.foundAt = Date.now();
            showAssistantOutcome(outcome, session);
            keepAssistantLast(session);
        })
        .catch(error => {
            if (controller.signal.aborted) return;
            cleanplaatsAssistant.running = false;
            if (change) session.changes.pop();
            // No login or no permission to send anything: the alerts window
            // has the screens to sort that out.
            if (isAnsweredAlertsError(error) || error?.status === 404) {
                if (error.status === 404) rememberAssistantAccess(null);
                closeAssistant();
                showAlertsModal();
                return;
            }
            // A change it could not use: the results are still good.
            if (change && error?.status === 400) {
                showAssistantOutcome(session.outcome, session, alertsErrorText(error, ''));
                return;
            }
            // The server has let go of the question; the results still stand.
            if (change && error?.status === 409) {
                session.askedAt = 0;
                showAssistantOutcome(session.outcome, session);
                return;
            }
            console.error('Cleanplaats: Assistant search failed', error);
            if (error?.status === 429 && !Number.isFinite(cleanplaatsAssistant.left)) cleanplaatsAssistant.left = 0;
            // The question has expired on the server, so only a new one helps.
            showAssistantProblem(error, error?.status === 409 ? () => askAssistant(cleanplaatsAssistant.question) : retry);
        })
        .finally(updateAssistantLast);
}

function assistantApi(step, body, signal) {
    return alertsApiFetch(`/api/assistant/${step}`, { method: 'POST', body: JSON.stringify(body), signal });
}

async function planAssistantRound(session, change, signal) {
    const context = getAlertSearchContext();
    if (!change) {
        const plan = await assistantApi('plan', { question: cleanplaatsAssistant.question, pageTerm: context?.searchParams.query || '' }, signal);
        cleanplaatsAssistant.left = plan.left;
        session.pageParams = context?.searchParams;
        return plan;
    }
    const before = session.plan;
    const plan = await assistantApi('refine', { ...before, question: cleanplaatsAssistant.question, change }, signal);
    return {
        ...before, ...plan,
        sameItem: before.sameItem && plan.term === before.term,
        // Someone who goes on wants a choice made, also when it is about facts.
        compareOn: plan.compareOn || ASSISTANT_TEXT.bestFit
    };
}

async function runAssistant(session, change, progress, signal) {
    const plan = await planAssistantRound(session, change, signal);
    progress.planned(Boolean(plan.compareOn));

    const searchParams = assistantSearchParams(plan, session.pageParams);
    const searchKey = JSON.stringify(searchParams);
    if (!session.searches.has(searchKey)) {
        session.searches.set(searchKey, cheaperAssistantAds(session, plan) || await fetchAssistantAds(searchParams, signal));
    }
    const found = session.searches.get(searchKey);
    // Read in full before, perhaps on an earlier page: no need to do it again.
    (session.outcome?.results || []).forEach(({ ad: read }) => {
        const ad = read.complete && found.find(({ id }) => id === read.id);
        if (ad) Object.assign(ad, { text: read.text, complete: true });
    });
    session.found = found;
    progress.searched(found.length);

    // What was shown stays in the running, so it can say why it drops out;
    // unless the user asked for others, or for something else altogether.
    const before = session.shown;
    const keep = plan.others || plan.item !== session.plan?.item ? [] : before;
    const pool = plan.others ? found.filter(ad => !before.some(shown => shown.id === ad.id)) : found;
    if (pool.length === 0 && keep.length === 0) return { plan, seen: 0, unread: 0, results: [], searchParams, compared: null, dropped: [] };

    const wants = { id: plan.id, item: plan.item, wishes: plan.wishes, compareOn: plan.compareOn || '' };
    const lists = [];
    for (let i = 0; i < pool.length; i += CLEANPLAATS_ASSISTANT_LIST) lists.push(pool.slice(i, i + CLEANPLAATS_ASSISTANT_LIST));
    const picks = await Promise.allSettled(lists.map(ads =>
        assistantApi('pick', { ...wants, ads: ads.map(assistantAdForServer) }, signal)));
    // One list that failed costs its ads; all of them failing is a failure.
    if (picks.length > 0 && picks.every(pick => pick.status === 'rejected')) throw picks[0].reason;
    const byId = new Map([...pool, ...keep].map(ad => [ad.id, ad]));
    const picked = mergeAssistantPicks(picks.map(pick => pick.value?.read || []));
    const chosen = [...new Set([...keep.map(ad => ad.id), ...picked])]
        .slice(0, change ? CLEANPLAATS_ASSISTANT_MAX_READ_AGAIN : CLEANPLAATS_ASSISTANT_MAX_READ).map(id => byId.get(id));

    const results = [];
    let done = 0;
    let busy = 0;
    let lastError = null;
    progress.reading(0, 0, chosen.length);
    const queue = [...chosen];
    await Promise.all(Array.from({ length: CLEANPLAATS_ASSISTANT_CONCURRENCY }, async () => {
        while (queue.length > 0 && !signal.aborted) {
            const ad = queue.shift();
            progress.opened(ad);
            progress.reading(done, ++busy, chosen.length);
            try {
                results.push(judgeAssistantAd(ad, plan, await readAssistantAd(session, ad, wants, signal)));
            } catch (error) {
                lastError = error;
            }
            progress.reading(++done, --busy, chosen.length);
        }
    }));
    if (chosen.length > 0 && results.length === 0) throw lastError;

    // In the order they were picked, whichever answered first.
    results.sort((a, b) => chosen.indexOf(a.ad) - chosen.indexOf(b.ad));
    if (wants.compareOn) progress.comparing();
    const compared = wants.compareOn ? await compareAssistantResults(results, wants, keep, signal) : null;
    return {
        // Without the ones already shown, when the user asked for others.
        plan, seen: byId.size, unread: chosen.length - results.length, results, searchParams, compared,
        dropped: droppedAssistantAds(results, compared, keep)
    };
}

/** Only a lower price asked: what was found already has those, if there are enough. */
function cheaperAssistantAds(session, plan) {
    const before = session.plan;
    if (!before || !plan.maxPrice || plan.term !== before.term || plan.minPrice !== before.minPrice
        || (before.maxPrice && plan.maxPrice > before.maxPrice)) return null;
    const cheaper = session.found.filter(ad => ad.cents && ad.cents <= plan.maxPrice * 100);
    return cheaper.length >= CLEANPLAATS_ASSISTANT_ENOUGH ? cheaper : null;
}

/** Reads an ad once: a later round only asks about the wishes that are new. */
async function readAssistantAd(session, ad, wants, signal) {
    const key = `${ad.id} ${wants.item}`;
    const known = session.reads.get(key);
    const wishes = known ? wants.wishes.filter(wish => !known.wishes.has(wish)) : wants.wishes;
    if (!known || wishes.length > 0) {
        if (!ad.complete) {
            ad.text = await fetchAssistantAdText(ad, signal);
            ad.complete = true;
        }
        const read = await assistantApi('read', { ...wants, wishes, ad: assistantAdForServer(ad) }, signal);
        session.reads.set(key, {
            rightItem: known ? known.rightItem : read.rightItem,
            warning: known ? known.warning : read.warning,
            wishes: new Map([...(known?.wishes || []), ...wishes.map((wish, i) => [wish, read.wishes[i]])])
        });
    }
    const { rightItem, warning, wishes: judged } = session.reads.get(key);
    return { rightItem, warning, wishes: wants.wishes.map(wish => judged.get(wish)) };
}

/** Why each ad shown before is no longer among the best. */
function droppedAssistantAds(results, compared, before) {
    const { best } = rankAssistantResults(results, compared);
    return before.filter(ad => !best.some(result => result.ad.id === ad.id)).map(ad => {
        const result = results.find(entry => entry.ad.id === ad.id);
        const missed = result?.judged.find(({ meets }) => meets === 'no');
        if (missed?.price) return { ad, reason: ASSISTANT_TEXT.droppedPrice(ad.price) };
        if (missed) return { ad, reason: `${missed.wish}, ${missed.quote ? `maar er staat “${missed.quote}”` : ASSISTANT_TEXT.notMet}` };
        const unsaid = result?.judged.find(({ wish, meets }) => ASSISTANT_COUNT_WISH.test(wish) && meets === 'unknown');
        if (unsaid) return { ad, reason: `${unsaid.wish}, maar het aantal ${ASSISTANT_TEXT.notSaid}` };
        const reason = compared?.dropped.find(({ id }) => id === ad.id)?.reason;
        return reason ? { ad, reason, estimate: true } : { ad, reason: ASSISTANT_TEXT.droppedOther };
    });
}

/**
 * "The best value for money" is in no advertisement: that takes laying them
 * side by side. Only what goes against no wish takes part. Without an answer
 * the usual order holds.
 */
async function compareAssistantResults(results, wants, before, signal) {
    const fits = results.filter(result => result.rightItem && result.missed === 0);
    if (fits.length < 2) return null;
    // How many there are is in the ad or nowhere, so those that say it go first.
    const enough = fits.filter(saysAssistantCount);
    const candidates = enough.length > 1 ? enough : fits;
    try {
        const { best, dropped = [] } = await assistantApi('compare', {
            ...wants, ads: candidates.map(({ ad }) => assistantAdForServer(ad)), shown: before.map(({ id }) => id)
        }, signal);
        const fitting = [];
        best.forEach(choice => {
            const result = candidates.find(({ ad }) => ad.id === choice.id);
            const judged = judgeFromKnowledge(result.judged, choice.known);
            const against = judged.find(({ meets }) => meets === 'no');
            if (against) {
                if (before.some(({ id }) => id === choice.id)) dropped.push({ id: choice.id, reason: against.why });
            } else fitting.push({ ...choice, judged, met: judged.filter(({ meets }) => meets === 'yes').length });
        });
        // The only one that says it: in, whatever the model thought of it.
        if (enough.length === 1 && !fitting.some(({ id }) => id === enough[0].ad.id)) {
            const [{ ad, judged, met }] = enough;
            fitting.unshift({ id: ad.id, judged, met, reason: '', quotes: [], label: '' });
        }
        // A sort keeps the model's order among equals.
        fitting.sort((a, b) => isAssistantFit(b) - isAssistantFit(a));
        return { best: labelAssistantBest(fitting.slice(0, 3), candidates), dropped, read: candidates.length };
    } catch (error) {
        if (signal.aborted) throw error;
        console.error('Cleanplaats: Comparing the ads failed', error);
        return null;
    }
}

function saysAssistantCount({ judged }) {
    return judged.some(({ wish, meets }) => ASSISTANT_COUNT_WISH.test(wish) && meets === 'yes');
}

/** Good enough to call the best: every must is met, and more is known to fit than not. */
function isAssistantFit({ judged, met }) {
    return judged.every(({ must, meets }) => !must || meets === 'yes') && (judged.length === 0 || met * 2 > judged.length);
}

/** Fills in what the ad left out with what is known of the model, as an estimate. */
function judgeFromKnowledge(judged, known = []) {
    // The price is judged here too, but is no wish to the server.
    let wish = 0;
    return judged.map(entry => {
        if (entry.price) return entry;
        const fact = known[wish++];
        return entry.meets === 'unknown' && fact ? { ...entry, meets: fact.meets, why: fact.why } : entry;
    });
}

/** The labels we can check ourselves come from us: the first, and the cheapest. */
function labelAssistantBest(best, candidates) {
    // Bidding starts low, so its price says nothing about what it will cost.
    const price = ({ id }) => {
        const { ad } = candidates.find(candidate => candidate.ad.id === id);
        return ad.fixedPrice ? ad.cents : Infinity;
    };
    const lowest = best.every(choice => price(choice) < Infinity) ? Math.min(...best.map(price)) : null;
    return best.map((choice, i) => {
        if (!isAssistantFit(choice)) return { ...choice, label: isAssistantFit(best[0]) ? ASSISTANT_TEXT.labelNear : '' };
        if (best.length < 2) return { ...choice, label: '' };
        if (i === 0) return { ...choice, label: ASSISTANT_TEXT.labelBest };
        if (price(choice) === lowest) return { ...choice, label: ASSISTANT_TEXT.labelCheapest };
        return { ...choice, label: /goedkoop|voordelig|prijs|beste keu/i.test(choice.label || '') ? '' : choice.label };
    });
}

/**
 * The search to run. When the question is about what is on the page, the
 * page's category and distance still count; its price only while the question
 * names none.
 */
function assistantSearchParams(plan, pageParams) {
    const params = { query: plan.term };
    if (plan.sameItem && pageParams) {
        ['l1CategoryId', 'l2CategoryId', 'postcode', 'distanceMeters'].forEach(key => {
            if (pageParams[key]) params[key] = pageParams[key];
        });
    }
    const pagePrice = plan.sameItem ? parseAlertPriceRange(pageParams?.attributeRanges) : null;
    const from = plan.minPrice ? plan.minPrice * 100 : null;
    const to = plan.maxPrice ? plan.maxPrice * 100 : null;
    if (from || to) params.attributeRanges = [searchRangeParam('PriceCents', from, to)];
    else if (pagePrice) params.attributeRanges = [searchRangeParam('PriceCents', pagePrice.min, pagePrice.max)];
    return params;
}

async function fetchAssistantAds(searchParams, signal) {
    const seen = new Set();
    const ads = [];
    for (let page = 0; page < CLEANPLAATS_ASSISTANT_MAX_PAGES && ads.length < CLEANPLAATS_ASSISTANT_MAX_ADS; page++) {
        const { listings, total } = await fetchAssistantPage(searchParams, page * CLEANPLAATS_ASSISTANT_PAGE, signal);
        listings.forEach(listing => {
            const id = String(listing.itemId || '').toLowerCase();
            // "kNN" results are look-alikes the site pads a small search with.
            if (!/^[am]\d+$/.test(id) || seen.has(id) || listing.reserved || listing.searchType === 'kNN') return;
            seen.add(id);
            if (!isApiListingBlocked(listing)) ads.push(readAssistantListing(listing));
        });
        if (listings.length === 0 || (page + 1) * CLEANPLAATS_ASSISTANT_PAGE >= total) break;
    }
    return ads.slice(0, CLEANPLAATS_ASSISTANT_MAX_ADS);
}

async function fetchAssistantPage(searchParams, offset, signal) {
    const params = new URLSearchParams({ limit: String(CLEANPLAATS_ASSISTANT_PAGE), offset: String(offset), viewOptions: 'list-view' });
    Object.entries(searchParams).forEach(([key, value]) => {
        if (key === 'l2CategoryId') params.append('l2CategoryIds[]', value);
        else if (Array.isArray(value)) value.forEach(item => params.append(`${key}[]`, item));
        else params.set(key, key === 'query' ? quoteAlertPlusTerms(value) : value);
    });
    const response = await fetch(`/lrp/api/search?${params}`, { headers: { Accept: 'application/json' }, signal });
    if (!response.ok) throw new Error(`Search answered ${response.status}`);
    const data = await response.json();
    return { listings: data.listings || [], total: Number(data.totalResultCount) || 0 };
}

function readAssistantListing(listing) {
    const distance = Number(listing.location?.distanceMeters);
    const image = String(listing.imageUrls?.[0] || '');
    const cents = Number(listing.priceInfo?.priceCents) || null;
    return {
        id: String(listing.itemId).toLowerCase(),
        title: String(listing.title || '').replace(/\s+/g, ' ').trim(),
        cents,
        fixedPrice: listing.priceInfo?.priceType === 'FIXED',
        price: formatAlertMatchPrice({ price_cents: cents, price_type: listing.priceInfo?.priceType }),
        place: [listing.location?.cityName, distance >= 1000 ? `${Math.round(distance / 1000)} km` : ''].filter(Boolean).join(', '),
        attributes: (listing.extendedAttributes || listing.attributes || []).map(attribute => attribute?.value).filter(Boolean),
        text: String(listing.categorySpecificDescription || listing.description || ''),
        image: image.startsWith('//') ? `https:${image}` : image,
        url: new URL(listing.vipUrl || `/${listing.itemId}`, window.location.origin).href
    };
}

function assistantAdForServer({ id, title, price, place, attributes, text }) {
    return { id, title, price, place, attributes, text };
}

/** The first of every list, then the second of every list, and so on. */
function mergeAssistantPicks(lists) {
    const longest = Math.max(0, ...lists.map(list => list.length));
    return Array.from({ length: longest }, (_, i) => lists.map(list => list[i])).flat().filter(Boolean);
}

/** The whole text from the ad's own page; the search results stop at 260 characters. */
async function fetchAssistantAdText(ad, signal) {
    const url = new URL(ad.url);
    if (url.origin !== window.location.origin) return ad.text;
    try {
        const response = await fetch(url.pathname, {
            credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(CLEANPLAATS_ASSISTANT_TIMEOUT_MS)])
        });
        if (response.status !== 200) return ad.text;
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const description = page.querySelector('[data-collapsable="description"], .Description-description');
        if (!description) return ad.text;
        description.querySelectorAll('br').forEach(line => line.replaceWith('\n'));
        const text = description.textContent.trim();
        return text.length > ad.text.length - 5 ? text : ad.text;
    } catch (error) {
        if (signal.aborted) throw error;
        return ad.text;
    }
}

/** What the server read, plus the price, which needs no reading. */
function judgeAssistantAd(ad, plan, read) {
    const judged = plan.wishes.map((wish, i) => ({ wish, must: Boolean(plan.musts?.includes(wish)), ...(read.wishes[i] || { meets: 'unknown', quote: '' }) }));
    const price = (wish, fits) => judged.unshift({
        wish, price: true, quote: ad.price, meets: ad.cents ? (fits(ad.cents) ? 'yes' : 'no') : 'unknown'
    });
    if (plan.minPrice) price(ASSISTANT_TEXT.minPrice(plan.minPrice), cents => cents >= plan.minPrice * 100);
    if (plan.maxPrice) price(ASSISTANT_TEXT.maxPrice(plan.maxPrice), cents => cents <= plan.maxPrice * 100);
    const count = meets => judged.filter(entry => entry.meets === meets).length;
    return { ad, judged, rightItem: read.rightItem, warning: read.warning, met: count('yes'), missed: count('no') };
}

/**
 * The best three that go against nothing you asked: most wishes met first, then
 * without a drawback before with one, then the cheapest. Without any, the one
 * that came closest. After a comparison (compareAssistantResults) its order counts.
 */
function rankAssistantResults(results, compared = null) {
    if (compared) {
        const best = compared.best.map(({ id, known, ...choice }) => ({ ...results.find(({ ad }) => ad.id === id), ...choice }));
        // Nothing known to fit: then the closest one, as without a comparison.
        if (best.length > 0) return { best, closest: null };
        const closest = results.filter(({ rightItem }) => rightItem).sort((a, b) => a.missed - b.missed || b.met - a.met)[0] || null;
        return { best, closest };
    }
    const order = (a, b) => a.missed - b.missed || isAssistantFit(b) - isAssistantFit(a) || b.met - a.met
        || Boolean(a.warning) - Boolean(b.warning) || (a.ad.cents ?? Infinity) - (b.ad.cents ?? Infinity) || 0;
    const right = results.filter(result => result.rightItem).sort(order);
    const best = right.filter(result => result.missed === 0 && (result.met > 0 || result.judged.length === 0)).slice(0, 3);
    return { best, closest: best.length > 0 ? null : right[0] || null };
}
