import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function load(files, globals = {}) {
    const window = { addEventListener() {}, removeEventListener() {}, location: new URL('https://www.marktplaats.nl/') };
    const context = vm.createContext({
        URL, URLSearchParams, console, setTimeout, clearTimeout, setInterval() {}, clearInterval() {},
        window, location: window.location, navigator: { userAgent: '' }, chrome: { runtime: {} },
        document: { addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [], visibilityState: 'visible' },
        ...globals
    });
    for (const file of files) {
        vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context, { filename: file });
    }
    return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('opening another site does not bring back its old dark mode', async () => {
    const saved = { darkMode: true };
    const content = load(['content/shared.js', 'content/storage.js'], {
        chrome: { runtime: {}, storage: { local: { get: (_, done) => done({ cleanplaatsSettings: JSON.stringify(saved) }) } } }
    });
    // 2dehands was last visited in light mode; dark was switched on on Marktplaats since.
    content.window.localStorage = { getItem: () => 'false', setItem() {} };
    Object.assign(content, { isSearchResultsPage: () => true, setListingBidsFromStorage() {} });

    await content.loadSettings();

    assert.equal(content.CLEANPLAATS.settings.darkMode, true);
});

for (const resultsPerPage of [30, 50, 100]) {
    test('all ads of a blocked seller are found at ' + resultsPerPage + ' results per page', async () => {
        const content = load(['content/shared.js', 'content/feed-sellers.js']);
        content.CLEANPLAATS.settings.resultsPerPage = resultsPerPage;
        const total = 230;
        content.fetch = async url => {
            const params = new URL(url, 'https://www.marktplaats.nl').searchParams;
            // The background's rule rewrites the limit of every search request, ours included.
            const limit = resultsPerPage === 30 ? Number(params.get('limit')) : resultsPerPage;
            const offset = Math.floor(Number(params.get('offset')) / limit) * limit;
            const listings = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
                itemId: 'm' + (offset + i + 1), sellerInformation: { sellerId: 5, sellerName: 'Shop' }
            }));
            return { ok: true, status: 200, json: async () => ({ listings, totalResultCount: total }) };
        };

        const { sellerAds } = content.CLEANPLAATS.runtime;
        await content.fetchSellerAds(['5'], true);
        for (let i = 0; i < 20 && sellerAds.chains['5'] && !sellerAds.chains['5'].done; i++) await content.fetchDeeperSellerAds('5');

        assert.equal(Object.keys(sellerAds.ads).length, total);
    });
}

/** A search page as the site makes it, with the given search in it. */
function searchPage(path, query, searchRequest = {}) {
    const location = new URL(path, 'https://www.marktplaats.nl');
    const nextData = JSON.stringify({ query, props: { pageProps: { searchRequestAndResponse: { searchRequest } } } });
    const content = load(['content/add-ons.js', 'content/shared.js', 'content/cleanup.js', 'content/alerts.js'], {
        window: { addEventListener() {}, removeEventListener() {}, location }, location
    });
    content.document.getElementById = id => (id === '__NEXT_DATA__' ? { textContent: nextData } : null);
    return content;
}

const categories = {
    l1Category: { id: 445, key: 'fietsen-en-brommers', fullName: 'Fietsen en Brommers' },
    l2Categories: [{ id: 464, key: 'fietsen-racefietsen', fullName: 'Fietsen | Racefietsen' }]
};

test('the website gets the whole search, behind the #', () => {
    const content = searchPage('/l/fietsen-en-brommers/fietsen-racefietsen/#q:koga|f:14055|PriceCentsTo:40000|postcode:3511AB|distanceMeters:25000',
        { l1CategoryId: '445', l2CategoryIds: ['464'] }, { categories });
    content.CLEANPLAATS.settings.removeReservedListings = true;

    const watch = content.getAlertWatch();
    assert.equal(watch.name, 'koga');
    assert.equal(watch.about, 'Tot €\u00a0400, binnen 25 km van 3511AB, in Fietsen, Racefietsen, met 1 extra filter');

    const link = new URL(content.getAlertWebsiteLink(watch.searchParams));
    assert.equal(link.origin + link.pathname + link.search, 'https://www.cleanplaats.com/volgen');
    assert.deepEqual(JSON.parse(decodeURIComponent(link.hash.slice(1))), {
        v: 1,
        site: 'marktplaats',
        searchParams: {
            query: 'koga', l1CategoryId: '445', l2CategoryId: '464', postcode: '3511AB', distanceMeters: '25000',
            attributesById: ['14055'], attributeRanges: ['PriceCents:null:40000']
        },
        filters: { removeDagtoppers: true, removeReservedListings: true, removeOpvalStickers: true }
    });
});

test('there is nothing to watch without a search, or on a whole main category', () => {
    const main = { categories: { l1Category: categories.l1Category } };
    assert.equal(searchPage('/', {}).getAlertWatch(), null);
    assert.equal(searchPage('/l/fietsen-en-brommers/', { l1CategoryId: '445' }, main).getAlertWatch(), null);
    const cheap = searchPage('/l/fietsen-en-brommers/#PriceCentsTo:5000', { l1CategoryId: '445' }, main).getAlertWatch();
    assert.deepEqual([cheap.name, cheap.about], ['Fietsen en Brommers', 'Tot €\u00a050']);
});

test('what someone hides goes to the server once, and again when it changes', async () => {
    const stored = {};
    const content = load(['content/add-ons.js', 'content/shared.js', 'content/alerts.js'], {
        chrome: { runtime: {}, storage: { local: {
            get: (_, done) => done({ ...stored }),
            set: (items, done) => { Object.assign(stored, items); done?.(); },
            remove: (keys, done) => { [keys].flat().forEach(key => delete stored[key]); done?.(); }
        } } }
    });
    const calls = [];
    content.CLEANPLAATS_ALERTS_SYNC_DELAY_MS = 0;
    content.alertsApiFetch = async path => { calls.push(path); return {}; };
    const save = async () => {
        content.scheduleAlertFiltersSync();
        await new Promise(resolve => setTimeout(resolve, 10));
        return calls.length;
    };

    assert.equal(await save(), 0, 'nothing leaves the browser without a login');
    await content.storeAlertsToken('token', 'jan@example.com');
    assert.equal(await save(), 1);
    assert.equal(await save(), 1);
    content.CLEANPLAATS.settings.blacklistedTerms.push('defect');
    assert.equal(await save(), 2);
    // Another account has none of it yet.
    await content.storeAlertsToken('other', 'piet@example.com');
    assert.equal(await save(), 3);
});
