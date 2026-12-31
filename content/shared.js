/**
 * Cleanplaats shared content-script state and locale helpers.
 */

var browserAPI = typeof browser !== 'undefined' ? browser : chrome;
var CLEANPLAATS_DARK_MODE_CLASS = 'cleanplaats-dark-mode';
var CLEANPLAATS_TWH_SITE_CLASS = 'cleanplaats-site-twh';
var CLEANPLAATS_THEME_STORAGE_KEY = 'cleanplaats:darkMode';
var CLEANPLAATS_SORT_STORAGE_KEY = 'cleanplaats:sortMode';
var CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY = 'cleanplaatsViewedListings';
var CLEANPLAATS_MAX_VIEWED_LISTINGS = 1500;
var CLEANPLAATS_LISTING_BIDS_STORAGE_KEY = 'cleanplaatsListingBids';
var CLEANPLAATS_FLOATING_OFFSET_VAR = '--cleanplaats-floating-offset';
// Marktplaats renamed this asset from tenant--nlnl to brand-logo--nlnl; match both.
var MARKTPLAATS_DESKTOP_LOGO_MATCH = /\/(?:tenant|brand-logo)--nlnl(?:\.[a-z0-9]+)?\.svg$/i;
var CLEANPLAATS_DARK_LOGO_PATH = 'icons/marktplaats-logo-darkmode.svg';
// 2dehands/2ememain use the same asset naming, but per locale: --nlbe / --frbe.
// Unlike Marktplaats they already publish an inverse (white wordmark) variant on
// their own CDN, so those sites need no bundled logo of ours; see
// resolveNativeSvgAssetUrl() in content/theme.js.
var TWH_DESKTOP_LOGO_MATCH = /\/(?:tenant|brand-logo)--(?:nlbe|frbe)(?:\.[a-z0-9]+)?\.svg$/i;
// Search results in list view render as .hz-Listing, but the homepage feed ("Voor
// jou" / "In je buurt") and the photo-grid search view render as
// .hz-StructuredListing cards and never contain a single .hz-Listing. Anything that waits for "the listings are there" has to accept both,
// otherwise it waits forever on the homepage.
//
// The car categories have cards of their own (seen December 2026). "Uitgebreid",
// the view they open in, renders an <article> with none of those classes. "Lijst"
// still renders .hz-Listing, but with its own names for everything inside it.
var CLEANPLAATS_CAR_PHOTO_CARD_SELECTOR = 'article[class*="ListingPhotoViewContentCars_card"]';
var CLEANPLAATS_LISTING_SELECTOR = `.hz-Listing, .hz-StructuredListing, ${CLEANPLAATS_CAR_PHOTO_CARD_SELECTOR}`;
// The cards that name their seller, and so get the hide buttons under it.
var CLEANPLAATS_SELLER_CARD_SELECTOR = `.hz-Listing, ${CLEANPLAATS_CAR_PHOTO_CARD_SELECTOR}`;

var CLEANPLAATS_SELLER_NAME_SELECTOR = '.hz-Listing-seller-name, .hz-Listing-seller-name-new, .hz-Listing-seller-link, .hz-Listing-sellerName, .hz-Listing-sellerName-new';

// The search results, in either of the two views the site offers. "Lijst" renders
// .hz-Listing rows; "Foto's" (view:gallery-view in the hash) renders the same
// results as .hz-StructuredListing tiles, the markup the homepage feed uses.
// Off the search pages a .hz-StructuredListing is a feed card, which has its own
// handling in content/feed-sellers.js.
function getSearchResultCards() {
    return document.querySelectorAll(isSearchResultsPage() ? CLEANPLAATS_LISTING_SELECTOR : '.hz-Listing');
}

function getGalleryCards() {
    return isSearchResultsPage() ? document.querySelectorAll('.hz-StructuredListing') : [];
}

// The cards that do not show everything the filters need, see getListingFacts().
function getCardsMatchedByFacts() {
    return isSearchResultsPage()
        ? document.querySelectorAll(`.hz-StructuredListing, .hz-Listing--list-item-cars, ${CLEANPLAATS_CAR_PHOTO_CARD_SELECTOR}`)
        : [];
}

// A row names its seller; a photo-grid tile does not, and gets the name from the
// search payload instead.
// The text of the site's element without the buttons we put in it. On some car
// ads those are inside the element with the name.
function getOwnText(element) {
    if (!element.querySelector('[class*="cleanplaats-"]')) return element.textContent.trim();
    const clone = element.cloneNode(true);
    clone.querySelectorAll('[class*="cleanplaats-"]').forEach(node => node.remove());
    return clone.textContent.trim();
}

function getListingSellerName(listing) {
    const sellerNameEl = listing.querySelector(CLEANPLAATS_SELLER_NAME_SELECTOR);
    if (sellerNameEl) return getOwnText(sellerNameEl);

    return listing.classList.contains('hz-StructuredListing') ? getListingFacts(listing)?.sellerName || '' : '';
}
// The compact seller box in the sidebar of a listing page. Marktplaats moved this
// component to CSS modules, so .SellerInfoSmall-root became
// .SellerInfoSmall-module-root and .SellerInfoSmall-row became
// .SellerInfoSmall-module-row. The old names are gone from the page entirely,
// which is why everything that keyed on them stopped firing. Match on the module
// prefix and keep the old names for any bundle that has not caught up yet.
// The name element is the exception: it still carries the legacy
// .SellerInfoSmall-name alongside the module class.
var CLEANPLAATS_SELLER_INFO_SELECTOR = '[class*="SellerInfoSmall-module-root"], .SellerInfoSmall-root';
var CLEANPLAATS_SELLER_INFO_ROW_SELECTOR = '[class*="SellerInfoSmall-module-row"], .SellerInfoSmall-row';
var CLEANPLAATS_SELLER_INFO_NAME_SELECTOR = '.SellerInfoSmall-name a, .SellerInfoSmall-name, [class*="SellerInfoSmall-module-name"] a, [class*="SellerInfoSmall-module-name"]';
var cleanplaatsStorageSyncRegistered = false;
var notificationTimeout;
var notificationVisible = false;

function is2ememainLocale() {
    return location.hostname.includes('2ememain.be');
}

function is2dehandsFamilySite() {
    return location.hostname.includes('2dehands.be') || location.hostname.includes('2ememain.be');
}

// hz-web-ui names its brand assets per locale; 2ememain is the French one.
function getTwhBrandLocaleSuffix() {
    return is2ememainLocale() ? 'frbe' : 'nlbe';
}

function isMarktplaatsSite() {
    return location.hostname.includes('marktplaats.nl');
}

/**
 * Which of the supported sites this page is, as the key the alerts server
 * stores on a zoekopdracht. Empty on anything else.
 */
function getCleanplaatsSiteKey() {
    if (location.hostname.includes('marktplaats.nl')) return 'marktplaats';
    if (location.hostname.includes('2dehands.be')) return '2dehands';
    if (location.hostname.includes('2ememain.be')) return '2ememain';
    return '';
}

/**
 * The site's own name, spelled the way the site spells it. For telling the user
 * where information came from, which the site key is too lowercase for.
 */
function getCleanplaatsSiteDisplayName() {
    if (location.hostname.includes('marktplaats.nl')) return 'Marktplaats';
    if (location.hostname.includes('2dehands.be')) return '2dehands';
    if (location.hostname.includes('2ememain.be')) return '2ememain';
    return '';
}

function isProductDetailPage() {
    return /\/v\//.test(window.location.pathname);
}

function getListingIdFromUrl(url) {
    const rawUrl = typeof url === 'string' ? url : String(url || '');

    try {
        const parsedUrl = new URL(rawUrl, window.location.origin);
        const pathMatch = parsedUrl.pathname.match(/\/([am]\d+)(?:[-/?]|$)/i);
        if (pathMatch) {
            return pathMatch[1].toLowerCase();
        }

        const itemId = parsedUrl.searchParams.get('itemId');
        if (itemId && /^[am]\d+$/i.test(itemId)) {
            return itemId.toLowerCase();
        }
    } catch (error) {
        const rawMatch = rawUrl.match(/([am]\d+)(?:[-/?]|$)/i);
        if (rawMatch) {
            return rawMatch[1].toLowerCase();
        }
    }

    return '';
}

function hashStringToId(value) {
    let hash = 5381;
    for (let i = 0; i < value.length; i++) {
        hash = ((hash << 5) + hash) ^ value.charCodeAt(i);
        hash >>>= 0;
    }
    return hash.toString(36);
}

// Marktplaats flags some ads as "thin content" and renders their cards without an href
// on the cover link (role="link" plus a JS click handler instead), so those cards carry
// no item id anywhere in the DOM. Fall back to a fingerprint of the card's own content
// so they can still be blocked individually.
//
// The image hosts are per country: images./admarkt-cdn.marktplaats.com for
// Marktplaats, images./admarkt-cdn.2dehands.com for 2dehands and 2ememain.
// Admarkt image paths put a two-character shard before the uuid
// (/images/e7/e79c1925-...), which the uuid match has to skip.
//
// `legacy` is the fingerprint as it was computed before both of those were
// handled: Marktplaats hosts only, no shard. See getListingCardId().
function getListingCardFingerprint(listing, legacy = false) {
    if (!(listing instanceof Element)) return '';

    const imageSelector = legacy ? 'img[src*="marktplaats.com"]' : 'img[src*="marktplaats.com"], img[src*="2dehands.com"]';
    const imagePattern = legacy ? /\/images\/([0-9a-f-]{8,})/i : /\/images\/(?:[0-9a-f]{2}\/)?([0-9a-f-]{8,})/i;
    const imageSrc = listing.querySelector(imageSelector)?.getAttribute('src') || '';
    const imageId = imageSrc.match(imagePattern)?.[1] || '';

    const title = typeof getListingTitleBlockText === 'function' ? getListingTitleBlockText(listing) : '';

    // The car-advert layout gets our own "hide seller" button appended inside the seller
    // element, so read the seller name without any Cleanplaats markup: the fingerprint has
    // to be identical before and after we inject buttons.
    const sellerElement = listing.querySelector(
        '.hz-Listing-seller-name, .hz-Listing-seller-name-new, .hz-Listing-sellerName, .hz-Listing-sellerName-new'
    );
    const seller = sellerElement ? getOwnText(sellerElement) : '';

    const price = listing.querySelector('[class*="hz-Listing-price"]')?.textContent?.trim() || '';

    if (!imageId && !title) return '';

    return `cp${hashStringToId([imageId, title, seller, price].join('|'))}`;
}

// Preferred id for a search-result card: the real Marktplaats item id when the card
// links to the listing, otherwise a stable content fingerprint.
function getListingCardId(listing) {
    if (!(listing instanceof Element)) return '';

    const listingId = getListingIdFromUrl(listing.querySelector('a[href*="/v/"]')?.href);
    if (listingId) return listingId;

    // Blocks made before the fingerprint read 2dehands and Admarkt images are
    // stored under the old one. Answering to it keeps those cards hidden, and
    // keeps them unblockable from the panel, which finds the card by this id.
    const fingerprint = getListingCardFingerprint(listing);
    const legacyFingerprint = getListingCardFingerprint(listing, true);
    if (legacyFingerprint && legacyFingerprint !== fingerprint
        && CLEANPLAATS.settings.blockedListings?.some(entry => entry.id === legacyFingerprint)) {
        return legacyFingerprint;
    }

    return fingerprint;
}

/* ===== Seller identity =====
 *
 * Seller *names* are not unique on Marktplaats: two accounts can both be called
 * "Demi". Blocking by name therefore hid every seller sharing the name with the
 * one the user actually blocked. Blocks made through our own buttons now record
 * the numeric sellerId instead.
 *
 * The rendered listing card carries no seller id anywhere — no profile link, no
 * data attribute — so the id has to come from the page's own search payload,
 * keyed by item id. __NEXT_DATA__ covers every listing the page server-rendered;
 * the search API responses cleanup.js already fetches fill in the rest.
 */

// Entries are stored as { id, name }. `id` is empty for entries the user typed
// by hand (there is no id to type) and for blocks made before ids existed —
// those keep matching on name, because there is no way to tell afterwards which
// of two identically named sellers was meant.
function normalizeBlacklistedSellerEntry(entry) {
    if (typeof entry === 'string') {
        const name = entry.trim();
        return name ? { id: '', name } : null;
    }

    if (entry && typeof entry === 'object') {
        const id = entry.id === null || entry.id === undefined ? '' : String(entry.id).trim();
        const name = String(entry.name || '').trim();
        if (!id && !name) return null;
        return { id, name };
    }

    return null;
}

function getBlacklistedSellerEntries() {
    return (CLEANPLAATS.settings.blacklistedSellers || [])
        .map(normalizeBlacklistedSellerEntry)
        .filter(Boolean);
}

// Stable key for an entry, used as the value of the unblock buttons' dataset so
// a name-only and an id-based entry for the same seller stay distinguishable.
function getBlacklistedSellerKey(entry) {
    const normalized = normalizeBlacklistedSellerEntry(entry);
    if (!normalized) return '';
    return normalized.id ? `id:${normalized.id}` : `name:${normalized.name}`;
}

// Seller names are free text and really do contain markup characters
// ("Shiro Neko (>w<)"), so both the label and the key attribute built from them
// have to be escaped or the unblock button loses the entry it points at.
function escapeHtmlText(text) {
    return String(text === null || text === undefined ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getBlacklistedSellerLabel(entry) {
    const normalized = normalizeBlacklistedSellerEntry(entry);
    if (!normalized) return '';
    return normalized.name || `#${normalized.id}`;
}

// An id-based entry deliberately does not fall back to matching on name: doing
// so would hide the very lookalike sellers this exists to stop hiding. When the
// id cannot be resolved yet the listing stays visible until the search response
// that carries it comes in through listenForPageSearchResults().
function isSellerBlacklisted(sellerId, sellerName) {
    const id = sellerId === null || sellerId === undefined ? '' : String(sellerId).trim();
    const name = (sellerName || '').trim();

    return getBlacklistedSellerEntries().some(entry => {
        if (entry.id) return Boolean(id) && entry.id === id;
        return Boolean(name) && entry.name === name;
    });
}

function rememberSellerId(itemId, sellerId) {
    const key = String(itemId || '').toLowerCase();
    if (!key || sellerId === null || sellerId === undefined || sellerId === '') return;
    CLEANPLAATS.runtime.sellerIdsByListingId[key] = String(sellerId);
}

// The price type of a listing, which is what tells the bid filter apart the
// cards that can have a bid on them from the ones that cannot. See
// content/bid-listings.js.
function rememberPriceType(itemId, priceType) {
    const key = String(itemId || '').toLowerCase();
    const type = String(priceType || '');

    if (!key || !type || CLEANPLAATS.runtime.priceTypesByListingId[key] === type) {
        return false;
    }

    CLEANPLAATS.runtime.priceTypesByListingId[key] = type;
    return true;
}

// What the filters need to know about a listing whose card is a photo-grid
// tile, which shows none of it. These are facts about the ad itself, the same
// wherever it is placed: priorityProduct is not one of them, as the top block
// and the regular results list the same ad, once as TOPADVERTENTIE and once as
// NONE. The grid prints that badge on the card, so it is read from there.
// Shaped the way content/search-bridge.js sends it.
function getListingFactsFromApi(listing) {
    return {
        title: String(listing?.title || '').trim(),
        sellerName: String(listing?.sellerInformation?.sellerName || '').trim(),
        reserved: listing?.reserved === true,
        sticker: Boolean(listing?.opvalStickerText) || listing?.urgencyFeatureActive === true,
        description: [listing?.description, listing?.categorySpecificDescription]
            .filter(text => typeof text === 'string' && text)
            .join(' '),
        categoryId: listing?.categoryId ? String(listing.categoryId) : '',
        l1CategoryId: listing?.l1CategoryId ? String(listing.l1CategoryId) : ''
    };
}

function rememberListingFacts(itemId, facts) {
    const key = String(itemId || '').toLowerCase();
    if (!key || !facts) return false;

    const normalized = {
        title: String(facts.title || ''),
        sellerName: String(facts.sellerName || ''),
        reserved: facts.reserved === true,
        sticker: facts.sticker === true,
        description: String(facts.description || ''),
        categoryId: String(facts.categoryId || ''),
        l1CategoryId: String(facts.l1CategoryId || '')
    };

    const known = CLEANPLAATS.runtime.listingFactsById[key];
    if (known
        && known.title === normalized.title
        && known.sellerName === normalized.sellerName
        && known.reserved === normalized.reserved
        && known.sticker === normalized.sticker
        && known.description === normalized.description
        && known.categoryId === normalized.categoryId
        && known.l1CategoryId === normalized.l1CategoryId) {
        return false;
    }

    CLEANPLAATS.runtime.listingFactsById[key] = normalized;
    return true;
}

var CLEANPLAATS_LISTING_IMAGE_ID_PATTERN = /\/images\/(?:[0-9a-f]{2}\/)?([0-9a-f-]{8,})/i;

function getApiListingImageId(listing) {
    const url = String(listing?.imageUrls?.[0] || listing?.pictures?.[0]?.url || '');
    return (url.match(CLEANPLAATS_LISTING_IMAGE_ID_PATTERN)?.[1] || '').toLowerCase();
}

function rememberListingImage(itemId, imageId) {
    const key = String(itemId || '').toLowerCase();
    const image = String(imageId || '').toLowerCase();
    if (!key || !image || CLEANPLAATS.runtime.listingIdsByImageId[image] === key) return false;
    CLEANPLAATS.runtime.listingIdsByImageId[image] = key;
    return true;
}

// Marktplaats renders "thin content" ads without an href on the card (see
// hashStringToId), so there is no item id to read off them. Their photo is in
// the search payload under the same id, which is enough to tell which ad the
// card is. A card with neither a link nor a photo stays unknown.
function getListingItemIdFromImage(listing) {
    const image = listing.querySelector('img[src*="/images/"], img[data-src*="/images/"]');
    if (!image) return '';

    const src = image.getAttribute('src') || image.getAttribute('data-src') || '';
    const imageId = (src.match(CLEANPLAATS_LISTING_IMAGE_ID_PATTERN)?.[1] || '').toLowerCase();
    return imageId ? CLEANPLAATS.runtime.listingIdsByImageId[imageId] || '' : '';
}

function getListingFacts(listing) {
    if (!(listing instanceof Element)) return null;

    const itemId = getListingIdFromUrl(listing.querySelector('a[href*="/v/"]')?.href)
        || getListingItemIdFromImage(listing);
    return itemId ? CLEANPLAATS.runtime.listingFactsById[itemId] || null : null;
}

// Every source below hands us whole API listing objects, so this indexes all of
// what a card cannot say about itself in one go. Returns whether anything was
// new, which is what tells the caller a cleanup pass is worth scheduling.
function indexApiListings(apiListings) {
    let learnedSomething = false;

    (apiListings || []).forEach(listing => {
        const itemId = listing?.itemId;
        rememberSellerId(itemId, listing?.sellerInformation?.sellerId);
        if (rememberPriceType(itemId, listing?.priceInfo?.priceType)) learnedSomething = true;
        if (rememberListingFacts(itemId, getListingFactsFromApi(listing))) learnedSomething = true;
        if (rememberListingImage(itemId, getApiListingImageId(listing))) learnedSomething = true;
    });

    return learnedSomething;
}

// __NEXT_DATA__ only describes the result set the server rendered. Marktplaats
// does not rewrite it on client-side navigation, and a search with hash
// parameters (sort, results per page) is refetched on load, so on those pages
// it covers few or none of the cards. listenForPageSearchResults() fills in the
// rest. Merged into the maps rather than replacing them, like every other source.
function indexApiListingsFromNextData() {
    try {
        const nextDataEl = document.getElementById('__NEXT_DATA__');
        if (!nextDataEl) return;

        const response = JSON.parse(nextDataEl.textContent)?.props?.pageProps?.searchRequestAndResponse;
        if (!response) return;

        // Once: a search the page did since knows better, and a later pass
        // would put the old title and seller back.
        if (CLEANPLAATS.runtime.indexedNextData !== nextDataEl) {
            CLEANPLAATS.runtime.indexedNextData = nextDataEl;
            indexApiListings([...(response.listings || []), ...(response.topBlock || [])]);
        }

        // The bridge's answer is newer whenever there is one: __NEXT_DATA__ is
        // never rewritten on client-side navigation.
        if (!CLEANPLAATS.runtime.searchCategoriesFromBridge) {
            const facet = (response.facets || []).find(item => item?.key === 'RelevantCategories');
            if (facet && Array.isArray(facet.categories)) {
                CLEANPLAATS.runtime.searchCategories = facet.categories
                    .filter(item => item && item.id)
                    .map(item => ({
                        id: String(item.id),
                        label: String(item.label || ''),
                        parentId: item.parentId ? String(item.parentId) : '',
                        count: Number(item.histogramCount) || 0
                    }));
            }
        }
    } catch (error) {
        // A parse failure only costs us id resolution on this pass.
    }
}

var CLEANPLAATS_SEARCH_BRIDGE_SOURCE = 'cleanplaats-search-bridge';

// Search and category pages are Next.js: the server sends the results as
// finished HTML, and React takes that markup over afterwards (hydration). A
// node added inside it before then is one React did not render, and React
// answers by throwing the server markup away and rendering the page again
// (error #418). On a first visit, with nothing cached yet, that can come
// seconds after the first cleanup pass. Hiding only sets attributes, which
// React leaves alone, so it starts straight away; the buttons, badges and
// banners we add wait for this.
function isPageHydrated() {
    return CLEANPLAATS.runtime.pageHydrated || !document.getElementById('__NEXT_DATA__');
}

// For when the page never says so, for instance after a Next.js update that
// stops recording the measure search-bridge.js watches: late buttons are
// better than none.
var CLEANPLAATS_HYDRATION_FALLBACK_MS = 10000;

// search-bridge.js says when the page is hydrated. Like the seller ids, that
// can have happened before this listens: the replay requested in
// listenForPageSearchResults() covers it.
function listenForPageHydration() {
    if (isPageHydrated()) return;

    let fallbackTimer = 0;

    const markHydrated = () => {
        if (CLEANPLAATS.runtime.pageHydrated) return;
        CLEANPLAATS.runtime.pageHydrated = true;
        clearTimeout(fallbackTimer);
        window.removeEventListener('message', onMessage);
        // Hydration itself changes nothing on the page, so no mutation would
        // bring on the pass that adds what was held back.
        runScheduledCleanup();
        scheduleZeroRangeFilterRestore();
    };

    const onMessage = event => {
        if (event.source !== window) return;
        if (event.data?.source !== CLEANPLAATS_SEARCH_BRIDGE_SOURCE || event.data.type !== 'hydrated') return;
        markHydrated();
    };

    window.addEventListener('message', onMessage);
    fallbackTimer = setTimeout(markHydrated, Math.max(0, CLEANPLAATS_HYDRATION_FALLBACK_MS - performance.now()));
}

// content/search-bridge.js runs in the page's world and forwards the seller id
// and price type of every listing in each /lrp/api/search response the page
// itself fetches. Registered once settings are loaded so the cleanup it triggers
// runs with the user's filters; the replay request picks up whatever arrived
// before that.
function listenForPageSearchResults() {
    if (CLEANPLAATS.runtime.searchBridgeListening) return;
    CLEANPLAATS.runtime.searchBridgeListening = true;

    window.addEventListener('message', event => {
        if (event.source !== window) return;
        const data = event.data;
        if (!data || data.source !== CLEANPLAATS_SEARCH_BRIDGE_SOURCE) return;
        if (data.type === 'categories' && Array.isArray(data.categories)) {
            CLEANPLAATS.runtime.searchCategories = data.categories;
            CLEANPLAATS.runtime.searchCategoriesFromBridge = true;
            if (typeof updateCategoriesModal === 'function') updateCategoriesModal();
            return;
        }
        if (data.type === 'loading') {
            updateSearchLoadingSign(data.pending > 0);
            return;
        }
        if (data.type === 'dateOrder') {
            CLEANPLAATS.runtime.isByRealDate = data.isByRealDate === true;
            return;
        }
        if (data.type === 'datePages') {
            rememberDatePages(data.pages);
            return;
        }
        if (data.type !== 'listings') return;
        if (!Array.isArray(data.listings)) return;

        let learnedSomething = false;

        data.listings.forEach(listing => {
            const itemId = String(listing?.itemId || '').toLowerCase();
            if (!itemId) return;

            const sellerId = String(listing?.sellerId || '');
            if (sellerId && CLEANPLAATS.runtime.sellerIdsByListingId[itemId] !== sellerId) {
                rememberSellerId(itemId, sellerId);
                learnedSomething = true;
            }

            // Newly learned price types matter as much as seller ids: they are
            // what makes a card a candidate for the bid lookup below.
            if (rememberPriceType(itemId, listing?.priceType)) learnedSomething = true;
            if (rememberListingFacts(itemId, listing)) learnedSomething = true;
            if (rememberListingImage(itemId, listing?.imageId)) learnedSomething = true;
        });

        // The cards for this response may already be on screen, and nothing else
        // would re-check them now that their seller or price type is known.
        if (learnedSomething && typeof scheduleCleanup === 'function') {
            scheduleCleanup();
        }
    });

    window.postMessage({ source: CLEANPLAATS_SEARCH_BRIDGE_SOURCE, type: 'replay' }, window.location.origin);
}

function getListingSellerId(listing) {
    if (!(listing instanceof Element)) return '';

    // Without the number a block falls back on the name, and hides everyone who
    // has that name. So where the card has no link, ask its photo.
    const itemId = getListingIdFromUrl(listing.querySelector('a[href*="/v/"]')?.href)
        || getListingItemIdFromImage(listing);
    if (!itemId) return '';

    return CLEANPLAATS.runtime.sellerIdsByListingId[itemId] || '';
}

// What the bid filter needs off a card: which listing it is, whether that
// listing accepts bids at all, and the address of its own page. Same href
// lookup as above; the caller turns the href into something it can fetch.
function getListingBidFacts(listing) {
    if (!(listing instanceof Element)) return null;

    const href = listing.querySelector('a[href*="/v/"]')?.href || '';
    const itemId = getListingIdFromUrl(href);
    if (!itemId) return null;

    return {
        itemId,
        priceType: CLEANPLAATS.runtime.priceTypesByListingId[itemId] || '',
        href
    };
}

// The listing page and the detail page are different rendering stacks: the
// detail page has no __NEXT_DATA__ and no seller link either, but it does assign
// window.__CONFIG__ in an inline script. Content scripts run in an isolated
// world and cannot read page globals, so parse the script's own text.
function getDetailPageSeller() {
    if (!isProductDetailPage()) return null;

    const cached = CLEANPLAATS.runtime.detailPageSeller;
    if (cached && cached.path === window.location.pathname) return cached.seller;

    let seller = null;
    try {
        const script = [...document.querySelectorAll('script:not([src])')]
            .find(node => node.textContent.includes('__CONFIG__'));

        const listing = script ? getConfigListingFromText(script.textContent) : null;
        // After a step to another ad without a new page, this can still describe
        // the ad before it. Not remembered, so a later look can find the right one.
        const pageId = getListingIdFromUrl(window.location.href);
        const configId = String(listing?.itemId || '').toLowerCase();
        if (pageId && configId && pageId !== configId) return null;

        const raw = listing?.seller;

        if (raw && raw.id) {
            seller = {
                id: String(raw.id),
                name: String(raw.name || '').trim(),
                // Marktplaats sets this to false for the sellers whose
                // verification block it does not render at all. When the
                // site stays quiet about a seller, so do we.
                showVerifications: raw.showVerifications !== false
            };
        }
    } catch (error) {
        seller = null;
    }

    CLEANPLAATS.runtime.detailPageSeller = { path: window.location.pathname, seller };
    return seller;
}

function getDetailPageSellerId() {
    return getDetailPageSeller()?.id || '';
}

// The listing an ad page describes in window.__CONFIG__, cut out of the text of
// the script that assigns it, or of the whole page.
function getConfigListingFromText(text) {
    const match = String(text || '').match(/__CONFIG__\s*=\s*(\{)/);
    if (!match) return null;

    const json = extractJsonObject(text, match.index + match[0].length - 1);
    return json ? JSON.parse(json)?.listing || null : null;
}

// __CONFIG__ is followed by more script, so the object has to be cut out by
// brace balance rather than by a greedy match to the last '}' in the file.
function extractJsonObject(text, startIndex) {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = startIndex; i < text.length; i++) {
        const char = text[i];

        if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
            continue;
        }

        if (char === '"') inString = true;
        else if (char === '{') depth++;
        else if (char === '}') {
            depth--;
            if (depth === 0) return text.slice(startIndex, i + 1);
        }
    }

    return '';
}

function normalizeSellerAgeText(text) {
    return (text || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function parseSellerAgeToDays(text) {
    const normalizedText = normalizeSellerAgeText(text);
    const match = normalizedText.match(/(\d+)\s+(dag|dagen|day|days|jour|jours|week|weken|maand|maanden|jaar|jaren|month|months|year|years|mois|an|ans|semaine|semaines)\b/);

    if (!match) {
        return null;
    }

    const amount = parseInt(match[1], 10);
    const unit = match[2];

    if (!Number.isFinite(amount) || amount < 0) {
        return null;
    }

    if (unit === 'dag' || unit === 'dagen' || unit === 'day' || unit === 'days' || unit === 'jour' || unit === 'jours') {
        return amount;
    }

    if (unit === 'week' || unit === 'weken' || unit === 'semaine' || unit === 'semaines') {
        return amount * 7;
    }

    if (unit === 'maand' || unit === 'maanden' || unit === 'month' || unit === 'months' || unit === 'mois') {
        return amount * 30;
    }

    if (unit === 'jaar' || unit === 'jaren' || unit === 'year' || unit === 'years' || unit === 'an' || unit === 'ans') {
        return amount * 365;
    }

    return null;
}

function getPanelLocaleText() {
    if (is2ememainLocale()) {
        return {
            feedbackText: 'Issues GitHub',
            feedbackAriaLabel: 'Ouvrir GitHub issues pour les demandes de fonctionnalité, modifications et bugs',
            contactLabel: 'Contact',
            contactText: 'info@cleanplaats.com',
            contactAriaLabel: 'Envoyer un e-mail à info@cleanplaats.com',
            reviewLabel: 'Avis',
            reviewAriaLabel: linkLabel => `Laisser un avis sur Cleanplaats sur ${linkLabel}`,
            shareLabel: 'Partager',
            shareTitle: 'Partager Cleanplaats',
            shareText: 'Vous connaissez quelqu’un qui préfère voir moins de boutiques et de publicité sur 2ememain ? Partagez ce lien. Les filtres sont gratuits et fonctionnent dans le navigateur, pas dans l’application.',
            shareCopy: 'Copier le lien',
            shareCopied: 'Lien copié',
            reviewInviteTitle: 'Que pensez-vous de Cleanplaats ?',
            reviewInviteText: 'Un avis honnête aide les autres à savoir si Cleanplaats leur convient. Si quelque chose vous déçoit, dites-le aussi.',
            reviewInviteWrite: 'Écrire un avis',
            reviewInviteDismiss: 'Ne plus demander',
            supportTitle: 'Soutenir Cleanplaats',
            supportButton: 'Soutenir Cleanplaats',
            optionsTitle: 'Masquer la publicité',
            searchResultsTitle: 'Résultats de recherche',
            topAdLabel: 'Pub au top',
            topAdTooltip: "Masque les annonces marquées 'Pub au top'",
            dagtoppersLabel: 'Annonces au top',
            dagtoppersTooltip: "Supprime les annonces marquées 'Annonce au top'",
            promotedListingsLabel: 'Annonces professionnelles',
            promotedListingsTooltip: "Masque les annonces de boutiques et d'entreprises, y compris sur la page d'accueil dans 'Pour vous' et 'Près de chez vous'",
            stickersLabel: 'Autocollants promotionnels',
            stickersTooltip: 'Supprime les annonces avec des autocollants promotionnels',
            reservedLabel: 'Masquer les réservées',
            reservedTooltip: "Masque les annonces marquées 'Réservé'",
            bidsLabel: 'Masquer celles avec offre',
            bidsTooltip: "Masque les annonces sur lesquelles une offre a déjà été faite. Cleanplaats doit lire la page de l'annonce pour le savoir, elles disparaissent donc parfois une seconde après les autres.",
            favoriteRelatedAdsLabel: 'Annonces similaires dans les favoris',
            favoriteRelatedAdsTooltip: 'Masque la liste des annonces similaires affichée dans les favoris',
            viewedListingsLabel: 'Marquer les annonces déjà ouvertes',
            viewedListingsTooltip: 'Ajoute un repère visuel dans les résultats de recherche pour les annonces que vous avez déjà ouvertes.',
            viewedListingBadge: 'Vu',
            viewedListingBadgeUndo: 'Annuler',
            viewedListingBadgeUndoTooltip: 'Marquer comme non vue',
            viewedListingsClearButton: 'Effacer les repères',
            viewedListingsClearButtonAriaLabel: 'Effacer toutes les annonces vues enregistrées',
            viewedListingsClearedToast: 'Les repères des annonces vues ont été effacés.',
            viewedListingRemovedToast: 'Cette annonce n’est plus marquée comme vue.',
            newSinceVisitLabel: 'Montrer les nouveautés depuis votre dernière visite',
            newSinceVisitTooltip: 'Quand vous rouvrez une recherche triée par date (plus récent), une ligne montre où s’arrêtent les nouvelles annonces. Cela ne marche que si vous masquez « Pub au top ». Vos visites restent sur cet appareil.',
            visitsClearButton: 'Effacer les visites',
            visitsClearedToast: 'Vos visites ont été effacées.',
            visitLineNew: time => ['Vous êtes à jour', `Plus rien de nouveau depuis ${time}`],
            visitLineNothingNew: time => ['Vous êtes toujours à jour', `Rien de nouveau depuis ${time}`],
            visitYesterday: time => `hier ${time}`,
            sellerAgeWarningLabel: 'Alerte compte vendeur récent',
            sellerAgeWarningTooltip: "Affiche un avertissement sur une page d'annonce si le compte vendeur est plus récent que votre seuil.",
            sellerAgeWarningThresholdLabel: 'Avertir en dessous de',
            sellerAgeWarningThresholdValueAriaLabel: 'Valeur seuil pour le compte vendeur récent',
            sellerAgeWarningThresholdUnitAriaLabel: 'Unité seuil pour le compte vendeur récent',
            sellerAgeWarningThresholdUnits: {
                days: 'jours',
                weeks: 'semaines',
                months: 'mois',
                years: 'ans'
            },
            sellerVerificationLabel: 'Contrôle du vendeur',
            sellerVerificationTooltip: "Affiche sur la page d'une annonce ce que 2ememain a vérifié chez ce vendeur, y compris ce qui n'est pas vérifié.",
            sellerVerificationTitle: 'Contrôle du vendeur',
            sellerVerificationSource: siteName => `Cleanplaats · données de ${siteName}`,
            sellerVerificationChecks: {
                bankAccount: 'Compte bancaire',
                phoneNumber: 'Numéro de téléphone',
                identification: "Pièce d'identité",
                smbVerified: 'Numéro d\u2019entreprise'
            },
            sellerVerificationCheckedSuffix: 'vérifié',
            sellerVerificationUncheckedSuffix: 'non vérifié',
            sellerVerificationSummaryAll: 'Tout est vérifié',
            sellerVerificationSummaryPartial: (done, total) => `${done} sur ${total} vérifiés`,
            sellerVerificationSummaryNone: 'Rien de vérifié',
            sellerVerificationReviews: (rating, count) => `${rating} sur 5, ${count} avis`,
            sellerVerificationNoReviews: 'Pas encore d\u2019avis',
            sellerVerificationAdvice: 'Payez via 2ememain et gardez la conversation sur le site.',
            sellerAgeWarningToastTitle: 'Compte vendeur récent',
            sellerAgeWarningToastMessage: (sellerName, sellerAgeText, thresholdLabel) => `${sellerName} est sur la plateforme depuis ${sellerAgeText}. Votre seuil est ${thresholdLabel}.`,
            preferencesLabel: 'Préférences',
            backLabel: 'Retour',
            preferencesIntro: '',
            expandPanelOnPageLoadLabel: 'Déplier le panneau à l’ouverture de la page',
            expandPanelOnPageLoadTooltip: 'Si cette option est désactivée, le panneau reste replié en bas à droite à chaque chargement de page (sauf la toute première visite).',
            settingsTransferLabel: 'Transférer les paramètres',
            settingsTransferTooltip: 'Enregistrez vos filtres, préférences et tout ce que vous avez masqué dans un fichier. Sur un autre ordinateur, Importer les remet en place. Ce que vous y aviez déjà masqué est conservé.',
            settingsExportButton: 'Exporter',
            settingsImportButton: 'Importer',
            settingsExportedToast: 'Vos paramètres ont été enregistrés dans un fichier.',
            settingsImportedToast: added => added > 0
                ? `Paramètres importés, ${added} ${added === 1 ? 'blocage ajouté' : 'blocages ajoutés'}.`
                : 'Paramètres importés.',
            settingsImportFailedToast: 'Cleanplaats ne peut pas lire ce fichier. Choisissez un fichier créé avec Exporter.',
            showUpdatePopupsLabel: 'Afficher les notifications de mise à jour',
            showUpdatePopupsTooltip: "Affiche une fenêtre 'Quoi de neuf ?' après une mise à jour de Cleanplaats.",
            updatePopupDontShowAgainLabel: 'Ne plus afficher ceci lors des prochaines mises à jour',
            updatePopupEyebrow: 'Nouvelle mise à jour',
            updatePopupTitle: version => `Quoi de neuf ? (${version})`,
            updatePopupCloseButton: 'Super, merci',
            updatePopupThanksToast: version => `Bonne utilisation de ${version}`,
            updatePopupFallback: {
                intro: 'Cleanplaats a reçu une nouvelle mise à jour, avec des améliorations et de l’entretien.',
                highlights: [
                    'Diverses améliorations et corrections pour les pages de résultats actuelles.',
                    'Petits ajustements du panneau et du filtrage.',
                    'Travail d’entretien pour garder Cleanplaats stable face aux changements du site.'
                ],
                note: 'Vous voyez un problème ou avez une idée ? Utilisez le lien GitHub dans le panneau.'
            },
            onboardingTitle: 'Bienvenue sur Cleanplaats !',
            onboardingSteps: [
                'Cleanplaats supprime automatiquement les publicités et le contenu promotionnel',
                'Utilisez le panneau en bas à droite pour ajuster le filtrage. Vous ouvrez et fermez le panneau via la flèche en haut.',
                'Consultez les statistiques des éléments masqués dans le panneau'
            ],
            onboardingButton: 'C’est parti !',
            onboardingCloseAriaLabel: 'Fermer le message de bienvenue',
            darkModeLabel: 'Mode sombre',
            darkModeTooltip: 'Active un thème sombre pour 2ememain et le panneau Cleanplaats. Expérimental: si la visibilité pose problème, désactivez-le.',
            resultsPerPageLabel: 'Résultats par page',
            defaultSortLabel: 'Tri par défaut',
            sortOptions: {
                standard: 'Standard',
                date_new_old: 'Plus récentes',
                date_old_new: 'Plus anciennes',
                price_low_high: 'Prix ↑',
                price_high_low: 'Prix ↓',
                distance: 'Distance'
            },
            statsTitle: 'Éléments masqués',
            statsTop: 'Top :',
            statsDagtoppers: 'Annonces au top :',
            statsBusiness: 'Professionnel :',
            statsStickers: 'Autocollants :',
            statsReserved: 'Réservées :',
            statsBids: 'Avec offre :',
            statsUserBlocked: 'Masquées par vous :',
            statsOther: 'Bannières pub :',
            peekStart: count => count === 1 ? 'Voir l’annonce masquée' : `Voir les ${count} annonces masquées`,
            peekStop: 'Masquer à nouveau',
            peekLabel: reason => reason ? `Masquée : ${reason}` : 'Masquée',
            peekReasons: {
                topAd: 'annonce au top payante', dagtopper: 'annonce au top', business: 'professionnel', sticker: 'autocollant',
                reserved: 'réservée', bids: 'déjà une offre', seller: 'vendeur masqué', word: 'terme masqué',
                listing: 'masquée par vous', category: 'catégorie masquée'
            },
            manageSectionTitle: 'Masqué par vous',
            manageTerms: 'Termes',
            manageSellers: 'Vendeurs',
            manageBlockedListings: 'Annonces',
            manageCategories: 'Catégories',
            categoriesModalTitle: 'Catégories masquées',
            categoriesBlockedLabel: 'Masquées',
            categoriesEmpty: 'Aucune catégorie masquée',
            categoriesInResultsLabel: 'Dans ces résultats',
            categoriesInFeedLabel: 'Sur la page d’accueil',
            categoriesOnPageCount: n => `${n} sur cette page`,
            categoriesInSearchCount: n => `${n} dans toute la recherche`,
            categoriesPickLabel: 'Choisir une catégorie',
            categoriesMainPlaceholder: 'Choisissez une catégorie principale',
            categoriesSubsLabel: 'Sous-catégories',
            categoriesSubAlreadyHidden: 'masquée',
            categoriesOptionHidden: name => `${name} (masquée)`,
            categoriesLoading: 'Chargement des catégories…',
            categoriesMainFailed: 'Impossible de charger les catégories',
            categoriesSubsFailed: 'Impossible de charger les sous-catégories.',
            categoriesSubsNone: 'Cette catégorie n’a pas de sous-catégories.',
            categoriesRetry: 'Réessayer',
            categoriesFilterPlaceholder: 'Chercher une sous-catégorie',
            categoriesFilterNone: q => `Aucune sous-catégorie ne contient « ${q} ».`,
            categoriesTickedCount: n => (n === 1 ? '1 cochée' : `${n} cochées`),
            categoriesClearTicks: 'Tout décocher',
            categoriesHideButton: 'Masquer',
            categoriesPickFirst: 'Choisissez d’abord une catégorie',
            categoriesTickFirst: 'Cochez ce que vous voulez masquer',
            categoriesHideSubsButton: n => (n === 1 ? 'Masquer 1 sous-catégorie' : `Masquer ${n} sous-catégories`),
            categoriesHideWhole: name => `Masquer toute la catégorie ${name}`,
            categoriesOrHideWhole: name => `Ou masquer toute la catégorie ${name}`,
            categoriesHelp: 'Les annonces des catégories masquées disparaissent de vos résultats et de la page d’accueil.',
            categoryToastHidden: name => `Les annonces de ${name} sont maintenant masquées.`,
            categoryToastShown: name => `Les annonces de ${name} sont de nouveau affichées.`,
            categoryToastHiddenMany: (n, parent) => (parent
                ? `${n} sous-catégories de ${parent} sont maintenant masquées.`
                : `Les annonces de ${n} catégories sont maintenant masquées.`),
            categoryToastShownMany: (n, parent) => (parent
                ? `${n} sous-catégories de ${parent} sont de nouveau affichées.`
                : `Les annonces de ${n} catégories sont de nouveau affichées.`),
            termsModalTitle: 'Termes masqués',
            termsTitleSectionLabel: 'Dans le titre',
            termsDescriptionSectionLabel: 'Dans la description',
            termsEmpty: 'Aucun terme ajouté',
            unhideButton: 'Afficher',
            termInputPlaceholder: 'Saisissez un terme',
            termInputHelp: 'Les annonces sont masquées si ce terme apparaît dans le titre.',
            descriptionTermsEmpty: 'Aucun terme ajouté',
            descriptionTermInputPlaceholder: 'Saisissez un terme',
            descriptionTermInputHelp: 'Les annonces sont masquées si ce terme apparaît dans la description.',
            addButton: 'Ajouter',
            closeButton: 'Fermer',
            sellersModalTitle: 'Vendeurs masqués',
            sellersEmpty: 'Aucun vendeur ajouté',
            sellerInputPlaceholder: 'ex. Catawiki',
            sellerInputHelp: 'Vous voulez ajouter plusieurs noms à la fois ? Séparez-les avec des virgules ou des points-virgules.',
            hideSellerButton: 'Masquer le vendeur',
            hiddenSellerButton: 'Vendeur masqué',
            hideSellerButtonAriaLabel: 'Masquer ce vendeur',
            feedSellerLookingUp: 'Recherche du vendeur…',
            feedSellerLookupFailed: 'Échec, réessayez',
            feedSellerConfirm: 'Masquer toutes les annonces de ce vendeur ?',
            feedSellerHintTitle: 'Masquer le vendeur ? Cliquez sur l’œil.',
            feedSellerHintBody: 'Toutes ses annonces disparaissent alors de « Pour vous » et « Près de chez vous ».',
            feedPauseText: (hidden, count) => `Cleanplaats a masqué ${hidden} des ${count} dernières annonces, le chargement est donc en pause.`,
            feedPauseResume: 'Charger la suite',
            blockedListingsModalTitle: 'Annonces masquées',
            blockedListingsEmpty: 'Aucune annonce masquée',
            hideListingButton: "Masquer l'annonce",
            hiddenListingButton: 'Annonce masquée',
            hideListingButtonAriaLabel: 'Masquer cette annonce',
            galleryMenuButton: 'Masquer',
            galleryMenuHideListing: "Masquer l'annonce",
            galleryMenuSellerDetail: sellerName => `Toutes les annonces de ${sellerName}`,
            galleryMenuSellerLoading: 'Chargement du vendeur…',
            toastUndoButton: 'Annuler',
            listingToastHidden: (title) => `"${title}" est maintenant masquée.`,
            listingToastShown: (title) => `"${title}" est à nouveau visible.`,
            blacklistToastHint: 'Gérez les vendeurs masqués via le panneau',
            blacklistToastHiddenSuffix: 'masqué',
            blacklistToastHiddenPluralSuffix: 'vendeurs masqués',
            blacklistToastShownSuffix: "n'est plus masqué",
            blacklistToastShownHint: 'Ce vendeur est à nouveau visible dans les résultats',
            termToastHidden: term => `Toutes les annonces contenant le terme '${term}' sont désormais masquées.`,
            termToastShown: term => `Les annonces contenant le terme '${term}' sont à nouveau affichées.`,
            descriptionTermToastHidden: term => `Les annonces avec '${term}' dans la description sont désormais masquées.`,
            descriptionTermToastShown: term => `Les annonces avec '${term}' dans la description sont à nouveau affichées.`,
            searchLoading: 'Chargement des annonces…',
            emptyPageText: 'Toutes les annonces de cette page sont masquées par Cleanplaats.',
            emptyPageFindNext: 'Trouver la prochaine page avec des annonces visibles',
            emptyPageSearching: 'Recherche en cours…',
            emptyPageNotFound: 'Aucune page avec des annonces visibles trouvée.',
            emptyPageSearchUnavailable: 'Recherche impossible pour cette recherche.',
            emptyPageSearchingPhrases: [
                'Je feuillette les pages…',
                'J’évite les arnaqueurs…',
                'Ici peut-être ? Non...',
                'À la recherche de bonnes affaires…',
                'Je cherche de l’or de seconde main…',
                'Je trie le bric-à-brac…',
                'Je fouille les annonces…',
                'Je regarde un peu plus loin…',
                'Je réfléchis, je réfléchis, j’ai une idée !…',
                'Je passe les trouvailles au crible…'
            ],
            emptyPageFound: '🎯 Trouvé ! Chargement de la page…',
            emptyPageToast: 'La page est vide car elle ne contenait que des publicités ! Essayez la page suivante ou modifiez les filtres.',
            fewResultsToast: (visible, hidden) => `Il reste ${visible} résultat${visible === 1 ? '' : 's'} après que Cleanplaats a masqué ${hidden} annonce${hidden === 1 ? '' : 's'}.`,
            sellerAgeFallbackName: 'Ce vendeur',
            blockSellerConfirm: sellerName => `Masquer toutes les annonces de ${sellerName} ?`,
            panelToggleAriaLabel: 'Replier ou déplier le panneau',
            welcomeToast: removed => (removed > 0 ? `Cleanplaats est actif (${removed} éléments masqués)` : 'Cleanplaats est actif'),
            // The other strings about searches are in content/alerts.js.
            alertsManageButton: 'Mes recherches',
            alertsPromoWebsite: 'Sur cleanplaats.com',
            alertsPromoNoAlerts: 'Aucune pour l’instant',
            alertsPromoStopped: 'À l’arrêt',
            alertsPromoActiveCount: n => `${n} active${n === 1 ? '' : 's'}`,
            alertsPromoNewMatches: n => `${n} nouvelle${n === 1 ? '' : 's'}`,
            alertsPromoAriaLabel: 'Ouvrir mes recherches sur cleanplaats.com',
            alertsPromoAriaLabelWithNew: n => `Ouvrir mes recherches sur cleanplaats.com, ${n} nouvelle${n === 1 ? '' : 's'} annonce${n === 1 ? '' : 's'} trouvée${n === 1 ? '' : 's'}`
        };
    }

    // The Dutch text serves Marktplaats and 2dehands both. Where the two sites
    // name a thing differently, the copy follows the site it is shown on.
    const is2dehands = location.hostname.includes('2dehands.be');

    return {
        feedbackText: 'GitHub issues',
        feedbackAriaLabel: 'Open GitHub issues voor functieverzoeken, wijzigingen en bugs',
        contactLabel: 'Vragen of feedback? Mail ons',
        contactText: 'info@cleanplaats.com',
        contactAriaLabel: 'Stuur een e-mail naar info@cleanplaats.com',
        reviewLabel: 'Review',
        reviewAriaLabel: linkLabel => `Laat een review achter voor Cleanplaats op ${linkLabel}`,
        shareLabel: 'Delen',
        shareTitle: 'Cleanplaats delen',
        shareText: 'Ken je iemand die liever minder winkels en reclame ziet op Marktplaats of 2dehands? Deel dan deze link. De filters zijn gratis en werken in de browser, niet in de app.',
        shareCopy: 'Kopieer link',
        shareCopied: 'Link gekopieerd',
        reviewInviteTitle: 'Hoe bevalt Cleanplaats?',
        reviewInviteText: 'Met een eerlijke beoordeling help je anderen beslissen of Cleanplaats iets voor hen is. Ook als er iets tegenvalt, hoor ik dat graag.',
        reviewInviteWrite: 'Schrijf een beoordeling',
        reviewInviteDismiss: 'Niet meer vragen',
        supportTitle: 'Steun Cleanplaats met een kleine bijdrage',
        supportButton: 'Steun Cleanplaats',
        optionsTitle: 'Reclame verbergen',
        searchResultsTitle: 'Zoekresultaten',
        topAdLabel: 'Topadvertenties',
        topAdTooltip: "Verwijdert betaalde 'Topadvertentie' advertenties",
        // 2dehands sells the same product as the Dagtopper, but its badge reads
        // "Topzoekertje". See getPriorityBadgeLabels() in content/cleanup.js.
        dagtoppersLabel: is2dehands ? 'Topzoekertjes' : 'Dagtoppers',
        dagtoppersTooltip: is2dehands ? "Verwijdert 'Topzoekertje' advertenties" : "Verwijdert 'Dagtopper' advertenties",
        promotedListingsLabel: 'Bedrijfsadvertenties',
        promotedListingsTooltip: "Verbergt advertenties van bedrijven en winkels, zoals Catawiki, ook op de homepage bij 'Voor jou' en 'In je buurt'",
        stickersLabel: 'Opvalstickers',
        // 2dehands and 2ememain showed no "Moet nu weg" badge in the searches
        // checked (2026-09), so its wording there is unknown and not named.
        stickersTooltip: is2dehands ? 'Verwijdert advertenties met opvalstickers' : "Verwijdert advertenties met opvalstickers of een 'Moet nu weg'-label",
        reservedLabel: 'Gereserveerde verbergen',
        reservedTooltip: "Verbergt advertenties die 'Gereserveerd' zijn",
        bidsLabel: 'Met biedingen verbergen',
        bidsTooltip: 'Verbergt advertenties waar al een bod op is uitgebracht. Cleanplaats moet daarvoor de advertentiepagina zelf lezen, dus ze verdwijnen soms een seconde later dan de rest.',
        favoriteRelatedAdsLabel: 'Gerelateerde advertenties bij favorieten',
        favoriteRelatedAdsTooltip: 'Verbergt het blok met gerelateerde advertenties op de favorietenpagina',
        viewedListingsLabel: 'Markeer eerder geopende advertenties',
        viewedListingsTooltip: 'Laat in zoekresultaten zien welke advertenties je eerder al hebt geopend.',
        viewedListingBadge: 'Bekeken',
        viewedListingBadgeUndo: 'Niet bekeken',
        viewedListingBadgeUndoTooltip: 'Markeer als niet bekeken',
        viewedListingsClearButton: 'Wis markeringen',
        viewedListingsClearButtonAriaLabel: 'Wis alle opgeslagen bekeken advertenties',
        viewedListingsClearedToast: 'Alle bekeken-markeringen zijn gewist.',
        viewedListingRemovedToast: 'Deze advertentie is niet meer gemarkeerd als bekeken.',
        newSinceVisitLabel: 'Toon wat nieuw is sinds je vorige bezoek',
        newSinceVisitTooltip: 'Open je een zoekopdracht opnieuw en staat die op Datum (nieuw-oud), dan zie je met een lijn tot waar de advertenties nieuw zijn. Dat kan alleen als je Topadvertenties verbergt. Je bezoeken blijven op dit apparaat.',
        visitsClearButton: 'Wis bezoeken',
        visitsClearedToast: 'Je bezoeken zijn gewist.',
        visitLineNew: time => ['Je bent weer bij', `Vanaf hier niets nieuws sinds ${time}`],
        visitLineNothingNew: time => ['Je bent nog bij', `Niets nieuws sinds ${time}`],
        visitYesterday: time => `gisteren ${time}`,
        sellerVerificationLabel: 'Verkoper-check',
        sellerVerificationTooltip: 'Toont op een advertentiepagina wat er van deze verkoper gecontroleerd is, en net zo duidelijk wat niet.',
        sellerVerificationTitle: 'Verkoper-check',
        sellerVerificationSource: siteName => `Cleanplaats · gegevens van ${siteName}`,
        sellerVerificationChecks: {
            bankAccount: 'Bankrekening',
            phoneNumber: 'Telefoonnummer',
            identification: 'Identiteitsbewijs',
            // The business register differs per country: the KvK in the
            // Netherlands, the KBO in Belgium.
            smbVerified: is2dehands ? 'Ondernemingsnummer' : 'KvK-nummer'
        },
        sellerVerificationCheckedSuffix: 'gecontroleerd',
        sellerVerificationUncheckedSuffix: 'niet gecontroleerd',
        sellerVerificationSummaryAll: 'Alles gecontroleerd',
        sellerVerificationSummaryPartial: (done, total) => `${done} van de ${total} gecontroleerd`,
        sellerVerificationSummaryNone: 'Niets gecontroleerd',
        sellerVerificationReviews: (rating, count) => `${rating} van de 5, ${count} beoordeling${count === 1 ? '' : 'en'}`,
        sellerVerificationNoReviews: 'Nog geen beoordelingen',
        sellerVerificationAdvice: 'Betaal via de site en houd het gesprek op de site.',
        sellerAgeWarningLabel: 'Waarschuwing voor nieuwe verkoperaccounts',
        sellerAgeWarningTooltip: 'Toont op een advertentiepagina een waarschuwing als het verkopersaccount jonger is dan jouw ingestelde grens.',
        sellerAgeWarningThresholdLabel: 'Waarschuwen onder',
        sellerAgeWarningThresholdValueAriaLabel: 'Drempelwaarde voor waarschuwing nieuwe verkoperaccounts',
        sellerAgeWarningThresholdUnitAriaLabel: 'Drempeleenheid voor waarschuwing nieuwe verkoperaccounts',
        sellerAgeWarningThresholdUnits: {
            days: 'dagen',
            weeks: 'weken',
            months: 'maanden',
            years: 'jaar'
        },
        sellerAgeWarningToastTitle: 'Nieuw verkoperaccount',
        sellerAgeWarningToastMessage: (sellerName, sellerAgeText, thresholdLabel) => `${sellerName} zit pas ${sellerAgeText}. Jouw grens staat op ${thresholdLabel}. Verberg verkoper via de knop onder de naam.`,
        preferencesLabel: 'Voorkeuren',
        backLabel: 'Terug',
        preferencesIntro: '',
        expandPanelOnPageLoadLabel: 'Paneel uitklappen bij openen pagina',
        expandPanelOnPageLoadTooltip: 'Uit: het paneel start bij elke pagina ingeklapt (behalve de allereerste keer). Aan: onthoudt of het paneel uit- of ingeklapt was.',
        settingsTransferLabel: 'Instellingen overzetten',
        settingsTransferTooltip: 'Sla je filters, voorkeuren en alles wat je verborgen hebt op als bestand. Op een andere computer zet je ze met Importeren terug. Wat je daar al verborgen had, blijft staan.',
        settingsExportButton: 'Exporteren',
        settingsImportButton: 'Importeren',
        settingsExportedToast: 'Je instellingen zijn opgeslagen als bestand.',
        settingsImportedToast: added => added > 0
            ? `Instellingen geïmporteerd, ${added} ${added === 1 ? 'blokkade' : 'blokkades'} toegevoegd.`
            : 'Instellingen geïmporteerd.',
        settingsImportFailedToast: 'Dit bestand kan Cleanplaats niet lezen. Kies een bestand dat je met Exporteren hebt gemaakt.',
        showUpdatePopupsLabel: 'Toon updatemeldingen',
        showUpdatePopupsTooltip: "Toon na een update van Cleanplaats een 'Wat is er nieuw?'-pop-up.",
        updatePopupDontShowAgainLabel: 'Laat dit niet meer zien bij volgende updates',
        updatePopupEyebrow: 'Nieuwe update',
        updatePopupTitle: version => `Wat is er nieuw? (${version})`,
        updatePopupCloseButton: 'Top, bedankt',
        updatePopupThanksToast: version => `Veel plezier met ${version}`,
        updatePopupFallback: {
            intro: 'Cleanplaats heeft een nieuwe update gekregen met verbeteringen en onderhoud aan de extensie.',
            highlights: [
                'Diverse verbeteringen en fixes voor de huidige resultaatpagina’s.',
                'Kleine verfijningen aan het paneel en de filtering.',
                'Onderhoudswerk om Cleanplaats stabiel te houden op nieuwe sitewijzigingen.'
            ],
            note: 'Zie je een probleem of heb je een idee? Gebruik de GitHub-link in het paneel.'
        },
        onboardingTitle: 'Welkom bij Cleanplaats!',
        onboardingSteps: [
            'Cleanplaats verwijdert automatisch advertenties en promotionele content',
            'Gebruik het configuratiescherm rechtsonder om de filtering aan te passen. Je opent en sluit het paneel via het pijltje bovenin.',
            'Bekijk statistieken over verborgen items in het configuratiescherm'
        ],
        onboardingButton: 'Aan de slag!',
        onboardingCloseAriaLabel: 'Welkomstbericht sluiten',
        darkModeLabel: 'Donkere modus',
        darkModeTooltip: `Schakelt een donker thema in voor ${is2dehands ? '2dehands' : 'Marktplaats'} en het Cleanplaats-paneel. Experimenteel: werkt meestal goed, maar zet het uit als iets slecht leesbaar is.`,
        resultsPerPageLabel: 'Resultaten per pagina',
        defaultSortLabel: 'Standaard sortering',
        sortOptions: {
            standard: 'Standaard',
            date_new_old: 'Nieuw eerst',
            date_old_new: 'Oud eerst',
            price_low_high: 'Prijs ↑',
            price_high_low: 'Prijs ↓',
            distance: 'Afstand'
        },
        statsTitle: 'Verborgen items',
        statsTop: 'Top:',
        statsDagtoppers: is2dehands ? 'Topzoekertjes:' : 'Dagtoppers:',
        statsBusiness: 'Bedrijf:',
        statsStickers: 'Stickers:',
        statsReserved: 'Gereserveerd:',
        statsBids: 'Met biedingen:',
        statsUserBlocked: 'Door jou verborgen:',
        statsOther: 'Reclamebanners:',
        peekStart: count => count === 1 ? 'Bekijk de verborgen advertentie' : `Bekijk de ${count} verborgen advertenties`,
        peekStop: 'Verberg ze weer',
        peekLabel: reason => reason ? `Verborgen: ${reason}` : 'Verborgen',
        peekReasons: {
            topAd: 'topadvertentie', dagtopper: is2dehands ? 'topzoekertje' : 'dagtopper', business: 'bedrijf', sticker: 'sticker',
            reserved: 'gereserveerd', bids: 'al op geboden', seller: 'verkoper', word: 'woord',
            listing: 'door jou', category: 'categorie'
        },
        // Under their own heading, so the rows only have to say what kind.
        manageSectionTitle: 'Door jou verborgen',
        manageTerms: 'Termen',
        manageSellers: 'Verkopers',
        manageBlockedListings: 'Advertenties',
        manageCategories: 'Categorieën',
        categoriesModalTitle: 'Verborgen categorieën',
        categoriesBlockedLabel: 'Verborgen',
        categoriesEmpty: 'Geen categorieën verborgen',
        categoriesInResultsLabel: 'In deze zoekresultaten',
        categoriesInFeedLabel: 'Op de homepage',
        categoriesOnPageCount: n => `${n} op deze pagina`,
        categoriesInSearchCount: n => `${n} in de hele zoekopdracht`,
        categoriesPickLabel: 'Kies een categorie',
        categoriesMainPlaceholder: 'Kies een hoofdcategorie',
        categoriesSubsLabel: 'Subcategorieën',
        categoriesSubAlreadyHidden: 'verborgen',
        categoriesOptionHidden: name => `${name} (verborgen)`,
        categoriesLoading: 'Categorieën laden…',
        categoriesMainFailed: 'Categorieën laden lukte niet',
        categoriesSubsFailed: 'Subcategorieën laden lukte niet.',
        categoriesSubsNone: 'Deze categorie heeft geen subcategorieën.',
        categoriesRetry: 'Opnieuw proberen',
        categoriesFilterPlaceholder: 'Zoek een subcategorie',
        categoriesFilterNone: q => `Geen subcategorie met "${q}".`,
        categoriesTickedCount: n => `${n} aangevinkt`,
        categoriesClearTicks: 'Wissen',
        categoriesHideButton: 'Verbergen',
        categoriesPickFirst: 'Kies eerst een categorie',
        categoriesTickFirst: 'Vink aan wat je wilt verbergen',
        categoriesHideSubsButton: n => (n === 1 ? '1 subcategorie verbergen' : `${n} subcategorieën verbergen`),
        categoriesHideWhole: name => `Heel ${name} verbergen`,
        categoriesOrHideWhole: name => `Of verberg heel ${name}`,
        categoriesHelp: 'Advertenties uit verborgen categorieën verdwijnen uit je zoekresultaten en van de homepage.',
        categoryToastHidden: name => `Advertenties uit ${name} zijn nu verborgen.`,
        categoryToastShown: name => `Advertenties uit ${name} worden weer getoond.`,
        categoryToastHiddenMany: (n, parent) => (parent
            ? `${n} subcategorieën uit ${parent} zijn nu verborgen.`
            : `Advertenties uit ${n} categorieën zijn nu verborgen.`),
        categoryToastShownMany: (n, parent) => (parent
            ? `${n} subcategorieën uit ${parent} worden weer getoond.`
            : `Advertenties uit ${n} categorieën worden weer getoond.`),
        termsModalTitle: 'Verborgen termen',
        termsTitleSectionLabel: 'In titels',
        termsDescriptionSectionLabel: 'In beschrijvingen',
        termsEmpty: 'Geen termen toegevoegd',
        unhideButton: 'Opheffen',
        termInputPlaceholder: 'Voer een term in',
        termInputHelp: 'Advertenties worden verborgen als deze term in de titel voorkomt.',
        descriptionTermsEmpty: 'Geen termen toegevoegd',
        descriptionTermInputPlaceholder: 'Voer een term in',
        descriptionTermInputHelp: 'Advertenties worden verborgen als deze term in de beschrijving voorkomt.',
        addButton: 'Toevoegen',
        closeButton: 'Sluiten',
        sellersModalTitle: 'Verborgen verkopers',
        sellersEmpty: 'Geen verkopers toegevoegd',
        sellerInputPlaceholder: 'bijv. Catawiki',
        sellerInputHelp: "Wil je meerdere namen tegelijk toevoegen? Scheid ze dan met komma's of puntkomma's.",
        hideSellerButton: 'Verkoper verbergen',
        hiddenSellerButton: 'Verkoper verborgen',
        hideSellerButtonAriaLabel: 'Verberg deze verkoper',
        feedSellerLookingUp: 'Verkoper opzoeken…',
        feedSellerLookupFailed: 'Mislukt, probeer opnieuw',
        feedSellerConfirm: 'Alle advertenties van deze verkoper verbergen?',
        feedSellerHintTitle: 'Verkoper verbergen? Klik op het oog.',
        feedSellerHintBody: 'Dan blijven alle advertenties van die verkoper weg uit Voor jou en In je buurt.',
        feedPauseText: (hidden, count) => `Cleanplaats heeft ${hidden} van de laatste ${count} advertenties verborgen, daarom is het laden gepauzeerd.`,
        feedPauseResume: 'Verder laden',
        blockedListingsModalTitle: 'Verborgen advertenties',
        blockedListingsEmpty: 'Geen advertenties verborgen',
        hideListingButton: 'Verberg advertentie',
        hiddenListingButton: 'Advertentie verborgen',
        hideListingButtonAriaLabel: 'Verberg deze advertentie',
        galleryMenuButton: 'Verbergen',
        galleryMenuHideListing: 'Advertentie verbergen',
        galleryMenuSellerDetail: sellerName => `Alle advertenties van ${sellerName}`,
        galleryMenuSellerLoading: 'Verkoper laden…',
        toastUndoButton: 'Ongedaan maken',
        listingToastHidden: (title) => `"${title}" is nu verborgen.`,
        listingToastShown: (title) => `"${title}" is weer zichtbaar.`,
        blacklistToastHint: 'Beheer verborgen verkopers via het paneel',
        blacklistToastHiddenSuffix: 'verborgen',
        blacklistToastHiddenPluralSuffix: 'verkopers verborgen',
        blacklistToastShownSuffix: 'niet meer verborgen',
        blacklistToastShownHint: 'Deze verkoper is weer zichtbaar in de resultaten',
        termToastHidden: term => `Alle advertenties met de term '${term}' zijn nu verborgen.`,
        termToastShown: term => `Advertenties met de term '${term}' worden weer getoond.`,
        descriptionTermToastHidden: term => `Advertenties met '${term}' in de beschrijving zijn nu verborgen.`,
        descriptionTermToastShown: term => `Advertenties met '${term}' in de beschrijving worden weer getoond.`,
        searchLoading: 'Advertenties laden…',
        emptyPageText: 'Alle advertenties op deze pagina zijn verborgen door Cleanplaats.',
        emptyPageFindNext: 'Zoek volgende pagina met zichtbare advertenties',
        emptyPageSearching: 'Zoeken…',
        emptyPageNotFound: 'Geen pagina met zichtbare advertenties gevonden.',
        emptyPageSearchUnavailable: 'Zoeken lukt niet voor deze zoekopdracht.',
        emptyPageSearchingPhrases: [
            'Pagina\'s afstruinen…',
            'Oplichters overslaan…',
            'Hier misschien? Nee...',
            'Zoeken naar koopjes…',
            'Tweedehands goud zoeken…',
            'Door de zooi heen ploegen…',
            is2dehands ? 'Zoekertjes afzoeken…' : 'Marktplaatsen afzoeken…',
            'Even verder kijken…',
            'Denk, denk, denk, ideetje!…',
            'Spulletjes scannen…'
        ],
        emptyPageFound: '🎯 Gevonden! Pagina laden…',
        emptyPageToast: 'De pagina is leeg omdat deze helemaal uit advertenties bestond! Probeer een volgende pagina of wijzig de filters.',
        fewResultsToast: (visible, hidden) => `Er ${visible === 1 ? 'is' : 'zijn'} nog ${visible} ${visible === 1 ? 'resultaat' : 'resultaten'} over nadat Cleanplaats ${hidden} ${hidden === 1 ? 'advertentie' : 'advertenties'} heeft verwijderd.`,
        sellerAgeFallbackName: 'Deze verkoper',
        blockSellerConfirm: sellerName => `Wil je alle advertenties van ${sellerName} verbergen?`,
        panelToggleAriaLabel: 'Paneel inklappen of uitklappen',
        welcomeToast: removed => (removed > 0 ? `Cleanplaats is actief (${removed} items verborgen)` : 'Cleanplaats is actief'),
        // The other strings about searches are in content/alerts.js.
        alertsManageButton: 'Mijn zoekopdrachten',
        alertsPromoWebsite: 'Bekijk ze op cleanplaats.com',
        alertsPromoNoAlerts: 'Nog niets ingesteld',
        alertsPromoStopped: 'Er loopt nu niets',
        alertsPromoActiveCount: n => `${n} actief`,
        alertsPromoNewMatches: n => `${n} nieuw`,
        alertsPromoAriaLabel: 'Mijn zoekopdrachten openen op cleanplaats.com',
        alertsPromoAriaLabelWithNew: n => `Mijn zoekopdrachten openen op cleanplaats.com, ${n} nieuwe advertentie${n === 1 ? '' : 's'} gevonden`
    };
}

var CLEANPLAATS = {
    settings: {
        removeTopAds: true,
        removeDagtoppers: true,
        removePromotedListings: true,
        removeOpvalStickers: true,
        removeReservedListings: false,
        removeListingsWithBids: false,
        removeFavoriteRelatedAds: false,
        showViewedListingsIndicator: false,
        // The line under what is new in a search, see content/visits.js.
        showNewSinceVisit: true,
        sellerAgeWarningEnabled: false,
        sellerAgeWarningThresholdValue: 3,
        sellerAgeWarningThresholdUnit: 'days',
        sellerVerificationPanelEnabled: true,
        darkMode: false,
        blacklistedSellers: [],
        blacklistedTerms: [],
        blacklistedDescriptionTerms: [],
        blockedListings: [],
        // Whole main categories or subcategories, see content/categories.js.
        blockedCategories: [],
        resultsPerPage: 30,
        defaultSortMode: 'standard',
        expandPanelOnPageLoad: false,
        showUpdatePopups: true,
        // What the server last said about someone's searches, so the card can
        // tell without a request on every page. Null without a login.
        alertsSummary: null
    },

    stats: {
        topAdsRemoved: 0,
        dagtoppersRemoved: 0,
        promotedListingsRemoved: 0,
        opvalStickersRemoved: 0,
        reservedRemoved: 0,
        bidListingsRemoved: 0,
        userBlockedRemoved: 0,
        otherAdsRemoved: 0,
        totalRemoved: 0
    },

    observers: {
        mutation: null,
        ads: null,
        webchat: null,
        sellerAge: null
    },

    runtime: {
        lastSellerAgeWarningKey: '',
        sellerAgeCheckTimer: 0,
        cleanupTimer: 0,
        lastCleanupAt: 0,
        viewedListings: {},
        // itemId -> sellerId, learned from the page's own search payloads. See
        // the seller identity section above.
        sellerIdsByListingId: {},
        // itemId -> priceInfo.priceType, from the same payloads. Only MIN_BID
        // and FAST_BID listings can carry a bid, so this is what decides which
        // cards the bid filter looks up. See content/bid-listings.js.
        priceTypesByListingId: {},
        // itemId -> what a photo-grid card does not show: seller name,
        // reserved, sticker, description. See getListingFactsFromApi().
        listingFactsById: {},
        // first photo's id -> itemId, for the cards that carry no link. See
        // getListingItemIdFromImage().
        listingIdsByImageId: {},
        // Whether the homepage feed's own sessionStorage cache has been read,
        // see indexHomepageFeedCache().
        feedCacheIndexed: false,
        // The category facet of the search on screen: { id, label, parentId,
        // count }, from __NEXT_DATA__ or, once the page fetches, the bridge.
        searchCategories: null,
        searchCategoriesFromBridge: false,
        // The main categories of this site, and subcategories per main
        // category, for the pickers in the categories modal.
        categoryTree: { main: null, sub: {} },
        // The photo-grid card menu that is open, if any. See
        // toggleGalleryCardMenu().
        galleryCardMenu: null,
        // The bid filter's cache and its work in progress, see
        // content/bid-listings.js. `checked` is the part that is persisted.
        listingBids: {
            checked: { yes: {}, no: {}, fail: {} },
            // itemId -> path still to ask, and the ids being asked right now.
            queue: new Map(),
            inFlight: new Set(),
            controller: null,
            // Set when the site refuses us; see CLEANPLAATS_BID_BACKOFF_MIN_MS.
            pausedUntil: 0,
            refusedUntil: 0,
            backoffMs: 0,
            persistTimer: 0,
            // The ad page whose own bids were last recorded.
            detailPagePath: ''
        },
        searchBridgeListening: false,
        // The __NEXT_DATA__ element whose ads were read, see indexApiListingsFromNextData().
        indexedNextData: null,
        // See isPageHydrated().
        pageHydrated: false,
        // How many feed cards there were when "Verder laden" was clicked. See
        // updateFeedPause().
        feedResumedAt: 0,
        // The ads of blocked sellers, which is how the homepage feed gets
        // matched. See content/feed-sellers.js.
        sellerAds: { ads: {}, picked: {}, quickAt: {}, fullAt: {}, sizes: {}, chains: {}, resolved: new Map() },
        sellerAdsRefreshing: false,
        sellerAdsFailedAt: 0,
        // Until when another tab is at work on them, see withSellerAdsLock().
        sellerAdsBusyUntil: 0,
        // The version of the stored copy this tab has, null before it has any,
        // the save that waits to go out, and the lease this tab holds on the
        // copy, if any. See syncSellerAds() and withSellerAdsLock().
        sellerAdsVersion: null,
        sellerAdsSaveTimer: 0,
        sellerAdsLeaseToken: '',
        // Sent along with every save so storage.onChanged can tell this tab's
        // own writes from another tab's. See applySettingsFromOtherTab().
        settingsWriterId: Math.random().toString(36).slice(2) + Date.now().toString(36),
        detailPageSeller: null,
        sellerVerificationProfiles: {},
        sellerVerificationTimer: 0,
        // key identifies the seller the panel was last built for; status is
        // idle | pending | ready | empty. Kept together so a half finished
        // request cannot be mistaken for a finished one.
        sellerVerification: { key: '', status: 'idle', profile: null }
    },

    featureFlags: {
        showStats: true,
        autoCollapse: false,
        firstRun: true
    },

    panelState: {
        isCollapsed: false,
        hasShownWelcomeToast: false,
        hasSeenFeedSellerHint: false,
        lastSeenVersion: '',
        activeView: 'filters',
        statsExpanded: false
    }
};

var CLEANPLAATS_UPDATE_NOTES_NL = {
    '3.2.1': {
        intro: 'Verbeterd in deze versie:',
        highlights: [
            'Met de terugknop van je browser kom je weer gewoon terug op de vorige pagina.',
            'Verkopers die je hebt verborgen, blijven nu ook weg uit In je buurt als ze veel advertenties hebben.',
            'Bladeren met 50 of 100 resultaten per pagina gaat sneller.',
            'De tellers in het paneel kloppen weer met wat er op de pagina is verborgen.',
            'De lijsten met wat je hebt verborgen passen nu ook op een klein scherm.'
        ],
        note: 'Werkt er iets niet goed? Laat het weten via info@cleanplaats.com, dan lossen we het op.'
    },
    '3.2.0': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Het paneel heeft een nieuw uiterlijk, in de stijl van cleanplaats.com.',
            'Bekijk met één klik welke advertenties op een pagina zijn verborgen, en waarom.',
            'Je zoekopdrachten beheer je voortaan op cleanplaats.com. Je opent ze vanuit het paneel.',
            'Log je in op een ander apparaat, dan neemt dat je geblokkeerde verkopers, woorden en advertenties over.',
            '50 of 100 resultaten per pagina werkt weer goed. Vaak kreeg je er maar 30.',
            'Geblokkeerde woorden en de verkoper-check werken nauwkeuriger.'
        ],
        note: 'Werkt er iets niet goed? Laat het weten via info@cleanplaats.com, dan lossen we het op.'
    },
    '3.1.0': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Meldingen van je zoekopdrachten kunnen nu ook per e-mail. Zet het aan bij Zoekopdrachten > Meldingen. Telegram blijft gewoon werken.',
            'Premium gratis proberen kan nu ook zonder Telegram.',
            'De filters en verbergknoppen werken weer in de nieuwe weergaven bij auto\'s.',
            'Verborgen verkopers blijven nu ook echt weg op de homepage als je 50 resultaten per pagina gebruikt.',
            'De donkere modus blijft staan zoals jij hem instelt, ook als je wisselt tussen Marktplaats en 2dehands.',
            'Aangepaste filters bij een zoekopdracht blijven nu goed bewaard.'
        ],
        note: 'Werkt er iets niet goed? Laat het weten via info@cleanplaats.com, dan lossen we het op.'
    },
    '3.0.4': {
        intro: 'Nieuw in deze versie',
        highlights: [
            'Als de site de paginanavigatie niet kan laden, begint de gekozen pagina na je klik meteen te laden.',
            'Bij 50 of 100 resultaten per pagina kun je weer doorbladeren in de advertenties van een verkoper zonder op dezelfde pagina te blijven hangen.',
            'Verbergen je filters alle advertenties op een pagina? Ook bij 50 of 100 resultaten brengt de zoekknop je nu naar de eerstvolgende pagina met zichtbare advertenties.'
        ],
        note: null
    },
    '3.0.3': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Met 50 of 100 resultaten per pagina toont pagina 2 nu echt de volgende advertenties, en niet opnieuw die van pagina 1.'
        ],
        note: null
    },
    '3.0.2': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Ga je terug naar de beginpagina, dan kom je weer uit bij de advertenties waar je was. Geen lege grijze of zwarte vakken meer.',
            'Scroll je onderaan de beginpagina weer omhoog, dan houden nieuwe advertenties je niet meer bij de onderkant vast.'
        ],
        note: null
    },
    '3.0.1': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Ga je terug naar de beginpagina, dan laden de advertenties weer gewoon, in plaats van lege grijze of zwarte vakken.'
        ],
        note: null
    },
    '3.0.0': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Verberg meerdere subcategorieën tegelijk: vink ze aan in de lijst en verberg ze in één keer.',
            'Zoekopdrachten met een plus, zoals VU+ of C++, houden nu hun plus.'
        ],
        note: null
    },
    '2.2.9': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Verberg hele categorieën, zoals Boeken of alleen Vinyl Singles. Kies Categorieën onder "Door jou verborgen" in het paneel. Het werkt in je zoekresultaten en op de homepage bij Voor jou en In je buurt.',
            'Zet je instellingen over naar een andere computer: Voorkeuren > Instellingen overzetten.'
        ],
        note: null
    },
    '2.2.8': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Heeft een zoekopdracht weinig echte resultaten, dan vult Marktplaats die aan met advertenties die er alleen op lijken. Wil je die niet als melding krijgen? Haal bij je zoekopdracht het vinkje weg bij "Suggesties zonder je zoekwoorden".',
            'Bij Filters van een zoekopdracht betekent een vinkje nu: wel tonen. Haal het vinkje weg bij wat je niet wilt zien. Je instellingen blijven hetzelfde.',
            'Lukt iets niet bij je zoekopdrachten, dan zie je nu waarom.'
        ],
        note: null
    },
    '2.2.7': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Je kunt een zoekopdracht nu bewerken in plaats van opnieuw maken.',
            'Een zoekterm is niet meer nodig: je kunt ook op alleen een categorie zoeken.'
        ],
        note: null
    },
    '2.2.6': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Haal meer uit Zoekopdrachten met Premium: 5 tegelijk, en we controleren ze elke 5 minuten. Onder Abonnement kun je het eerst 7 dagen gratis proberen.',
            'Filteren blijft gratis, net als één zoekopdracht tegelijk. Die controleren we nu elke 30 minuten in plaats van elke 15.',
            'Je kunt je account voor Zoekopdrachten nu zelf verwijderen, onder Mijn account.'
        ],
        note: null
    },
    '2.2.5': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'In je buurt: woont er een geblokkeerde verkoper met duizenden advertenties bij je in de buurt, dan stopt het laden nu na een paar pagina\'s in plaats van eindeloos door te gaan. Met "Verder laden" ga je verder.',
            'Had je verkopers geblokkeerd en meerdere tabbladen van Marktplaats open, dan kon je browser traag worden. Dat is opgelost.',
            'Firefox: Zoekopdrachten vragen nu eerst je toestemming, omdat ze via de server van Cleanplaats lopen.'
        ],
        note: null
    },
    '2.2.4': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Je filters werken nu ook als je zoekresultaten bekijkt als Foto\'s.',
            'In de Foto\'s-weergave verberg je een advertentie of verkoper via het oogje op de foto. Op de computer verschijnt het als je met de muis over de advertentie gaat.',
            'Per ongeluk iets verborgen? Klik op Ongedaan maken in de melding onderin.',
            'Fix: heb je een verkoper met heel veel advertenties geblokkeerd, dan verdwenen alleen hun nieuwste advertenties van de startpagina. Verder naar beneden kwamen ze weer tevoorschijn. Nu blijven ze ook daar verborgen, hoe ver je ook scrolt.'
        ],
        note: null
    },
    '2.2.3': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Op een advertentiepagina kun je nu ook de advertentie zelf verbergen, naast de verkoper. Hij verdwijnt dan ook uit je zoekresultaten.',
            // Direct kopen and the "Moet nu weg" label only exist on Marktplaats.
            ...(isMarktplaatsSite() ? [
                'Bij een nieuwe zoekopdracht kun je kiezen voor alleen advertenties met Direct kopen.',
                'Het filter Opvalstickers verbergt nu ook advertenties met een "Moet nu weg"-label.'
            ] : []),
            'De filters zijn opgesplitst in Reclame verbergen en Zoekresultaten. Bij Verborgen items zie je nu alleen het totaal, klik erop voor de aantallen per filter.',
            'Zoek je met een prijs van 0, bijvoorbeeld voor gratis spullen, dan blijft die 0 nu in de prijsvakjes staan.'
        ],
        note: null
    },
    '2.2.2': {
        intro: 'Nieuw in deze versie:',
        highlights: [
            'Verborgen verkopers blijven nu ook weg uit Voor jou en In je buurt op de homepage.',
            'Zie je daar toch nog een advertentie van een verborgen verkoper? Klik op het oog linksboven op die advertentie en al hun advertenties verdwijnen. Met hetzelfde oog verberg je ook een nieuwe verkoper.',
            'Nieuwe filter "Advertenties met biedingen": verbergt advertenties waar al een bod op staat.',
            'Meer trackers geblokkeerd.'
        ],
        note: null
    },
    '2.2.1': {
        intro: 'Cleanplaats 2.2.1 toont wat er níet van een verkoper is gecontroleerd, en houdt geblokkeerde verkopers echt weg.',
        highlights: [
            'Nieuw: de Verkoper-check bij een advertentie toont of bankrekening, telefoonnummer en identiteit van de verkoper zijn gecontroleerd. Uit te zetten via Voorkeuren.',
            'Fix: geblokkeerde verkopers kwamen soms terug, bijvoorbeeld op pagina 2 of in een ander tabblad. Ze blijven nu weg.',
            'Fix: verkopers verbergen en de waarschuwing voor nieuwe accounts werken weer op advertentiepagina\'s.',
            'Verder: betaalde advertenties flitsen niet meer voorbij, en een zoekopdracht vanaf een subcategorie zoekt alleen daarin.'
        ],
        note: null
    },
    '2.2.0': {
        intro: 'Cleanplaats 2.2.0 draait om Zoekopdrachten: je stelt er nu meteen categorie, prijs en afstand voor in, en ze werken voortaan ook op 2dehands en 2ememain.',
        highlights: [
            'Nieuw: onder de zoekterm staat "Categorie, prijs en afstand". Kies daar een categorie, een prijs vanaf en tot en een postcode met een afstand eromheen. Terwijl je kiest zie je hoeveel advertenties je zoekopdracht op dit moment vindt, dus je weet voordat je hem aanzet of hij scherp genoeg staat.',
            'Zoekopdrachten werken nu ook op 2dehands en 2ememain, op 2ememain helemaal in het Frans. Je account blijft één account, en je overzicht toont de zoekopdrachten van alle drie de sites bij elkaar.',
            'Fix: maakte je een zoekopdracht vanaf een categoriepagina, dan kon je zoekterm wegvallen en liep hij over de hele categorie in plaats van over wat je zocht. Cleanplaats leest je zoekterm en categorie nu op één manier, ook nadat je de categorie hebt gewist.',
            'Verder: het logo en het welkomstvenster blijven leesbaar in donkere modus, en een blacklist-term met aanhalingstekens erin is weer uit de lijst te halen.'
        ],
        note: 'Verfijnen en de zoekopdrachten op 2dehands en 2ememain zijn splinternieuw. Werkt er iets niet zoals je verwacht, of mis je een filter? Mail naar info@cleanplaats.com, elk bericht komt bij de maker terecht.'
    },
    '2.1.6': {
        intro: 'Cleanplaats 2.1.6 introduceert Zoekopdrachten: sla een zoekopdracht op en krijg een bericht in Telegram zodra er een nieuwe advertentie voor verschijnt, ook als je browser dicht is.',
        highlights: [
            'Nieuwe knop "Zoekopdrachten" bovenin het paneel. Zoek iets op Marktplaats en klik erop: je zoekterm staat al ingevuld, en de categorie, locatie en afstand van je huidige zoekresultaten gaan automatisch mee.',
            'Meldingen komen binnen via Telegram, dus ook als je browser dicht is of je computer uit staat. Je koppelt Telegram eenmalig met een code van 6 cijfers die je van de bot krijgt, of door de QR-code te scannen met je telefoon.',
            'Je Cleanplaats-filters gelden ook voor je meldingen: dagtoppers, gereserveerde advertenties, opvalstickers en je geblokkeerde verkopers en woorden worden er automatisch uitgehouden. Top- en bedrijfsadvertenties krijg je nooit als melding.',
            'Gratis laat je één zoekopdracht lopen, die elke 15 minuten wordt gecontroleerd. Koppel je geen Telegram, dan blijft hij de eerste dag gewoon draaien en zie je gevonden advertenties in het overzicht; daarna staat hij stil totdat je alsnog koppelt.'
        ],
        note: 'Zoekopdrachten is net gelanceerd. Werkt er iets niet zoals je verwacht, of mis je iets? Mail naar info@cleanplaats.com, elk bericht komt bij de maker terecht.'
    },
    '2.1.5': {
        intro: 'Cleanplaats 2.1.5 lost een sorteerbug op en maakt de statistieken en de "zoek volgende pagina"-knop betrouwbaarder.',
        highlights: [
            'Fix: de standaard sortering kon terugspringen naar "Standaard" of vastlopen op een verkeerde volgorde. Sorteren via het paneel of via Marktplaats zelf werkt nu weer consistent.',
            'Fix: "Zoek volgende pagina met zichtbare advertenties" stuurde je bij sommige zoekopdrachten (met een zoekterm binnen een categorie, of een niet-standaard sortering) naar een verkeerde pagina. Dit werkt nu betrouwbaar, en je krijgt een duidelijke melding als zoeken niet mogelijk is.',
            'De statistieken tonen nu aparte tellingen voor "Gereserveerd" en "Door jou verborgen", in plaats van dat deze werden opgeteld bij "Overig". Het totaal klopt hierdoor weer.',
            'Met de filter "Bedrijfsadvertenties" aan werden advertenties met een "Bezoek website"-link al verborgen, maar advertenties van zakelijke verkopers zonder die link werden gemist. Deze worden nu ook verborgen.'
        ],
        note: null
    },
    '2.1.4': {
        intro: 'Cleanplaats 2.1.4 is een kleine onderhoudsupdate.',
        highlights: [
            'Fix: de Marktplaats-pagina kon vastlopen op mobiele schermformaten. Dit is opgelost.',
            'Fix: de knop "Verberg verkoper" werkte niet meer doordat Marktplaats de opmaak van advertenties had aangepast. Dit werkt nu weer.',
            'Fix: gereserveerde advertenties werden bij sommige zoekresultaten niet altijd verborgen, ook al stond de filter "Gereserveerde" aan. Dit is nu opgelost.',
            'Fix: een nieuw soort advertentie liet een leeg wit vakje achter in het rasteroverzicht. Dit wordt nu verborgen.'
        ],
        note: null
    },
    '2.1.3': {
        intro: 'Cleanplaats 2.1.3 lost een belangrijk Firefox-probleem op.',
        highlights: [
            'Firefox-fix: het ingestelde aantal resultaten per pagina werd in Firefox genegeerd (er werden altijd 30 resultaten getoond). Dit werkt nu net als in Chrome.'
        ],
        note: null
    },
    '2.1.2': {
        intro: 'Cleanplaats 2.1.2 laat je individuele advertenties verbergen. Handig als je een bepaalde aanbieding niet meer wil zien zonder de hele verkoper te blokkeren.',
        highlights: [
            'Nieuwe knop "Verberg advertentie" op elke zoekresultaat: verberg een specifieke advertentie met één klik, zonder de verkoper te blokkeren.',
            'Verborgen advertenties beheer je via "Beheer verborgen advertenties" in het paneel: zie alle verborgen advertenties en zet ze eenvoudig terug.',
            'Firefox-fix: de ingestelde standaard sortering werd bij Firefox niet altijd correct toegepast. Dit werkt nu betrouwbaar.',
            'Donkere modus: de banner "Zoek volgende pagina" was slecht leesbaar in dark mode. Dit is nu opgelost.'
        ],
        note: null
    },
    '2.1.1': {
        intro: 'Cleanplaats 2.1.0 voegt een handige knop toe om snel de volgende pagina met zichtbare advertenties te vinden.',
        highlights: [
            'Staat een hele pagina vol met gefilterde advertenties? Er verschijnt nu automatisch een banner met de knop "Zoek volgende pagina met zichtbare advertenties". Cleanplaats scant de volgende pagina\'s en springt direct naar de eerste pagina met iets te zien.'
        ],
        note: null
    },
    '2.0.9': {
        intro: 'Cleanplaats 2.0.9 breidt de blacklist uit met beschrijvingen, voegt een bekeken-indicator toe en verbetert de donkere modus.',
        highlights: [
            'Blacklist-termen werken nu ook op advertentiebeschrijvingen. Voeg termen toe via "Beheer blacklist-termen" onder het kopje "In beschrijvingen".',
            'Bekeken advertenties krijgen een subtiele indicator zodat je ze makkelijker herkent. Dit kun je in- of uitschakelen via Voorkeuren.',
            'De donkere modus dekt nu ook de "Direct kopen"-pagina correct af.'
        ],
        note: 'Wil je advertenties met bepaalde woorden in de beschrijving verbergen? Voeg ze toe via "Beheer blacklist-termen".'
    }
};

var CLEANPLAATS_UPDATE_NOTES_FR = {
    '3.2.1': {
        intro: 'Améliorations de cette version :',
        highlights: [
            'Le bouton Retour de votre navigateur vous ramène de nouveau à la page précédente.',
            'Les vendeurs masqués qui ont beaucoup d’annonces n’apparaissent plus dans « Près de chez vous ».',
            'Parcourir les pages avec 50 ou 100 résultats est plus rapide.',
            'Les compteurs du panneau correspondent de nouveau à ce qui est masqué sur la page.',
            'Les listes de ce que vous avez masqué tiennent maintenant aussi sur un petit écran.'
        ],
        note: 'Quelque chose ne fonctionne pas bien ? Écrivez à info@cleanplaats.com et nous le corrigerons.'
    },
    '3.2.0': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Le panneau a un nouveau look, dans le style de cleanplaats.com.',
            'Voyez en un clic quelles annonces d’une page sont masquées, et pourquoi.',
            'Vos recherches se gèrent désormais sur cleanplaats.com. Vous les ouvrez depuis le panneau.',
            'Si vous vous connectez sur un autre appareil, il reprend vos vendeurs, termes et annonces masqués.',
            'L’affichage de 50 ou 100 résultats par page fonctionne à nouveau. Souvent, vous n’en aviez que 30.',
            'Les termes masqués et la vérification du vendeur sont plus précis.'
        ],
        note: 'Quelque chose ne fonctionne pas bien ? Écrivez à info@cleanplaats.com et nous le corrigerons.'
    },
    '3.1.0': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Les notifications de vos recherches peuvent maintenant aussi arriver par e-mail. Activez-les dans Recherches > Notifications. Telegram continue de fonctionner.',
            'L’essai gratuit de Premium est maintenant possible sans Telegram.',
            'Les filtres et les boutons pour masquer fonctionnent à nouveau dans les nouveaux affichages des voitures.',
            'Les vendeurs masqués ne réapparaissent plus sur la page d’accueil quand vous affichez 50 résultats par page.',
            'Le mode sombre reste comme vous l’avez réglé, même en passant de 2ememain à Marktplaats.',
            'Les filtres modifiés d’une recherche sont maintenant bien conservés.'
        ],
        note: 'Quelque chose ne fonctionne pas bien ? Écrivez à info@cleanplaats.com et nous le corrigerons.'
    },
    '3.0.4': {
        intro: 'Nouveautés de cette version',
        highlights: [
            'Si la navigation entre les pages ne se charge pas, un clic sur un lien de pagination ouvre directement la page choisie.',
            'Avec 50 ou 100 résultats par page, vous pouvez à nouveau parcourir les annonces d’un vendeur sans rester bloqué sur la même page.',
            'Vos filtres masquent toutes les annonces d’une page ? Même avec 50 ou 100 résultats par page, le bouton de recherche vous mène désormais à la prochaine page contenant des annonces visibles.'
        ],
        note: null
    },
    '3.0.3': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Avec 50 ou 100 résultats par page, la page 2 affiche maintenant vraiment les annonces suivantes, et plus celles de la page 1.'
        ],
        note: null
    },
    '3.0.2': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Quand vous revenez à la page d\'accueil, vous retrouvez les annonces où vous étiez. Plus de cases grises ou noires vides.',
            'Quand vous remontez depuis le bas de la page d\'accueil, les nouvelles annonces ne vous retiennent plus en bas.'
        ],
        note: null
    },
    '3.0.1': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Quand vous revenez à la page d\'accueil, les annonces se chargent à nouveau normalement, au lieu de cases grises ou noires vides.'
        ],
        note: null
    },
    '3.0.0': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Masquez plusieurs sous-catégories à la fois : cochez-les dans la liste et masquez-les en une fois.',
            'Les recherches avec un plus, comme VU+ ou C++, gardent maintenant leur plus.'
        ],
        note: null
    },
    '2.2.9': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Masquez des catégories entières, comme Livres ou seulement une sous-catégorie. Choisissez Catégories sous « Masqué par vous » dans le panneau. Cela fonctionne dans vos résultats et sur la page d’accueil.',
            'Transférez vos paramètres vers un autre ordinateur : Préférences > Transférer les paramètres.'
        ],
        note: null
    },
    '2.2.8': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Quand une recherche a peu de vrais résultats, le site les complète avec des annonces qui y ressemblent seulement. Vous ne voulez pas les recevoir en notification ? Décochez « Suggestions sans vos mots-clés » dans votre recherche.',
            'Dans les filtres d’une recherche, une case cochée signifie maintenant : afficher. Décochez ce que vous ne voulez pas voir. Vos réglages ne changent pas.',
            'Si une action sur vos recherches ne fonctionne pas, vous voyez maintenant pourquoi.'
        ],
        note: null
    },
    '2.2.7': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Vous pouvez désormais modifier une recherche au lieu de la recréer.',
            'Un terme n’est plus nécessaire : vous pouvez aussi chercher sur une seule catégorie.'
        ],
        note: null
    },
    '2.2.6': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Tirez plus des Recherches avec Premium : 5 à la fois, vérifiées toutes les 5 minutes. Sous Abonnement, vous pouvez d’abord l’essayer gratuitement pendant 7 jours.',
            'Le filtrage reste gratuit, tout comme une recherche à la fois. Nous la vérifions maintenant toutes les 30 minutes au lieu de 15.',
            'Vous pouvez maintenant supprimer vous-même votre compte pour les Recherches, sous Mon compte.'
        ],
        note: null
    },
    '2.2.5': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Près de chez vous : si un vendeur bloqué a des milliers d’annonces près de chez vous, le chargement s’arrête maintenant après quelques pages au lieu de continuer sans fin. Cliquez sur « Charger la suite » pour continuer.',
            'Si vous aviez bloqué des vendeurs et ouvert plusieurs onglets, votre navigateur pouvait ralentir. C’est corrigé.',
            'Firefox : les Recherches demandent d’abord votre accord, car elles passent par le serveur de Cleanplaats.'
        ],
        note: null
    },
    '2.2.4': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Vos filtres fonctionnent désormais aussi quand vous affichez les résultats en photos.',
            'Dans l’affichage en photos, masquez une annonce ou un vendeur avec l’œil sur la photo. Sur ordinateur, il apparaît quand vous passez la souris sur l’annonce.',
            'Masqué quelque chose par erreur ? Cliquez sur Annuler dans le message en bas de l’écran.',
            'Correction : si vous aviez bloqué un vendeur qui a énormément d’annonces, seules ses annonces les plus récentes disparaissaient de la page d’accueil. Plus bas, elles réapparaissaient. Elles restent désormais masquées, aussi loin que vous fassiez défiler.'
        ],
        note: null
    },
    '2.2.3': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Sur la page d’une annonce, vous pouvez désormais masquer l’annonce elle-même, en plus du vendeur. Elle disparaît alors aussi de vos résultats de recherche.',
            'Les filtres sont répartis en deux groupes : Masquer la publicité et Résultats de recherche. Éléments masqués n’affiche plus que le total, cliquez dessus pour voir le nombre par filtre.',
            'Si vous cherchez avec un prix de 0, par exemple pour des objets gratuits, ce 0 reste désormais dans les champs de prix.'
        ],
        note: null
    },
    '2.2.2': {
        intro: 'Nouveautés de cette version :',
        highlights: [
            'Les vendeurs masqués n’apparaissent plus non plus dans « Pour vous » et « Près de chez vous » sur la page d’accueil.',
            'Vous y voyez encore une annonce d’un vendeur masqué ? Cliquez sur l’œil en haut à gauche de cette annonce et toutes ses annonces disparaissent. Le même œil sert aussi à masquer un nouveau vendeur.',
            'Nouveau filtre "Annonces avec offre" : masque les annonces qui ont déjà reçu une offre.',
            'Plus de traceurs bloqués.',
            'Les "Annonces au top" sont désormais masquées.'
        ],
        note: null
    },
    '2.2.1': {
        intro: 'Cleanplaats 2.2.1 montre ce qui n’a pas été vérifié chez un vendeur, et garde vraiment les vendeurs bloqués hors de vue.',
        highlights: [
            'Nouveau : le Contrôle du vendeur sur une annonce indique si le compte bancaire, le numéro de téléphone et l’identité du vendeur ont été vérifiés. Désactivable dans Préférences.',
            'Correctif : les vendeurs bloqués réapparaissaient parfois, par exemple en page 2 ou dans un autre onglet. Ils restent maintenant masqués.',
            'Correctif : masquer un vendeur et l’alerte pour les comptes récents fonctionnent de nouveau sur les pages d’annonce.',
            'Et aussi : les annonces payantes ne s’affichent plus un instant, et une recherche créée depuis une sous-catégorie ne cherche plus que dans celle-ci.'
        ],
        note: null
    },
    '2.2.0': {
        intro: 'Cleanplaats 2.2.0 tourne autour des Recherches : vous y réglez maintenant tout de suite la catégorie, le prix et la distance, et elles fonctionnent désormais aussi sur 2dehands et 2ememain.',
        highlights: [
            'Nouveau : sous le terme de recherche se trouve "Catégorie, prix et distance". Choisissez-y une catégorie, un prix à partir de et jusqu’à, et un code postal avec une distance autour. Pendant que vous choisissez, vous voyez combien d’annonces votre recherche trouve en ce moment, donc vous savez avant de l’activer si elle est assez précise.',
            'Les Recherches fonctionnent maintenant aussi sur 2dehands et 2ememain, entièrement en français sur 2ememain. Votre compte reste un seul compte, et votre aperçu montre les recherches des trois sites ensemble.',
            'Correctif : si vous créiez une recherche depuis une page de catégorie, votre terme de recherche pouvait disparaître et la recherche portait alors sur toute la catégorie au lieu de ce que vous cherchiez. Cleanplaats lit désormais votre terme et votre catégorie d’une seule manière, même après avoir effacé la catégorie.',
            'Et aussi : le logo et la fenêtre de bienvenue restent lisibles en mode sombre, et un terme de la liste noire contenant des guillemets peut de nouveau être retiré de la liste.'
        ],
        note: 'Affiner et les Recherches sur 2dehands et 2ememain sont tout nouveaux. Quelque chose ne fonctionne pas comme prévu, ou un filtre vous manque ? Écrivez à info@cleanplaats.com, chaque message arrive chez le créateur.'
    },
    '2.1.6': {
        intro: 'Cleanplaats 2.1.6 introduit les Recherches : enregistrez une recherche et recevez un message dans Telegram dès qu’une nouvelle annonce y apparaît, même si votre navigateur est fermé.',
        highlights: [
            'Nouveau bouton "Recherches" en haut du panneau. Lancez une recherche sur Marktplaats et cliquez dessus : votre terme de recherche est déjà rempli, et la catégorie, le lieu et la distance de vos résultats actuels sont repris automatiquement.',
            'Les notifications arrivent via Telegram, donc aussi quand votre navigateur est fermé ou votre ordinateur éteint. Vous liez Telegram une seule fois avec un code à 6 chiffres que le bot vous donne, ou en scannant le QR-code avec votre téléphone.',
            'Vos filtres Cleanplaats valent aussi pour vos notifications : les tops du jour, les annonces réservées, les autocollants promotionnels ainsi que vos vendeurs et termes masqués en sont automatiquement écartés. Vous ne recevrez jamais de notification pour une pub au top ou une annonce professionnelle.',
            'Gratuitement, vous faites tourner une recherche, vérifiée toutes les 15 minutes. Si vous ne liez pas Telegram, elle continue de tourner le premier jour et vous voyez les annonces trouvées dans l’aperçu ; ensuite elle s’arrête jusqu’à ce que vous fassiez le lien.'
        ],
        note: 'Les Recherches viennent d’être lancées. Quelque chose ne fonctionne pas comme prévu, ou il vous manque quelque chose ? Écrivez à info@cleanplaats.com, chaque message arrive chez le créateur.'
    },
    '2.1.5': {
        intro: 'Cleanplaats 2.1.5 corrige un bug de tri et rend les statistiques et le bouton "Trouver la prochaine page" plus fiables.',
        highlights: [
            'Correctif : le tri par défaut pouvait revenir sur "Standard" ou rester bloqué sur un ordre incorrect. Trier via le panneau ou via le site lui-même fonctionne à nouveau de façon cohérente.',
            'Correctif : "Trouver la prochaine page avec des annonces visibles" vous envoyait vers une mauvaise page pour certaines recherches (un terme de recherche dans une catégorie, ou un tri non standard). Cela fonctionne maintenant de façon fiable, et vous recevez un message clair si la recherche est impossible.',
            'Les statistiques affichent maintenant des compteurs distincts pour "Réservées" et "Masquées par vous", au lieu de les additionner sous "Autres". Le total est donc à nouveau correct.',
            'Avec le filtre "Annonces professionnelles" activé, les annonces avec un lien "Visiter le site web" étaient déjà masquées, mais celles de vendeurs professionnels sans ce lien passaient au travers. Elles sont désormais masquées aussi.'
        ],
        note: null
    },
    '2.1.4': {
        intro: 'Cleanplaats 2.1.4 est une petite mise à jour d’entretien.',
        highlights: [
            'Correctif : la page de résultats pouvait se bloquer sur les formats d’écran mobiles. C’est corrigé.',
            'Correctif : le bouton "Masquer le vendeur" ne fonctionnait plus parce que la mise en page des annonces avait changé. Il fonctionne à nouveau.',
            'Correctif : les annonces réservées n’étaient pas toujours masquées dans certains résultats, même avec le filtre "Réservées" activé. C’est corrigé.',
            'Correctif : un nouveau type d’annonce laissait un carré blanc vide dans la vue en grille. Il est désormais masqué.'
        ],
        note: null
    },
    '2.1.3': {
        intro: 'Cleanplaats 2.1.3 corrige un problème important sur Firefox.',
        highlights: [
            'Correctif Firefox : le nombre de résultats par page que vous aviez choisi était ignoré dans Firefox (30 résultats étaient toujours affichés). Cela fonctionne maintenant comme dans Chrome.'
        ],
        note: null
    },
    '2.1.2': {
        intro: 'Cleanplaats 2.1.2 vous laisse masquer des annonces une par une. Pratique quand vous ne voulez plus voir une offre précise sans bloquer tout le vendeur.',
        highlights: [
            'Nouveau bouton "Masquer l’annonce" sur chaque résultat de recherche : masquez une annonce précise en un clic, sans bloquer le vendeur.',
            'Vous gérez les annonces masquées via "Gérer les annonces masquées" dans le panneau : voyez toutes les annonces masquées et remettez-les facilement.',
            'Correctif Firefox : le tri par défaut n’était pas toujours appliqué correctement dans Firefox. Cela fonctionne maintenant de façon fiable.',
            'Mode sombre : la bannière "Trouver la prochaine page" était peu lisible en mode sombre. C’est corrigé.'
        ],
        note: null
    },
    '2.1.1': {
        intro: 'Cleanplaats 2.1.0 ajoute un bouton pratique pour trouver rapidement la prochaine page avec des annonces visibles.',
        highlights: [
            'Une page entière remplie d’annonces filtrées ? Une bannière apparaît maintenant automatiquement avec le bouton "Trouver la prochaine page avec des annonces visibles". Cleanplaats parcourt les pages suivantes et saute directement à la première page où il y a quelque chose à voir.'
        ],
        note: null
    },
    '2.0.9': {
        intro: 'Cleanplaats 2.0.9 étend les termes masqués aux descriptions, ajoute un repère pour les annonces déjà vues et améliore le mode sombre.',
        highlights: [
            'Les termes masqués fonctionnent maintenant aussi sur les descriptions d’annonces. Ajoutez-les via "Gérer les termes masqués", sous le titre "Dans la description".',
            'Les annonces déjà ouvertes reçoivent un repère discret pour que vous les reconnaissiez plus facilement. Vous pouvez l’activer ou le désactiver via les Préférences.',
            'Le mode sombre couvre maintenant aussi correctement la page d’achat direct.'
        ],
        note: 'Vous voulez masquer les annonces contenant certains mots dans la description ? Ajoutez-les via "Gérer les termes masqués".'
    }
};

// The pop-up speaks the language of the site it opens on, like the rest of the
// panel does.
var CLEANPLAATS_UPDATE_NOTES = is2ememainLocale() ? CLEANPLAATS_UPDATE_NOTES_FR : CLEANPLAATS_UPDATE_NOTES_NL;


// The options of the site's own sort dropdown. Marktplaats and 2dehands word
// them the same; 2ememain has its own French set.
var MARKTPLAATS_SORT_LABEL_TO_MODE = {
    'standaard': 'standard',
    'datum (nieuw-oud)': 'date_new_old',
    'datum (oud-nieuw)': 'date_old_new',
    'prijs (laag-hoog)': 'price_low_high',
    'prijs (hoog-laag)': 'price_high_low',
    'afstand': 'distance',
    'standard': 'standard',
    'date (nouvelle-ancienne)': 'date_new_old',
    'date (ancienne-nouvelle)': 'date_old_new',
    'prix (bas-haut)': 'price_low_high',
    'prix (haut-bas)': 'price_high_low',
    'distance': 'distance'
};

function normalizeSortLabel(label) {
    return (label || '').trim().toLowerCase();
}

function getSortModeFromLabel(label) {
    return MARKTPLAATS_SORT_LABEL_TO_MODE[normalizeSortLabel(label)] || null;
}

function isMarketplaceSortDropdown(element) {
    if (!(element instanceof HTMLSelectElement)) return false;

    // The dropdown has no aria-label on any of the three sites, so it is
    // recognised by its options, in whichever language the site speaks.
    return Array.from(element.options || []).some(option => {
        return getSortModeFromLabel(option.textContent) === 'date_new_old';
    });
}
