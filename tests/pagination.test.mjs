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
