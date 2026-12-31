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

    // "Datum (nieuw-oud)" asks for SORT_INDEX, which is not one list by date: paid
    // ads and some others come first, and after those it starts again at the
    // newest. So the first pages can be Dagtoppers only, and new ads stand on
    // later pages too, below older ones. START_DATE is the order in which the ads
    // were placed (both measured December 2026).
    //
    // It leaves out the Topadvertenties altogether, so whoever chose to see those
    // keeps the site's own order, without the line of content/visits.js.
    //
    // The site does not know that order. The answer says SORT_INDEX again, or
    // its sort menu would jump to "Standaard".
    const SITE_DATE_ORDER = 'SORT_INDEX';
    const REAL_DATE_ORDER = 'START_DATE';

    // Pages in two orders repeat some ads and leave others out, so a search keeps
    // the order it began with until the page is loaded again, whatever is switched
    // in the meantime. Once refused, every search here keeps to the site's order.
    const dateOrders = new Map();
    let isRealDateRefused = false;
    let isLastByRealDate = null;

    // For the scan in content/cleanup.js, which has to ask for the same order.
    function postDateOrder(isByRealDate) {
        isLastByRealDate = isByRealDate;
        window.postMessage({ source: SOURCE, type: 'dateOrder', isByRealDate }, window.location.origin);
    }

    // Set by content/storage.js, where this key is repeated. Before that, or
    // where the page may store nothing, the choice is unknown and the site's
    // order is the safe one.
    function hidesTopAds() {
        try {
            return window.localStorage.getItem('cleanplaats:showsTopAds') === 'false';
        } catch (error) {
            return false;
        }
    }

    function isSearchByRealDate(params) {
        if (isRealDateRefused) return false;
        const search = new URLSearchParams(params);
        ['limit', 'offset', 'viewOptions'].forEach(name => search.delete(name));
        search.sort();
        const key = search.toString();
        if (!dateOrders.has(key)) dateOrders.set(key, hidesTopAds());
        return dateOrders.get(key);
    }

    function askByRealDate(url) {
        try {
            const parsed = new URL(url, location.origin);
            if (parsed.searchParams.get('sortBy') !== SITE_DATE_ORDER || parsed.searchParams.get('sortOrder') !== 'DECREASING') return url;
            const isByRealDate = isSearchByRealDate(parsed.searchParams);
            postDateOrder(isByRealDate);
            if (!isByRealDate) return url;
            parsed.searchParams.set('sortBy', REAL_DATE_ORDER);
            return /^https?:/i.test(url) ? parsed.href : parsed.pathname + parsed.search;
        } catch (error) {
            return url;
        }
    }

    // The same answer in the site's own words, or null when it was not by date.
    function nameSiteDateOrder(data) {
        const request = data?.searchRequest;
        if (request?.sortOptions?.sortBy !== REAL_DATE_ORDER) return null;
        const rename = part => part?.sortOptions?.sortBy === REAL_DATE_ORDER
            ? { ...part, sortOptions: { ...part.sortOptions, sortBy: SITE_DATE_ORDER } }
            : part;
        return { ...data, searchRequest: { ...rename(request), ...(request.originalRequest && { originalRequest: rename(request.originalRequest) }) } };
    }

    // One search response holds at most 30 ads from private sellers, whatever
    // limit asks for; only web shop ads (Admarkt, ids starting with 'a') come on
    // top. Newest first has none of those, so a page of 50 or 100 showed exactly
    // 30, and in the standard order a page of 100 stops at 40 to 80. The ads
    // left out are on no other page either: the next one starts at offset 100.
    // Requests for 30 have no such gaps, so a short page is rebuilt from those.
    //
    // The marker keeps the background's limit rule off these requests, see
    // API_CHUNK_MARKER in background/shared.js. It has to come last in the URL.
    const CHUNK_MARKER = ['part', '1'];
    // How long the page waits for these after its own answer came in, and when
    // one that hangs is asked for once more: an ad left out is on no other page.
    const CHUNK_WAIT_MS = 8000;
    const CHUNK_AGAIN_MS = 2500;
    // The search answered last, without its offset, with the limit the server
    // used, how many ads there are and whether the page had to be filled.
    let lastSearch = { key: '', limit: 0, total: 0, wasShort: false };

    function getSearchKey(requestUrl) {
        const url = new URL(requestUrl, location.origin);
        url.searchParams.delete('offset');
        return url.href;
    }

    /** Where the requests for 30 start that together hold these ads. */
    function getChunkStarts(offset, end) {
        // The API rounds an offset down to a multiple of the limit.
        const starts = [];
        for (let start = Math.floor(offset / SITE_PAGE_SIZE) * SITE_PAGE_SIZE; start < end; start += SITE_PAGE_SIZE) {
            starts.push(start);
        }
        return starts;
    }

    /**
     * On to another page of the same search: how many ads there are is known, so
     * the missing ones can be asked for along with the page instead of after it.
     */
    function fetchChunksAhead(requestUrl, signal) {
        const ahead = new Map();
        const { key, limit, total, wasShort } = lastSearch;
        if (!wasShort || getSearchKey(requestUrl) !== key) return ahead;

        // The server's own rounding. A wrong guess costs a request and no more:
        // each part says for itself where it starts.
        const asked = Number(new URL(requestUrl, location.origin).searchParams.get('offset')) || 0;
        const offset = Math.floor(asked / limit) * limit;
        getChunkStarts(offset, Math.min(offset + limit, total))
            .forEach(start => ahead.set(start, fetchChunk(requestUrl, start, signal)));
        return ahead;
    }

    /** Its listings, or null when they are not the ones asked for. */
    function askChunk(requestUrl, start, signal) {
        const chunkUrl = new URL(requestUrl, location.origin);
        chunkUrl.searchParams.set('limit', String(SITE_PAGE_SIZE));
        chunkUrl.searchParams.set('offset', String(start));
        chunkUrl.searchParams.delete(CHUNK_MARKER[0]);
        chunkUrl.searchParams.append(...CHUNK_MARKER);
        return originalFetch(chunkUrl.href, { credentials: 'same-origin', signal })
            .then(response => response.ok ? response.json() : null)
            .then(chunk => {
                // Right after an update the old limit rule can still be there, and
                // then this answer holds another part of the results.
                const { limit, offset } = chunk?.searchRequest?.pagination || {};
                const isAsked = Number(limit) === SITE_PAGE_SIZE && Number(offset) === start;
                return { start, listings: isAsked && Array.isArray(chunk.listings) ? chunk.listings : null };
            })
            .catch(() => ({ start, listings: null }));
    }

    /** The same, asked a second time next to the first when that one hangs. */
    function fetchChunk(requestUrl, start, signal) {
        return new Promise(resolve => {
            let open = 1;
            const settle = chunk => {
                open -= 1;
                if (!chunk.listings && open > 0) return;
                clearTimeout(timer);
                resolve(chunk);
            };
            const timer = setTimeout(() => {
                if (signal.aborted) return;
                open += 1;
                askChunk(requestUrl, start, signal).then(settle);
            }, CHUNK_AGAIN_MS);
            askChunk(requestUrl, start, signal).then(settle);
        });
    }

    /**
     * The parts put together, by position. They can differ a little from what the
     * site got: an ad short, one paid ad twice, or a part that never came. What
     * the site did get then fills the gaps, behind the ad it came after. On a full
     * page it takes the place of a paid ad the site did not get.
     */
    function mergeChunks(listings, chunks, offset, end) {
        const merged = [];
        const seen = new Set();
        chunks.forEach(chunk => chunk.listings?.forEach((listing, index) => {
            const position = chunk.start + index;
            if (position < offset || position >= end || !listing?.itemId || seen.has(listing.itemId)) return;
            seen.add(listing.itemId);
            merged.push(listing);
        }));

        const given = new Set(listings.map(listing => listing?.itemId));
        const lastMatch = listings.findLastIndex(listing => seen.has(listing?.itemId));
        const endIsMissing = lastMatch >= 0 && chunks.length > 0 && !chunks.at(-1).listings;
        let at = 0;
        listings.forEach((listing, index) => {
            if (seen.has(listing?.itemId)) {
                at = merged.findIndex(({ itemId }) => itemId === listing.itemId) + 1;
                return;
            }
            if (!listing?.itemId) return;
            // After everything that did come: its place is in the part that did not.
            if (endIsMissing && index > lastMatch) at = merged.length;
            if (merged.length >= end - offset) {
                const extra = merged.findLastIndex(({ itemId }) => String(itemId)[0] === 'a' && !given.has(itemId));
                if (extra < 0) return;
                merged.splice(extra, 1);
                // Paid places differ between two answers, so likely the same one.
                at = extra < at ? at - 1 : extra;
            }
            seen.add(listing.itemId);
            merged.splice(at, 0, listing);
            at += 1;
        });
        return merged;
    }

    // The same answer with the missing ads added, or null when there are none.
    async function fillShortPage(requestUrl, data, signal, ahead) {
        // The limit rule may have raised the limit after the site asked, so the
        // server's echo of the request it answered decides, not the URL.
        const listings = Array.isArray(data?.listings) ? data.listings : [];
        const pagination = data?.searchRequest?.pagination || {};
        const limit = Number(pagination.limit) || 0;
        const offset = Number(pagination.offset) || 0;
        const end = Math.min(offset + limit, Number(data?.totalResultCount) || 0);
        if (!(limit > SITE_PAGE_SIZE) || !listings.length || listings.length >= end - offset) return null;

        // One that takes too long counts as missing.
        let timer = 0;
        const late = new Promise(resolve => { timer = setTimeout(resolve, CHUNK_WAIT_MS); });
        const chunks = await Promise.all(getChunkStarts(offset, end).map(start => Promise.race([
            ahead.get(start) || fetchChunk(requestUrl, start, signal),
            late.then(() => ({ start, listings: null }))
        ])));
        clearTimeout(timer);

        // Never fewer than the site would have shown without us.
        const merged = mergeChunks(listings, chunks, offset, end);
        return merged.length > listings.length ? { ...data, listings: merged } : null;
    }

    // Filling a page takes a moment, in which a newer search can be answered.
    let searchesStarted = 0;
    let categoriesFrom = 0;
    // The search each ad was last in: one that took long knows less of it.
    const listingsFrom = new Map();

    function postSearchData(data, order) {
        const categories = collectCategories(data);
        if (categories && order > categoriesFrom) {
            categoriesFrom = order;
            lastCategories = categories;
            postCategories(categories);
        }

        const listings = collectListings(data).filter(({ itemId }) => !(listingsFrom.get(itemId) > order));
        listings.forEach(({ itemId }) => listingsFrom.set(itemId, order));
        if (!listings.length) return;

        buffered = buffered.concat(listings).slice(-MAX_BUFFERED);
        post(listings);
    }

    // The pages of results that came in by date, for the line in
    // content/visits.js: which ads, in what order, of which search. Some are kept
    // for a content script that comes late.
    const MAX_DATE_PAGES = 5;
    let datePages = [];

    function postDatePage(data, requestUrl) {
        const params = new URL(requestUrl, location.origin).searchParams;
        ['limit', 'offset', 'sortBy', 'sortOrder', 'viewOptions', CHUNK_MARKER[0]].forEach(name => params.delete(name));
        params.sort();
        const page = {
            search: params.toString(),
            offset: Number(data.searchRequest?.pagination?.offset) || 0,
            total: Number(data.totalResultCount) || 0,
            ids: (data.listings || []).map(listing => String(listing?.itemId || '').toLowerCase()).filter(Boolean),
            at: Date.now()
        };
        if (!page.ids.length) return;
        datePages = datePages.concat(page).slice(-MAX_DATE_PAGES);
        window.postMessage({ source: SOURCE, type: 'datePages', pages: [page] }, window.location.origin);
    }

    // How many searches the page is waiting for, for the loading sign in
    // content/notifications.js.
    let pendingSearches = 0;

    function countPendingSearches(change) {
        pendingSearches += change;
        window.postMessage({ source: SOURCE, type: 'loading', pending: pendingSearches }, window.location.origin);
    }

    window.fetch = function (...args) {
        if (typeof args[0] === 'string' && args[0].includes(FEED_PATH)) {
            args[0] = shiftFeedRequest(args[0]);
        }
        if (typeof args[0] === 'string' && args[0].includes(SEARCH_PATH)) {
            args[0] = alignSearchOffset(args[0]);
        }
        const siteUrl = getRequestUrl(args[0]);
        const dateUrl = typeof args[0] === 'string' && siteUrl.includes(SEARCH_PATH) ? askByRealDate(siteUrl) : siteUrl;
        let isByRealDate = dateUrl !== siteUrl;
        if (isByRealDate) args[0] = dateUrl;
        let responsePromise = originalFetch.apply(window, args);
        // The address that got the answer: the missing ads have to come from there.
        let url = getRequestUrl(args[0]);
        if (isByRealDate) {
            // Should that order ever be refused, the site gets its own.
            // Any other error says nothing about the order, and asking twice
            // would mix the two.
            responsePromise = responsePromise.then(async response => {
                if (response.status !== 400) return response;
                const own = await originalFetch.call(window, siteUrl, ...args.slice(1));
                if (own.ok) {
                    isByRealDate = false;
                    isRealDateRefused = true;
                    url = siteUrl;
                    postDateOrder(false);
                }
                return own;
            });
        }

        const isFeed = url.includes(FEED_PATH);
        const isSearch = !isFeed && url.includes(SEARCH_PATH);
        if (!isFeed && !isSearch) {
            return responsePromise;
        }

        // The page waits for the ads its answer left out. Whatever goes wrong,
        // it gets the answer as it came in.
        if (isSearch) {
            const signal = args[1]?.signal || args[0]?.signal;
            countPendingSearches(1);
            const order = ++searchesStarted;
            // Stops what nobody waits for any more: the page has its answer, or left.
            const chunkRequests = new AbortController();
            signal?.addEventListener('abort', () => chunkRequests.abort(), { once: true });
            const askedUrl = url;
            const ahead = fetchChunksAhead(url, chunkRequests.signal);
            return responsePromise.then(async response => {
                let result = response;
                try {
                    if (response.ok && response.status !== 204) {
                        const data = await response.clone().json();
                        const filled = signal?.aborted ? null : await fillShortPage(url, data, chunkRequests.signal, url === askedUrl ? ahead : new Map());
                        lastSearch = {
                            key: getSearchKey(url),
                            limit: Number(data?.searchRequest?.pagination?.limit) || 0,
                            total: Number(data?.totalResultCount) || 0,
                            wasShort: Boolean(filled)
                        };
                        const byDate = isByRealDate ? nameSiteDateOrder(filled || data) : null;
                        // Of a search the site has left, nobody needs the ads.
                        if (!signal?.aborted) {
                            postSearchData(filled || data, order);
                            if (byDate) postDatePage(byDate, url);
                        }
                        if (byDate || filled) {
                            result = new Response(JSON.stringify(byDate || filled), {
                                status: response.status,
                                statusText: response.statusText,
                                headers: { 'Content-Type': 'application/json' }
                            });
                        }
                    }
                } catch (error) {
                    result = response;
                }
                // The site moved on to another search in the meantime.
                if (signal?.aborted) throw signal.reason;
                return result;
            }).finally(() => {
                chunkRequests.abort();
                countPendingSearches(-1);
            });
        }

        // Read a clone so the page gets its response body untouched, and swallow
        // every failure here: the page handles its own errors on the original.
        responsePromise.then(response => {
            if (!response.ok) return;

            response.clone().json().then(data => {
                const feedListings = collectFeedListings(data);
                if (!feedListings.length) return;
                buffered = buffered.concat(feedListings).slice(-MAX_BUFFERED);
                post(feedListings);
            }).catch(() => {});
        }, () => {});

        return responsePromise;
    };

    window.addEventListener('message', event => {
        if (event.source !== window || event.data?.source !== SOURCE || event.data.type !== 'replay') return;
        if (buffered.length) post(buffered);
        if (lastCategories) postCategories(lastCategories);
        if (isLastByRealDate !== null) postDateOrder(isLastByRealDate);
        if (datePages.length) window.postMessage({ source: SOURCE, type: 'datePages', pages: datePages }, window.location.origin);
        if (pendingSearches) countPendingSearches(0);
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
