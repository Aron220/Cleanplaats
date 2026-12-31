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

const visits = globals => load(['content/shared.js', 'content/observers.js', 'content/cleanup.js', 'content/visits.js'], globals);
const plain = value => JSON.parse(JSON.stringify(value));
const range = (from, count) => Array.from({ length: count }, (_, i) => 'm' + (from - i));
const page = (ids, at, offset = 0, total = 5000) => ({ search: 'query=lego', ids, at, offset, total });

test('newest first is asked for by real date, and the site hears its own word for it', async () => {
    const asked = [];
    const posted = [];
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const window = {
        location, addEventListener() {}, postMessage: message => posted.push(message),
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

test("whoever wants to see Topadvertenties keeps the site's own order", async () => {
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
    const search = '/lrp/api/search?limit=30&offset=0&query=lego&sortBy=SORT_INDEX&sortOrder=DECREASING';

    for (const [removeTopAds, sortBy] of [[false, 'SORT_INDEX'], [true, 'START_DATE']]) {
        context.CLEANPLAATS.settings.removeTopAds = removeTopAds;
        context.persistShowsTopAdsPreference();
        posted.length = 0;
        await window.fetch(search);
        assert.match(asked.at(-1), new RegExp('sortBy=' + sortBy));
    }
    context.CLEANPLAATS.settings.removeTopAds = false;
    context.persistShowsTopAdsPreference();
    await window.fetch(search);
    assert.equal(posted.filter(({ type }) => type === 'datePages').length, 0);
});

test('when the order by real date is refused, the site gets its own', async () => {
    const asked = [];
    const posted = [];
    const location = new URL('https://www.marktplaats.nl/q/lego/');
    const window = {
        location, addEventListener() {}, postMessage: message => posted.push(message),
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
