import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function load(files, globals = {}) {
    const location = new URL('https://www.marktplaats.nl/q/lego/#sortBy:SORT_INDEX|sortOrder:DECREASING');
    const context = vm.createContext({
        URL, URLSearchParams, AbortController, Response, setTimeout, clearTimeout, console, location,
        chrome: { runtime: {} },
        window: { location, addEventListener() {}, postMessage() {} },
        document: { addEventListener() {}, visibilityState: 'visible', getElementById: () => null, querySelectorAll: () => [] },
        ...globals
    });
    for (const file of files) vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context, { filename: file });
    return context;
}

// Where content/storage.js left that Topadvertenties are hidden.
const hidesTopAds = { getItem: () => 'false', setItem() {} };
const visits = globals => load(['content/shared.js', 'content/observers.js', 'content/cleanup.js', 'content/storage.js', 'content/visits.js'], globals);
const plain = value => JSON.parse(JSON.stringify(value));
const range = (from, count) => Array.from({ length: count }, (_, i) => 'm' + (from - i));
const page = (ids, at, offset = 0, total = 5000) => ({ search: 'query=lego', ids, at, offset, total });

test('newest first is asked for by real date, and the site hears its own word for it', async () => {
    const asked = [];
    const posted = [];
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const window = {
        location, localStorage: hidesTopAds, addEventListener() {}, postMessage: message => posted.push(message),
        fetch: async url => {
            asked.push(url);
            const params = new URL(url, location).searchParams;
            const sortOptions = { sortBy: params.get('sortBy'), sortOrder: params.get('sortOrder') };
            return Response.json({
                listings: [{ itemId: 'm3' }, { itemId: 'm2' }], totalResultCount: 2,
                searchRequest: { sortOptions, originalRequest: { sortOptions }, pagination: { limit: 30, offset: 0 } }
            });
        }
    };
    load(['content/search-bridge.js'], { window, location });

    const newest = await (await window.fetch('/lrp/api/search?limit=30&offset=0&query=lego&sortBy=SORT_INDEX&sortOrder=DECREASING')).json();
    assert.match(asked[0], /sortBy=START_DATE&sortOrder=DECREASING/);
    assert.equal(newest.searchRequest.sortOptions.sortBy, 'SORT_INDEX');
    assert.equal(newest.searchRequest.originalRequest.sortOptions.sortBy, 'SORT_INDEX');
    const pages = posted.filter(({ type }) => type === 'datePages').flatMap(message => message.pages);
    assert.deepEqual(plain(pages.map(({ search, offset, ids, total }) => ({ search, offset, ids, total }))), [{ search: 'query=lego', offset: 0, ids: ['m3', 'm2'], total: 2 }]);

    for (const sort of ['sortBy=SORT_INDEX&sortOrder=INCREASING', 'sortBy=PRICE&sortOrder=DECREASING']) {
        await window.fetch('/lrp/api/search?limit=30&offset=0&query=lego&' + sort);
        assert.ok(asked.at(-1).endsWith(sort));
    }
    assert.equal(posted.filter(({ type }) => type === 'datePages').length, 1);
});

test("whoever wants to see Topadvertenties keeps the site's own order, and a search keeps the order it began with", async () => {
    const asked = [];
    const posted = [];
    const kept = {};
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const localStorage = { getItem: key => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
    const window = {
        location, localStorage, addEventListener() {}, postMessage: message => posted.push(message),
        fetch: async url => {
            asked.push(url);
            return Response.json({ listings: [{ itemId: 'm3' }], totalResultCount: 1, searchRequest: {} });
        }
    };
    const context = load(['content/shared.js', 'content/observers.js', 'content/cleanup.js', 'content/storage.js', 'content/search-bridge.js'], { window, location });
    const hide = value => {
        context.CLEANPLAATS.settings.removeTopAds = value;
        context.persistShowsTopAdsPreference();
    };
    const orderOf = async (query, offset = 0) => {
        await window.fetch(`/lrp/api/search?limit=30&offset=${offset}&query=${query}&sortBy=SORT_INDEX&sortOrder=DECREASING`);
        const sortBy = new URL(asked.at(-1), location).searchParams.get('sortBy');
        assert.equal(posted.filter(({ type }) => type === 'dateOrder').at(-1).isByRealDate, sortBy === 'START_DATE');
        return sortBy;
    };

    // Before the choice is known, nothing changes.
    assert.equal(await orderOf('unknown'), 'SORT_INDEX');
    hide(true);
    assert.equal(await orderOf('hidden'), 'START_DATE');
    hide(false);
    assert.equal(await orderOf('hidden', 30), 'START_DATE');
    assert.equal(await orderOf('shown'), 'SORT_INDEX');
    hide(true);
    assert.equal(await orderOf('shown', 30), 'SORT_INDEX');
});

test('when the order by real date is refused, the site gets its own', async () => {
    const asked = [];
    const posted = [];
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const window = {
        location, localStorage: hidesTopAds, addEventListener() {}, postMessage: message => posted.push(message),
        fetch: async url => {
            asked.push(url);
            if (url.includes('START_DATE')) return new Response('', { status: 400 });
            return Response.json({ listings: [{ itemId: 'm1' }], totalResultCount: 1, searchRequest: { sortOptions: { sortBy: 'SORT_INDEX' }, pagination: { limit: 30, offset: 0 } } });
        }
    };
    load(['content/search-bridge.js'], { window, location });

    const response = await window.fetch('/lrp/api/search?limit=30&offset=0&sortBy=SORT_INDEX&sortOrder=DECREASING');
    assert.equal((await response.json()).listings.length, 1);
    assert.equal(asked.length, 2);
    assert.ok(!posted.some(({ type }) => type === 'datePages'));
});

test('a first visit has no line, a reload leaves it, and the next visit moves it', () => {
    const { advanceVisit, isNewSinceVisit } = visits();
    const start = Date.UTC(2026, 11, 30, 20);

    const first = advanceVisit(undefined, page(range(1000, 30), start), start);
    assert.equal(first.mark, null);

    const nextDay = advanceVisit(first.entry, page(range(1005, 30), start + DAY), start + DAY);
    assert.equal(nextDay.mark.at, start);
    assert.deepEqual([1005, 1001, 1000, 990].map(number => isNewSinceVisit(number, nextDay.mark)), [true, true, false, false]);

    const reload = advanceVisit(nextDay.entry, page(range(1007, 30), start + DAY + 10 * MINUTE), start + DAY + 10 * MINUTE);
    assert.deepEqual(plain(reload.mark), plain(nextDay.mark));

    const later = advanceVisit(reload.entry, page(range(1009, 30), start + 2 * DAY), start + 2 * DAY);
    assert.equal(later.mark.at, start + DAY + 10 * MINUTE);
    assert.deepEqual([1008, 1007].map(number => isNewSinceVisit(number, later.mark)), [true, false]);

    // Back in a tab left alone, minutes after the last time it was looked at.
    assert.equal(advanceVisit(reload.entry, page(range(1009, 30), start), reload.entry.active + MINUTE, true).mark.top, 1007);
});

test('an ad that appears later than its number says is new too', () => {
    const { advanceVisit, isNewSinceVisit } = visits();
    const { entry } = advanceVisit(undefined, page(range(1000, 60).filter(id => id !== 'm990'), 1), 1);
    const { mark } = advanceVisit(entry, page(range(1001, 60), DAY), DAY);
    assert.ok(isNewSinceVisit(990, mark));
    // Below what was on that page nobody knows.
    assert.ok(!isNewSinceVisit(500, mark));

    // Unless that page held everything there was.
    const all = advanceVisit(undefined, page(range(1000, 5), 1, 0, 5), 1).entry;
    assert.ok(isNewSinceVisit(500, advanceVisit(all, page(range(1000, 5), DAY), DAY).mark));
});

test('a visit that starts on page 2 stores nothing until page 1 was seen', () => {
    const { advanceVisit } = visits();
    const { entry } = advanceVisit(undefined, page(range(1000, 30), 1), 1);
    const second = advanceVisit(entry, page(range(980, 30), DAY, 30), DAY);
    assert.equal(second.entry, null);
    assert.equal(second.mark.top, 1000);
    assert.deepEqual(plain(advanceVisit(undefined, page(range(980, 30), DAY, 30), DAY)), { entry: null, mark: null });
});

test('the line is on the page where what is new stops, also between two pages', () => {
    const content = visits();
    const { advanceVisit, doesNewEndOnPage } = content;
    const { entry } = advanceVisit(undefined, page(range(1000, 30), 1), 1);
    const { mark } = advanceVisit(entry, page(range(1030, 30), DAY), DAY);

    const pages = [page(range(1030, 30), DAY), page(range(1000, 30), DAY, 30), page(range(970, 30), DAY, 60)];
    assert.deepEqual(pages.map(one => doesNewEndOnPage(one, mark)), [false, true, false]);
    content.cleanplaatsVisits.pages = pages;
    assert.deepEqual(pages.map(one => doesNewEndOnPage(one, mark)), [false, true, false]);
    assert.ok(doesNewEndOnPage(page(range(1010, 30), DAY), mark));
    assert.ok(doesNewEndOnPage(page(range(1000, 30), DAY), mark));
});

test('the time of the last visit reads like a person would say it', () => {
    const content = visits();
    const now = new Date(2026, 11, 31, 12);
    const at = (...date) => content.formatVisitTime(new Date(...date).getTime(), now);
    assert.equal(at(2026, 11, 31, 9, 5), '09:05');
    assert.equal(at(2026, 11, 30, 21, 14), 'gisteren 21:14');
    assert.equal(at(2026, 11, 28, 21, 14), '28 december');
    assert.equal(at(2025, 11, 28, 21, 14), '28 december 2025');
});

test('nothing is remembered with the switch off or in a private window', async () => {
    for (const isPrivate of [true, false]) {
        const chrome = { runtime: {}, extension: { inIncognitoContext: isPrivate }, storage: { local: { get: () => assert.fail('read'), set: () => assert.fail('stored') } } };
        const content = visits({ chrome });
        content.CLEANPLAATS.settings.showNewSinceVisit = isPrivate;
        await content.rememberDatePages([page(range(1000, 30), 1)]);
    }
});

test('old visits go, and the rest stays within its limit', async () => {
    let stored;
    const content = visits({ chrome: { runtime: {}, storage: { local: { set: (items, done) => { stored = items.cleanplaatsSearchVisits; done(); } } } } });
    const all = Object.fromEntries(Array.from({ length: 400 }, (_, i) => ['s' + i, { active: Date.now() - i * MINUTE }]));
    await content.writeVisits({ ...all, old: { active: Date.now() - 61 * DAY } });
    assert.equal(Object.keys(stored).length, 300);
    assert.ok(stored.s0 && !stored.old && !stored.s399);
});

for (const limit of [50, 100]) test(`with that order refused, a page of ${limit} is still full, and so is the next`, async () => {
    const asked = [];
    const posted = [];
    const all = range(1000, 243);
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const listeners = [];
    const window = {
        location, localStorage: hidesTopAds, addEventListener: (type, listener) => type === 'message' && listeners.push(listener),
        postMessage: message => posted.push(message),
        fetch: async url => {
            asked.push(String(url));
            const params = new URL(url, location).searchParams;
            if (params.get('sortBy') === 'START_DATE') return new Response('', { status: 400 });
            const [size, offset] = [Number(params.get('limit')), Number(params.get('offset'))];
            // Never more than 30 private ads per answer.
            return Response.json({
                listings: all.slice(offset, offset + Math.min(size, 30)).map(itemId => ({ itemId })), totalResultCount: all.length,
                searchRequest: { sortOptions: { sortBy: 'SORT_INDEX' }, pagination: { limit: size, offset } }
            });
        }
    };
    load(['content/search-bridge.js'], { window, location });

    const got = [];
    for (let offset = 0; offset < all.length; offset += limit) {
        const response = await window.fetch(`/lrp/api/search?limit=${limit}&offset=${offset}&query=lego&sortBy=SORT_INDEX&sortOrder=DECREASING`);
        got.push(...(await response.json()).listings.map(({ itemId }) => itemId));
    }
    assert.deepEqual(got, all);
    assert.equal(asked.filter(url => url.includes('START_DATE')).length, 1);

    // The scan for a page with something left asks for the same order, also when
    // the content script came late.
    const order = () => posted.filter(({ type }) => type === 'dateOrder').at(-1).isByRealDate;
    assert.equal(order(), false);
    posted.length = 0;
    listeners[0]({ source: window, data: { source: 'cleanplaats-search-bridge', type: 'replay' } });
    assert.equal(order(), false);
});

test('the scan for visible ads asks for the order the page is in', () => {
    const location = new URL('https://www.marktplaats.nl/q/lego/#sortBy:SORT_INDEX|sortOrder:DECREASING');
    const content = visits({ location });
    content.getNextDataQuery = () => ({ searchQuery: 'lego' });
    assert.match(content.buildSearchApiUrl(0, 30), /sortBy=SORT_INDEX/);
    content.CLEANPLAATS.runtime.isByRealDate = true;
    assert.match(content.buildSearchApiUrl(0, 30), /sortBy=START_DATE/);
});

// Storage that answers when told to.
function slowStorage(stored) {
    const state = { stored, writes: 0, waiting: [] };
    state.chrome = { runtime: {}, storage: { local: {
        get: (key, done) => {
            const items = structuredClone({ cleanplaatsSearchVisits: state.stored });
            state.waiting.push(() => done(items));
        },
        set: (items, done) => { state.writes += 1; state.stored = items.cleanplaatsSearchVisits; done(); }
    } } };
    state.answer = async () => { await new Promise(resolve => setTimeout(resolve)); state.waiting.splice(0).forEach(go => go()); };
    return state;
}

test('damaged and old visits are left out, and a failing line stops nothing', () => {
    const content = visits();
    const now = Date.now();
    const good = { at: now, active: now, top: 5, seen: [0, 1], whole: false, before: null };
    const { seen, ...damaged } = good;
    const usable = content.getUsableVisits({ good: { ...good, before: damaged }, damaged, old: { ...good, active: now - 61 * DAY }, none: null }, now);
    assert.deepEqual(plain(usable), { good });
    assert.deepEqual(plain(content.getUsableVisits('x')), {});

    const { console } = content;
    content.console = { error() {} };
    content.isPageHydrated = () => { throw new Error('damaged'); };
    assert.doesNotThrow(() => content.updateVisitLine());
    content.console = console;
});

test('switched off or wiped elsewhere while reading, nothing is written back', async () => {
    const now = Date.now();
    for (const change of [
        content => { content.CLEANPLAATS.settings.showNewSinceVisit = false; },
        content => content.applyVisitsFromStorage({})
    ]) {
        const storage = slowStorage({ other: { at: now, active: now, top: 5, seen: [0], before: null } });
        const content = visits({ chrome: storage.chrome });
        content.scheduleCleanup = () => {};
        content.updateVisitLine = () => {};
        const done = content.rememberDatePages([page(range(1000, 30), now)]);
        await new Promise(resolve => setTimeout(resolve));
        change(content);
        await storage.answer();
        await done;
        assert.equal(storage.writes, 0);
    }
});

test('wiping also holds for a visit still in line, or in a tab nobody sees yet', async () => {
    const now = Date.now();
    for (const isHidden of [false, true]) {
        const storage = slowStorage({});
        const listeners = [];
        const document = {
            visibilityState: isHidden ? 'hidden' : 'visible', getElementById: () => null, querySelectorAll: () => [],
            addEventListener: (type, listener) => listeners.push(listener), removeEventListener() {}
        };
        const content = visits({ chrome: storage.chrome, document });
        content.scheduleCleanup = () => {};
        content.updateVisitLine = () => {};
        const done = [1000, 2000].map((from, i) => content.rememberDatePages([{ ...page(range(from, 30), now), search: 'query=' + i }]));
        await new Promise(resolve => setTimeout(resolve));
        content.applyVisitsFromStorage(undefined);
        document.visibilityState = 'visible';
        listeners.forEach(listener => listener());
        for (let i = 0; i < 4; i++) await storage.answer();
        await Promise.all(done);
        assert.equal(storage.writes, 0);
    }
});

test('switching Topadvertenties reloads newest first from page 1', () => {
    const calls = [];
    for (const path of ['/q/lego/p/3/', '/q/lego/']) {
        const url = new URL(`https://www.marktplaats.nl${path}#sortBy:SORT_INDEX|sortOrder:DECREASING`);
        const location = { hostname: url.hostname, pathname: url.pathname, search: '', hash: url.hash, href: url.href, reload: () => calls.push('reload'), assign: to => calls.push(to) };
        const content = load(['content/shared.js', 'content/observers.js', 'content/cleanup.js', 'content/ui.js'], { location, window: { location, addEventListener() {}, postMessage() {} } });
        content.reloadFromFirstPage();
    }
    assert.deepEqual(calls, ['/q/lego/#sortBy:SORT_INDEX|sortOrder:DECREASING', 'reload']);
});
