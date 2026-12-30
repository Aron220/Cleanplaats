/**
 * Works around two bugs in the homepage feed's own loader. Both show with and
 * without the extension, in Firefox and in Chromium.
 *
 * The feed asks for its next page when a marker under the cards (a block of 40
 * grey placeholder cards) comes within 1000 px of the viewport, and only on
 * that change: an IntersectionObserver plus a 100 ms delay, re-armed when its
 * loading state flips. Pages it loaded before are kept in sessionStorage for
 * up to six hours and served from there on a return visit. Such a page arrives
 * within the same render, so the loading state never flips:
 *
 * 1. Stuck placeholders. After a page from that cache the marker is often
 *    still in view, and nothing asks for the next one. The grey cards stay
 *    until the marker is scrolled out of view and back. watchStuckFeed() waits
 *    to see the marker in reach and idle for a while, then moves it out of
 *    view for a moment and back, which is the change the site waits for.
 *
 * 2. Coming back lands in the footer. On the back button or F5 the browser
 *    puts the scroll back while the feed has rebuilt only its first page, so
 *    the page is too short and the scroll ends up below the marker, where
 *    nothing asks for more. The real fix for this is in search-bridge.js:
 *    it folds the cached pages into one before the site reads them, so the
 *    whole feed is drawn at once and the browser lands right by itself.
 *    What follows here is the fallback for when that fold did not happen
 *    (the site changed its cache, say). The place in the feed is saved when the page is
 *    left, and on the way back the cached pages are loaded up to the number
 *    of cards there were, by holding the marker in view (invisibly) one page
 *    at a time, some 200 ms a page. The feed and the footer are hidden
 *    meanwhile, so the user does not watch the footer and a scrollbar on
 *    the move. Then the card that was at the top is put back where it was,
 *    and kept there for two seconds, because Firefox moves the scroll once
 *    more when the page has loaded. This stops at that number, at the first
 *    page that has to come from the network, at any key, wheel, click or
 *    touch from the user, or after eight seconds, so it can never run on into
 *    the feed: a scroll position that Chromium's scroll anchoring drags along
 *    does not matter to it. (An earlier version did run on that way.)
 *
 * The marker is only ever moved with a transform, so the page keeps its
 * height and the scroll position stays where it is.
 */

var CLEANPLAATS_FEED_MARKER_SELECTOR = '.FeedItemList-module-container > .hz-ContentCards + div:not([class])';
// The site's own reach below the viewport.
var CLEANPLAATS_FEED_MARKER_MARGIN = 1000;
// How long the marker has to be in reach, idle and with no new cards before
// it counts as stuck. The site itself asks after 100 ms.
var CLEANPLAATS_FEED_STUCK_MS = 450;
var CLEANPLAATS_FEED_STUCK_TRIES = 3;
// How long the marker is kept in view for one page while coming back, and
// how many of those may go by in a row without a page before it gives up.
// A page from the cache comes some 100 ms after the site sees the marker.
var CLEANPLAATS_FEED_HOLD_MS = 400;
var CLEANPLAATS_FEED_RESTORE_TRIES = 6;
var CLEANPLAATS_FEED_POSITION_KEY = 'cleanplaats-feed-position';
// The site keeps its cache this long.
var CLEANPLAATS_FEED_POSITION_MAX_AGE = 6 * 60 * 60 * 1000;
var CLEANPLAATS_FEED_RESTORE_TIMEOUT = 8000;
// How long after coming back the card is kept in place, see finishFeedRestore().
var CLEANPLAATS_FEED_GUARD_MS = 2000;
// The longest the feed stays hidden after that, waiting for the page to load.
var CLEANPLAATS_FEED_SHOW_LATEST_MS = 1500;
var CLEANPLAATS_FEED_INPUT_EVENTS = ['wheel', 'touchstart', 'keydown', 'mousedown'];

var feedLoaderState = {
    started: false,
    // A move of the marker is under way.
    busy: false,
    // While coming back: the marker held in view for the page after `count`.
    hold: null,
    stuckTimer: 0,
    stuckCount: -1,
    stuckTries: 0,
    restore: null,
    // After coming back: the card to keep in place, see keepFeedPosition().
    guard: null
};

// Run from performCleanup() and on scroll.
function nudgeFeedLoader() {
    const marker = document.querySelector(CLEANPLAATS_FEED_MARKER_SELECTOR);
    if (!marker) return;
    startFeedLoader();

    const state = feedLoaderState;
    if (state.hold) {
        if (getFeedGridCards().length === state.hold.count && Date.now() < state.hold.until) return;
        if (getFeedGridCards().length === state.hold.count && state.restore) state.restore.misses++;
        else if (state.restore) state.restore.misses = 0;
        releaseFeedMarker(marker);
    }
    if (state.busy) return;

    if (state.restore) {
        stepFeedRestore(marker);
    } else {
        watchStuckFeed(marker);
    }
}

function startFeedLoader() {
    const state = feedLoaderState;
    if (state.started) return;
    state.started = true;

    window.addEventListener('pagehide', saveFeedPosition);

    let queued = false;
    window.addEventListener('scroll', () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            keepFeedPosition();
            nudgeFeedLoader();
        });
    }, { passive: true });

    const saved = readFeedPosition();
    if (!saved) return;
    state.restore = { ...saved, misses: 0, fromNetwork: false, deadline: Date.now() + CLEANPLAATS_FEED_RESTORE_TIMEOUT };
    CLEANPLAATS_FEED_INPUT_EVENTS.forEach(type => {
        window.addEventListener(type, cancelFeedRestore, { passive: true, capture: true });
    });

    // Normally the search bridge has folded the cached pages into one and the
    // whole feed is there at once. The browser then mostly puts the scroll
    // back itself, but Chromium sometimes does so a moment before the feed is
    // drawn and lands too high: put the card back and keep it there a while.
    // Everything below is only for when the fold did not happen.
    if (getFeedGridCards().length >= saved.cards) {
        finishFeedRestore(document.querySelector(CLEANPLAATS_FEED_MARKER_SELECTOR), true);
        return;
    }

    // The feed and the footer stay out of sight meanwhile (content.css): the
    // browser has put the scroll in the footer, and the pages coming in would
    // pull the scrollbar along. No scroll anchoring either, which in Chromium
    // drags the scroll along with every page added above it.
    document.documentElement.setAttribute('data-cleanplaats-feed-restoring', '');
    // Whatever happens: without its marker the feed gives no more signs.
    const { restore } = state;
    setTimeout(() => {
        if (state.restore === restore) finishFeedRestore(document.querySelector(CLEANPLAATS_FEED_MARKER_SELECTOR), true);
    }, CLEANPLAATS_FEED_RESTORE_TIMEOUT);
    // Every page that comes in is the cue for the next one. The cleanup pass
    // would see it too, but later.
    const root = document.getElementById('homepage-root') || document.querySelector('.FeedItemList-module-container')?.parentElement;
    if (root) {
        let queued = false;
        state.restore.mutations = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                nudgeFeedLoader();
            });
        });
        state.restore.mutations.observe(root, { childList: true, subtree: true });
    }
    // A page that is not in the cache any more is the end of what was there.
    try {
        state.restore.observer = new PerformanceObserver(list => {
            if (list.getEntries().some(entry => entry.name.includes('/hp/api/feed-items')) && state.restore) {
                state.restore.fromNetwork = true;
            }
        });
        state.restore.observer.observe({ type: 'resource' });
    } catch (error) {
        // Without it, the card count and the time limit still end it.
    }
}

function isFeedPaused() {
    return document.documentElement.hasAttribute('data-cleanplaats-feed-paused');
}

// The site's placeholders when it waits, a spinner while it loads.
function isFeedMarkerIdle(marker) {
    return !!marker.firstElementChild?.classList.contains('hz-ContentCards');
}

function isFeedMarkerInReach(marker) {
    const rect = marker.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight + CLEANPLAATS_FEED_MARKER_MARGIN;
}

function getFeedCardId(card) {
    return getListingIdFromUrl(card.querySelector('a[href*="/v/"]')?.href) || '';
}

// --- 1. Stuck placeholders ---------------------------------------------------

function watchStuckFeed(marker) {
    const state = feedLoaderState;
    if (isFeedPaused() || !isFeedMarkerIdle(marker) || !isFeedMarkerInReach(marker)) {
        clearTimeout(state.stuckTimer);
        state.stuckTimer = 0;
        return;
    }

    const count = getFeedGridCards().length;
    if (count !== state.stuckCount) {
        state.stuckCount = count;
        state.stuckTries = 0;
        clearTimeout(state.stuckTimer);
        state.stuckTimer = 0;
    }
    if (state.stuckTimer || state.stuckTries >= CLEANPLAATS_FEED_STUCK_TRIES) return;

    state.stuckTimer = setTimeout(() => {
        state.stuckTimer = 0;
        const current = document.querySelector(CLEANPLAATS_FEED_MARKER_SELECTOR);
        if (!current || state.busy || state.restore) return;
        if (getFeedGridCards().length !== state.stuckCount || isFeedPaused()
            || !isFeedMarkerIdle(current) || !isFeedMarkerInReach(current)) {
            nudgeFeedLoader();
            return;
        }
        state.stuckTries++;
        pulseFeedMarker(current, false);
    }, CLEANPLAATS_FEED_STUCK_MS);
}

// Moves the marker out of view long enough for the site's observer to see it
// gone, then either puts it back or, while coming back, holds it in view.
function pulseFeedMarker(marker, holdInView) {
    const state = feedLoaderState;
    state.busy = true;
    marker.style.transform = 'translateY(-100000px)';

    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
        marker.style.transform = '';
        if (!holdInView || !state.restore) {
            state.busy = false;
            // Look again later, in case this was not enough.
            setTimeout(nudgeFeedLoader, CLEANPLAATS_FEED_STUCK_MS);
            return;
        }
        const top = marker.getBoundingClientRect().top;
        marker.style.visibility = 'hidden';
        marker.style.transform = `translateY(${Math.round(-top)}px)`;
        state.hold = { count: getFeedGridCards().length, until: Date.now() + CLEANPLAATS_FEED_HOLD_MS };
        setTimeout(nudgeFeedLoader, CLEANPLAATS_FEED_HOLD_MS + 50);
    }, 30)));
}

function releaseFeedMarker(marker) {
    marker.style.transform = '';
    marker.style.visibility = '';
    feedLoaderState.hold = null;
    feedLoaderState.busy = false;
}

// --- 2. Coming back ----------------------------------------------------------

function saveFeedPosition() {
    // Leaving halfway through coming back: what was saved still stands.
    if (feedLoaderState.restore) return;
    const cards = getFeedGridCards();
    if (!cards.length) return;

    const anchor = [...cards].find(card => {
        const rect = card.getBoundingClientRect();
        return rect.height > 0 && rect.top >= 0 && rect.top < window.innerHeight && getFeedCardId(card);
    });
    try {
        sessionStorage.setItem(CLEANPLAATS_FEED_POSITION_KEY, JSON.stringify({
            path: location.pathname + location.search,
            at: Date.now(),
            cards: cards.length,
            y: Math.round(window.scrollY),
            anchor: anchor ? getFeedCardId(anchor) : '',
            offset: anchor ? Math.round(anchor.getBoundingClientRect().top) : 0
        }));
    } catch (error) {
        // A full sessionStorage only costs the way back.
    }
}

function readFeedPosition() {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (!navigation || (navigation.type !== 'back_forward' && navigation.type !== 'reload')) return null;

    let saved = null;
    try {
        saved = JSON.parse(sessionStorage.getItem(CLEANPLAATS_FEED_POSITION_KEY) || 'null');
    } catch (error) {
        return null;
    }
    if (!saved || saved.path !== location.pathname + location.search) return null;
    if (!(Date.now() - saved.at < CLEANPLAATS_FEED_POSITION_MAX_AGE)) return null;
    // At the top of the page there is nothing to bring back.
    if (!(saved.cards > 0) || !(saved.y > 100)) return null;
    return { cards: saved.cards, y: saved.y, anchor: saved.anchor, offset: saved.offset };
}

function stepFeedRestore(marker) {
    const restore = feedLoaderState.restore;
    const count = getFeedGridCards().length;
    if (count >= restore.cards || restore.fromNetwork || isFeedPaused()
        || restore.misses >= CLEANPLAATS_FEED_RESTORE_TRIES || Date.now() > restore.deadline) {
        finishFeedRestore(marker, true);
        return;
    }
    // Loading already, or not rendered yet: the next pass looks again.
    if (!isFeedMarkerIdle(marker) || !marker.getBoundingClientRect().height) {
        setTimeout(nudgeFeedLoader, 200);
        return;
    }
    pulseFeedMarker(marker, true);
}

function cancelFeedRestore(event) {
    // Keys that do not move the page are no reason to stop.
    if (event.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    const marker = document.querySelector(CLEANPLAATS_FEED_MARKER_SELECTOR);
    finishFeedRestore(marker, false);
    endFeedGuard();
}

function finishFeedRestore(marker, scrollBack) {
    const restore = feedLoaderState.restore;
    if (!restore) return;
    feedLoaderState.restore = null;
    restore.observer?.disconnect();
    restore.mutations?.disconnect();
    if (marker && (feedLoaderState.hold || feedLoaderState.busy)) releaseFeedMarker(marker);
    if (!scrollBack) {
        endFeedGuard();
        showFeedAgain();
        return;
    }

    const card = restore.anchor
        ? [...getFeedGridCards()].find(item => getFeedCardId(item) === restore.anchor && item.getBoundingClientRect().height > 0)
        : null;
    // Firefox puts the scroll back once more when the page has loaded, to a
    // place of its own (history.scrollRestoration does not stop it), so the
    // card is kept in its place for a while after, until the user moves.
    const guard = { card, offset: restore.offset, y: restore.y, until: Date.now() + CLEANPLAATS_FEED_GUARD_MS };
    feedLoaderState.guard = guard;
    keepFeedPosition(true);
    // Shown again once the card is in place: right away when the page has
    // loaded, else after the load and Firefox's jump that comes with it, but
    // never more than a moment later, whatever else the page is loading.
    if (document.readyState === 'complete') {
        requestAnimationFrame(showFeedAgain);
        return;
    }
    const fallback = setTimeout(showFeedAgain, CLEANPLAATS_FEED_SHOW_LATEST_MS);
    window.addEventListener('load', () => {
        guard.until = Math.max(guard.until, Date.now() + CLEANPLAATS_FEED_GUARD_MS);
        requestAnimationFrame(() => requestAnimationFrame(() => {
            keepFeedPosition();
            clearTimeout(fallback);
            showFeedAgain();
        }));
    }, { once: true });
}

function showFeedAgain() {
    document.documentElement.removeAttribute('data-cleanplaats-feed-restoring');
}

function keepFeedPosition(force) {
    const guard = feedLoaderState.guard;
    if (!guard) return;
    if (Date.now() > guard.until) {
        endFeedGuard();
        return;
    }
    const off = guard.card?.isConnected
        ? guard.card.getBoundingClientRect().top - guard.offset
        : guard.y - window.scrollY;
    if (force || Math.abs(off) > 60) {
        window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + off)), behavior: 'instant' });
    }
}

function endFeedGuard() {
    feedLoaderState.guard = null;
    CLEANPLAATS_FEED_INPUT_EVENTS.forEach(type => {
        window.removeEventListener(type, cancelFeedRestore, { capture: true });
    });
}
