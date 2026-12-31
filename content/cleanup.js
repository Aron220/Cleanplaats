/**
 * Content-script cleanup and filtering routines.
 */

var CLEANPLAATS_TITLE_SELECTORS = [
    '.hz-StructuredListing-title',
    '.hz-Listing-title',
    '[class*="ListingTitle_hz-Listing-title"]',
    '[class*="ListingTitle_hz-StructuredListing-title"]',
    '[class*="ViewContentCars_title__"]'
];

// The title, or on a card that does not mark it the whole block it is in, with
// the price and the place. Good enough to recognise a card by, and stored
// fingerprints are made from it (see getListingCardFingerprint()), so what this
// returns must not change.
function getListingTitleBlockText(container) {
    if (!(container instanceof Element)) return '';

    const block = container.querySelector([
        ...CLEANPLAATS_TITLE_SELECTORS,
        '.hz-Listing-group--title-description',
        '.hz-StructuredListing-body'
    ].join(', '));
    return block?.textContent?.trim().toLowerCase() || '';
}

// The title as the site writes it, for the toast and the list of hidden ads. A
// photo-grid tile does not mark which of its lines is the title, so there it
// comes from the search payload.
function getListingDisplayTitle(container) {
    if (!(container instanceof Element)) return '';

    const marked = container.querySelector(CLEANPLAATS_TITLE_SELECTORS.join(', '))?.textContent?.trim();
    if (marked) return marked;

    const card = container.closest(CLEANPLAATS_LISTING_SELECTOR) || container;
    return getListingFacts(card)?.title || getListingTitleBlockText(container);
}

// For the blocked words. Someone who hides "amsterdam" in titles does not mean
// everything for sale in Amsterdam, so a tile whose title is not known yet has
// none: the search response that brings it schedules another pass.
function getListingTitleText(container) {
    if (!(container instanceof Element)) return '';

    const card = container.closest(CLEANPLAATS_LISTING_SELECTOR) || container;
    if (isSearchResultsPage() && card.classList.contains('hz-StructuredListing')
        && !card.querySelector(CLEANPLAATS_TITLE_SELECTORS.join(', '))) {
        return (getListingFacts(card)?.title || '').toLowerCase();
    }
    return getListingDisplayTitle(container).toLowerCase();
}

function getListingDescriptionText(container) {
    if (!(container instanceof Element)) return '';
    const el = container.querySelector([
        '[class*="ListingDescription_hz-Listing-description"]',
        '.hz-Listing-description'
    ].join(', '));
    if (el) return el.textContent?.trim().toLowerCase() || '';

    // A photo-grid tile prints no description at all, and neither do cars.
    if (!container.matches(`.hz-StructuredListing, .hz-Listing--list-item-cars, ${CLEANPLAATS_CAR_PHOTO_CARD_SELECTOR}`)) return '';
    return (getListingFacts(container)?.description || '').toLowerCase();
}

function getViewedListingCardLink(listing) {
    if (!(listing instanceof Element)) {
        return null;
    }

    return listing.querySelector('a[href*="/v/"]');
}

function removeViewedListingIndicator(listing) {
    if (!(listing instanceof Element)) {
        return;
    }

    listing.classList.remove('cleanplaats-viewed-listing');
    listing.removeAttribute('data-cleanplaats-viewed-id');
    listing.querySelector('.cleanplaats-viewed-badge')?.remove();
}

function setViewedBadgeInteractionState(badge, isUndoState) {
    if (!(badge instanceof HTMLElement)) {
        return;
    }

    const defaultLabel = badge.dataset.defaultLabel || badge.textContent || '';
    const hoverLabel = badge.dataset.hoverLabel || defaultLabel;
    badge.textContent = isUndoState ? hoverLabel : defaultLabel;
    badge.classList.toggle('is-undo-state', Boolean(isUndoState));
}

function ensureViewedListingBadge(listing, label) {
    // A photo-grid tile takes it on the card itself, next to the card's link
    // rather than inside it, so clicking the badge does not open the ad.
    const wrapper = listing.querySelector('.hz-Listing-item-wrapper-new') || listing;
    const panelText = getPanelLocaleText();
    let badge = wrapper.querySelector('.cleanplaats-viewed-badge');

    if (!badge) {
        badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'cleanplaats-viewed-badge';
        badge.setAttribute('aria-label', panelText.viewedListingBadgeUndoTooltip);
        badge.title = panelText.viewedListingBadgeUndoTooltip;
        wrapper.appendChild(badge);
    }

    badge.dataset.defaultLabel = label;
    badge.dataset.hoverLabel = panelText.viewedListingBadgeUndo;
    setViewedBadgeInteractionState(badge, false);
}

function applyViewedListingIndicators() {
    if (!isPageHydrated()) return;

    const listings = getSearchResultCards();

    if (!listings.length) {
        return;
    }

    if (!CLEANPLAATS.settings.showViewedListingsIndicator) {
        listings.forEach(removeViewedListingIndicator);
        return;
    }

    const panelText = getPanelLocaleText();

    listings.forEach(listing => {
        const listingLink = getViewedListingCardLink(listing);
        const listingId = getListingIdFromUrl(listingLink?.href);

        if (!listingId) {
            removeViewedListingIndicator(listing);
            return;
        }

        if (!isListingViewed(listingId)) {
            removeViewedListingIndicator(listing);
            return;
        }

        listing.classList.add('cleanplaats-viewed-listing');
        listing.setAttribute('data-cleanplaats-viewed-id', listingId);
        ensureViewedListingBadge(listing, panelText.viewedListingBadge);
    });
}

// Which counter a card belongs to, by what hideElement() was told.
var CLEANPLAATS_STAT_BY_REASON = {
    topAd: 'topAdsRemoved', dagtopper: 'dagtoppersRemoved', business: 'promotedListingsRemoved', sticker: 'opvalStickersRemoved',
    reserved: 'reservedRemoved', bids: 'bidListingsRemoved',
    seller: 'userBlockedRemoved', word: 'userBlockedRemoved', listing: 'userBlockedRemoved', category: 'userBlockedRemoved'
};

// The page itself says how many cards are hidden. Adding up what each pass hid
// counts a card again when the site draws it anew, and keeps one that came back.
function countHiddenCards() {
    const counts = Object.fromEntries(Object.values(CLEANPLAATS_STAT_BY_REASON).map(stat => [stat, 0]));
    getHiddenCards().forEach(card => {
        const stat = CLEANPLAATS_STAT_BY_REASON[card.dataset.cleanplaatsWhy];
        if (stat) counts[stat] += 1;
    });
    Object.assign(CLEANPLAATS.stats, counts);
}

function updateStatsDisplay() {
    if (!CLEANPLAATS.featureFlags.showStats) return;

    const stats = CLEANPLAATS.stats;

    updateElementText('cleanplaats-topads-count', stats.topAdsRemoved);
    updateElementText('cleanplaats-dagtoppers-count', stats.dagtoppersRemoved);
    updateElementText('cleanplaats-promoted-count', stats.promotedListingsRemoved);
    updateElementText('cleanplaats-stickers-count', stats.opvalStickersRemoved);
    updateElementText('cleanplaats-reserved-count', stats.reservedRemoved);
    updateElementText('cleanplaats-bids-count', stats.bidListingsRemoved);
    updateElementText('cleanplaats-userblocked-count', stats.userBlockedRemoved);
    updateElementText('cleanplaats-otherads-count', stats.otherAdsRemoved);

    const total = stats.topAdsRemoved + stats.dagtoppersRemoved + stats.promotedListingsRemoved
        + stats.opvalStickersRemoved + stats.reservedRemoved + stats.bidListingsRemoved
        + stats.userBlockedRemoved + stats.otherAdsRemoved;
    stats.totalRemoved = total;

    updateElementText('cleanplaats-total-count-stats', total);
    // Header total-removed badge disabled for now.
    // updateElementText('cleanplaats-total-count', total);
}

function updateElementText(id, value) {
    const element = document.getElementById(id);
    if (element) {
        element.textContent = value;
    }
}

function performInitialCleanup() {
    try {
        performCleanup();
    } catch (error) {
        console.error('Cleanplaats: Initial cleanup failed', error);
    } finally {
        revealListings();
    }
}

// Drops the mask theme-init.js put over the results list at document_start. In
// the finally above on purpose: a cleanup that threw still has to hand the user
// their results back, otherwise one bad selector turns into a blank page.
function revealListings() {
    try {
        document.getElementById('cleanplaats-listing-mask')?.remove();
    } catch (error) {
        console.warn('Cleanplaats: Failed to reveal the listing container', error);
    }
}

function performCleanup() {
    showReusedCards();
    removeAllAds();
    removePersistentGoogleAds();
    if (CLEANPLAATS.settings.removeFavoriteRelatedAds) removeSimilarAdsSections();
    removeNonFeatureBuyerBanner();

    if (CLEANPLAATS.settings.removeTopAds) removeTopAdvertisements();
    if (CLEANPLAATS.settings.removeDagtoppers) removeDagtoppers();
    if (CLEANPLAATS.settings.removePromotedListings) removePromotedListings();
    if (CLEANPLAATS.settings.removeOpvalStickers) removeOpvalStickerListings();
    if (CLEANPLAATS.settings.removeReservedListings) removeReservedListings();
    if (CLEANPLAATS.settings.removeListingsWithBids) removeListingsWithBids();

    // Everything below hides listings on the user's own instructions rather than
    // because of a filter, so it counts towards its own statistic. Without that
    // these disappear from the page while every counter stays at zero, which makes
    // an empty page look like the filters are over-blocking.
    let userBlockedCount = 0;

    indexApiListingsFromNextData();

    getSearchResultCards().forEach(listing => {
        const sellerName = getListingSellerName(listing);
        if (!sellerName) return;
        if (isSellerBlacklisted(getListingSellerId(listing), sellerName) && hideElement(listing, 'seller')) {
            userBlockedCount++;
        }
    });

    userBlockedCount += hideBlockedSellersInFeed();

    const titleTerms = (CLEANPLAATS.settings.blacklistedTerms || []).map(term => term.toLowerCase());
    // Reading every title is work, and most people have no words.
    if (titleTerms.length > 0) document.querySelectorAll('.hz-Link').forEach(link => {
        const title = getListingTitleText(link);
        if (!title) return;
        titleTerms.forEach(term => {
            if (title.includes(term)) {
                const listingEl = link.closest(CLEANPLAATS_LISTING_SELECTOR) || link;
                if (hideElement(listingEl, 'word')) userBlockedCount++;
            }
        });
    });

    if (titleTerms.length > 0) document.querySelectorAll('.hz-Listing').forEach(listing => {
        const title = getListingTitleText(listing);
        if (!title) return;
        titleTerms.forEach(term => {
            if (title.includes(term) && hideElement(listing, 'word')) {
                userBlockedCount++;
            }
        });
    });

    if (CLEANPLAATS.settings.blacklistedDescriptionTerms?.length > 0) {
        getSearchResultCards().forEach(listing => {
            if (listing.hasAttribute('data-cleanplaats-hidden')) return;
            const description = getListingDescriptionText(listing);
            if (!description) return;
            CLEANPLAATS.settings.blacklistedDescriptionTerms.forEach(term => {
                if (description.includes(term.toLowerCase()) && hideElement(listing, 'word')) {
                    userBlockedCount++;
                }
            });
        });
    }

    userBlockedCount += hideBlockedCategoryListings();

    if (CLEANPLAATS.settings.blockedListings?.length > 0) {
        getSearchResultCards().forEach(listing => {
            if (listing.hasAttribute('data-cleanplaats-hidden')) return;
            const listingId = getListingCardId(listing);
            if (!listingId) return;
            listing.dataset.cleanplaatsListingId = listingId;
            if (CLEANPLAATS.settings.blockedListings.some(b => b.id === listingId) && hideElement(listing, 'listing')) {
                userBlockedCount++;
            }
        });
    }

    CLEANPLAATS.stats.userBlockedRemoved += userBlockedCount;
    countHiddenCards();

    applyViewedListingIndicators();

    // Never awaited: the bid filter hides from what is already known and starts
    // its lookups alongside this pass, so the page is never held up by a request.
    ensureBidLookups();

    updateStatsDisplay();
    updateEmptyPageBanner();
    updateVisitLine();
    runAddOns('cleanup');
    updateFeedPause();
    nudgeFeedLoader();
    refreshCategorySuggestions();
    updatePeek();
}

function resetPreviousChanges() {
    resetStats();

    document.querySelectorAll('[data-cleanplaats-hidden]').forEach(showHiddenElement);
}

function showHiddenElement(element) {
    try {
        element.style.cssText = element.getAttribute('data-original-style') || '';
        element.removeAttribute('data-cleanplaats-hidden');
        element.removeAttribute('data-cleanplaats-peek');
        element.removeAttribute('data-original-style');
    } catch (error) {
        console.error('Cleanplaats: Error restoring element', error);
    }
}

// Which ad a card shows, from its link, or its photo on the cards without one.
// Empty on a card that is still filling up, and on anything that is no card.
function getCardAdKey(card) {
    if (!card.matches(CLEANPLAATS_LISTING_SELECTOR)) return '';

    const image = card.querySelector('img[src*="/images/"], img[data-src*="/images/"]');
    return getListingIdFromUrl(card.querySelector('a[href*="/v/"]')?.href)
        || ((image?.getAttribute('src') || image?.getAttribute('data-src') || '').match(CLEANPLAATS_LISTING_IMAGE_ID_PATTERN)?.[1] || '').toLowerCase();
}

// React can put another ad in a card it already has, and what we set on the card
// stays. Whether the new ad has to go is for the pass that follows to say.
function showReusedCards() {
    document.querySelectorAll(`:is(${CLEANPLAATS_LISTING_SELECTOR})[data-cleanplaats-hidden]`).forEach(card => {
        const hiddenFor = card.getAttribute('data-cleanplaats-hidden');
        const shows = getCardAdKey(card);
        if (hiddenFor !== 'true' && shows && shows !== hiddenFor) showHiddenElement(card);
    });
}

var CLEANPLAATS_PRIORITY_BADGE_SELECTOR = [
    '.hz-Listing-priority span',
    '.hz-Listing-priority-new',
    '[class*="hz-Listing-priority-new"]',
    // The photo grid ("Foto's").
    '.hz-StructuredListing .hz-priority-product',
    // Both car views.
    '[class*="ViewContentCars_priority__"]'
].join(', ');

// The badge each site prints on a paid placement, per priorityProduct in the
// search payload (checked card by card on all three sites, 2026-09). The names
// do not carry over between sites: on 2dehands a Dagtopper reads "Topzoekertje",
// and on 2ememain it reads "Annonce au top", next to "Pub au top" for the top
// ad. Matching the wrong list hid Dagtoppers as top ads on 2dehands and not at
// all on 2ememain.
function getPriorityBadgeLabels() {
    if (is2ememainLocale()) {
        return { topAd: ['Pub au top'], dagtopper: ['Annonce au top'] };
    }

    if (location.hostname.includes('2dehands.be')) {
        return { topAd: ['Topadvertentie'], dagtopper: ['Topzoekertje'] };
    }

    return { topAd: ['Topadvertentie'], dagtopper: ['Dagtopper'] };
}

function removeTopAdvertisements() {
    let removedCount = findAndHideListings(CLEANPLAATS_PRIORITY_BADGE_SELECTOR, getPriorityBadgeLabels().topAd, 'topAd');
    removedCount += hideRepeatsOfTopAds();
    CLEANPLAATS.stats.topAdsRemoved += removedCount;
}

// A top ad is bought twice over: the labelled slot at the top, and an Admarkt
// slot among the regular results that carries no label (every seventh result,
// checked 2026-10, in both views). Same item id, so it is the same paid ad and
// not a repost, and the search payload marks only the first copy
// TOPADVERTENTIE. The labelled copy is what tells us which ones they are.
function hideRepeatsOfTopAds() {
    const labels = getPriorityBadgeLabels().topAd.map(label => label.toLowerCase());
    const topAdIds = new Set();

    document.querySelectorAll(CLEANPLAATS_PRIORITY_BADGE_SELECTOR).forEach(badge => {
        if (!labels.includes(badge.textContent?.trim().toLowerCase())) return;

        const listing = badge.closest(CLEANPLAATS_LISTING_SELECTOR);
        const itemId = getListingIdFromUrl(listing?.querySelector('a[href*="/v/"]')?.href);
        if (itemId) topAdIds.add(itemId);
    });

    if (!topAdIds.size) return 0;

    let count = 0;
    getSearchResultCards().forEach(listing => {
        if (listing.hasAttribute('data-cleanplaats-hidden')) return;

        const itemId = getListingIdFromUrl(listing.querySelector('a[href*="/v/"]')?.href);
        if (itemId && topAdIds.has(itemId) && hideElement(listing, 'topAd')) count++;
    });

    return count;
}

function removeDagtoppers() {
    const removedCount = findAndHideListings(CLEANPLAATS_PRIORITY_BADGE_SELECTOR, getPriorityBadgeLabels().dagtopper, 'dagtopper');
    CLEANPLAATS.stats.dagtoppersRemoved += removedCount;
}

function removePromotedListings() {
    let count = 0;
    const visitWebsiteLabels = location.hostname.includes('2ememain.be')
        ? ['Visiter le site internet']
        : ['Bezoek website'];

    const selectors = [
        '.hz-Listing-seller-link',
        '.hz-Listing-seller-external-link',
        // The photo grid's version, a link beside the card's own.
        '.hz-StructuredListing .hz-Link--isolated'
    ];

    selectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(sellerLink => {
            try {
                const hasVisitWebsite = Array.from(sellerLink.querySelectorAll('span, a'))
                    .some(el => visitWebsiteLabels.includes(el.textContent?.trim()));

                if (hasVisitWebsite) {
                    const listing = sellerLink.closest(CLEANPLAATS_LISTING_SELECTOR);
                    if (listing && !listing.hasAttribute('data-cleanplaats-hidden') && hideElement(listing, 'business')) {
                        count++;
                    }
                }
            } catch (error) {
                console.error('Cleanplaats: Error processing promoted listing', error);
            }
        });
    });

    // Zakelijke verkopers buy placement through Admarkt, which gives their
    // listings an 'a'-prefixed id instead of the organic 'm'. Most of them render
    // no "Bezoek website" link at all, so the selectors above miss them entirely —
    // on a padded search that is the difference between hiding 5 of 35 listings
    // and hiding all 35.
    document.querySelectorAll(CLEANPLAATS_SELLER_CARD_SELECTOR).forEach(listing => {
        try {
            if (listing.hasAttribute('data-cleanplaats-hidden') || !isAdmarktListing(listing)) {
                return;
            }

            if (hideElement(listing, 'business')) {
                count++;
            }
        } catch (error) {
            console.error('Cleanplaats: Error processing Admarkt listing', error);
        }
    });

    document.querySelectorAll('.hz-StructuredListing').forEach(listing => {
        try {
            if (listing.hasAttribute('data-cleanplaats-hidden') || !isHomepagePartnerListing(listing)) {
                return;
            }

            if (hideElement(listing, 'business')) {
                count++;
            }
        } catch (error) {
            console.error('Cleanplaats: Error processing homepage partner listing', error);
        }
    });

    CLEANPLAATS.stats.promotedListingsRemoved += count;
}

function isAdmarktListing(listing) {
    const listingLink = listing.querySelector('a[href*="/v/"]');
    if (!listingLink) return false;

    return (getListingIdFromUrl(listingLink.href) || '').startsWith('a');
}

function isHomepagePartnerListing(listing) {
    const hrefs = Array.from(listing.querySelectorAll('a[href]'))
        .map(link => link.href || link.getAttribute('href') || '')
        .filter(Boolean);

    return hrefs.some(href => /\/a\d+(?:[-/?]|$)/i.test(href));
}

function removeOpvalStickerListings() {
    let count = 0;
    // "Moet nu weg" is a separate paid product (urgencyFeatureActive in the
    // search payload) with its own badge outside the sticker wrapper, and only
    // in the tablet and mobile layouts. To the user it is just another sticker.
    const stickerSelectors = [
        '.hz-Listing-Opvalsticker-wrapper, .hz-Listing-Opvalsticker-wrapper-new',
        '[data-testid="listing-opval-sticker"]',
        '[class*="hz-Listing-urgency-badge"]'
    ];

    stickerSelectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(sticker => {
            try {
                const listing = sticker.closest('.hz-Listing');
                if (listing && !listing.hasAttribute('data-cleanplaats-hidden') && hideElement(listing, 'sticker')) {
                    count++;
                }
            } catch (error) {
                console.error('Cleanplaats: Error processing sticker listing', error);
            }
        });
    });

    // The photo grid shows a sticker as a plain badge, one class for any text.
    count += hideCardsByFacts(facts => facts.sticker, 'sticker');

    CLEANPLAATS.stats.opvalStickersRemoved += count;
}

function removeReservedListings() {
    let count = findAndHideListings('.hz-Listing-price, [class*="ListingPrice_hz-Listing-price"], .hz-StructuredListing-price, [class*="ViewContentCars_price"]', [
        'gereserveerd',
        'réservé'
    ], 'reserved');
    count += hideCardsByFacts(facts => facts.reserved, 'reserved');
    CLEANPLAATS.stats.reservedRemoved += count;
}

// For the filters a photo-grid tile or a car gives nothing to go on, see
// getListingFacts(). A card whose listing is not known yet stays up: the search
// response that describes it schedules another pass when it comes in.
function hideCardsByFacts(test, reason) {
    let count = 0;

    getCardsMatchedByFacts().forEach(card => {
        if (card.hasAttribute('data-cleanplaats-hidden')) return;

        const facts = getListingFacts(card);
        if (facts && test(facts) && hideElement(card, reason)) count++;
    });

    return count;
}

function removeAllAds() {
    let count = 0;
    const marktplaatsMarketingBannerSelector = '.MpCard-mpCardBanner, img[alt="Marktplaats Marketing Banner"]';
    const marktplaatsMarketingBannerWrapperSelector = 'div[role="button"][tabindex]';
    const getMarktplaatsMarketingBannerContainer = element => {
        if (!(element instanceof Element)) {
            return null;
        }

        const bannerCard = element.closest('.MpCard-mpCardBanner');
        if (bannerCard) {
            const bannerWrapper = bannerCard.closest(marktplaatsMarketingBannerWrapperSelector);
            if (bannerWrapper?.querySelector(marktplaatsMarketingBannerSelector)) {
                return bannerWrapper;
            }

            return bannerCard;
        }

        const bannerWrapper = element.closest(marktplaatsMarketingBannerWrapperSelector);
        if (bannerWrapper?.querySelector(marktplaatsMarketingBannerSelector)) {
            return bannerWrapper;
        }

        return element.closest('img[alt="Marktplaats Marketing Banner"]');
    };
    const isMarktplaatsSponsoredNotice = element => {
        if (!element) return false;

        const text = (element.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return text.includes('de volgorde van de resultaten wordt mede bepaald door betaalde opvalmogelijkheden');
    };
    const isMarktplaatsMarketingBanner = element => {
        if (!element) return false;

        if (
            element.matches?.('.MpCard-mpCardBanner') ||
            element.querySelector?.(marktplaatsMarketingBannerSelector)
        ) {
            return true;
        }

        const bannerImage = element.querySelector?.('img[alt="Marktplaats Marketing Banner"]');
        return Boolean(bannerImage);
    };

    function safeHide(selector) {
        try {
            const elements = document.querySelectorAll(selector);
            elements.forEach(el => {
                if (!el.hasAttribute('data-cleanplaats-hidden') && hideElement(el)) {
                    count++;
                }

                const parentLi = el.closest('li.bannerContainerLoading');
                if (parentLi && !parentLi.hasAttribute('data-cleanplaats-hidden')) {
                    hideElement(parentLi);
                }

                const feedBanner = el.closest('.hz-FeedBannerBlock, .Banners-bannerFeedItem');
                if (feedBanner && !feedBanner.hasAttribute('data-cleanplaats-hidden')) {
                    hideElement(feedBanner);
                }

                const topBanner = el.closest('.BannerTop-root, #top-banner-root');
                if (topBanner && !topBanner.hasAttribute('data-cleanplaats-hidden')) {
                    hideElement(topBanner);
                }
            });
        } catch (error) {
            console.log('Cleanplaats: Error hiding ads', error);
        }
    }

    document.querySelectorAll('.hz-Listing-imageOverlayLabel').forEach(overlay => {
        if (overlay.textContent.trim() === 'Homepagina-advertentie') {
            const link = overlay.closest('.hz-Link.hz-Link--block');
            if (link && !link.hasAttribute('data-cleanplaats-hidden')) {
                hideElement(link);
                count++;
            }
        }
    });

    const adSelectors = [
        '#adsense-root',
        '#adsense-container',
        '#adsense-container-bottom-lazy',
        '#similar-items-root',
        '.AdmarktSimilarItemsContainer',
        '.AdmarktSimilarItems-root',
        '.AdmarktSimilarItems-headerTitle',
        '#adBlock',
        '.ndfc-wrapper[data-testid="ndfc-generic-text"]',
        '[data-testid="ndfc-close"]',
        '.MpCard-mpCardBanner',
        'div[role="button"][tabindex] > .MpCard-mpCardBanner',
        'img[alt="Marktplaats Marketing Banner"]',
        '.hz-Banner',
        '.hz-Banner--fluid',
        '.BannerTop-root',
        '#banner-rubrieks-dt',
        '#banner-top-dt',
        '#banner-top-dt-container',
        '#top-banner-root',
        '[data-google-query-id]',
        '[id*="google_ads_iframe"]',
        '[id*="google_ads_top_frame"]',
        '[aria-label="Advertisement"]',
        '[title="3rd party ad content"]',
        '.i_.div',
        '[data-ad-container]',
        '[data-bg="true"]',
        '[class*="adsbygoogle"]',
        'ins.adsbygoogle',
        'iframe[src*="googleads"]',
        'iframe[src*="doubleclick"]',
        '[id*="div-gpt-ad"]',
        '.hz-Listings__container--cas[data-testid="BottomBlockLazyListings"]',
        '[class*="creative"]',
        '#google_ads_top_frame',
        '.creative',
        'li.bannerContainerLoading',
        '.bannerContainerLoading',
        '.bannerContainerLoading .hz-Banner',
        '.bannerContainerLoading .hz-Banner--fluid',
        '.BrandTileBanner-container',
        '[data-testid="brand-tile-banner"]'
    ];

    adSelectors.forEach(selector => {
        safeHide(selector);
    });

    document.querySelectorAll('.ndfc-wrapper, [data-testid="ndfc-generic-text"]').forEach(notice => {
        if (isMarktplaatsSponsoredNotice(notice) && hideElement(notice)) {
            count++;
        }
    });

    document.querySelectorAll('.MpCard-mpCardBanner, img[alt="Marktplaats Marketing Banner"]').forEach(banner => {
        const bannerCard = getMarktplaatsMarketingBannerContainer(banner) || banner;
        if (isMarktplaatsMarketingBanner(bannerCard) && hideElement(bannerCard)) {
            count++;
        }

        const bannerWrapper = bannerCard.parentElement;
        if (
            bannerWrapper instanceof Element &&
            bannerWrapper !== bannerCard &&
            bannerWrapper.childElementCount === 1 &&
            !bannerWrapper.hasAttribute('data-cleanplaats-hidden')
        ) {
            hideElement(bannerWrapper);
        }
    });

    CLEANPLAATS.stats.otherAdsRemoved += count;
}

// Hidden, never removed. Most of these nodes are React's, and React throws
// ("removeChild ... not a child of this node") when it later goes to remove a
// node that was taken out from under it. Hiding is enough to keep them away:
// the stylesheet holds [data-cleanplaats-hidden] at display: none even when an
// ad script resets the inline style.
function removePersistentGoogleAds() {
    let count = 0;
    const hide = element => {
        if (hideElement(element)) count++;
    };

    document.querySelectorAll('#adsense-root, .creative, div[id^="google_ads_iframe"], div[data-google-query-id], div[aria-label="Advertisement"]').forEach(ad => {
        hide(ad.closest('.hz-Link.hz-Link--block') || ad);
    });

    document.querySelectorAll('#banner-right-container, #banner-top-dt-container').forEach(hide);

    document.querySelectorAll('.BannerTop-root').forEach(banner => {
        const hasAdContent = banner.querySelector(
            '.hz-Banner, .hz-Banner--fluid, iframe, [data-google-query-id], [id*="google_ads_iframe"], ins.adsbygoogle'
        );
        if (!hasAdContent) hide(banner);
    });

    document.querySelectorAll('#top-banner-root').forEach(container => {
        const hasVisibleContent = Array.from(container.children).some(child => child.offsetParent !== null);
        if (!hasVisibleContent) hide(container);
    });

    document.querySelectorAll('.hz-FeedBannerBlock, .Banners-bannerFeedItem').forEach(banner => {
        if (
            banner.childElementCount === 0 ||
            Array.from(banner.children).every(child => child.offsetParent === null)
        ) {
            hide(banner);
        }
    });

    CLEANPLAATS.stats.otherAdsRemoved += count;
}

function removeSimilarAdsSections() {
    let count = 0;

    document.querySelectorAll('.SimilarAdsList-related-ads-section').forEach(section => {
        if (hideElement(section)) {
            count++;
        }
    });

    CLEANPLAATS.stats.otherAdsRemoved += count;
}

function removeNonFeatureBuyerBanner() {
    let count = 0;

    document.querySelectorAll(
        '#notifications-root, .NonFeatureBuyerBanner-root, .feature-banner[data-testid="50-percent-off-banner"]'
    ).forEach(element => {
        const banner = element.id === 'notifications-root'
            ? element
            : element.closest('#notifications-root')
                || element.closest('.feature-banner[data-testid="50-percent-off-banner"]')
                || element;

        if (hideElement(banner)) {
            count++;
        }
    });

    CLEANPLAATS.stats.otherAdsRemoved += count;
}

function findAndHideListings(selector, textContent, reason) {
    let count = 0;
    const expectedTexts = Array.isArray(textContent)
        ? textContent.map(text => text.trim().toLowerCase())
        : [textContent.trim().toLowerCase()];

    try {
        document.querySelectorAll(selector).forEach(el => {
            const elementText = el.textContent?.trim().toLowerCase();
            if (elementText && expectedTexts.includes(elementText)) {
                const listing = el.closest(CLEANPLAATS_LISTING_SELECTOR);
                if (listing && !listing.hasAttribute('data-cleanplaats-hidden') && hideElement(listing, reason)) {
                    count++;
                }
            }
        });
    } catch (error) {
        console.error(`Cleanplaats: Error finding "${textContent}" listings`, error);
    }

    return count;
}

/** `reason` is a key of peekReasons in shared.js, for whoever looks at what is hidden. */
function hideElement(element, reason = '') {
    if (!element || element.hasAttribute('data-cleanplaats-hidden')) {
        return false;
    }

    try {
        element.setAttribute('data-original-style', element.style.cssText);
        // What it is hidden for, see showReusedCards(). Only a card has this.
        element.setAttribute('data-cleanplaats-hidden', getCardAdKey(element) || 'true');
        element.dataset.cleanplaatsWhy = reason;
        element.style.setProperty('display', 'none', 'important');

        return true;
    } catch (error) {
        console.error('Cleanplaats: Error hiding element', error);
        return false;
    }
}

// --- A look at what is hidden ---

// The cards stay marked as hidden, so the counts, the feed and skipping empty
// pages go on as if they were; only the stylesheet lets them through. For this
// page and this tab: nothing is saved, and another page starts without.
function isPeeking() {
    return CLEANPLAATS.runtime.peeking === true;
}

// Not the cards in a block that is hidden as a whole: those stay out of sight.
function getHiddenCards() {
    return [...document.querySelectorAll(`:is(${CLEANPLAATS_LISTING_SELECTOR})[data-cleanplaats-hidden]`)]
        .filter(card => !card.parentElement?.closest('[data-cleanplaats-hidden]'));
}

function setPeeking(on) {
    CLEANPLAATS.runtime.peeking = on;
    updatePeek();
    if (!on) return;

    // Else nothing seems to happen, further down a long page.
    const cards = getHiddenCards().filter(card => card.offsetParent);
    const inView = ({ top, bottom }) => bottom > 0 && top < innerHeight;
    if (cards.some(card => inView(card.getBoundingClientRect()))) return;
    const next = cards.find(card => card.getBoundingClientRect().top > 0) || cards.at(-1);
    next?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// After every pass too: a card may be new, gone, or hidden for something else.
function updatePeek() {
    const panelText = getPanelLocaleText();
    const cards = getHiddenCards();
    // Nothing left to look at, and then the button that stops it is gone too.
    if (cards.length === 0) CLEANPLAATS.runtime.peeking = false;
    const peeking = isPeeking();

    cards.forEach(card => {
        if (!peeking) {
            if (!card.hasAttribute('data-cleanplaats-peek')) return;
            card.removeAttribute('data-cleanplaats-peek');
            card.style.setProperty('display', 'none', 'important');
            return;
        }
        const label = panelText.peekLabel(panelText.peekReasons[card.dataset.cleanplaatsWhy]);
        if (card.getAttribute('data-cleanplaats-peek') !== label) card.setAttribute('data-cleanplaats-peek', label);
        // hideElement() sets this with !important, which no stylesheet can undo.
        if (card.style.display === 'none') card.style.removeProperty('display');
    });

    [document.getElementById('cleanplaats-peek'), document.getElementById('cleanplaats-empty-page-peek')].forEach(button => {
        if (!button) return;
        const text = peeking ? panelText.peekStop : panelText.peekStart(cards.length);
        const label = button.querySelector('.cleanplaats-row-label') || button;
        if (label.textContent !== text) label.textContent = text;
        button.hidden = cards.length === 0;
    });
}

// --- Empty-page skip feature ---

const MARKTPLAATS_PAGE_SIZE = 30;
const SEARCH_PAGE_SUFFIX = /\/p\/(\d+)\/?$/;
const SEARCH_SELLER_PREFIX = /^\/u\/[^/]+\/(\d+)(?=\/|$)/;

function parseLocationHashParams() {
    const hashParams = {};
    window.location.hash.replace('#', '').split('|').forEach(part => {
        const colonIdx = part.indexOf(':');
        if (colonIdx > 0) {
            hashParams[part.slice(0, colonIdx)] = part.slice(colonIdx + 1);
        }
    });
    return hashParams;
}

// The search term lives in the URL, but in two different places: in the path on
// /q/<term>/ pages and in the hash on category pages (/l/<cat>/#q:<term>). The
// hash never reaches the server, so __NEXT_DATA__ reports an empty searchQuery
// there — searching without the term returns a far larger, unrelated result set.
//
// A literal plus needs care. The search box writes a space as a raw "+" and a
// plus as "%2b", but the site then turns every plus into a space anyway, so
// "VU+" searches the page for "vu". The search API does know "vu+" as a token
// of its own (it only answers to it quoted, see quotePlusTerms() on the
// server), so an alert can do what the page cannot. The default mirrors the
// site, because the page filter has to fetch exactly the result set on screen;
// keepPlus reads what the user typed, for alerts. In the hash the site decodes
// twice: "%2B" becomes a space there too, a doubly encoded "%252B" survives as
// a plus.
function getSearchQueryFromUrl({ keepPlus = false } = {}) {
    const decode = value => {
        try { return decodeURIComponent(value); } catch (error) { return value; }
    };

    const hashQuery = parseLocationHashParams().q;
    if (hashQuery) {
        const term = keepPlus
            ? decode(decode(hashQuery.replace(/\+/g, ' ')))
            : decode(decode(hashQuery).replace(/\+/g, ' '));
        return term.trim();
    }

    const pathQuery = (window.location.pathname.match(/\/q\/([^/]+)/) || [, ''])[1];
    if (pathQuery) {
        const term = keepPlus
            ? decode(pathQuery.replace(/\+/g, ' '))
            : decode(pathQuery).replace(/\+/g, ' ');
        return term.replace(/-/g, ' ').trim();
    }

    return '';
}

/** A link cut off halfway a %2C still belongs to a page that has to be cleaned. */
function decodeHashValue(value) {
    try {
        return decodeURIComponent(value);
    } catch (error) {
        return value;
    }
}

/**
 * The facet filters on screen, in the three shapes /lrp/api/search takes:
 * attributesById[], attributesByKey[] ("key:value") and attributeRanges[]
 * ("key:from:to"). This is the site's own merge, done from the outside.
 *
 * Two sources, because the page splits them. What the path carries was resolved
 * server-side and sits in searchRequest. What the user clicked afterwards — the
 * checkboxes, the price slider — is applied client-side and only ever reaches
 * the fragment, which is why __NEXT_DATA__ keeps describing a page without it.
 * Range ends live under separate "<key>From"/"<key>To" fragment keys and are
 * joined back up here; "f" and "n" hold comma-separated attribute value ids.
 */
function readSearchFilters(nextData) {
    const searchRequest = nextData?.props?.pageProps?.searchRequestAndResponse?.searchRequest;
    const hashParams = parseLocationHashParams();
    const filters = {};

    const ids = [
        ...(searchRequest?.attributesById || []),
        ...[hashParams.f, hashParams.n].filter(Boolean).flatMap(value => decodeHashValue(value).split(','))
    ].map(String).filter(value => /^\d+$/.test(value));
    if (ids.length > 0) filters.attributesById = [...new Set(ids)];

    const keyed = (searchRequest?.attributesByKey || [])
        .filter(entry => entry && entry.attributeKey && entry.attributeValueKey)
        .map(entry => `${entry.attributeKey}:${entry.attributeValueKey}`);
    if (keyed.length > 0) filters.attributesByKey = [...new Set(keyed)];

    const ranges = new Map();
    (searchRequest?.attributeRanges || []).forEach(entry => {
        if (entry && entry.attributeKey) ranges.set(entry.attributeKey, { from: entry.from, to: entry.to });
    });
    Object.entries(hashParams).forEach(([name, value]) => {
        const match = name.match(/^(.+?)(From|To)$/);
        if (!match || !value) return;
        const range = ranges.get(match[1]) || { from: null, to: null };
        range[match[2].toLowerCase()] = value;
        ranges.set(match[1], range);
    });
    if (ranges.size > 0) {
        filters.attributeRanges = [...ranges.entries()]
            .map(([key, range]) => searchRangeParam(key, range.from, range.to));
    }

    return filters;
}

// An end left open is still a range, and the endpoint wants the word rather than
// a gap: "PriceCents::50000" is a 400, "PriceCents:null:50000" is not.
function searchRangeParam(key, from, to) {
    const end = value => (value === null || value === undefined || value === '' ? 'null' : value);
    return `${key}:${end(from)}:${end(to)}`;
}

function getNextDataQuery() {
    try {
        const nextDataEl = document.getElementById('__NEXT_DATA__');
        if (!nextDataEl) return null;

        const nextData = JSON.parse(nextDataEl.textContent);
        const query = nextData.query || {};

        // Marktplaats navigates client-side between searches and never rewrites
        // __NEXT_DATA__ when it does, so it can still describe a *previous*
        // search. The path is the one part it can never get wrong, and it is also
        // where the category lives, so the path decides.
        const categories = nextData.props?.pageProps?.searchRequestAndResponse?.searchRequest?.categories;
        // A seller's results can have their own /l/ or /q/ path.
        const path = window.location.pathname.replace(SEARCH_SELLER_PREFIX, '');
        // l2Categories, plural: the site reports the subcategory as a list even
        // when the page shows one. Read as l2Category the key was always
        // undefined, and the path check below then only ever validated the main
        // category — a stale subcategory passed it unnoticed.
        const categoryKeys = [
            categories?.l1Category?.key,
            ...(categories?.l2Categories || []).map(item => item?.key)
        ].filter(Boolean);

        if (path.startsWith('/l/') && categoryKeys.some(key => !path.includes(`/${key}/`))) return null;

        const urlQuery = getSearchQueryFromUrl();
        const dataQuery = String(query.searchQuery || '').trim();
        if (!urlQuery && dataQuery) return null;

        // The URL wins: on category pages the term only exists in the hash.
        const result = { ...query, searchQuery: urlQuery };

        // __NEXT_DATA__ calls the subcategory l2CategoryIds, and so does
        // /lrp/api/search: sent as l2CategoryId it is accepted and then ignored,
        // and the search runs on the whole main category instead. Normalised to
        // a list of ids here so every caller sends it the way the page does.
        const l2Ids = [query.l2CategoryIds].flat()
            .flatMap(value => String(value ?? '').split(','))
            .map(value => value.trim())
            .filter(value => /^\d+$/.test(value));
        if (l2Ids.length > 0) result.l2CategoryIds = l2Ids;
        else delete result.l2CategoryIds;

        // The facet filters, under the names /lrp/api/search actually answers
        // to. nextData.query only has the path-shaped ones, and the endpoint
        // takes those and ignores them.
        Object.assign(result, readSearchFilters(nextData));

        // A /q/ search has no category in its URL, so a category still sitting in
        // __NEXT_DATA__ is one the user has left behind: clicking "Wis de
        // categorie" is enough to get here. Keeping it would quietly search
        // inside the category they just removed.
        if (!path.startsWith('/l/') && categoryKeys.length > 0) {
            delete result.l1CategoryId;
            delete result.l2CategoryIds;
            // The facets go with it. They were read off the same snapshot, and
            // that snapshot is the one thing we already know is out of date —
            // keeping half of it would describe a search that never existed. What
            // stands behind the # is of the search on screen, and stays.
            delete result.attributesById;
            delete result.attributesByKey;
            delete result.attributeRanges;
            Object.assign(result, readSearchFilters(null));
        }

        return result;
    } catch (error) {
        return null;
    }
}

// Rebuilds the search the page itself is showing. Every parameter has to match
// Marktplaats' own request: adding a sort order or a title-and-description flag
// the page did not use returns a completely different result set, so the offsets
// we scan would no longer line up with the /p/N/ pages we send the user to.
function buildSearchApiUrl(offset, limit) {
    const hashParams = parseLocationHashParams();
    const query = getNextDataQuery();
    if (query === null) return null;

    const params = new URLSearchParams();
    params.set('limit', limit);
    params.set('offset', offset);

    const sellerId = window.location.pathname.match(SEARCH_SELLER_PREFIX)?.[1];
    if (sellerId) params.append('sellerIds[]', sellerId);
    if (query.searchQuery) params.set('query', query.searchQuery);
    if (query.l1CategoryId) params.set('l1CategoryId', query.l1CategoryId);
    (query.l2CategoryIds || []).forEach(id => params.append('l2CategoryIds[]', id));
    if (query.postcode) params.set('postcode', query.postcode);
    if (query.distanceMeters) params.set('distanceMeters', query.distanceMeters);
    if (query.searchInTitleAndDescription) params.set('searchInTitleAndDescription', query.searchInTitleAndDescription);

    // Repeated keys, not comma-joined values, and never the attributesValuesIds
    // spelling the URL uses: /lrp/api/search accepts that one and then returns
    // the unfiltered set, which is a whole different list of advertisements
    // than the page is showing.
    if (hashParams.Language) {
        query.attributesByKey = (query.attributesByKey || []).filter(value => !value.startsWith('Language:'));
        query.attributesByKey.push('Language:' + hashParams.Language);
    }
    ['attributesById', 'attributesByKey', 'attributeRanges'].forEach(key => {
        (query[key] || []).forEach(value => params.append(`${key}[]`, value));
    });

    // Hash params override __NEXT_DATA__ (that is what the page does too).
    if (hashParams.postcode) params.set('postcode', hashParams.postcode);
    if (hashParams.distanceMeters) params.set('distanceMeters', hashParams.distanceMeters);

    // "Standaard" sorting means *no* sort parameters at all — sending
    // sortBy=SORT_INDEX instead changes which listings the search returns.
    if (hashParams.sortBy && hashParams.sortOrder) {
        // Newest first is asked for by real date, see askByRealDate() in
        // search-bridge.js.
        const isNewestFirst = hashParams.sortBy === 'SORT_INDEX' && hashParams.sortOrder === 'DECREASING';
        const isByRealDate = isNewestFirst && CLEANPLAATS.settings.removeTopAds && !CLEANPLAATS.runtime.isRealDateRefused;
        params.set('sortBy', isByRealDate ? 'START_DATE' : hashParams.sortBy);
        params.set('sortOrder', hashParams.sortOrder);
    }

    params.set('viewOptions', hashParams.view === 'gallery-view' ? 'gallery-view' : 'list-view');

    return `/lrp/api/search?${params.toString()}`;
}

// topAdIds: the ids the same response lists as TOPADVERTENTIE, whose unlabelled
// repeats among the results removeTopAdvertisements() hides as well.
function isApiListingBlocked(apiListing, topAdIds = new Set()) {
    const listingId = (apiListing.itemId || '').toLowerCase();
    if (listingId && CLEANPLAATS.settings.blockedListings?.some(b => b.id === listingId)) return true;

    const sellerName = apiListing.sellerInformation?.sellerName || '';
    if (isSellerBlacklisted(apiListing.sellerInformation?.sellerId, sellerName)) return true;

    if (isListingCategoryBlocked(apiListing.categoryId, apiListing.l1CategoryId)) return true;

    const title = (apiListing.title || '').toLowerCase();
    if (CLEANPLAATS.settings.blacklistedTerms.some(term => title.includes(term.toLowerCase()))) return true;

    if (CLEANPLAATS.settings.blacklistedDescriptionTerms?.length > 0) {
        // Category-specific listings (cars, real estate) put their body text in
        // categorySpecificDescription and leave description empty, so checking
        // only the latter silently skips those listings.
        const description = [apiListing.description, apiListing.categorySpecificDescription]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        if (CLEANPLAATS.settings.blacklistedDescriptionTerms.some(term => description.includes(term.toLowerCase()))) return true;
    }

    if (CLEANPLAATS.settings.removeTopAds
        && (apiListing.priorityProduct === 'TOPADVERTENTIE' || topAdIds.has(listingId))) return true;
    if (CLEANPLAATS.settings.removeDagtoppers && apiListing.priorityProduct === 'DAGTOPPER') return true;
    if (CLEANPLAATS.settings.removeReservedListings && apiListing.reserved === true) return true;
    // A sticker renders only for a non-empty opvalStickerText; no listing
    // carries an ETALAGE trait (checked 2026-09).
    if (CLEANPLAATS.settings.removeOpvalStickers
        && (apiListing.opvalStickerText || apiListing.urgencyFeatureActive === true)) return true;

    // API mirror of removePromotedListings(): showWebsiteUrl renders the "Bezoek
    // website" seller link, an 'a'-prefixed itemId means the placement was bought
    // through Admarkt. Both must match the DOM rules or the scanner will send the
    // user to a page that then turns out to be empty after all.
    if (CLEANPLAATS.settings.removePromotedListings
        && (apiListing.sellerInformation?.showWebsiteUrl === true || listingId.startsWith('a'))) return true;

    // The bid filter can only be mirrored from the answers it already has: the
    // search API says nothing about bids, so counting every MIN_BID and FAST_BID
    // listing as hidden here would skip past pages that are in fact full of
    // listings. What this does buy is that a page of ads the user has already
    // been shown does not get promised as visible again.
    //
    // That leaves the scanner able to land on a page this filter then empties,
    // which needs every listing on it to have a bid. Asking about each listing
    // up front is not an option: the scanner walks up to a hundred pages.
    if (CLEANPLAATS.settings.removeListingsWithBids && isListingKnownToHaveBids(listingId)) return true;

    return false;
}

function getPageListingIds() {
    return [...getSearchResultCards()]
        .map(listing => getListingIdFromUrl(listing.querySelector('a[href*="/v/"]')?.href))
        .filter(Boolean);
}

// Before sending the user anywhere, confirm the search we rebuilt actually
// reproduces the page they are looking at. If it does not, our offsets describe
// a different result set and every verdict below would be meaningless.
async function searchMatchesCurrentPage(currentOffset, pageSize) {
    const pageIds = getPageListingIds();
    if (!pageIds.length) return false;

    const apiUrl = buildSearchApiUrl(currentOffset, pageSize);
    if (!apiUrl) return false;

    try {
        const resp = await fetch(apiUrl);
        if (!resp.ok) return false;
        const data = await resp.json();
        const apiListings = [...(data.topBlock || []), ...(data.listings || [])];
        // This response describes the page the user is on, so it is also the
        // cheapest source of the seller ids and price types for cards
        // __NEXT_DATA__ no longer covers.
        indexApiListings(apiListings);
        const apiIds = apiListings.map(listing => (listing.itemId || '').toLowerCase());

        // Paid placements rotate between requests, so require a solid majority
        // rather than an exact match.
        // At 50 or 100 per page this answer is short of private ads that
        // search-bridge.js did put on the page, so the shorter list counts.
        const overlap = pageIds.filter(id => apiIds.includes(id)).length;
        return overlap > 0 && overlap >= Math.min(pageIds.length, apiIds.length) / 2;
    } catch (error) {
        return false;
    }
}

// The start of the first page with something visible left. Looks 30 ads at a
// time whatever the page size: a bigger request leaves private ads out (see
// fillShortPage() in search-bridge.js), and would call a page empty that is not.
async function findFirstNonEmptyOffset(startOffset, pageSize, isStillWanted = () => true) {
    const MAX_REQUESTS = 100;
    const BATCH = 5;
    const step = MARKTPLAATS_PAGE_SIZE;
    const firstOffset = Math.floor(startOffset / step) * step;

    const isVisible = (listing, topAdIds) => !isApiListingBlocked(listing, topAdIds);
    // The ads above the list come with the page itself, and can be others than
    // those that came with a request for 30 of it.
    const showsTopAd = async pageOffset => {
        try {
            const resp = await fetch(buildSearchApiUrl(pageOffset, pageSize));
            const { topBlock = [] } = resp.ok ? await resp.json() : {};
            const ids = new Set(topBlock.filter(l => l.priorityProduct === 'TOPADVERTENTIE').map(l => (l.itemId || '').toLowerCase()));
            return topBlock.some(l => isVisible(l, ids));
        } catch (error) {
            return false;
        }
    };
    const checkedPages = new Set();

    for (let scanned = 0; scanned + checkedPages.size < MAX_REQUESTS; scanned += BATCH) {
        if (!isStillWanted()) return null;
        const offsets = Array.from({ length: BATCH }, (_, i) => firstOffset + (scanned + i) * step);

        const results = await Promise.all(offsets.map(async offset => {
            const apiUrl = buildSearchApiUrl(offset, step);
            if (!apiUrl) return { exhausted: true };
            try {
                // The marker keeps the background's limit rule off this request.
                const resp = await fetch(`${apiUrl}&part=1`);
                if (!resp.ok) return { exhausted: false };
                const data = await resp.json();
                const topBlock = data.topBlock || [];
                const listings = data.listings || [];
                if (!topBlock.length && !listings.length) return { exhausted: true };
                const topAdIds = new Set([...topBlock, ...listings]
                    .filter(l => l.priorityProduct === 'TOPADVERTENTIE')
                    .map(l => (l.itemId || '').toLowerCase()));
                const hasTopAd = topBlock.some(l => isVisible(l, topAdIds));
                // The first request can begin on the page the user is leaving.
                const index = listings.findIndex((l, i) => offset + i >= startOffset && isVisible(l, topAdIds));
                return { exhausted: false, hasTopAd, offset: Math.max(offset, startOffset), position: index < 0 ? undefined : offset + index };
            } catch (e) {
                return { exhausted: false };
            }
        }));

        const pageOf = position => Math.floor(position / pageSize) * pageSize;
        for (const { hasTopAd, offset, position } of results) {
            const page = pageOf(offset || 0);
            if (hasTopAd && (position === undefined || pageOf(position) > page) && !checkedPages.has(page)) {
                // At 30 this was the page itself.
                if (pageSize === step) return page;
                checkedPages.add(page);
                if (await showsTopAd(page)) return page;
            }
            if (position !== undefined) return pageOf(position);
        }

        // Every remaining offset is past the end of the result set; scanning
        // another 95 requests of nothing only makes the user wait.
        if (results.every(r => r.exhausted)) return null;
    }
    return null;
}

function buildPageUrl(pageNum) {
    const cleanPath = window.location.pathname.replace(SEARCH_PAGE_SUFFIX, '/');
    const suffix = window.location.search + window.location.hash;
    if (pageNum <= 1) return cleanPath + suffix;
    return cleanPath.replace(/\/$/, '') + `/p/${pageNum}/` + suffix;
}

function removeEmptyPageBanner() {
    document.getElementById('cleanplaats-empty-page-banner')?.remove();
}

function updateEmptyPageBanner() {
    if (!isPageHydrated()) return;

    if (!isSearchResultsPage()) {
        removeEmptyPageBanner();
        return;
    }

    const allListings = [...getSearchResultCards()];
    if (allListings.length === 0) {
        removeEmptyPageBanner();
        return;
    }

    const hasVisible = allListings.some(listing => !listing.hasAttribute('data-cleanplaats-hidden'));
    if (hasVisible) {
        removeEmptyPageBanner();
        return;
    }

    if (document.getElementById('cleanplaats-empty-page-banner')) return;

    const panelText = getPanelLocaleText();

    const banner = document.createElement('div');
    banner.id = 'cleanplaats-empty-page-banner';
    banner.innerHTML = DOMPurify.sanitize(`
        <p class="cleanplaats-empty-page-text">${panelText.emptyPageText}</p>
        <div class="cleanplaats-empty-page-actions">
            <button class="cleanplaats-empty-page-btn" id="cleanplaats-find-next-page-btn">${panelText.emptyPageFindNext}</button>
            <button class="cleanplaats-empty-page-btn cleanplaats-empty-page-peek" id="cleanplaats-empty-page-peek" type="button"></button>
            <span class="cleanplaats-empty-page-status" id="cleanplaats-empty-page-status"></span>
        </div>
    `);

    const listingsEl = document.querySelector('.hz-Listings, .hz-ContentCards');
    if (listingsEl) {
        listingsEl.insertAdjacentElement('beforebegin', banner);
    }

    document.getElementById('cleanplaats-empty-page-peek')?.addEventListener('click', () => setPeeking(!isPeeking()));
    document.getElementById('cleanplaats-find-next-page-btn')?.addEventListener('click', async () => {
        const btn = document.getElementById('cleanplaats-find-next-page-btn');
        const status = document.getElementById('cleanplaats-empty-page-status');
        if (!btn || !status) return;

        btn.disabled = true;

        const searchingPhrases = panelText.emptyPageSearchingPhrases;
        let phraseIndex = Math.floor(Math.random() * searchingPhrases.length);
        status.textContent = searchingPhrases[phraseIndex];
        status.classList.add('searching');
        const phraseInterval = setInterval(() => {
            phraseIndex = (phraseIndex + 1) % searchingPhrases.length;
            status.textContent = searchingPhrases[phraseIndex];
        }, 1800);

        const hashParams = parseLocationHashParams();
        const userLimit = Number(hashParams.limit) || Number(CLEANPLAATS.settings.resultsPerPage) || MARKTPLAATS_PAGE_SIZE;
        const currentPage = Number(window.location.pathname.match(SEARCH_PAGE_SUFFIX)?.[1]) || 1;
        const currentPageOffset = (currentPage - 1) * userLimit;
        const nextOffset = currentPageOffset + userLimit;

        // The site can go on to another search without a new page.
        const startedAt = window.location.href;
        const isStillHere = () => window.location.href === startedAt;

        const canSearch = await searchMatchesCurrentPage(currentPageOffset, userLimit);
        if (!canSearch) {
            clearInterval(phraseInterval);
            status.classList.remove('searching');
            status.textContent = panelText.emptyPageSearchUnavailable;
            btn.disabled = false;
            return;
        }

        const foundOffset = await findFirstNonEmptyOffset(nextOffset, userLimit, isStillHere);
        clearInterval(phraseInterval);
        status.classList.remove('searching');

        if (!isStillHere()) {
            status.textContent = '';
            btn.disabled = false;
            return;
        }

        if (foundOffset == null) {
            status.textContent = panelText.emptyPageNotFound;
            btn.disabled = false;
            return;
        }

        status.textContent = panelText.emptyPageFound;
        const targetPage = foundOffset / userLimit + 1;
        setTimeout(() => { if (isStillHere()) window.location.href = buildPageUrl(targetPage); }, 400);
    });
}
