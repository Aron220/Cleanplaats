/**
 * Background message handling and settings refresh.
 */

function messageListener(message, sender, sendResponse) {
    // Answered in background/seller-ads.js. Those carry megabytes, too much to
    // log.
    if (isSellerAdsMessage(message)) return false;

    console.log('Cleanplaats: messageListener received message: ', message);

    if (message.action === 'keepAlive') {
        console.log('Cleanplaats: Background script woken up by content script');
        resetKeepAliveToActiveMode();
        sendResponse({ status: 'acknowledged', timestamp: Date.now() });
        refreshSettingsAndRules();
        return true;
    }

    if (message.action === 'forceRefresh') {
        console.log('Cleanplaats: Force refresh requested');
        resetKeepAliveToActiveMode();
        refreshSettingsAndRules();
        sendResponse({ status: 'refreshed' });
        return true;
    }

    if (message.action === 'sortModeChosen') {
        settingsReadyPromise.then(() => {
            if (!SORT_MODES[message.sortMode] && message.sortMode !== 'standard') return;
            defaultSortMode = message.sortMode;
            return updateApiRequestRules(resultsPerPage, defaultSortMode);
        }).then(() => sendResponse({ status: 'ok' }));
        return true;
    }

    if (message.action === 'getAlertsDataConsent') {
        hasAlertsDataConsent().then(granted => sendResponse({ granted }));
        return true;
    }

    if (message.action === 'openAlertsDataConsent') {
        openAlertsDataConsentPage(message.lang);
        sendResponse({ status: 'opened' });
        return true;
    }

    if (message.action === 'openBillingPage') {
        if (!isBillingPageUrl(message.url)) {
            sendResponse({ status: 'refused' });
            return true;
        }
        browserAPI.tabs.create({ url: message.url })
            .then(() => sendResponse({ status: 'opened' }))
            .catch(error => {
                console.error('Cleanplaats: Could not open billing page', error);
                sendResponse({ status: 'failed' });
            });
        return true;
    }

    return true;
}

/**
 * The checkout and the subscription portal are the payment provider's pages,
 * and their URL comes from our server. Only web pages get a tab: https, or
 * plain http on this machine for the fake checkout in `npm run dev:billing`.
 */
function isBillingPageUrl(raw) {
    try {
        const url = new URL(raw);
        if (url.protocol === 'https:') return true;
        return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    } catch (error) {
        return false;
    }
}

/**
 * Firefox's built-in data consent. Zoekopdrachten is the one feature that
 * sends anything to our server (the e-mail address, the searches and the
 * filters), so those data types are declared optional in the manifest and
 * asked for only when someone opens the feature, instead of putting every
 * installer through a data prompt for something most never use.
 *
 * What the manifest does not name is not asked for. Chrome has no such system,
 * and neither does a Firefox with the feature switched off: getAll() then has
 * no data_collection key at all, and there is nothing to ask.
 *
 * Only these types are needed here. A type added to the manifest for something
 * else must not lock people out of zoekopdrachten until they agree to that too.
 */
const ALERTS_DATA_TYPES = ['personallyIdentifyingInfo', 'searchTerms'];

function getAlertsDataCollection() {
    const gecko = browserAPI.runtime.getManifest().browser_specific_settings?.gecko;
    return (gecko?.data_collection_permissions?.optional || []).filter(type => ALERTS_DATA_TYPES.includes(type));
}

async function hasAlertsDataConsent() {
    const wanted = getAlertsDataCollection();
    if (!wanted.length || !browserAPI.permissions?.getAll) return true;
    try {
        const { data_collection: granted } = await browserAPI.permissions.getAll();
        if (!Array.isArray(granted)) return true;
        return wanted.every(type => granted.includes(type));
    } catch (error) {
        console.error('Cleanplaats: Could not read data collection consent', error);
        return false;
    }
}

/**
 * permissions.request() only works from a click inside an extension page: a
 * content script has no permissions API, and a click relayed here as a message
 * no longer counts as the user's. So the panel opens this small page, and the
 * button on it is what asks Firefox.
 */
function openAlertsDataConsentPage(lang) {
    const url = browserAPI.runtime.getURL(`pages/data-consent.html?lang=${lang === 'fr' ? 'fr' : 'nl'}`);
    // Firefox for Android has no windows API; a tab is the only way there.
    if (browserAPI.windows?.create) {
        browserAPI.windows.create({ url, type: 'popup', width: 480, height: 420 });
    } else {
        browserAPI.tabs.create({ url });
    }
}

async function refreshSettingsAndRules() {
    try {
        const result = await browserAPI.storage.local.get(['cleanplaatsSettings']);

        if (result.cleanplaatsSettings) {
            const settings = JSON.parse(result.cleanplaatsSettings);
            const newResultsPerPage = settings.resultsPerPage?.toString() || '30';
            const newDefaultSortMode = settings.defaultSortMode || 'standard';
            const darkModeEnabled = Boolean(settings.darkMode);

            const hidesPromoted = settings.removePromotedListings !== false;
            if (hidesPromoted !== removePromotedListings) {
                removePromotedListings = hidesPromoted;
                await updateAdBlockingRules(removePromotedListings);
            }

            let settingsChanged = false;
            if (newResultsPerPage !== resultsPerPage) {
                console.log(`Cleanplaats: Refreshing RPP from ${resultsPerPage} to ${newResultsPerPage}`);
                resultsPerPage = newResultsPerPage;
                settingsChanged = true;
            }
            if (newDefaultSortMode !== defaultSortMode) {
                console.log(`Cleanplaats: Refreshing sort mode from ${defaultSortMode} to ${newDefaultSortMode}`);
                defaultSortMode = newDefaultSortMode;
                settingsChanged = true;
            }

            await updateDarkModeStartupScript(darkModeEnabled);

            if (settingsChanged) {
                await updateApiRequestRules(resultsPerPage, defaultSortMode);
                console.log('Cleanplaats: Settings and rules refreshed after wake-up');
            }
        }
    } catch (error) {
        console.error('Cleanplaats: Error refreshing settings:', error);
    }
}

if (browserAPI.runtime.onMessage) {
    if (!browserAPI.runtime.onMessage.hasListener(messageListener)) {
        browserAPI.runtime.onMessage.addListener(messageListener);
    }
}
