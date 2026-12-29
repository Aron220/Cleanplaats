import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function load(files, globals) {
    const context = vm.createContext({ URL, URLSearchParams, ...globals });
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
        const window = { addEventListener() {}, fetch: async url => new URL(url, location) };
        load(['content/search-bridge.js'], { window, location });

        for (const path of ['/q/desk/', '/l/boeken/', '/u/shop/123/', '/u/shop/123/q/desk/']) {
            for (const limit of [30, 50, 100]) {
                for (let page = 2; page <= 7; page++) {
                    location.href = location.origin + path + 'p/' + page + '/#view:gallery-view';
                    assert.ok(background.HASH_URL_PATTERNS.some(prefix => location.href.startsWith(prefix)));
                    location.href = background.getModifiedUrlIfNeeded(location.href, String(limit), 'standard');
                    assert.equal(location.hash, '#view:gallery-view|limit:' + limit);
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
        content.getPageListingIds = () => ['m' + limit];
        content.isApiListingBlocked = listing => listing.itemId !== 'm' + 4 * limit;
        content.updateEmptyPageBanner();
        await click();
        assert.deepEqual(requests.map(p => Number(p.get('offset'))), [1, 2, 3, 4, 5, 6].map(n => n * limit));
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

function jsonResponse(body) {
    const text = JSON.stringify(body);
    return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => 'application/json' },
        clone: () => jsonResponse(JSON.parse(text)),
        json: async () => JSON.parse(text),
        text: async () => text
    };
}

function sortedSite({ total = 200, path = '/q/desk/' } = {}) {
    const location = new URL('https://www.marktplaats.nl' + path);
    const requests = [];
    const postedListings = [];
    const window = {
        location,
        addEventListener() {},
        postMessage(message) {
            if (message.type === 'listings') postedListings.push(...message.listings);
        },
        fetch: async url => {
            const parsed = new URL(url, location.origin);
            requests.push(parsed);
            const limit = Number(parsed.searchParams.get('limit'));
            const offset = Number(parsed.searchParams.get('offset')) || 0;
            // Sorted responses hold 30 listings whatever the limit asks for.
            const sorted = Boolean(parsed.searchParams.get('sortBy'));
            const count = sorted ? Math.min(30, limit) : limit;
            const listings = Array.from({ length: Math.max(0, Math.min(count, total - offset)) }, (_, index) => ({
                itemId: 'm' + (offset + index),
                title: 'advertentie ' + (offset + index),
                priceInfo: { priceType: 'FIXED', priceCents: offset + index }
            }));
            return jsonResponse({
                listings,
                topBlock: [],
                totalResultCount: total,
                searchRequest: { pagination: { limit, offset } }
            });
        }
    };
    load(['content/search-bridge.js'], { window, location, Response });
    return { window, requests, postedListings };
}

const sortedQuery = 'sortBy=PRICE&sortOrder=INCREASING';

test('a sorted search page of 50 is built from chunks of 30', async () => {
    const { window, requests, postedListings } = sortedSite();
    const response = await window.fetch('/lrp/api/search?limit=50&offset=0&query=desk&' + sortedQuery);
    const data = await response.json();
    assert.deepEqual(data.listings.map(listing => listing.itemId),
        Array.from({ length: 50 }, (_, index) => 'm' + index));
    const chunks = requests
        .filter(request => request.searchParams.get('cleanplaatsChunk') === '1')
        .map(request => [request.searchParams.get('limit'), request.searchParams.get('offset')])
        .sort();
    assert.deepEqual(chunks, [['30', '0'], ['30', '30']]);
    assert.equal(postedListings.length, 50);
});

test('a sorted search page of 100 is built from chunks of 30', async () => {
    const { window, requests } = sortedSite();
    const response = await window.fetch('/lrp/api/search?limit=100&offset=0&query=desk&' + sortedQuery);
    const data = await response.json();
    assert.deepEqual(data.listings.map(listing => listing.itemId),
        Array.from({ length: 100 }, (_, index) => 'm' + index));
    const chunks = requests
        .filter(request => request.searchParams.get('cleanplaatsChunk') === '1')
        .map(request => request.searchParams.get('offset'))
        .sort((left, right) => Number(left) - Number(right));
    assert.deepEqual(chunks, ['0', '30', '60', '90']);
});

test('a sorted page 2 at 50 asks for its own window in chunks of 30', async () => {
    const { window, requests } = sortedSite({ total: 300, path: '/q/desk/p/2/' });
    // The site pages by 30, so it asks for offset 30; alignSearchOffset moves it to 50.
    const response = await window.fetch('/lrp/api/search?limit=50&offset=30&query=desk&' + sortedQuery);
    const data = await response.json();
    assert.deepEqual(data.listings.map(listing => listing.itemId),
        Array.from({ length: 50 }, (_, index) => 'm' + (50 + index)));
    const siteRequest = requests.find(request => request.searchParams.get('cleanplaatsChunk') !== '1');
    assert.equal(siteRequest.searchParams.get('offset'), '50');
    const chunks = requests
        .filter(request => request.searchParams.get('cleanplaatsChunk') === '1')
        .map(request => request.searchParams.get('offset'))
        .sort((left, right) => Number(left) - Number(right));
    assert.deepEqual(chunks, ['30', '60', '90']);
});

test('the end of a sorted result set is not padded', async () => {
    const { window, requests } = sortedSite({ total: 40 });
    const response = await window.fetch('/lrp/api/search?limit=50&offset=0&query=desk&' + sortedQuery);
    const data = await response.json();
    assert.deepEqual(data.listings.map(listing => listing.itemId),
        Array.from({ length: 40 }, (_, index) => 'm' + index));
    assert.equal(requests.filter(request => request.searchParams.get('cleanplaatsChunk') === '1').length, 2);
});

test('an unsorted page and a sorted page of 30 are left alone', async () => {
    const unsorted = sortedSite();
    const unsortedResponse = await unsorted.window.fetch('/lrp/api/search?limit=50&offset=0&query=desk');
    const unsortedData = await unsortedResponse.json();
    assert.equal(unsortedData.listings.length, 50);
    assert.equal(unsorted.requests.filter(request => request.searchParams.get('cleanplaatsChunk')).length, 0);

    const sorted30 = sortedSite();
    const sortedResponse = await sorted30.window.fetch('/lrp/api/search?limit=30&offset=0&query=desk&' + sortedQuery);
    const sortedData = await sortedResponse.json();
    assert.equal(sortedData.listings.length, 30);
    assert.equal(sorted30.requests.length, 1);
});

test('a sort picked on the site is kept while the saved default catches up', () => {
    const background = load(['background/shared.js', 'background/url-rules.js'], { chrome: {} });
    const sorted = 'https://www.marktplaats.nl/q/desk/#sortBy:PRICE|sortOrder:INCREASING';
    assert.equal(background.getModifiedUrlIfNeeded(sorted, '50', 'standard', true), sorted + '|limit:50');
    assert.equal(background.getModifiedUrlIfNeeded(sorted, '50', 'standard'), 'https://www.marktplaats.nl/q/desk/#limit:50');
});

test('the chunk fetch is allowed past the limit redirect', async () => {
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

    await background.updateApiRequestRules('30', 'standard');
    assert.deepEqual(Array.from(updates[1].removeRuleIds), [1, 2]);
    assert.equal(updates[1].addRules.length, 0);
});
