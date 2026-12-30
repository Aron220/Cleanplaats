import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function load(files, globals) {
    const context = vm.createContext({ URL, URLSearchParams, AbortController, setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id), ...globals });
    for (const file of files) {
        const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
        vm.runInContext(source, context, { filename: file });
    }
    return context;
}

for (const site of ['marktplaats.nl', '2dehands.be', '2ememain.be']) {
    test(site + ' applies the limit before the site requests each page', async () => {
        const background = load(['background/shared.js', 'background/url-rules.js'], { chrome: {} });
        const location = new URL('https://www.' + site);
        const window = { location, addEventListener() {}, postMessage() {}, fetch: async url => Object.assign(new URL(url, location), { ok: false }) };
        load(['content/search-bridge.js'], { window, location });

        for (const path of ['/q/desk/', '/l/boeken/', '/u/shop/123/', '/u/shop/123/q/desk/']) {
            for (const limit of [30, 50, 100]) {
                for (let page = 2; page <= 7; page++) {
                    location.href = location.origin + path + 'p/' + page + '/#view:gallery-view';
                    assert.ok(background.HASH_URL_PATTERNS.some(prefix => location.href.startsWith(prefix)));
                    // The site's own 30 needs no option, and so no change to the address.
                    const changed = background.getModifiedUrlIfNeeded(location.href, String(limit), 'standard');
                    assert.equal(changed === null, limit === 30);
                    location.href = changed || location.href;
                    assert.equal(location.hash, '#view:gallery-view' + (limit === 30 ? '' : '|limit:' + limit));
                    const request = await window.fetch('/lrp/api/search?limit=' + limit + '&offset=' + (page - 1) * 30);
                    assert.equal(Number(request.searchParams.get('offset')), (page - 1) * limit);
                }
            }
        }
    });
}

for (const limit of [30, 50, 100]) {
    test('skip from page 2 to the first visible result at limit ' + limit, async () => {
        const location = {
            pathname: '/u/shop/123/q/desk/p/2',
            search: '?x=1',
            hash: '#Language:all-languages|view:gallery-view|limit:' + limit
        };
        const requests = [];
        let click;
        const elements = {
            '__NEXT_DATA__': { textContent: '{}' },
            'cleanplaats-find-next-page-btn': { addEventListener: (_, handler) => { click = handler; } },
            'cleanplaats-empty-page-status': { classList: { add() {}, remove() {} } }
        };
        const content = load(['content/cleanup.js', 'content/observers.js'], {
            window: { location },
            document: {
                getElementById: id => elements[id],
                createElement: () => ({}),
                querySelector: () => ({ insertAdjacentElement() {} })
            },
            isPageHydrated: () => true,
            getCleanplaatsSiteKey: () => '2ememain',
            getSearchResultCards: () => [{ hasAttribute: () => true }],
            getPanelLocaleText: () => ({ emptyPageSearchingPhrases: ['...'] }),
            DOMPurify: { sanitize: html => html },
            setInterval() {}, clearInterval() {}, setTimeout: fn => fn(),
            indexApiListings() {},
            fetch: async url => {
                const params = new URL(url, 'https://www.2ememain.be').searchParams;
                requests.push(params);
                const itemId = 'm' + params.get('offset');
                return { ok: true, json: async () => ({ listings: [{ itemId }] }) };
            }
        });
        // Page 2 is on screen; the first ad left visible is at the start of page 5.
        const target = Math.ceil(4 * limit / 30) * 30;
        content.getPageListingIds = () => ['m' + limit];
        content.isApiListingBlocked = listing => listing.itemId !== 'm' + target;
        content.updateEmptyPageBanner();
        await click();
        const first = Math.floor(2 * limit / 30) * 30;
        const scanned = requests.slice(1);
        assert.equal(Number(requests[0].get('offset')), limit);
        assert.deepEqual(scanned.map(p => Number(p.get('offset'))), scanned.map((_, i) => first + i * 30));
        assert.ok(scanned.every(p => p.get('limit') === '30' && p.get('part') === '1'));
        for (const params of requests) {
            assert.equal(params.get('sellerIds[]'), '123');
            assert.equal(params.get('query'), 'desk');
            assert.equal(params.get('attributesByKey[]'), 'Language:all-languages');
            assert.equal(params.get('viewOptions'), 'gallery-view');
        }
        assert.equal(location.href, '/u/shop/123/q/desk/p/5/?x=1#Language:all-languages|view:gallery-view|limit:' + limit);
    });
}

test('only bypass a failed Next.js router for ordinary links within the same results', () => {
    const location = new URL('https://www.marktplaats.nl/q/desk/p/3/');
    const window = new EventTarget();
    const document = new EventTarget();
    class HTMLScriptElement {}
    let onError;
    window.addEventListener = (name, handler) => {
        if (name === 'error') onError = handler;
    };
    load(['content/search-bridge.js'], { window, document, location, HTMLScriptElement });

    function click(path, modifiers = {}) {
        const link = Object.assign(new URL(path, location), {
            hasAttribute: () => false, getAttribute: () => null
        });
        let bypassed = false;
        const event = new Event('click', { cancelable: true });
        Object.assign(event, { button: 0, ...modifiers, stopPropagation() { bypassed = true; } });
        document.closest = () => link;
        document.dispatchEvent(event);
        assert.equal(event.defaultPrevented, false);
        return bypassed;
    }

    const next = '/q/desk/p/4/';
    const fail = name => onError({ target: Object.assign(new HTMLScriptElement(), {
        src: 'https://www.hzcdn.io/bff/static/_next/static/build/' + name
    }) });
    assert.equal(click(next), false);
    fail('_ssgManifest.js');
    assert.equal(click(next), false);
    fail('_buildManifest.js');
    assert.equal(click(next), true);
    assert.equal(click('/q/desk/'), true);
    assert.equal(click('/q/chair/p/4/'), false);
    assert.equal(click('https://example.com/q/desk/p/4/'), false);
    assert.equal(click(next, { ctrlKey: true }), false);
    assert.equal(click(next, { button: 1 }), false);
    window.__BUILD_MANIFEST = {};
    assert.equal(click(next), false);
});

// The search API as measured on the live site (December 2026): positions are
// counted per 30, and one answer holds at most 30 private ads ('m') whatever
// limit asks for, with web shop ads ('a') on top.
function searchSite({ ids, path = '/q/desk/', answer = chunk => chunk, pagination = null }) {
    const location = new URL('https://www.marktplaats.nl' + path);
    const requests = [];
    const posted = [];
    const window = {
        location,
        addEventListener() {},
        postMessage(message) {
            if (message.type === 'listings') posted.push(...message.listings);
        },
        fetch: async url => {
            const { searchParams } = new URL(url, location);
            const limit = Number(searchParams.get('limit'));
            const offset = Math.floor(Number(searchParams.get('offset')) / limit) * limit;
            const part = searchParams.get('part') === '1';
            requests.push({ limit, offset, part, url: String(url) });
            let privateAds = 0;
            let listings = ids.slice(offset, offset + limit)
                .filter(id => id[0] === 'a' || ++privateAds <= 30)
                .map(itemId => ({ itemId }));
            if (part) listings = await answer(listings, offset);
            if (!listings) return new Response('', { status: 500 });
            return Response.json({
                listings, topBlock: [], totalResultCount: ids.length, searchRequest: { pagination: part && pagination ? pagination(offset) : { limit, offset } }
            });
        }
    };
    load(['content/search-bridge.js'], { window, location, Response, AbortSignal });
    const search = async (limit, offset = 0, init) => {
        const response = await window.fetch(`/lrp/api/search?limit=${limit}&offset=${offset}&query=desk`, init);
        return (await response.json()).listings.map(listing => listing.itemId);
    };
    return { search, requests, posted };
}

const privateIds = count => Array.from({ length: count }, (_, i) => 'm' + i);
// Every third ad is from a web shop, as in the standard order.
const mixedIds = count => Array.from({ length: count }, (_, i) => (i % 3 ? 'm' : 'a') + i);

for (const [name, make] of [['only private ads', privateIds], ['web shops in between', mixedIds]]) {
    for (const limit of [50, 100]) {
        test(`pages of ${limit} are full and follow on from each other, with ${name}`, async () => {
            const ids = make(330);
            for (const page of [1, 2, 3]) {
                const site = searchSite({ ids, path: `/q/desk/p/${page}/` });
                // The site counts pages by 30 whatever the limit.
                assert.deepEqual(await site.search(limit, (page - 1) * 30), ids.slice((page - 1) * limit, page * limit));
                assert.equal(site.posted.length, limit);
                assert.ok(site.requests.slice(1).every(request => request.part && request.limit === 30));
            }
        });
    }
}

test('a page that is complete costs no extra requests', async () => {
    for (const [ids, limit] of [[privateIds(300), 30], [privateIds(26), 100], [mixedIds(40), 50]]) {
        const site = searchSite({ ids });
        assert.deepEqual(await site.search(limit), ids.slice(0, limit));
        assert.equal(site.requests.length, 1);
    }
});

test('the last page stops at the last ad', async () => {
    const ids = privateIds(140);
    const site = searchSite({ ids, path: '/q/desk/p/2/' });
    assert.deepEqual(await site.search(100, 30), ids.slice(100));
});

test('a chunk that is short, repeats an ad or fails costs only those ads', async () => {
    const ids = privateIds(300);
    const short = searchSite({ ids, answer: (chunk, offset) => offset === 30 ? chunk.slice(0, 29) : chunk });
    assert.deepEqual(await short.search(100), ids.slice(0, 100).filter(id => id !== 'm59'));

    const known = searchSite({ ids, answer: (chunk, offset) => offset === 0 ? chunk.filter(({ itemId }) => itemId !== 'm12') : chunk });
    assert.deepEqual(await known.search(100), ids.slice(0, 100), 'what the site did get goes in its own place');

    const repeats = searchSite({ ids, answer: (chunk, offset) => offset === 30 ? [{ itemId: 'm0' }, ...chunk.slice(1)] : chunk });
    assert.deepEqual(await repeats.search(100), ids.slice(0, 100).filter(id => id !== 'm30'));

    const failed = searchSite({ ids, answer: (chunk, offset) => offset === 30 ? null : chunk });
    assert.equal((await failed.search(100)).length, 70);
});

test('an ad the site got is never lost to another paid ad', async () => {
    const ids = [...privateIds(99), 'a99', 'a100', ...privateIds(300).slice(101)];
    const other = searchSite({ ids, answer: (chunk, offset) => offset === 90 ? chunk.map(ad => (ad.itemId === 'a99' ? { itemId: 'a100' } : ad)) : chunk });
    assert.deepEqual(await other.search(100), ids.slice(0, 100));
    const failed = searchSite({ ids, answer: (chunk, offset) => offset === 90 ? null : chunk });
    assert.deepEqual(await failed.search(100), [...ids.slice(0, 90), 'a99']);
});

test('the page never gets fewer ads than the site sent', async () => {
    const ids = privateIds(300);
    const site = searchSite({ ids, answer: () => null });
    assert.deepEqual(await site.search(100), ids.slice(0, 30));
});

test('without the first chunk the top of the page stays', async () => {
    const ids = privateIds(300);
    const site = searchSite({ ids, answer: (chunk, offset) => offset === 0 ? null : chunk });
    assert.deepEqual(await site.search(100), ids.slice(0, 100));
});

test('an answer the old limit rule turned into another page is not used', async () => {
    const ids = privateIds(300);
    // Every request comes back as if it asked for 100.
    const site = searchSite({ ids, path: '/q/desk/p/2/', answer: (_, offset) => ids.slice(Math.floor(offset / 100) * 100).slice(0, 30).map(itemId => ({ itemId })), pagination: offset => ({ limit: 100, offset: Math.floor(offset / 100) * 100 }) });
    assert.deepEqual(await site.search(100, 30), ids.slice(100, 130));
});

test('the next page of a search asks for its parts along with it, and any other search does not', async () => {
    const ids = privateIds(300);
    const site = searchSite({ ids });
    await site.search(100);
    site.requests.length = 0;
    const next = site.search(100, 100);
    assert.deepEqual(site.requests.map(({ offset, part }) => [offset, part]), [[100, false], [90, true], [120, true], [150, true], [180, true]]);
    assert.deepEqual(await next, ids.slice(100, 200));
    assert.equal(site.requests.length, 5, 'and none of them twice');
    site.requests.length = 0;
    const other = site.search(50, 50);
    assert.equal(site.requests.length, 1);
    assert.deepEqual(await other, ids.slice(50, 100));
});

test('a part that hangs is asked for once more', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ids = privateIds(300);
    let asked = 0;
    const site = searchSite({ ids, answer: (chunk, offset) => (offset === 30 && ++asked === 1 ? new Promise(() => {}) : chunk) });
    const page = site.search(100);
    for (let i = 0; i < 50; i++) await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(2500);
    assert.deepEqual(await page, ids.slice(0, 100));
    assert.equal(asked, 2);
});

test('a search the site has given up on is not answered', async () => {
    const controller = new AbortController();
    const site = searchSite({ ids: privateIds(300), answer: chunk => { controller.abort(); return chunk; } });
    await assert.rejects(site.search(100, 0, { signal: controller.signal }), { name: 'AbortError' });
    assert.deepEqual(site.posted, []);
});

test('the loading sign goes away, also when a search fails or is given up on', async () => {
    const pending = [];
    const location = new URL('https://www.marktplaats.nl/q/desk/');
    const controller = new AbortController();
    const window = {
        location,
        addEventListener() {},
        postMessage: message => { if (message.type === 'loading') pending.push(message.pending); },
        fetch: async url => {
            if (String(url).includes('offline')) throw new TypeError('Failed to fetch');
            return new Response('', { status: 500 });
        }
    };
    load(['content/search-bridge.js'], { window, location, Response, AbortSignal });
    await assert.rejects(window.fetch('/lrp/api/search?query=offline'), TypeError);
    await window.fetch('/lrp/api/search?query=desk');
    const first = window.fetch('/lrp/api/search?query=desk', { signal: controller.signal });
    controller.abort();
    await Promise.allSettled([first, window.fetch('/lrp/api/search?query=chair')]);
    assert.deepEqual(pending, [1, 0, 1, 0, 1, 2, 1, 0]);
});

test('a quick search or a page just opened shows no loading sign', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let sign = null;
    const element = () => ({ setAttribute() {}, append() {}, remove() { sign = null; } });
    const content = load(['content/notifications.js'], {
        setTimeout, clearTimeout,
        navigator: { userActivation: { hasBeenActive: true } },
        CLEANPLAATS: { settings: { resultsPerPage: 100 } },
        getPanelLocaleText: () => ({}),
        document: { getElementById: () => sign, createElement: element, body: { appendChild: node => { sign = node; } } }
    });
    content.updateSearchLoadingSign(true);
    t.mock.timers.tick(250);
    content.updateSearchLoadingSign(false);
    t.mock.timers.tick(5000);
    assert.equal(sign, null);

    content.updateSearchLoadingSign(true);
    t.mock.timers.tick(300);
    assert.ok(sign);
    content.updateSearchLoadingSign(false);
    t.mock.timers.tick(100);
    // The next search starts before the sign is gone: it stays.
    content.updateSearchLoadingSign(true);
    t.mock.timers.tick(5000);
    assert.ok(sign);
    content.updateSearchLoadingSign(false);
    t.mock.timers.tick(300);
    assert.equal(sign, null);

    // At 30 only a slow answer shows it.
    content.CLEANPLAATS.settings.resultsPerPage = 30;
    content.updateSearchLoadingSign(true);
    t.mock.timers.tick(900);
    assert.equal(sign, null);
    t.mock.timers.tick(100);
    assert.ok(sign);
    content.updateSearchLoadingSign(false);
    t.mock.timers.tick(300);

    content.navigator.userActivation.hasBeenActive = false;
    content.updateSearchLoadingSign(true);
    t.mock.timers.tick(5000);
    assert.equal(sign, null);
});

test('a page is only called empty once its own results are in', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const messages = [];
    const hidden = { hasAttribute: () => true };
    const content = load(['content/notifications.js'], {
        setTimeout, clearTimeout,
        notificationTimeout: 0,
        navigator: {},
        CLEANPLAATS: { settings: { resultsPerPage: 30 } },
        getPanelLocaleText: () => ({ emptyPageToast: 'empty' }),
        performCleanup() {},
        getSearchResultCards: () => [hidden],
        showBubbleNotification: message => messages.push(message),
        document: { getElementById: () => null, querySelectorAll: () => [], createElement: () => ({ setAttribute() {}, append() {} }), body: { appendChild() {} } }
    });
    content.updateSearchLoadingSign(true);
    content.checkForEmptyPage();
    t.mock.timers.tick(3000);
    assert.deepEqual(messages, []);
    // The new page is empty as well.
    content.updateSearchLoadingSign(false);
    t.mock.timers.tick(2000);
    assert.deepEqual(messages, ['empty']);
});

test('a sort picked on the site is kept while the saved default catches up', () => {
    const background = load(['background/shared.js', 'background/url-rules.js'], { chrome: {} });
    const sorted = 'https://www.marktplaats.nl/q/desk/#sortBy:PRICE|sortOrder:INCREASING';
    assert.equal(background.getModifiedUrlIfNeeded(sorted, '50', 'standard', true), sorted + '|limit:50');
    assert.equal(background.getModifiedUrlIfNeeded(sorted, '50', 'standard'), 'https://www.marktplaats.nl/q/desk/#limit:50');
});

test('a term with a colon stays, and a tab that went on is left alone', async () => {
    const updated = [];
    let url = 'https://www.marktplaats.nl/l/boeken/#limit:100';
    const background = load(['background/shared.js', 'background/url-rules.js'], {
        console,
        chrome: { runtime: {}, tabs: { sendMessage: async () => { throw new Error('nobody'); }, get: async () => ({ url }), update: async (...args) => updated.push(args) } }
    });
    assert.equal(background.getModifiedUrlIfNeeded('https://www.marktplaats.nl/l/boeken/#q:1:18|view:gallery-view', '100', 'standard'),
        'https://www.marktplaats.nl/l/boeken/#q:1:18|view:gallery-view|limit:100');
    await background.replaceTabUrl(1, 'https://www.marktplaats.nl/q/fiets/', 'x');
    assert.equal(updated.length, 0);
    url = 'https://www.marktplaats.nl/q/fiets/';
    await background.replaceTabUrl(1, url, 'x');
    assert.equal(updated.length, 1);
});

test('requests for 30 are allowed past the limit redirect', async () => {
    const updates = [];
    const background = load(['background/shared.js', 'background/url-rules.js'], {
        chrome: { declarativeNetRequest: { updateDynamicRules: async options => updates.push(options) } }
    });
    await background.updateApiRequestRules('50', 'standard');
    const rules = updates[0].addRules;
    assert.deepEqual(Array.from(rules, rule => rule.id), [1, 2]);
    assert.equal(rules[1].action.type, 'allow');
    assert.equal(rules[1].priority, 2);
    assert.equal(rules[1].condition.urlFilter, background.API_CHUNK_MARKER);
    assert.equal(rules[0].action.redirect.transform.queryTransform.addOrReplaceParams[0].value, '50');

    // '|' anchors the marker at the end of the URL, where both callers put it.
    const site = searchSite({ ids: privateIds(300) });
    await site.search(50);
    assert.ok(site.requests.slice(1).every(request => (request.url + '|').endsWith(background.API_CHUNK_MARKER)));

    await background.updateApiRequestRules('30', 'standard');
    assert.deepEqual(Array.from(updates[1].removeRuleIds), [1, 2]);
    assert.equal(updates[1].addRules.length, 0);
});
