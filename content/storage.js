/**
 * Content-script storage and state persistence.
 */

var CLEANPLAATS_HIDES_LISTINGS_STORAGE_KEY = 'cleanplaats:hidesListings';
var CLEANPLAATS_SHOWS_TOP_ADS_STORAGE_KEY = 'cleanplaats:showsTopAds';
var CLEANPLAATS_VISITS_STORAGE_KEY = 'cleanplaatsSearchVisits';

function normalizeViewedListings(viewedListings) {
    if (!viewedListings || typeof viewedListings !== 'object') {
        return {};
    }

    const normalizedEntries = Object.entries(viewedListings).reduce((accumulator, [key, value]) => {
        const listingId = getListingIdFromUrl(key);
        const timestamp = Number(value);

        if (!listingId || !Number.isFinite(timestamp) || timestamp <= 0) {
            return accumulator;
        }

        accumulator.push([listingId, timestamp]);
        return accumulator;
    }, []);

    normalizedEntries.sort((left, right) => right[1] - left[1]);
    return Object.fromEntries(normalizedEntries.slice(0, CLEANPLAATS_MAX_VIEWED_LISTINGS));
}

function setViewedListingsRuntime(viewedListings) {
    CLEANPLAATS.runtime.viewedListings = normalizeViewedListings(viewedListings);
}

function persistViewedListings() {
    return new Promise((resolve, reject) => {
        browserAPI.storage.local.set({
            [CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY]: CLEANPLAATS.runtime.viewedListings
        }, () => {
            if (browserAPI.runtime.lastError) {
                console.error('Cleanplaats: Failed to save viewed listings', browserAPI.runtime.lastError);
                reject(browserAPI.runtime.lastError);
                return;
            }

            resolve();
        });
    });
}

function isListingViewed(listingId) {
    return Boolean(listingId && CLEANPLAATS.runtime.viewedListings?.[listingId]);
}

function getViewedListingsCount() {
    return Object.keys(CLEANPLAATS.runtime.viewedListings || {}).length;
}

function markListingAsViewed(listingId) {
    const normalizedId = getListingIdFromUrl(listingId);
    if (!normalizedId) {
        return Promise.resolve(false);
    }

    CLEANPLAATS.runtime.viewedListings = normalizeViewedListings({
        ...CLEANPLAATS.runtime.viewedListings,
        [normalizedId]: Date.now()
    });

    return persistViewedListings().then(() => true);
}

function removeViewedListing(listingId) {
    const normalizedId = getListingIdFromUrl(listingId);
    if (!normalizedId || !CLEANPLAATS.runtime.viewedListings?.[normalizedId]) {
        return Promise.resolve(false);
    }

    const nextViewedListings = { ...CLEANPLAATS.runtime.viewedListings };
    delete nextViewedListings[normalizedId];
    CLEANPLAATS.runtime.viewedListings = normalizeViewedListings(nextViewedListings);

    return persistViewedListings().then(() => true);
}

function clearViewedListings() {
    CLEANPLAATS.runtime.viewedListings = {};
    return persistViewedListings().then(() => true);
}

function rememberCurrentListingVisit() {
    const listingId = getListingIdFromUrl(window.location.href);
    if (!listingId) {
        return Promise.resolve(false);
    }

    return markListingAsViewed(listingId).catch(error => {
        console.error('Cleanplaats: Failed to remember current listing visit', error);
        return false;
    });
}

function applyViewedListingsFromStorage(viewedListings) {
    setViewedListingsRuntime(viewedListings);

    if (typeof applyViewedListingIndicators === 'function') {
        applyViewedListingIndicators();
    }

    if (typeof syncViewedListingsControlsState === 'function') {
        syncViewedListingsControlsState();
    }
}

// saveSettings() writes the whole settings object, so a tab that kept its own
// copy from page load would put that copy back on its next save and silently
// undo everything done in other tabs since: block a seller in one tab, collapse
// the panel in another, and the block is gone. Every tab therefore takes over
// whatever another tab saved, the moment it is saved.
//
// Each save carries the id of the tab that wrote it. Comparing values instead
// does not work: Chromium leaves a write out of onChanged when the value did not
// change, so a tab cannot count on seeing its own writes come back, and a list of
// them goes stale and ends up swallowing a real change from another tab.
var CLEANPLAATS_SETTINGS_WRITER_KEY = 'cleanplaatsSettingsWriter';

// The stamp is unique per write, not just per tab: an unchanged stamp would be
// left out of onChanged for the same reason, and a tab's second save in a row
// would then look like it came from somewhere else.
var cleanplaatsSettingsWriteCount = 0;

function nextSettingsWriteStamp() {
    cleanplaatsSettingsWriteCount += 1;
    return `${CLEANPLAATS.runtime.settingsWriterId}:${cleanplaatsSettingsWriteCount}`;
}

function isOwnSettingsWrite(changes) {
    const stamp = changes[CLEANPLAATS_SETTINGS_WRITER_KEY]?.newValue;
    return typeof stamp === 'string' && stamp.startsWith(`${CLEANPLAATS.runtime.settingsWriterId}:`);
}

function applySettingsFromOtherTab(serializedSettings) {
    if (serializedSettings === JSON.stringify(CLEANPLAATS.settings)) {
        return;
    }

    let nextSettings;
    try {
        nextSettings = JSON.parse(serializedSettings);
    } catch (error) {
        console.error('Cleanplaats: Failed to read settings saved by another tab', error);
        return;
    }
    if (!nextSettings || typeof nextSettings !== 'object') return;

    // The numbers of someone's searches come in often, and hide nothing.
    const before = CLEANPLAATS.settings;
    const changed = Object.keys(nextSettings).filter(key => JSON.stringify(nextSettings[key]) !== JSON.stringify(before[key]));
    if (changed.every(key => key === 'alertsSummary')) {
        Object.assign(CLEANPLAATS.settings, nextSettings);
        refreshAlertsPromo();
        return;
    }

    const darkModeEnabled = Boolean(nextSettings.darkMode);
    const darkModeChanged = CLEANPLAATS.settings.darkMode !== darkModeEnabled;

    Object.assign(CLEANPLAATS.settings, nextSettings);

    if (darkModeChanged) {
        applyDarkModeToDocument(darkModeEnabled);
        syncDarkModeToggle(darkModeEnabled);
    } else {
        persistDarkModePreference(darkModeEnabled);
    }

    persistSortPreference();
    persistHidesListingsPreference();
    persistShowsTopAdsPreference();

    if (typeof syncPanelControlsToSettings === 'function') {
        syncPanelControlsToSettings();
    }
    if (changed.includes('alertsSummary')) refreshAlertsPromo();
    if (changed.includes('sellerVerificationPanelEnabled')) scheduleSellerVerificationCheck({ force: true });
    if (changed.some(key => key.startsWith('sellerAgeWarning'))) {
        CLEANPLAATS.runtime.lastSellerAgeWarningKey = '';
        scheduleSellerAgeWarningCheck({ force: true });
    }

    // Blocks can have been lifted as well as added, so start from a clean page
    // rather than only hiding more, the same way a filter toggle does.
    if (typeof runScheduledCleanup === 'function') {
        resetPreviousChanges();
        runScheduledCleanup();
    }

    updateBlacklistModal();
    updateTermsModal();
    updateBlockedListingsModal();
    if (typeof updateCategoriesModal === 'function') updateCategoriesModal();
}

function applyPanelStateFromOtherTab(serializedPanelState) {
    try {
        const nextPanelState = JSON.parse(serializedPanelState);
        if (nextPanelState && typeof nextPanelState === 'object') {
            // Only adopted, not applied: collapsing the panel in one tab should
            // not fold it away in front of the user in another. It just must not
            // be written back stale (a lost lastSeenVersion shows the update
            // popup again).
            Object.assign(CLEANPLAATS.panelState, nextPanelState);
        }
    } catch (error) {
        console.error('Cleanplaats: Failed to read panel state saved by another tab', error);
    }
}

// What other tabs save while this one is still reading, held until it is done.
var cleanplaatsChangesWhileLoading = null;

function registerSettingsStorageSync() {
    if (cleanplaatsStorageSyncRegistered || !browserAPI?.storage?.onChanged?.addListener) {
        return;
    }

    browserAPI.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;

        if (cleanplaatsChangesWhileLoading) cleanplaatsChangesWhileLoading.push(changes);
        else applyStorageChanges(changes);
    });

    cleanplaatsStorageSyncRegistered = true;
}

function applyStorageChanges(changes) {
    // Our own save coming back: this tab is already there, or further along.
    if (!isOwnSettingsWrite(changes)) {
        if (changes.cleanplaatsSettings?.newValue) {
            applySettingsFromOtherTab(changes.cleanplaatsSettings.newValue);
        }

        if (changes.panelState?.newValue) {
            applyPanelStateFromOtherTab(changes.panelState.newValue);
        }
    }

    if (Object.prototype.hasOwnProperty.call(changes, CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY)) {
        applyViewedListingsFromStorage(changes[CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY].newValue);
    }

    if (changes[CLEANPLAATS_VISITS_STORAGE_KEY]) {
        applyVisitsFromStorage(changes[CLEANPLAATS_VISITS_STORAGE_KEY].newValue);
    }
}

function loadSettings() {
    // Listening before reading: loading waits for more than the settings, and a
    // block made in another tab in the meantime would be missed, and undone by
    // the next save here.
    cleanplaatsChangesWhileLoading = [];
    registerSettingsStorageSync();

    // The ads of blocked sellers come from the background, alongside the
    // settings, see setSellerAdsFromStorage(). A search page has no use for
    // them: its own results say who the sellers are.
    const sellerAdsLoaded = isSearchResultsPage() ? Promise.resolve() : loadSellerAds();

    const settingsLoaded = new Promise((resolve, reject) => {
        browserAPI.storage.local.get(['cleanplaatsSettings', 'panelState', CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY, CLEANPLAATS_LISTING_BIDS_STORAGE_KEY], (items) => {
            if (browserAPI.runtime.lastError) {
                console.error('Cleanplaats: Failed to load settings from storage', browserAPI.runtime.lastError);
                reject(browserAPI.runtime.lastError);
                return;
            }

            try {
                const storedSettings = items.cleanplaatsSettings;
                const storedPanelState = items.panelState;

                if (storedSettings) {
                    const settings = JSON.parse(storedSettings);
                    // Dark mode included. The copy in localStorage is only there
                    // for theme-init.js, and each site has its own: read back
                    // here, a visit to 2dehands undid what was set on Marktplaats.
                    Object.assign(CLEANPLAATS.settings, settings);
                }

                if (storedPanelState) {
                    CLEANPLAATS.panelState = JSON.parse(storedPanelState);
                }

                setViewedListingsRuntime(items[CLEANPLAATS_VIEWED_LISTINGS_STORAGE_KEY]);
                setListingBidsFromStorage(items[CLEANPLAATS_LISTING_BIDS_STORAGE_KEY]);
                persistSortPreference();
                persistHidesListingsPreference();
                persistShowsTopAdsPreference();
                resolve();
            } catch (error) {
                console.error('Cleanplaats: Failed to parse settings from storage', error);
                reject(error);
            }
        });
    });

    return Promise.all([settingsLoaded, sellerAdsLoaded]).finally(() => {
        const missed = cleanplaatsChangesWhileLoading;
        cleanplaatsChangesWhileLoading = null;
        missed.forEach(applyStorageChanges);
    }).then(() => {});
}

function persistSortPreference() {
    try {
        window.localStorage.setItem(CLEANPLAATS_SORT_STORAGE_KEY, CLEANPLAATS.settings.defaultSortMode || 'standard');
    } catch (error) {
        console.warn('Cleanplaats: Failed to persist sort preference in localStorage', error);
    }
}

// theme-init.js masks the results list at document_start when this says the
// cleanup pass is going to hide something. It runs long before storage.local is
// readable, so localStorage is the only place that answer can live. The key
// name is repeated there for the same reason the theme and sort keys are.
//
// removeListingsWithBids is deliberately not in the list below, and should not
// be added to it. It is the one filter whose answer is not on the page: the
// lookups that answer it land about a second after the cards do. Masking the
// result list for a filter that cannot hide anything until then would put a
// blank page in front of every visitor for a second, and would do it on the
// many searches where nothing ends up hidden at all.
function persistHidesListingsPreference() {
    try {
        const settings = CLEANPLAATS.settings;
        const hidesSomething = Boolean(
            settings.removeTopAds
            || settings.removeDagtoppers
            || settings.removePromotedListings
            || settings.removeOpvalStickers
            || settings.removeReservedListings
            || settings.blacklistedTerms?.length
            || settings.blacklistedDescriptionTerms?.length
            || settings.blacklistedSellers?.length
            || settings.blockedListings?.length
            || settings.blockedCategories?.length
        );
        window.localStorage.setItem(CLEANPLAATS_HIDES_LISTINGS_STORAGE_KEY, hidesSomething ? 'true' : 'false');
    } catch (error) {
        console.warn('Cleanplaats: Failed to persist listing mask hint in localStorage', error);
    }
}

// For askByRealDate() in search-bridge.js, which runs in the page itself and
// from before the settings can be read.
function persistShowsTopAdsPreference() {
    try {
        window.localStorage.setItem(CLEANPLAATS_SHOWS_TOP_ADS_STORAGE_KEY, CLEANPLAATS.settings.removeTopAds ? 'false' : 'true');
    } catch (error) {
        console.warn('Cleanplaats: Failed to persist top ads preference in localStorage', error);
    }
}

function saveSettings() {
    return new Promise((resolve, reject) => {
        try {
            persistDarkModePreference(Boolean(CLEANPLAATS.settings.darkMode));
            persistSortPreference();
            persistHidesListingsPreference();
            persistShowsTopAdsPreference();
            browserAPI.storage.local.set({
                cleanplaatsSettings: JSON.stringify(CLEANPLAATS.settings),
                panelState: JSON.stringify(CLEANPLAATS.panelState),
                [CLEANPLAATS_SETTINGS_WRITER_KEY]: nextSettingsWriteStamp()
            }, () => {
                if (browserAPI.runtime.lastError) {
                    console.error('Cleanplaats: Failed to save settings to storage', browserAPI.runtime.lastError);
                    reject(browserAPI.runtime.lastError);
                    return;
                }
                scheduleAlertFiltersSync();
                resolve();
            });
        } catch (error) {
            console.error('Cleanplaats: Failed to save settings to storage', error);
            reject(error);
        }
    });
}

function resetStats() {
    Object.keys(CLEANPLAATS.stats).forEach(key => {
        CLEANPLAATS.stats[key] = 0;
    });

    updateStatsDisplay();
}
