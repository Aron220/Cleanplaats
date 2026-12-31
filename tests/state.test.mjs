import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function load(files, globals = {}) {
    const window = { addEventListener() {}, removeEventListener() {}, location: new URL('https://www.marktplaats.nl/') };
    const context = vm.createContext({
        URL, URLSearchParams, console, setTimeout, clearTimeout, setInterval() {}, clearInterval() {}, structuredClone,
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

// The search API as measured in December 2026: newest first, and at most 30
// private ads in one answer whatever limit asks for.
function sellerSearch(sizes, resultsPerPage) {
    const content = load(['content/shared.js', 'content/feed-sellers.js']);
    content.CLEANPLAATS.settings.resultsPerPage = resultsPerPage;
    content.CLEANPLAATS_SELLER_ADS_GAP_MS = 0;
    const search = { content, sellerAds: content.CLEANPLAATS.runtime.sellerAds, requests: 0, fail: () => false };
    content.fetch = async url => {
        search.requests++;
        const params = new URL(url, 'https://www.marktplaats.nl').searchParams;
        // The background's rule rewrites the limit of every search request that does not end in the marker.
        const limit = resultsPerPage === 30 || url.endsWith('&part=1') ? Number(params.get('limit')) : resultsPerPage;
        const offset = Math.floor(Number(params.get('offset')) / limit) * limit;
        if (search.fail(offset)) return { ok: false, status: 500 };
        const all = params.getAll('sellerIds[]').flatMap(id => Array.from({ length: sizes[id] }, (_, i) => ({
            age: i / sizes[id], itemId: 'm' + (Number(id) * 100000 + i), sellerInformation: { sellerId: Number(id), sellerName: 'Shop' }
        }))).sort((a, b) => a.age - b.age);
        const listings = all.slice(offset, offset + Math.min(limit, 30));
        return { ok: true, status: 200, json: async () => ({ listings, totalResultCount: all.length }) };
    };
    search.known = id => Object.values(search.sellerAds.ads).filter(ad => ad[0] === id).length;
    return search;
}

for (const resultsPerPage of [30, 50, 100]) {
    test('all ads of a blocked seller are found at ' + resultsPerPage + ' results per page', async () => {
        for (const total of [20, 30, 31, 100, 120, 121, 230]) {
            const search = sellerSearch({ 5: total }, resultsPerPage);
            const { content, sellerAds } = search;
            await content.fetchSellerAds(['5'], true);
            assert.equal(search.known('5'), Math.min(total, 120));
            assert.equal(search.requests, Math.ceil(Math.min(total, 120) / 30));
            for (let i = 0; i < 20 && sellerAds.chains['5'] && !sellerAds.chains['5'].done; i++) await content.fetchDeeperSellerAds('5');
            assert.equal(search.known('5'), total);
        }
    });
}

test('a quick look is one request and forgets nothing', async () => {
    const search = sellerSearch({ 5: 100, 6: 400 }, 100);
    for (const id of ['5', '6']) {
        await search.content.fetchSellerAds([id], true);
        const chain = plain(search.sellerAds.chains[id] ?? null);
        search.requests = 0;
        await search.content.fetchSellerAds([id], false);
        assert.equal(search.requests, 1);
        assert.equal(search.known(id), Math.min(search.sellerAds.sizes[id], 120));
        assert.deepEqual(plain(search.sellerAds.chains[id] ?? null), chain);
    }
});

test('a page of which one request fails changes nothing', async () => {
    const search = sellerSearch({ 5: 100 }, 100);
    await search.content.fetchSellerAds(['5'], true);
    search.fail = offset => offset === 60;
    await assert.rejects(search.content.fetchSellerAds(['5'], true));
    assert.equal(search.known('5'), 100);
});

test('the ads saved by 3.2.0 are looked up again at once, and only once', () => {
    const { content } = sellerSearch({ 5: 100 }, 100);
    const saved = { ads: { m500000: ['5', 'Shop'] }, fullAt: { 5: Date.now() } };
    content.CLEANPLAATS.settings.blacklistedSellers = [{ id: '5', name: 'Shop' }];
    content.setSellerAdsFromStorage(saved);
    assert.deepEqual(plain(content.getSellersDueForFullCheck(Date.now())), ['5']);
    assert.deepEqual(plain(content.CLEANPLAATS.runtime.sellerAds.ads), saved.ads);

    let data;
    content.sendSellerAdsMessage = async message => { data = plain(message.data); return { version: 2 }; };
    content.CLEANPLAATS.runtime.sellerAds.fullAt = { 5: Date.now() };
    content.flushSellerAds();
    content.setSellerAdsFromStorage(data);
    assert.deepEqual(plain(content.getSellersDueForFullCheck(Date.now())), []);
});

test('a part that comes back empty forgets no ads', async () => {
    const search = sellerSearch({ 5: 120 }, 100);
    await search.content.fetchSellerAds(['5'], true);
    const { fetch } = search.content;
    search.content.fetch = async url => (url.includes('offset=30') ? { ok: true, status: 204 } : fetch(url));
    await search.content.fetchSellerAds(['5'], true);
    assert.equal(search.known('5'), 120);

    // One ad less than the total says.
    search.content.fetch = async url => {
        const answer = await fetch(url);
        return url.includes('offset=30') ? { ...answer, json: async () => { const data = await answer.json(); return { ...data, listings: data.listings.slice(1) }; } } : answer;
    };
    await search.content.fetchSellerAds(['5'], true);
    assert.equal(search.known('5'), 120);
});

test('many big sellers are looked up at a pace, and a refusal is the last request', async () => {
    const search = sellerSearch({ 5: 120 }, 100);
    const waits = [];
    search.content.CLEANPLAATS_SELLER_ADS_GAP_MS = 1500;
    search.content.setTimeout = (go, ms) => { waits.push(ms); go(); };
    for (let i = 0; i < 40; i++) await search.content.waitForSellerAdsTurn();
    assert.equal(waits.length, 10);
    assert.ok(waits.at(-1) > 14000 && waits.at(-1) <= 15000);
    search.fail = offset => offset === 30;
    await assert.rejects(search.content.fetchSellerAds(['5'], true));
    assert.equal(search.requests, 2);
});

test('after a failed lookup no other tab starts one, but hiding a seller still works', async () => {
    const background = load(['background/seller-ads.js'], { browserAPI: { runtime: {} } });
    const say = message => background.answerSellerAdsMessage({ token: 'a', ...message });
    assert.equal((await say({ action: 'sellerAds:claim', lookup: true })).granted, true);
    await say({ action: 'sellerAds:release', failed: true });
    assert.equal((await say({ action: 'sellerAds:claim', token: 'b', lookup: true })).granted, false);
    assert.equal((await say({ action: 'sellerAds:claim', token: 'b' })).granted, true);
});

test('the hide button blocks whose ad is on the card now', () => {
    const content = load(['content/shared.js', 'content/blacklist.js']);
    const hidden = [];
    Object.assign(content, { getListingSellerId: () => '22', addSellerToBlacklist: (...seller) => hidden.push(seller), confirm: () => true });
    content.hideSellerOfCard({}, { isConnected: true, querySelector: () => null, textContent: ' Demi ' }, 'Demi', true);
    assert.deepEqual(hidden, [['Demi', '22']]);
});

test('blocked sellers looked up together are all found', async () => {
    const sizes = { 5: 100, 6: 40, 7: 3, 8: 300, 9: 25, 10: 167, 11: 240, 12: 158, 13: 120, 14: 136, 15: 77 };
    const search = sellerSearch(sizes, 50);
    search.content.getBlockedSellerIds = () => Object.keys(sizes);
    search.content.scheduleCleanup = search.content.persistSellerAds = () => {};
    await search.content.runFullChecks();
    for (const id of Object.keys(sizes)) assert.equal(search.known(id), Math.min(sizes[id], 120), id);
});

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

test('a shop is not offered, and the price behind the # survives another category', () => {
    assert.equal(searchPage('/u/fietsenwinkel/123/q/koga/', {}).getAlertWatch(), null);
    // Moved on without a new page: __NEXT_DATA__ still tells about bikes.
    const moved = searchPage('/l/telecommunicatie/#q:nokia|PriceCentsTo:5000', { l1CategoryId: '445' }, { categories }).getAlertWatch();
    assert.deepEqual(plain(moved.searchParams), { query: 'nokia', attributeRanges: ['PriceCents:null:5000'] });
    const cleared = searchPage('/q/koga/#PriceCentsTo:5000', { l1CategoryId: '445' }, { categories }).getAlertWatch();
    assert.deepEqual(plain(cleared.searchParams), { query: 'koga', attributeRanges: ['PriceCents:null:5000'] });
});

/** The extension with a browser's storage, and a server that answers with what `server` says. */
function device(stored, server) {
    const content = load(['content/add-ons.js', 'content/shared.js', 'content/storage.js', 'content/settings-transfer.js', 'content/alerts.js'], {
        chrome: { runtime: { sendMessage: async () => ({ granted: true }) }, storage: { local: {
            get: (_, done) => done({ ...stored }),
            set: async (items, done) => { Object.assign(stored, items); done?.(); },
            remove: (keys, done) => { [keys].flat().forEach(key => delete stored[key]); done?.(); }
        } } },
        fetch: async (url, options) => {
            const { status = 200, body } = await server(url, options);
            return { ok: status < 400, status, json: async () => body };
        }
    });
    content.CLEANPLAATS_ALERTS_SYNC_DELAY_MS = 0;
    content.applySettingsFromOtherTab = settings => Object.assign(content.CLEANPLAATS.settings, JSON.parse(settings));
    content.showBubbleNotification = () => {};
    content.refreshAlertsPanel = content.refreshAlertsAccountLine = content.persistDarkModePreference = () => {};
    content.window.localStorage = { getItem: () => null, setItem() {} };
    content.save = async () => {
        content.scheduleAlertFiltersSync();
        await new Promise(resolve => setTimeout(resolve, 10));
    };
    return content;
}

test('a device says what it hid, takes over the rest once, and never wipes the lists', async () => {
    const sent = [];
    let filters = { blacklistedSellers: ['Demi', { id: '12', name: 'Handel' }], blockedListings: [{ id: 'm1' }] };
    const phone = device({}, (path, { body }) => {
        const change = JSON.parse(body);
        sent.push(change);
        filters = { ...filters, blacklistedTerms: [...(filters.blacklistedTerms || []), ...change.add.blacklistedTerms] };
        return { body: { filters, maxEntriesPerList: 500 } };
    });
    const { settings } = phone.CLEANPLAATS;

    await phone.save();
    assert.equal(sent.length, 0, 'nothing leaves the browser without a login');
    settings.blacklistedTerms.push('defect');
    await phone.storeAlertsToken('token');
    await phone.save();
    assert.deepEqual([sent.length, sent[0].add.blacklistedTerms, sent[0].remove.blacklistedSellers], [1, ['defect'], []]);
    assert.deepEqual(plain(settings.blacklistedSellers), [{ id: '', name: 'Demi' }, { id: '12', name: 'Handel' }]);
    assert.deepEqual(plain(settings.blockedListings), [{ id: 'm1', title: 'm1' }]);
    await phone.save();
    assert.equal(sent.length, 1, 'only when something changed');

    settings.blacklistedSellers.pop();
    settings.blacklistedTerms.push('gezocht');
    await phone.save();
    assert.deepEqual([sent[1].add.blacklistedTerms, sent[1].add.blacklistedSellers, sent[1].remove.blacklistedSellers], [['gezocht'], [], ['id:12']]);
    assert.equal(settings.blacklistedSellers.length, 1, 'what was taken back here stays that way');
});

test('a word added while the lists are on their way goes along the next time, and titles stay here', async () => {
    const sent = [];
    const stored = { blacklistedTerms: [], blockedListings: [] };
    const phone = device({}, (path, { body }) => {
        const change = JSON.parse(body);
        sent.push(change);
        if (sent.length === 1) phone.CLEANPLAATS.settings.blacklistedTerms.push('gezocht');
        stored.blacklistedTerms.push(...change.add.blacklistedTerms);
        stored.blockedListings.push(...change.add.blockedListings);
        return { body: { filters: structuredClone(stored), maxEntriesPerList: 500 } };
    });
    const { settings } = phone.CLEANPLAATS;
    settings.blacklistedTerms.push('defect');
    settings.blockedListings.push({ id: 'm1', title: 'Oude fiets' });
    await phone.storeAlertsToken('token');
    await phone.save();
    await phone.save();
    assert.deepEqual(sent.map(change => change.add.blacklistedTerms), [['defect'], ['gezocht']]);
    assert.deepEqual(sent[0].add.blockedListings, [{ id: 'm1' }]);
    assert.equal(settings.blockedListings[0].title, 'Oude fiets');
    await phone.save();
    assert.equal(sent.length, 2, 'only when something changed');
});

test('a word taken back and added again during a slow request is on the server in the end', async () => {
    let terms = [];
    let slow = 0;
    const phone = device({}, async (path, { body }) => {
        await new Promise(resolve => setTimeout(resolve, slow));
        const { add, remove } = JSON.parse(body);
        terms = [...terms.filter(term => !remove.blacklistedTerms.includes(term)), ...add.blacklistedTerms];
        return { body: { filters: { blacklistedTerms: [...terms] }, maxEntriesPerList: 500 } };
    });
    const { settings } = phone.CLEANPLAATS;
    settings.blacklistedTerms.push('defect');
    await phone.storeAlertsToken('token');
    await phone.save();
    slow = 30;
    settings.blacklistedTerms.pop();
    await phone.save();
    settings.blacklistedTerms.push('defect');
    await phone.save();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepEqual(terms, ['defect']);
});

test('nothing is sent after logging out', async () => {
    const sent = [];
    const content = device({}, path => { sent.push(path); return { body: { filters: {}, maxEntriesPerList: 500 } }; });
    await content.storeAlertsToken('token');
    content.CLEANPLAATS.settings.blacklistedTerms.push('defect');
    content.scheduleAlertFiltersSync();
    content.logOutOfAlerts();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(sent, ['/api/auth/logout']);
});

/** A server that keeps one list of words, as the real one does. */
function wordServer(terms) {
    const server = { terms, lose: false, sent: [] };
    server.answer = (path, { body }) => {
        const { add, remove } = JSON.parse(body);
        server.sent.push({ add: add.blacklistedTerms, remove: remove.blacklistedTerms });
        server.terms = [...new Set([...server.terms.filter(term => !remove.blacklistedTerms.includes(term)), ...add.blacklistedTerms])];
        if (server.lose) throw new TypeError('Failed to fetch');
        return { body: { filters: { blacklistedTerms: [...server.terms] }, maxEntriesPerList: 500 } };
    };
    return server;
}

test('an update never removes what another device hid', async () => {
    const server = wordServer(['gezocht']);
    // A login of 3.1.0: a token, and nothing about what was sent.
    const phone = device({ cleanplaatsAlertsToken: 'token' }, server.answer);
    phone.cleanplaatsAlertsRuntime.token = 'token';
    phone.CLEANPLAATS.settings.blacklistedTerms.push('defect');
    await phone.save();
    await phone.save();
    assert.deepEqual(plain(phone.CLEANPLAATS.settings.blacklistedTerms), ['defect', 'gezocht']);
    assert.deepEqual(server.terms, ['gezocht', 'defect']);
    const { length } = server.sent;
    await phone.save();
    assert.equal(server.sent.length, length, 'and then it is done');
});

test('an update on a device without lists takes over what the server has', async () => {
    const server = wordServer(['defect']);
    const phone = device({}, server.answer);
    phone.cleanplaatsAlertsRuntime.token = 'token';
    await phone.save();
    await phone.save();
    assert.deepEqual(plain(phone.CLEANPLAATS.settings.blacklistedTerms), ['defect']);
    assert.deepEqual(server.terms, ['defect']);
});

test('a word taken back during the first round goes from the server too', async () => {
    const server = wordServer(['gezocht']);
    let hold;
    const phone = device({}, async (...request) => {
        const answer = server.answer(...request);
        if (server.sent.length === 1) await new Promise(resolve => { hold = resolve; });
        return answer;
    });
    const { settings } = phone.CLEANPLAATS;
    settings.blacklistedTerms.push('fiets');
    await phone.storeAlertsToken('token');
    await phone.save();
    settings.blacklistedTerms.pop();
    hold();
    await phone.save();
    await phone.save();
    assert.deepEqual(plain(settings.blacklistedTerms), ['gezocht']);
    assert.deepEqual(server.terms, ['gezocht']);
});

test('nothing is sent that can not be written down first', async () => {
    const server = wordServer([]);
    const stored = {};
    const phone = device(stored, server.answer);
    await phone.storeAlertsToken('token');
    await phone.save();
    const { set } = phone.chrome.storage.local;
    phone.chrome.storage.local.set = async () => { throw new Error('full'); };
    phone.console = { error() {} };
    phone.CLEANPLAATS.settings.blacklistedTerms.push('fiets');
    await phone.save();
    assert.equal(server.sent.length, 1);
    phone.chrome.storage.local.set = set;
    await phone.save();
    assert.deepEqual(server.terms, ['fiets']);
});

test('a late refusal leaves the record of another login alone', async () => {
    const stored = {};
    let refuse;
    const phone = device(stored, () => new Promise(resolve => { refuse = () => resolve({ status: 400, body: {} }); }));
    phone.console = { error() {} };
    phone.CLEANPLAATS.settings.blacklistedTerms.push('fiets');
    await phone.storeAlertsToken('a');
    await phone.save();
    await phone.storeAlertsToken('');
    await phone.storeAlertsToken('b');
    refuse();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(plain(stored.cleanplaatsAlertsSynced), { joining: true });
});

test('a word whose answer got lost can still be taken back', async () => {
    const server = wordServer([]);
    const phone = device({}, server.answer);
    const { settings } = phone.CLEANPLAATS;
    await phone.storeAlertsToken('token');
    await phone.save();
    settings.blacklistedTerms.push('fiets');
    server.lose = true;
    await phone.save();
    assert.deepEqual(server.terms, ['fiets']);
    server.lose = false;
    settings.blacklistedTerms.pop();
    await phone.save();
    assert.deepEqual(server.terms, []);

    // The other way around: removed there, and wanted again here.
    settings.blacklistedTerms.push('fiets');
    await phone.save();
    settings.blacklistedTerms.pop();
    server.lose = true;
    await phone.save();
    assert.deepEqual(server.terms, []);
    server.lose = false;
    settings.blacklistedTerms.push('fiets');
    await phone.save();
    assert.deepEqual(server.terms, ['fiets']);
});

test('when the lists of the server can not be stored here, they stay on the server', async () => {
    const server = wordServer(['defect']);
    const stored = {};
    const phone = device(stored, server.answer);
    await phone.storeAlertsToken('token');
    const { saveSettings } = phone;
    phone.saveSettings = async () => { throw new Error('disk full'); };
    await phone.save();
    phone.saveSettings = saveSettings;
    phone.CLEANPLAATS.settings.blacklistedTerms = [];
    await phone.save();
    assert.deepEqual(server.terms, ['defect']);
});

test('the lists are not sent when someone logs out while the browser asks for consent', async () => {
    const sent = [];
    const phone = device({}, path => { sent.push(path); return { body: { filters: {}, maxEntriesPerList: 500 } }; });
    await phone.storeAlertsToken('token');
    let consent;
    phone.checkAlertsDataConsent = () => new Promise(resolve => { consent = resolve; });
    phone.CLEANPLAATS.settings.blacklistedTerms.push('defect');
    await phone.save();
    await phone.storeAlertsToken('');
    consent(true);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(sent, []);
});

test('a phrase longer than the server keeps stays whole here', async () => {
    const long = `${'te koop gevraagd '.repeat(15)}een`;
    const server = wordServer([]);
    const phone = device({}, server.answer);
    phone.CLEANPLAATS.settings.blacklistedTerms.push(long, `${long} en twee`);
    await phone.storeAlertsToken('token');
    await phone.save();
    assert.deepEqual(plain(phone.CLEANPLAATS.settings.blacklistedTerms), [long, `${long} en twee`]);
});

test('a search link that was cut off halfway still says what it can', () => {
    assert.deepEqual(plain(searchPage('/q/koga/#f:123%', {}).readSearchFilters({})), {});
    assert.deepEqual(plain(searchPage('/q/koga/#f:14055', {}).readSearchFilters({})).attributesById, ['14055']);
});

test('the refused login of an old tab leaves a newer one alone', async () => {
    const stored = {};
    const tab = device(stored, () => ({ status: 401, body: {} }));
    await tab.storeAlertsToken('old');
    stored.cleanplaatsAlertsToken = 'new';
    await assert.rejects(tab.alertsApiFetch('/api/me'));
    assert.deepEqual([stored.cleanplaatsAlertsToken, tab.cleanplaatsAlertsRuntime.token], ['new', 'new']);
    await assert.rejects(tab.alertsApiFetch('/api/me'));
    await new Promise(resolve => setTimeout(resolve));
    assert.deepEqual([stored.cleanplaatsAlertsToken, tab.cleanplaatsAlertsRuntime.token], [undefined, '']);
});

function adPage() {
    const content = load(['content/shared.js', 'content/seller-verification.js']);
    const seller = id => ({ id, name: `Seller ${id}`, showVerifications: true });
    const visit = (ad, configAd = ad) => {
        content.window.location = content.location = new URL(`https://www.marktplaats.nl/v/fietsen/m${ad}-fiets`);
        content.document.querySelectorAll = () => [{ textContent: `window.__CONFIG__ = ${JSON.stringify({ listing: { itemId: `m${configAd}`, seller: seller(configAd) } })};` }];
        content.CLEANPLAATS.runtime.sellerVerification = { key: '', status: 'idle', profile: null };
        return content.maybeShowSellerVerificationPanel();
    };
    content.document.querySelector = () => ({});
    content.CLEANPLAATS.settings.sellerVerificationPanelEnabled = true;

    const page = { visit, answers: {}, shown: null };
    content.fetchSellerVerification = id => new Promise(resolve => { page.answers[id] = resolve; });
    content.buildSellerVerificationMarkup = profile => profile.of;
    content.mountSellerVerificationPanel = markup => { page.shown = markup; };
    content.removeSellerVerificationPanel = () => { page.shown = null; };
    return page;
}

test('the checks of one seller never appear with the ad of another', async () => {
    const page = adPage();
    const first = page.visit(1);
    const second = page.visit(2);
    page.answers[1]({ of: 'seller 1', bankAccount: true });
    await first;
    assert.equal(page.shown, null);

    page.answers[2]({ of: 'seller 2', bankAccount: false });
    await second;
    assert.equal(page.shown, 'seller 2');

    // Nor while the answer for the next one is still on its way.
    const third = page.visit(3);
    assert.equal(page.shown, null);
    page.answers[3]({ of: 'seller 3', bankAccount: true });
    await third;
    assert.equal(page.shown, 'seller 3');
});

test('a page that still describes the previous ad says nothing about this seller', async () => {
    const page = adPage();
    page.visit(2, 1);
    assert.equal(page.shown, null);
    assert.deepEqual(page.answers, {});
});

test('a block made in another tab while this one loads is kept', async () => {
    let listener, answerSettings, answerSellers;
    const saved = [];
    const content = load(['content/shared.js', 'content/storage.js'], {
        chrome: {
            runtime: {},
            storage: {
                local: { get: (_, done) => { answerSettings = done; }, set: (items, done) => { saved.push(items); done(); } },
                onChanged: { addListener: added => { listener = added; } }
            }
        }
    });
    content.window.localStorage = { getItem: () => null, setItem() {} };
    Object.assign(content, {
        isSearchResultsPage: () => false, setListingBidsFromStorage() {}, applyDarkModeToDocument() {}, persistDarkModePreference() {}, updateBlacklistModal() {},
        updateTermsModal() {}, updateBlockedListingsModal() {}, loadSellerAds: () => new Promise(done => { answerSellers = done; })
    });

    const loading = content.loadSettings();
    answerSettings({ cleanplaatsSettings: JSON.stringify({ blacklistedTerms: ['kapot'] }) });
    const newValue = JSON.stringify({ blacklistedTerms: ['kapot', 'defect'] });
    listener({ cleanplaatsSettings: { newValue }, cleanplaatsSettingsWriter: { newValue: 'another-tab:1' } }, 'local');
    answerSellers();
    await loading;

    assert.deepEqual(plain(content.CLEANPLAATS.settings.blacklistedTerms), ['kapot', 'defect']);
    assert.equal(saved.length, 0);
});

test('opening a page saves nothing', () => {
    const applySettings = readFileSync(new URL('../content/ui.js', import.meta.url), 'utf8').match(/function applySettings\(\) \{[\s\S]*?\n\}/)[0];
    assert.doesNotMatch(applySettings, /saveSettings/);
});

test('on a photo tile without a link, the search answer says what is for sale and by whom', () => {
    class Element {}
    const content = load(['content/shared.js', 'content/cleanup.js'], { Element });
    content.isSearchResultsPage = () => true;
    const photo = { getAttribute: name => (name === 'src' ? 'https://images.marktplaats.com/x/images/ab/abcdef01-1111?rule=x' : null) };
    const tile = Object.assign(new Element(), {
        classList: { contains: name => name === 'hz-StructuredListing' },
        closest: () => tile,
        querySelector: selector => (selector.includes('img') ? photo
            : selector.includes('hz-StructuredListing-body') ? { textContent: '€ 50 Fiets Amsterdam' } : null)
    });
    assert.equal(content.getListingTitleText(tile), '');

    content.indexApiListings([{
        itemId: 'm1', title: 'Fiets', imageUrls: ['//images.marktplaats.com/x/images/ab/abcdef01-1111?rule=y'],
        sellerInformation: { sellerId: 13, sellerName: 'Demi' }
    }]);
    // Not the place, which is on the tile as well.
    assert.equal(content.getListingTitleText(tile), 'fiets');
    assert.equal(content.getListingSellerId(tile), '13');
    // Stored fingerprints are made from this.
    assert.equal(content.getListingTitleBlockText(tile), '€ 50 fiets amsterdam');
});

test('every reason a card can be hidden for has a word in both languages', () => {
    const code = ['cleanup', 'categories', 'bid-listings', 'feed-sellers', 'blacklist']
        .map(name => readFileSync(new URL(`../content/${name}.js`, import.meta.url), 'utf8')).join('\n');
    const reasons = new Set([...code.matchAll(/(?:hideElement|hideCardsByFacts)\([^'\n]*, '(\w+)'\)|(?:topAd|dagtopper|\]), '(\w+)'\)/g)].map(match => match[1] || match[2]));
    assert.deepEqual([...reasons].sort(), ['bids', 'business', 'category', 'dagtopper', 'listing', 'reserved', 'seller', 'sticker', 'topAd', 'word']);
    for (const site of ['https://www.marktplaats.nl/', 'https://www.2ememain.be/']) {
        const location = new URL(site);
        const content = load(['content/shared.js'], { window: { addEventListener() {}, location }, location });
        const text = content.getPanelLocaleText();
        for (const reason of reasons) assert.ok(text.peekReasons[reason], `${reason} on ${site}`);
        assert.notEqual(text.peekStart(1), text.peekStart(2));
    }
});
