/**
 * "Je bent weer bij": the line in the results under what is new since the last
 * visit to the same search.
 *
 * It needs results in order of date, see askByRealDate() in search-bridge.js,
 * which also says which ads are on the page. Whoever wants to see Topadvertenties
 * has none in that order, so no line either. Ad numbers go up with time, so per
 * search the highest one says nearly everything. Some ads appear a while after
 * they got their number, though, so the numbers of the first page are kept too:
 * one that belongs between those and was not there is new as well.
 *
 * The line says what was in the list, not what someone looked at: Cleanplaats
 * cannot know that.
 */

var CLEANPLAATS_VISIT_LINE_ID = 'cleanplaats-visit-line';
// Away from a search for this long, and the next time is another visit. Before
// that, reloading or going back leaves the line where it was.
var CLEANPLAATS_VISIT_GAP_MS = 30 * 60 * 1000;
var CLEANPLAATS_VISIT_KEEP_MS = 60 * 24 * 60 * 60 * 1000;
var CLEANPLAATS_MAX_VISITS = 300;
var CLEANPLAATS_MAX_VISIT_ADS = 100;

var cleanplaatsVisits = {
    // The pages of results this tab got, oldest first.
    pages: [],
    // Per search what the visit before this one had, or null on a first visit.
    marks: new Map(),
    // Reading and writing one after the other.
    queue: Promise.resolve(),
    // How often the visits were wiped, in this tab or another: what was read
    // before that must not be written back.
    wipes: 0,
    hiddenAt: 0,
    // Back in a tab that was left alone for long: the next results are another
    // visit, however short ago that was.
    wasAway: false
};

/* ===== What is remembered ===== */

// A search in a number, so that the list of visits is no list of search terms.
function getVisitKey(search) {
    const text = `${getCleanplaatsSiteKey()}?${search}`;
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
        b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Web shop ads (a…) are numbered apart and are not in the order by date.
function getAdNumber(itemId) {
    return /^m\d+$/.test(itemId) ? Number(itemId.slice(1)) : 0;
}

// Newest first, as distances from the first one: that takes a third of the room.
function packAdNumbers(numbers) {
    const sorted = [...new Set(numbers)].sort((a, b) => b - a).slice(0, CLEANPLAATS_MAX_VISIT_ADS);
    return { top: sorted[0], seen: sorted.map(number => sorted[0] - number) };
}

function unpackAdNumbers({ top, seen }) {
    return seen.map(distance => top - distance);
}

function isNewSinceVisit(number, mark) {
    if (!number) return false;
    if (number > mark.top) return true;
    const distance = mark.top - number;
    if (mark.seen.includes(distance)) return false;
    // With all results on one page, every other ad is new. Otherwise it is only
    // known for the stretch that page covered, less the end of it: there the
    // order is a little loose.
    return mark.whole || distance <= mark.seen[Math.ceil(mark.seen.length * 0.9) - 1];
}

/**
 * What the arrival of a page of results does to the visit of that search:
 * { entry, mark }, with entry null when there is nothing to store.
 */
function advanceVisit(entry, page, now, wasAway = false) {
    const isNextVisit = !entry || wasAway || now - entry.active >= CLEANPLAATS_VISIT_GAP_MS;
    let mark = entry?.before || null;
    if (entry && isNextVisit) mark = { at: entry.at, top: entry.top, seen: entry.seen, whole: entry.whole };

    // Only the first page says what the newest ad is. Opened somewhere further
    // on, the visit starts once that one is seen.
    if (page.offset > 0) return { entry: isNextVisit ? null : { ...entry, active: now }, mark };

    const numbers = page.ids.map(getAdNumber).filter(Boolean);
    if (!numbers.length) return { entry: null, mark };
    return {
        entry: {
            at: page.at,
            active: now,
            ...packAdNumbers(isNextVisit ? numbers : numbers.concat(unpackAdNumbers(entry))),
            whole: page.total <= page.ids.length,
            before: mark
        },
        mark
    };
}

function isRememberingVisits() {
    // A private window leaves nothing behind.
    return CLEANPLAATS.settings.showNewSinceVisit && !browserAPI.extension?.inIncognitoContext;
}

function isVisitRecord(record) {
    return Number.isFinite(record?.at) && Number.isFinite(record.top)
        && Array.isArray(record.seen) && record.seen.length > 0 && record.seen.every(Number.isFinite);
}

/** What was stored, without the old ones and whatever is damaged. */
function getUsableVisits(stored, now = Date.now()) {
    const usable = Object.entries(stored && typeof stored === 'object' ? stored : {})
        .filter(([, entry]) => isVisitRecord(entry) && now - entry.active < CLEANPLAATS_VISIT_KEEP_MS)
        .map(([key, entry]) => [key, { ...entry, before: isVisitRecord(entry.before) ? entry.before : null }]);
    return Object.fromEntries(usable);
}

function readVisits() {
    return new Promise((resolve, reject) => {
        browserAPI.storage.local.get(CLEANPLAATS_VISITS_STORAGE_KEY, items => {
            if (browserAPI.runtime.lastError) reject(browserAPI.runtime.lastError);
            else resolve(getUsableVisits(items[CLEANPLAATS_VISITS_STORAGE_KEY]));
        });
    });
}

function writeVisits(visits) {
    const now = Date.now();
    const kept = Object.entries(visits)
        .filter(([, entry]) => now - entry.active < CLEANPLAATS_VISIT_KEEP_MS)
        .sort(([, a], [, b]) => b.active - a.active)
        .slice(0, CLEANPLAATS_MAX_VISITS);
    return new Promise((resolve, reject) => {
        browserAPI.storage.local.set({ [CLEANPLAATS_VISITS_STORAGE_KEY]: Object.fromEntries(kept) }, () => {
            if (browserAPI.runtime.lastError) reject(browserAPI.runtime.lastError);
            else resolve();
        });
    });
}

function queueVisitWork(work) {
    const done = cleanplaatsVisits.queue.then(work);
    cleanplaatsVisits.queue = done.catch(error => console.error('Cleanplaats: Failed to keep the visits', error));
    return done;
}

function clearSearchVisits() {
    return queueVisitWork(async () => {
        await writeVisits({});
        forgetVisits();
    });
}

function forgetVisits() {
    cleanplaatsVisits.wipes += 1;
    cleanplaatsVisits.marks.clear();
    updateVisitLine();
}

function applyVisitsFromStorage(visits) {
    if (!Object.keys(visits || {}).length) forgetVisits();
}

/* ===== When something is a visit ===== */

// A tab opened in the background is no visit until someone looks at it.
function whenTabIsSeen() {
    if (document.visibilityState === 'visible') return Promise.resolve();
    return new Promise(resolve => {
        document.addEventListener('visibilitychange', function onChange() {
            if (document.visibilityState !== 'visible') return;
            document.removeEventListener('visibilitychange', onChange);
            resolve();
        });
    });
}

async function rememberDatePages(pages) {
    if (!Array.isArray(pages)) return;
    const known = cleanplaatsVisits.pages;
    const fresh = pages.filter(page => Array.isArray(page?.ids)
        && !known.some(({ search, offset, at }) => search === page.search && offset === page.offset && at === page.at));
    if (!fresh.length) return;
    cleanplaatsVisits.pages = known.concat(fresh).slice(-20);
    if (!isRememberingVisits()) return;

    // From before any waiting: a wipe also holds for what is still in line.
    const { wipes } = cleanplaatsVisits;
    await whenTabIsSeen();
    await queueVisitWork(async () => {
        const visits = await readVisits();
        // Switched off, or wiped, in the meantime.
        if (!isRememberingVisits() || wipes !== cleanplaatsVisits.wipes) return;
        let changed = false;
        fresh.forEach(page => {
            const key = getVisitKey(page.search);
            const { entry, mark } = advanceVisit(visits[key], page, Date.now(), cleanplaatsVisits.wasAway);
            cleanplaatsVisits.marks.set(page.search, mark);
            if (!entry) return;
            visits[key] = entry;
            changed = true;
            cleanplaatsVisits.wasAway = false;
        });
        if (changed) await writeVisits(visits);
    }).catch(() => {});
    scheduleCleanup();
}

// Reading ads for an hour in other tabs is not being away: leaving the page
// counts from the moment it goes out of sight.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        if (cleanplaatsVisits.hiddenAt && Date.now() - cleanplaatsVisits.hiddenAt >= CLEANPLAATS_VISIT_GAP_MS) cleanplaatsVisits.wasAway = true;
        return;
    }
    cleanplaatsVisits.hiddenAt = Date.now();
    const page = getDatePageOnScreen();
    if (!page || cleanplaatsVisits.wasAway || !isRememberingVisits()) return;
    const { wipes } = cleanplaatsVisits;
    queueVisitWork(async () => {
        const visits = await readVisits();
        if (!isRememberingVisits() || wipes !== cleanplaatsVisits.wipes) return;
        const entry = visits[getVisitKey(page.search)];
        // Another visit has not started here, so there is none to prolong.
        if (!entry || !cleanplaatsVisits.marks.has(page.search)) return;
        entry.active = Date.now();
        await writeVisits(visits);
    }).catch(() => {});
});

/* ===== The line ===== */

function getSearchCardNumber(card) {
    return getAdNumber(getListingIdFromUrl(card.querySelector('a[href*="/v/"]')?.href) || getListingItemIdFromImage(card));
}

function isNewestFirstOnScreen() {
    const { sortBy, sortOrder } = parseLocationHashParams();
    return isSearchResultsPage() && sortBy === 'SORT_INDEX' && sortOrder === 'DECREASING';
}

// Going back, the site can show results it still had, without a new answer. So
// the cards tell which page this is.
function getDatePageOnScreen() {
    if (!isNewestFirstOnScreen()) return null;
    const numbers = [...getSearchResultCards()].map(getSearchCardNumber).filter(Boolean);
    let best = null;
    let most = numbers.length / 2;
    cleanplaatsVisits.pages.forEach(page => {
        const ids = new Set(page.ids);
        const count = numbers.filter(number => ids.has(`m${number}`)).length;
        if (count && count >= most) {
            best = page;
            most = count;
        }
    });
    return best;
}

/** Whether what is new stops on this page, or right before it. */
function doesNewEndOnPage(page, mark) {
    const numbers = page.ids.map(getAdNumber).filter(Boolean);
    const lastNew = numbers.findLastIndex(number => isNewSinceVisit(number, mark));
    if (lastNew >= 0) return lastNew < numbers.length - 1;
    if (!numbers.length) return false;
    if (page.offset === 0) return true;

    // Everything here was there already. Did the page before end with a new one?
    const previous = cleanplaatsVisits.pages.findLast(({ search, offset, ids }) =>
        search === page.search && offset < page.offset && offset + ids.length >= page.offset);
    if (previous) return isNewSinceVisit(getAdNumber(previous.ids.at(-1)), mark);
    // Not known in this tab, but nothing newer was there last time.
    return unpackAdNumbers(mark).every(number => number <= numbers[0]);
}

function formatVisitTime(at, now = new Date()) {
    const date = new Date(at);
    const locale = is2ememainLocale() ? 'fr-BE' : 'nl-NL';
    const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === now.toDateString()) return time;
    if (date.toDateString() === yesterday.toDateString()) return getPanelLocaleText().visitYesterday(time);
    const year = date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
    return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', ...year });
}

/** Where the line goes: { card, isAfter, isNothingNew }, or null for no line. */
function findVisitLinePlace() {
    if (!CLEANPLAATS.settings.showNewSinceVisit) return null;
    const page = getDatePageOnScreen();
    const mark = page && cleanplaatsVisits.marks.get(page.search);
    if (!mark || !doesNewEndOnPage(page, mark)) return null;

    const visible = [...getSearchResultCards()].filter(card => !card.hasAttribute('data-cleanplaats-hidden'));
    if (!visible.length) return null;
    const lastNew = visible.findLast(card => isNewSinceVisit(getSearchCardNumber(card), mark));
    return {
        card: lastNew || visible[0],
        isAfter: Boolean(lastNew),
        isNothingNew: !lastNew && page.offset === 0,
        at: mark.at
    };
}

// The line is an extra: whatever goes wrong with it, the rest of the clean-up
// goes on.
function updateVisitLine() {
    try {
        drawVisitLine();
    } catch (error) {
        console.error('Cleanplaats: Failed to show what is new', error);
    }
}

function drawVisitLine() {
    if (!isPageHydrated()) return;

    const place = findVisitLinePlace();
    let line = document.getElementById(CLEANPLAATS_VISIT_LINE_ID);
    const item = place && (place.card.closest('li') || place.card);

    document.querySelectorAll('[data-cleanplaats-before-visit-line]').forEach(card => {
        if (!place?.isAfter || card !== item) card.removeAttribute('data-cleanplaats-before-visit-line');
    });
    if (!place) {
        line?.remove();
        return;
    }

    const list = item.parentElement;
    const tag = /^[UO]L$/.test(list.tagName) ? 'LI' : 'DIV';
    if (line && line.tagName !== tag) {
        line.remove();
        line = null;
    }
    if (!line) {
        line = document.createElement(tag);
        line.id = CLEANPLAATS_VISIT_LINE_ID;
        const mark = document.createElement('div');
        const logo = document.createElement('img');
        logo.src = browserAPI.runtime.getURL('icons/icon.svg');
        logo.alt = 'Cleanplaats';
        mark.append(logo);
        line.append(mark, document.createElement('strong'), document.createElement('span'));
    }

    const time = formatVisitTime(place.at);
    const text = getPanelLocaleText();
    const [title, detail] = place.isNothingNew ? text.visitLineNothingNew(time) : text.visitLineNew(time);
    if (line.children[1].textContent !== title) line.children[1].textContent = title;
    if (line.children[2].textContent !== detail) line.children[2].textContent = detail;
    line.classList.toggle('cleanplaats-visit-line-top', !place.isAfter);
    line.classList.toggle('cleanplaats-visit-line-grid', getComputedStyle(list).display === 'grid');

    if (place.isAfter) {
        item.setAttribute('data-cleanplaats-before-visit-line', '');
        if (item.nextElementSibling !== line) item.after(line);
    } else if (item.previousElementSibling !== line) {
        item.before(line);
    }
}
