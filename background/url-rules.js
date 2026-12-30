/**
 * Background URL rewriting and DNR rule management.
 */

function parseHashOptions(hashStr) {
    const options = {};
    if (!hashStr || hashStr.length < 2) return options;
    const hashKeysValues = hashStr.substring(1).split('|');
    for (let i = 0; i < hashKeysValues.length; ++i) {
        // Up to the first colon: a search term can have one itself.
        const colon = hashKeysValues[i].indexOf(':');
        if (colon < 1) continue;
        options[hashKeysValues[i].slice(0, colon)] = hashKeysValues[i].slice(colon + 1);
    }
    return options;
}

function buildHashOptions(options) {
    const entries = Object.entries(options).filter(([_, v]) => v && v !== '');
    if (entries.length === 0) return '';
    let hashStr = '#';
    for (const key in options) {
        if (options[key] && options[key] !== '') {
            hashStr += key + ':' + options[key] + '|';
        }
    }
    if (hashStr.endsWith('|')) {
        hashStr = hashStr.substring(0, hashStr.length - 1);
    }
    return hashStr;
}

function getModifiedUrlIfNeeded(urlString, currentResultsPerPage, currentDefaultSortMode, keepExplicitSort = false) {
    const url = new URL(urlString);
    const options = parseHashOptions(url.hash);
    let needsRewrite = false;
    const hasExplicitSort = Boolean(options.sortBy && options.sortOrder);

    // Without a limit the site shows 30, so then there is nothing to add.
    if ((options.limit || '30') !== currentResultsPerPage) {
        options.limit = currentResultsPerPage;
        needsRewrite = true;
    }

    if (currentDefaultSortMode !== 'standard') {
        const sortConfig = SORT_MODES[currentDefaultSortMode];
        if (sortConfig && !hasExplicitSort) {
            options.sortBy = sortConfig.sortBy;
            options.sortOrder = sortConfig.sortOrder;
            needsRewrite = true;
        } else if (sortConfig && !keepExplicitSort && (options.sortBy !== sortConfig.sortBy || options.sortOrder !== sortConfig.sortOrder)) {
            options.sortBy = sortConfig.sortBy;
            options.sortOrder = sortConfig.sortOrder;
            needsRewrite = true;
        }
    } else if (hasExplicitSort && !keepExplicitSort) {
        delete options.sortBy;
        delete options.sortOrder;
        needsRewrite = true;
    }

    if (needsRewrite) {
        url.hash = buildHashOptions(options);
        return url.href;
    }
    return null;
}

async function updateApiRequestRules(currentResultsPerPage, currentDefaultSortMode) {
    console.log(`Cleanplaats: updateApiRequestRules called with RPP: ${currentResultsPerPage}, Sort: ${currentDefaultSortMode}`);
    const rulesToRemove = [API_RULE_ID, API_CHUNK_RULE_ID];
    const rulesToAdd = [];
    const shouldModifyApi = currentResultsPerPage !== '30';

    if (shouldModifyApi) {
        // A single substring urlFilter scoped by requestDomains; '|'-joined
        // alternatives are not valid urlFilter syntax and Firefox rejects them.
        const rule = {
            id: API_RULE_ID,
            priority: 1,
            action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [], addOrReplaceParams: [] } } } },
            condition: { urlFilter: API_URL_FILTER, requestDomains: API_REQUEST_DOMAINS, resourceTypes: ['xmlhttprequest'] }
        };
        if (currentResultsPerPage !== '30') {
            rule.action.redirect.transform.queryTransform.addOrReplaceParams.push({ key: 'limit', value: currentResultsPerPage });
        }
        rulesToAdd.push(rule);
        console.log('Cleanplaats: Adding declarativeNetRequest rule:', JSON.parse(JSON.stringify(rule)));
        // Higher priority than the redirect above, so the chunk requests of
        // search-bridge keep their own limit of 30.
        rulesToAdd.push({
            id: API_CHUNK_RULE_ID,
            priority: 2,
            action: { type: 'allow' },
            condition: { urlFilter: API_CHUNK_MARKER, requestDomains: API_REQUEST_DOMAINS, resourceTypes: ['xmlhttprequest'] }
        });
    } else {
        console.log('Cleanplaats: Removing declarativeNetRequest rule as settings are default.');
    }
    try {
        await browserAPI.declarativeNetRequest.updateDynamicRules({ removeRuleIds: rulesToRemove, addRules: rulesToAdd });
        console.log('Cleanplaats: declarativeNetRequest rules updated successfully.');
    } catch (error) {
        console.error('Cleanplaats: Error updating declarativeNetRequest rules:', error, JSON.stringify(rulesToAdd));
    }
}

// Blocks ad/tracking requests outright. resourceTypes is intentionally omitted:
// declarativeNetRequest then matches every type *except* main_frame, so the page
// itself always loads. initiatorDomains keeps the rules from firing anywhere but
// the three marketplace sites.
async function updateAdBlockingRules(promotedListingsHidden) {
    const activeRules = promotedListingsHidden
        ? AD_BLOCK_RULES.concat(PROMOTED_BLOCK_RULES)
        : AD_BLOCK_RULES;

    const rulesToAdd = activeRules.map(rule => ({
        id: rule.id,
        priority: 1,
        action: { type: 'block' },
        condition: {
            urlFilter: rule.urlFilter,
            initiatorDomains: API_REQUEST_DOMAINS
        }
    }));

    try {
        await browserAPI.declarativeNetRequest.updateDynamicRules({
            removeRuleIds: ALL_BLOCK_RULE_IDS,
            addRules: rulesToAdd
        });
        console.log(`Cleanplaats: Ad blocking rules updated (${rulesToAdd.length} active, promoted=${promotedListingsHidden}).`);
    } catch (error) {
        console.error('Cleanplaats: Error updating ad blocking rules:', error, JSON.stringify(rulesToAdd));
    }
}

async function handleHashNavigation(details) {
    await settingsReadyPromise;
    if (details.frameId !== 0 || details.parentFrameId !== -1) return;

    console.log('Cleanplaats: handleHashNavigation triggered.', `URL: ${details.url}`, `Transition: ${details.transitionType}`);

    const urlMatches = HASH_URL_PATTERNS.some(pattern => details.url.startsWith(pattern));
    if (!urlMatches) {
        console.log('Cleanplaats: handleHashNavigation - URL does not match HASH_URL_PATTERNS, skipping.', details.url);
        return;
    }

    const newUrl = getModifiedUrlIfNeeded(details.url, resultsPerPage, defaultSortMode);
    console.log(`Cleanplaats: handleHashNavigation - Original URL: ${details.url}, Processed newUrl: ${newUrl}`);

    if (newUrl && newUrl !== details.url) {
        console.log(`Cleanplaats: Rewriting URL via onBeforeNavigate from ${details.url} to ${newUrl}`);
        browserAPI.tabs.update(details.tabId, { url: newUrl });
        if (details.transitionType === undefined) {
            console.log(`Cleanplaats: TransitionType was undefined. Attempting follow-up reload for ${newUrl}`);
            setTimeout(async () => {
                try {
                    const tab = await browserAPI.tabs.get(details.tabId);
                    if (tab && tab.url === newUrl) {
                        console.log(`Cleanplaats: Tab ${details.tabId} URL matches, proceeding with reload.`);
                        browserAPI.tabs.reload(details.tabId);
                    } else {
                        console.log(`Cleanplaats: Tab ${details.tabId} URL changed or tab closed (current: ${tab ? tab.url : 'N/A'}), skipping reload.`);
                    }
                } catch (error) {
                    console.warn(`Cleanplaats: Error getting tab ${details.tabId} for reload: ${error.message}`);
                }
            }, 150);
        }
    }
}

// tabs.update() adds a step to the history, also when only the # changes. Going
// back then lands on the address without our options, which is corrected into
// yet another step, and nobody gets back past it. Only the page itself can
// replace its address, see theme-init.js.
async function replaceTabUrl(tabId, fromUrl, newUrl) {
    try {
        if (await browserAPI.tabs.sendMessage(tabId, { action: 'replaceUrl', fromUrl, newUrl }, { frameId: 0 })) return;
    } catch (error) {
        // A page from before this version was installed: nobody listens there.
    }
    try {
        // Not when it has gone on to another page, or is closed.
        const { url } = await browserAPI.tabs.get(tabId);
        if (url === fromUrl) await browserAPI.tabs.update(tabId, { url: newUrl });
    } catch (error) {
        console.warn('Cleanplaats: Could not correct the address of a tab', error);
    }
}

async function handleHistoryStateUpdated(details) {
    await settingsReadyPromise;
    if (details.frameId !== 0 || details.parentFrameId !== -1) return;

    console.log('Cleanplaats: handleHistoryStateUpdated triggered.', `URL: ${details.url}`, `Transition: ${details.transitionType}`);

    const urlMatches = HASH_URL_PATTERNS.some(pattern => details.url.startsWith(pattern));
    if (!urlMatches) {
        console.log('Cleanplaats: handleHistoryStateUpdated - URL does not match HASH_URL_PATTERNS, skipping.', details.url);
        return;
    }

    // A sort picked on the site reaches its URL before the content script's
    // save reaches us, so the URL's sort is kept here rather than replaced by
    // a default that is one step behind.
    const newUrl = getModifiedUrlIfNeeded(details.url, resultsPerPage, defaultSortMode, true);
    console.log(`Cleanplaats: handleHistoryStateUpdated - Original URL: ${details.url}, Processed newUrl: ${newUrl}`);

    if (newUrl && newUrl !== details.url) {
        console.log(`Cleanplaats: Correcting URL via onHistoryStateUpdated from ${details.url} to ${newUrl}`);
        await replaceTabUrl(details.tabId, details.url, newUrl);
    }
}
