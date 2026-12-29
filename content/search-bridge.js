/**
 * Runs in the page's own JavaScript world (manifest "world": "MAIN"), not in
 * the content script's isolated one.
 *
 * What travels this way is what a card does not tell us itself:
 *
 * - Seller blocks match on seller id, and a listing card does not carry that id
 *   anywhere in its markup.
 * - The bid filter matches on price type. Only MIN_BID and FAST_BID listings can
 *   have a bid on them, so that field decides which cards are worth looking up
 *   on their own ad page. See content/bid-listings.js.
 * - The photo grid ("Foto's", view:gallery-view) renders the same listings as
 *   bare cards: title, price, place, date, without saying which line is the
 *   title. No seller name, no description, no
 *   "Gereserveerd" label, and a sticker only as an unnamed badge. Those filters
 *   read the card's listing here instead. See getListingFacts() in
 *   content/shared.js.
 *
 * __NEXT_DATA__ has all of it, but only for the result set the server rendered:
 * every client-side page, filter, sort or view change, and every search with
 * hash parameters (our own results-per-page and sort settings included, and the
 * photo grid itself) is fetched from /lrp/api/search afterwards and never
 * written back into it. This reads those responses as the page receives them
 * and hands the facts to the content script, so the cards on screen can always
 * be matched without a request of our own.
 *
 * Anything posting fake facts can at most decide which listings Cleanplaats
 * hides on this page, which the page could do anyway.
 */
(() => {
    const SOURCE = 'cleanplaats-search-bridge';
    const SEARCH_PATH = '/lrp/api/search';
    // The homepage feed ("Voor jou" / "In je buurt"). Its items carry no
    // seller, but they do carry their category, which is what the category
    // blocks need there.
    const FEED_PATH = '/hp/api/feed-items';
    // Enough to cover a 100-result page plus its top block several times over.
    const MAX_BUFFERED = 500;

    const originalFetch = window.fetch;
    if (typeof originalFetch !== 'function') return;

    // The content script loads at document_end and the first search response
    // can arrive before that, so it asks for a replay of what it missed.
    let buffered = [];
    // The category facet of the last response: which categories this search
    // reaches, with counts. Only the latest matters, so it replaces.
    let lastCategories = null;

    // Coming back to the homepage feed. The site keeps the feed pages it
    // loaded in sessionStorage (HOMEPAGE_FEED_<type>[_<postcode>]_V2..., for
    // six hours) and on a return visit serves them again one page at a time,
    // each only after its load marker under the cards has been seen. A page
    // from there arrives within the same render, so the marker never sees a
    // change and the feed stalls on grey placeholders, and the browser puts
    // the scroll back while only the first page is there, in the footer.
    //
    // So before the site reads it, every page in that cache is put into the
    // first one. The site then draws the whole feed in one go and the browser
    // finds the page as long as it was. The site goes on to ask for "page 1"
    // next, which it already has, so its requests are moved on by the number
    // of pages folded in (the offset), kept per cache and only while the cache
    // is the same one (its _CREATED stamp). The site stores what comes back
    // under its own page number, and the next fold adds those pages on top.
    const FEED_CACHE_PATTERN = /^HOMEPAGE_FEED_.+_VALUE$/;
    const FEED_OFFSETS_KEY = 'cleanplaats-feed-offsets';

    function readFeedOffsets() {
        try {
            const offsets = JSON.parse(sessionStorage.getItem(FEED_OFFSETS_KEY) || '{}');
            return offsets && typeof offsets === 'object' ? offsets : {};
        } catch (error) {
            return {};
        }
    }

    function foldFeedCaches() {
        if (location.pathname !== '/') return;
        let keys;
        try {
            keys = Object.keys(sessionStorage).filter(key => FEED_CACHE_PATTERN.test(key));
        } catch (error) {
            return;
        }
        if (!keys.length) return;

        const offsets = readFeedOffsets();
        let changed = false;
        for (const key of keys) {
            try {
                const raw = sessionStorage.getItem(key) || '';
                // Cheap look first: a cache of one page needs nothing, and
                // that is most of them.
                const head = /^\{"feedItemsPage":(\d+)/.exec(raw);
                if (!head || head[1] === '0') continue;

                const data = JSON.parse(raw);
                const lastPage = data?.feedItemsPage;
                const pages = data?.feedItems;
                if (!Number.isInteger(lastPage) || lastPage < 1 || !pages || typeof pages !== 'object') continue;

                // In the site's own order, doubles and all: the page has to be
                // exactly as long as it was for the scroll to land right.
                const items = [];
                for (let page = 0; page <= lastPage; page++) {
                    if (Array.isArray(pages[page])) items.push(...pages[page]);
                }
                if (!items.length) continue;

                const base = key.slice(0, -'_VALUE'.length);
                const created = sessionStorage.getItem(`${base}_CREATED`);
                const previous = offsets[base]?.created === created ? offsets[base].offset : 0;
                sessionStorage.setItem(key, JSON.stringify({ ...data, feedItemsPage: 0, feedItems: { 0: items } }));
                offsets[base] = { created, offset: previous + lastPage };
                changed = true;
            } catch (error) {
                // Left as the site wrote it: the site's own way back still works.
            }
        }
        if (changed) {
            try {
                sessionStorage.setItem(FEED_OFFSETS_KEY, JSON.stringify(offsets));
            } catch (error) {
                // Without the offset the site would ask for pages it has: put
                // nothing over that.
            }
        }
    }

    // The request for a feed page, moved on by the offset of its cache.
    function shiftFeedRequest(url) {
        try {
            const parsed = new URL(url, location.origin);
            const page = Number(parsed.searchParams.get('page'));
            if (!(page > 0)) return url;

            const postcode = parsed.searchParams.get('postcode');
            const base = `HOMEPAGE_FEED_${parsed.searchParams.get('feedType')}${postcode ? `_${postcode}` : ''}_V2`;
            const offsets = readFeedOffsets();
            const match = Object.keys(offsets).find(key =>
                (key === base || key.startsWith(`${base}_`))
                && offsets[key].created === sessionStorage.getItem(`${key}_CREATED`)
                && offsets[key].offset > 0);
            if (!match) return url;

            parsed.searchParams.set('page', String(page + offsets[match].offset));
            return typeof url === 'string' && !/^https?:/i.test(url)
                ? parsed.pathname + parsed.search
                : parsed.href;
        } catch (error) {
            return url;
        }
    }

    foldFeedCaches();

    function post(listings) {
        window.postMessage({ source: SOURCE, type: 'listings', listings }, window.location.origin);
    }

    function postCategories(categories) {
        window.postMessage({ source: SOURCE, type: 'categories', categories }, window.location.origin);
    }

    function collectCategories(data) {
        const facet = (data?.facets || []).find(item => item?.key === 'RelevantCategories');
        if (!facet || !Array.isArray(facet.categories)) return null;

        return facet.categories
            .filter(item => item && item.id)
            .map(item => ({
                id: String(item.id),
                label: String(item.label || ''),
                parentId: item.parentId ? String(item.parentId) : '',
                count: Number(item.histogramCount) || 0
            }));
    }

    function collectListings(data) {
        const listings = [...(data?.listings || []), ...(data?.topBlock || [])];

        return listings
            .filter(listing => listing?.itemId)
            .map(listing => {
                const sellerId = listing.sellerInformation?.sellerId;
                const priceType = listing.priceInfo?.priceType;

                return {
                    itemId: String(listing.itemId),
                    // An empty string rather than null, so the content script has one
                    // absent value to test instead of two.
                    sellerId: sellerId === null || sellerId === undefined ? '' : String(sellerId),
                    priceType: typeof priceType === 'string' ? priceType : '',
                    title: String(listing.title || '').trim(),
                    sellerName: String(listing.sellerInformation?.sellerName || '').trim(),
                    reserved: listing.reserved === true,
                    // "Moet nu weg" is a product of its own, but the grid shows it
                    // as just another badge, so to the user it is a sticker.
                    sticker: Boolean(listing.opvalStickerText) || listing.urgencyFeatureActive === true,
                    // Category-specific listings (cars, real estate) leave
                    // description empty and put their text in the other field.
                    description: [listing.description, listing.categorySpecificDescription]
                        .filter(text => typeof text === 'string' && text)
                        .join(' '),
                    // categoryId is the subcategory; the main one comes alongside.
                    categoryId: listing.categoryId ? String(listing.categoryId) : '',
                    l1CategoryId: listing.l1CategoryId ? String(listing.l1CategoryId) : '',
                    // "Thin content" cards have no link to read an item id
                    // from; their photo is the one thing that says which ad
                    // they are. Same pattern as getApiListingImageId().
                    imageId: (String((listing.imageUrls && listing.imageUrls[0]) || '')
                        .match(/\/images\/(?:[0-9a-f]{2}\/)?([0-9a-f-]{8,})/i) || [])[1] || ''
                };
            });
    }

    // A feed item names its subcategory and that one's parent. Only the
    // category is passed on: the rest of what a search listing has is not in
    // the feed, and empty values would tell the filters nothing.
    function collectFeedListings(data) {
        const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);

        return items
            .filter(item => item?.itemId && item.category?.id)
            .map(item => {
                const id = String(item.category.id);
                const parentId = item.category.parentId ? String(item.category.parentId) : '';
                return {
                    itemId: String(item.itemId),
                    title: String(item.title || '').trim(),
                    categoryId: id,
                    // A listing filed straight under a main category has no parent.
                    l1CategoryId: parentId || id,
                    imageId: (String(item.picture?.url || '')
                        .match(/\/images\/(?:[0-9a-f]{2}\/)?([0-9a-f-]{8,})/i) || [])[1] || ''
                };
            });
    }

    function getRequestUrl(input) {
        try {
            if (typeof input === 'string') return input;
            if (input && typeof input.url === 'string') return input.url;
            return String(input || '');
        } catch (error) {
            return '';
        }
    }

    // The site pages by 30 whatever #limit: says: /p/N/ asks for offset
    // (N-1)*30, even with our 50 or 100 results per page in the limit. The
    // search API rounds the offset down to a multiple of the limit, so at 100
    // per page /p/2/ (offset 30) came back as page 1 again. Only the site's own
    // requests pass through here; the content script's scans use their own
    // fetch and already page by the limit.
    const SITE_PAGE_SIZE = 30;

    function alignSearchOffset(url) {
        try {
            const pageMatch = location.pathname.match(/\/p\/(\d+)\/?$/);
            if (!pageMatch) return url;
            const page = Number(pageMatch[1]);
            const parsed = new URL(url, location.origin);
            const limit = Number(parsed.searchParams.get('limit'));
            const offset = Number(parsed.searchParams.get('offset'));
            if (!(limit > SITE_PAGE_SIZE) || offset !== (page - 1) * SITE_PAGE_SIZE) return url;
            parsed.searchParams.set('offset', String((page - 1) * limit));
            return /^https?:/i.test(url) ? parsed.href : parsed.pathname + parsed.search;
        } catch (error) {
            return url;
        }
    }

    // With a sort order the search API holds at most 30 listings whatever
    // limit asks for, though it still starts at the offset. A page of 50 or
    // 100 would show 30 cards. The page is rebuilt from aligned chunks of 30
    // (offsets 0, 30, 60, ...): those are consecutive and in sort order, and
    // unlike the short answer to a bigger limit they do not leave gaps.
    const CHUNK_PARAM = 'cleanplaatsChunk';

    function fillSortedListings(requestUrl, data) {
        let parsed;
        try {
            parsed = new URL(requestUrl, location.origin);
        } catch (error) {
            return null;
        }
        if (!parsed.searchParams.get('sortBy') || !parsed.searchParams.get('sortOrder')) return null;

        // The site's own request came in with the limit it asked for; the
        // network rule may have raised it since. The server echoes the request
        // it answered in searchRequest, and that limit is the page size here.
        const listings = Array.isArray(data?.listings) ? data.listings : [];
        const pagination = data?.searchRequest?.pagination || {};
        const limit = Number(pagination.limit) || Number(parsed.searchParams.get('limit')) || 0;
        const offset = Number(pagination.offset) || Number(parsed.searchParams.get('offset')) || 0;
        if (!(limit > SITE_PAGE_SIZE) || listings.length >= limit) return null;

        const wantedEnd = offset + limit;
        const total = Number(data?.totalResultCount);
        const end = Number.isFinite(total) && total > 0 ? Math.min(wantedEnd, total) : wantedEnd;
        if (offset >= end) return null;

        const chunkStarts = [];
        for (let position = offset; position < end;) {
            const chunkStart = Math.floor(position / SITE_PAGE_SIZE) * SITE_PAGE_SIZE;
            if (!chunkStarts.includes(chunkStart)) chunkStarts.push(chunkStart);
            position = chunkStart + SITE_PAGE_SIZE;
        }

        const chunkRequests = chunkStarts.map(start => {
            const chunkUrl = new URL(requestUrl, location.origin);
            chunkUrl.searchParams.set('limit', String(SITE_PAGE_SIZE));
            chunkUrl.searchParams.set('offset', String(start));
            chunkUrl.searchParams.set(CHUNK_PARAM, '1');
            return originalFetch(chunkUrl.href, { credentials: 'same-origin' })
                .then(response => response.ok ? response.json() : null)
                .then(chunk => ({ start, listings: Array.isArray(chunk?.listings) ? chunk.listings : [] }))
                .catch(() => ({ start, listings: [] }));
        });

        // The chunk offsets are multiples of 30, so a chunk lists consecutive
        // positions from its start. Keep only the positions this page needs.
        return Promise.all(chunkRequests).then(chunks => {
            const byPosition = new Map();
            chunks.forEach(chunk => {
                chunk.listings.forEach((listing, index) => byPosition.set(chunk.start + index, listing));
            });
            const merged = [];
            const seen = new Set();
            for (let position = offset; position < end && merged.length < limit; position++) {
                const listing = byPosition.get(position);
                if (!listing) break;
                if (listing.itemId && seen.has(listing.itemId)) continue;
                if (listing.itemId) seen.add(listing.itemId);
                merged.push(listing);
            }
            if (!merged.length) return null;
            return { ...data, listings: merged };
        });
    }

    function postSearchData(data) {
        const categories = collectCategories(data);
        if (categories) {
            lastCategories = categories;
            postCategories(categories);
        }

        const listings = collectListings(data);
        if (!listings.length) return;

        buffered = buffered.concat(listings).slice(-MAX_BUFFERED);
        post(listings);
    }

    function isSortedSearchUrl(url) {
        try {
            const parsed = new URL(url, location.origin);
            return Boolean(parsed.searchParams.get('sortBy') && parsed.searchParams.get('sortOrder'));
        } catch (error) {
            return false;
        }
    }

    window.fetch = function (...args) {
        if (typeof args[0] === 'string' && args[0].includes(FEED_PATH)) {
            args[0] = shiftFeedRequest(args[0]);
        }
        if (typeof args[0] === 'string' && args[0].includes(SEARCH_PATH)) {
            args[0] = alignSearchOffset(args[0]);
        }
        const responsePromise = originalFetch.apply(window, args);

        const url = getRequestUrl(args[0]);
        const isFeed = url.includes(FEED_PATH);
        const isSearch = !isFeed && url.includes(SEARCH_PATH);
        if (!isFeed && !isSearch) {
            return responsePromise;
        }

        // A sorted search may need the missing tail fetched before the page
        // sees the response. Every failure falls back to the response as it
        // came in. Other requests keep getting the response right away.
        if (isSearch && isSortedSearchUrl(url)) {
            return responsePromise.then(response => {
                if (!response.ok) return response;
                return response.clone().json().then(data => {
                    const filled = fillSortedListings(url, data);
                    if (!filled) {
                        postSearchData(data);
                        return response;
                    }
                    return filled.then(merged => {
                        if (!merged) {
                            postSearchData(data);
                            return response;
                        }
                        postSearchData(merged);
                        return new Response(JSON.stringify(merged), {
                            status: response.status,
                            statusText: response.statusText,
                            headers: { 'Content-Type': response.headers.get('content-type') || 'application/json' }
                        });
                    });
                }).catch(() => response);
            });
        }

        // Read a clone so the page gets its response body untouched, and swallow
        // every failure here: the page handles its own errors on the original.
        responsePromise.then(response => {
            if (!response.ok) return;

            response.clone().json().then(data => {
                if (isFeed) {
                    const feedListings = collectFeedListings(data);
                    if (!feedListings.length) return;
                    buffered = buffered.concat(feedListings).slice(-MAX_BUFFERED);
                    post(feedListings);
                    return;
                }

                postSearchData(data);
            }).catch(() => {});
        }, () => {});

        return responsePromise;
    };

    window.addEventListener('message', event => {
        if (event.source !== window || event.data?.source !== SOURCE || event.data.type !== 'replay') return;
        if (buffered.length) post(buffered);
        if (lastCategories) postCategories(lastCategories);
    });
})();

// When the build manifest fails to load, Next.js waits 3.8 seconds and then
// loads the link as a new document. Let the browser follow the same link
// immediately. A slow or still pending script must never trigger this.
(() => {
    function onScriptError(event) {
        const script = event.target;
        if (!(script instanceof HTMLScriptElement) || !script.src) return;
        const url = new URL(script.src, location.href);
        if (url.origin !== 'https://www.hzcdn.io' ||
            !/^\/bff\/static\/_next\/static\/[^/]+\/_buildManifest\.js$/.test(url.pathname)) return;

        window.removeEventListener('error', onScriptError, true);
        document.addEventListener('click', followPageLink, true);
    }

    function followPageLink(event) {
        if (window.__BUILD_MANIFEST) {
            document.removeEventListener('click', followPageLink, true);
            return;
        }
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
            event.shiftKey || event.altKey || !/^\/(?:q|l|u)\//.test(location.pathname)) return;

        const link = event.target.closest?.('.hz-PaginationSection a[href]');
        if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
            link.getAttribute('aria-disabled') === 'true' || link.pathname === location.pathname) return;

        const base = path => path.replace(/\/p\/\d+\/?$/, '/');
        if (base(link.pathname) !== base(location.pathname)) return;

        // Keep the anchor's default action, bypass only the site's click handler.
        event.stopPropagation();
    }

    window.addEventListener('error', onScriptError, true);
})();

/**
 * Search and category pages are Next.js: the server sends the results as
 * finished HTML, and React takes that markup over afterwards (hydration). The
 * content script holds back everything it adds inside the page until then (see
 * isPageHydrated()). Next.js records this performance measure when it is done.
 */
(() => {
    const SOURCE = 'cleanplaats-search-bridge';
    const HYDRATION_MEASURE = 'Next.js-hydration';
    let hydrated = false;

    function post() {
        window.postMessage({ source: SOURCE, type: 'hydrated' }, window.location.origin);
    }

    try {
        const observer = new PerformanceObserver(list => {
            if (hydrated || !list.getEntriesByName(HYDRATION_MEASURE).length) return;
            hydrated = true;
            observer.disconnect();
            post();
        });
        observer.observe({ type: 'measure', buffered: true });
    } catch (error) {
        // The content script falls back on a timeout.
    }

    // Same replay as above: the content script can load after hydration.
    window.addEventListener('message', event => {
        if (event.source !== window || event.data?.source !== SOURCE || event.data.type !== 'replay') return;
        if (hydrated) post();
    });
})();
