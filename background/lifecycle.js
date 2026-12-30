/**
 * Background lifecycle and listener registration.
 */

async function handleStorageChanges(changes, areaName) {
    if (areaName !== 'local' || !changes.cleanplaatsSettings) return;

    console.log('Cleanplaats: handleStorageChanges triggered.', changes.cleanplaatsSettings);
    try {
        const newSettingsData = JSON.parse(changes.cleanplaatsSettings.newValue || '{}');
        const newResultsPerPage = newSettingsData.resultsPerPage?.toString() || '30';
        const newDefaultSortMode = newSettingsData.defaultSortMode || 'standard';
        const darkModeEnabled = Boolean(newSettingsData.darkMode);
        const newRemovePromotedListings = newSettingsData.removePromotedListings !== false;

        let settingsActuallyChanged = false;
        if (newResultsPerPage !== resultsPerPage) {
            console.log(`Cleanplaats: Results per page changed from ${resultsPerPage} to ${newResultsPerPage}`);
            resultsPerPage = newResultsPerPage;
            settingsActuallyChanged = true;
        }
        if (newDefaultSortMode !== defaultSortMode) {
            console.log(`Cleanplaats: Default sort mode changed from ${defaultSortMode} to ${newDefaultSortMode}`);
            defaultSortMode = newDefaultSortMode;
            settingsActuallyChanged = true;
        }

        await updateDarkModeStartupScript(darkModeEnabled);

        if (settingsActuallyChanged) {
            await updateApiRequestRules(resultsPerPage, defaultSortMode);
        }

        if (newRemovePromotedListings !== removePromotedListings) {
            console.log(`Cleanplaats: removePromotedListings changed from ${removePromotedListings} to ${newRemovePromotedListings}`);
            removePromotedListings = newRemovePromotedListings;
            await updateAdBlockingRules(removePromotedListings);
        }
    } catch (error) {
        console.error('Cleanplaats: Error parsing settings in handleStorageChanges:', error);
    }
}

async function initialize() {
    console.log('Cleanplaats background.js: initialize() called.', new Date().toISOString());

    // Register navigation listeners SYNCHRONOUSLY before the async storage load.
    // In Firefox MV3, the service worker dispatches pending events to whichever
    // listeners are already registered when it wakes up. Registering inside the
    // storage.local.get callback (async) means the event fires before the listener
    // is ever added, so the URL rewrite never happens. Chrome queues events more
    // generously, which is why the feature worked there but not in Firefox.
    try {
        if (browserAPI.webNavigation.onBeforeNavigate.hasListener(handleHashNavigation)) {
            browserAPI.webNavigation.onBeforeNavigate.removeListener(handleHashNavigation);
        }
        browserAPI.webNavigation.onBeforeNavigate.addListener(handleHashNavigation, {
            url: WAKEUP_NAVIGATION_FILTERS
        });
        console.log('Cleanplaats: Added webNavigation.onBeforeNavigate listener with wakeup filters.');
    } catch (error) {
        console.error('Cleanplaats: Error setting up onBeforeNavigate listener:', error);
    }

    try {
        if (browserAPI.webNavigation.onHistoryStateUpdated.hasListener(handleHistoryStateUpdated)) {
            browserAPI.webNavigation.onHistoryStateUpdated.removeListener(handleHistoryStateUpdated);
        }
        browserAPI.webNavigation.onHistoryStateUpdated.addListener(handleHistoryStateUpdated, {
            url: WAKEUP_NAVIGATION_FILTERS
        });
        console.log('Cleanplaats: Added webNavigation.onHistoryStateUpdated listener with wakeup filters.');
    } catch (error) {
        console.error('Cleanplaats: Error setting up onHistoryStateUpdated listener:', error);
    }

    // Changing the sort or another # option on the site is a fragment-only
    // history change, which comes in as onReferenceFragmentUpdated and not as
    // onHistoryStateUpdated. Without this the site's new hash drops our limit
    // and later pages ask for offset (N-1)*30 again.
    try {
        if (browserAPI.webNavigation.onReferenceFragmentUpdated?.hasListener(handleHistoryStateUpdated)) {
            browserAPI.webNavigation.onReferenceFragmentUpdated.removeListener(handleHistoryStateUpdated);
        }
        browserAPI.webNavigation.onReferenceFragmentUpdated?.addListener(handleHistoryStateUpdated, {
            url: WAKEUP_NAVIGATION_FILTERS
        });
        console.log('Cleanplaats: Added webNavigation.onReferenceFragmentUpdated listener with wakeup filters.');
    } catch (error) {
        console.error('Cleanplaats: Error setting up onReferenceFragmentUpdated listener:', error);
    }

    // Before reading too: what is saved in the meantime would be missed.
    try {
        if (browserAPI.storage.onChanged.hasListener(handleStorageChanges)) {
            browserAPI.storage.onChanged.removeListener(handleStorageChanges);
        }
        browserAPI.storage.onChanged.addListener(handleStorageChanges);
        console.log('Cleanplaats: Added storage.onChanged listener.');
    } catch (error) {
        console.error('Cleanplaats: Error setting up storage listener:', error);
    }

    // Promise-style storage access works in both Chrome MV3 and Firefox.
    try {
        const result = await browserAPI.storage.local.get(['cleanplaatsSettings']);
        console.log('Cleanplaats: Settings loaded from storage:', result.cleanplaatsSettings);
        try {
            if (result.cleanplaatsSettings) {
                const settings = JSON.parse(result.cleanplaatsSettings);
                resultsPerPage = settings.resultsPerPage?.toString() || '30';
                defaultSortMode = settings.defaultSortMode || 'standard';
                removePromotedListings = settings.removePromotedListings !== false;
                await updateDarkModeStartupScript(Boolean(settings.darkMode));
            } else {
                await updateDarkModeStartupScript(false);
            }
        } catch (error) {
            console.error('Cleanplaats: Error parsing stored settings:', error, '. Using default settings.');
            await updateDarkModeStartupScript(false);
        }
    } catch (error) {
        console.error('Cleanplaats: Error loading settings during initialize:', error);
    }

    console.log(`Cleanplaats: Initialized with settings - RPP: ${resultsPerPage}, Sort: ${defaultSortMode}`);

    // Unblock any navigation handlers that fired before settings finished loading.
    _resolveSettingsReady();

    await updateApiRequestRules(resultsPerPage, defaultSortMode);
    await updateAdBlockingRules(removePromotedListings);

    if (browserAPI.webRequest) {
        try {
            if (typeof browserAPI.webRequest.onBeforeRequest.hasListener === 'function') {
                if (browserAPI.webRequest.onBeforeRequest.hasListener(rewriteHashRequests_MV2_compat)) {
                    browserAPI.webRequest.onBeforeRequest.removeListener(rewriteHashRequests_MV2_compat);
                }
                if (browserAPI.webRequest.onBeforeRequest.hasListener(rewriteApiRequests_MV2_compat)) {
                    browserAPI.webRequest.onBeforeRequest.removeListener(rewriteApiRequests_MV2_compat);
                }
            }
        } catch (e) {
            console.warn('Cleanplaats: Could not remove old webRequest listeners.', e);
        }
    }

    console.log('Cleanplaats: All listeners registered. Ready.');
}

browserAPI.runtime.onInstalled.addListener(async (details) => {
    console.log('Cleanplaats: runtime.onInstalled event triggered, reason: ', details.reason);
    if (details.reason === 'install' || details.reason === 'update') {
        console.log('Cleanplaats: Extension installed or updated. Clearing old declarativeNetRequest rules.');
        try {
            const existingRules = await browserAPI.declarativeNetRequest.getDynamicRules();
            const ruleIdsToRemove = existingRules.map(rule => rule.id);
            if (ruleIdsToRemove.length > 0) {
                await browserAPI.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ruleIdsToRemove });
                console.log('Cleanplaats: Successfully cleared old dynamic rules.');
            }
        } catch (error) {
            console.error('Cleanplaats: Error clearing dynamic rules on install/update:', error);
        }

        // initialize() runs at top level when the worker starts, which is before
        // this handler fires, so the clear above also wipes the rules it just
        // installed. Wait for the settings it loaded, then put them back.
        await settingsReadyPromise;
        await updateApiRequestRules(resultsPerPage, defaultSortMode);
        await updateAdBlockingRules(removePromotedListings);
    }
});

function rewriteHashRequests_MV2_compat() {}
function rewriteApiRequests_MV2_compat() {}
