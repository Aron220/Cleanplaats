/**
 * Content-script notifications, onboarding, and lightweight feedback UI.
 */

function showFirstTimeOnboarding() {
    const localeText = getPanelLocaleText();

    const onboarding = document.createElement('div');
    onboarding.className = 'cleanplaats-onboarding';
    onboarding.id = 'cleanplaats-onboarding';

    const stepsMarkup = localeText.onboardingSteps
        .map((step, index) => `
                <div class="cleanplaats-onboarding-step">
                    <span class="cleanplaats-onboarding-number">${index + 1}</span>
                    <p>${step}</p>
                </div>`)
        .join('');

    onboarding.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-onboarding-content">
            <div class="cleanplaats-onboarding-header" data-scene="rest">
                <h3>${localeText.onboardingTitle}</h3>
                <button id="cleanplaats-onboarding-close" class="cleanplaats-onboarding-close" aria-label="${localeText.onboardingCloseAriaLabel}">${alertIcon('close', 18)}</button>
            </div>
            <div class="cleanplaats-onboarding-steps">${stepsMarkup}
            </div>
            <button id="cleanplaats-onboarding-got-it" class="cleanplaats-onboarding-button">${localeText.onboardingButton}</button>
        </div>
    `);

    runAddOns('decorate', onboarding);

    const dismiss = () => {
        onboarding.classList.add('cleanplaats-fade-out');
        setTimeout(() => {
            onboarding.remove();
            // This modal stands where the note about the feed button goes, so
            // the note waits for it and is shown once this is out of the way.
            if (typeof maybeShowFeedSellerHint === 'function') {
                maybeShowFeedSellerHint();
            }
        }, 300);
    };

    document.body.appendChild(onboarding);

    ['cleanplaats-onboarding-close', 'cleanplaats-onboarding-got-it'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', dismiss);
    });

    setTimeout(() => {
        if (onboarding.parentNode) dismiss();
    }, 15000);
}

function shouldShowUpdatePopup(currentVersion) {
    if (!currentVersion) {
        return false;
    }

    if (CLEANPLAATS.settings.showUpdatePopups === false) {
        return false;
    }

    return CLEANPLAATS.panelState.lastSeenVersion !== currentVersion;
}

function showUpdatePopup(version) {
    const existingPopup = document.getElementById('cleanplaats-update-popup');
    if (existingPopup) {
        existingPopup.remove();
    }

    const localeText = getPanelLocaleText();
    const updateContent = CLEANPLAATS_UPDATE_NOTES[version] || localeText.updatePopupFallback;

    const popup = document.createElement('div');
    popup.className = 'cleanplaats-info-overlay cleanplaats-info-overlay--visible';
    popup.id = 'cleanplaats-update-popup';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'true');
    popup.setAttribute('aria-hidden', 'false');

    const stepsMarkup = updateContent.highlights
        .map(step => `<li>${step}</li>`)
        .join('');

    popup.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-info-card">
            <div class="cleanplaats-info-header" data-scene="rest">
                <span class="cleanplaats-info-eyebrow">${localeText.updatePopupEyebrow}</span>
                <h3 class="cleanplaats-info-title">${localeText.updatePopupTitle(version)}</h3>
                <p class="cleanplaats-info-intro">${updateContent.intro}</p>
            </div>
            <ol class="cleanplaats-info-steps">${stepsMarkup}</ol>
            ${updateContent.note ? `<p class="cleanplaats-info-note">${updateContent.note}</p>` : ''}
            <div class="cleanplaats-info-option">
                <label class="cleanplaats-switch">
                    <input type="checkbox" id="cleanplaats-update-popup-dont-show-again">
                    <span class="cleanplaats-switch-slider"></span>
                </label>
                <label for="cleanplaats-update-popup-dont-show-again" class="cleanplaats-option-label">
                    <span class="cleanplaats-option-label-text">${localeText.updatePopupDontShowAgainLabel}</span>
                </label>
            </div>
            <div class="cleanplaats-info-footer">
                <button type="button" id="cleanplaats-update-popup-close" class="cleanplaats-info-button">${localeText.updatePopupCloseButton}</button>
            </div>
        </div>
    `);

    runAddOns('decorate', popup);

    const closePopup = () => {
        popup.classList.remove('cleanplaats-info-overlay--visible');
        popup.setAttribute('aria-hidden', 'true');
        setTimeout(() => popup.remove(), 200);
        document.removeEventListener('keydown', handleKeydown);
    };

    const handleKeydown = (event) => {
        if (event.key === 'Escape') {
            closePopup();
        }
    };

    popup.addEventListener('click', (event) => {
        if (event.target === popup) {
            closePopup();
        }
    });

    document.addEventListener('keydown', handleKeydown);
    document.body.appendChild(popup);
    document.getElementById('cleanplaats-update-popup-close')?.addEventListener('click', () => {
        const dontShowAgain = document.getElementById('cleanplaats-update-popup-dont-show-again')?.checked;
        closePopup();

        if (dontShowAgain) {
            CLEANPLAATS.settings.showUpdatePopups = false;
            saveSettings().catch(error => {
                console.error('Cleanplaats: Failed to store update popup preference', error);
            });
        }

        showBubbleNotification(localeText.updatePopupThanksToast(version));
    });
}

function showWelcomeToast() {
    // The homepage of each site itself, not a subdomain or a frame on it.
    if (CLEANPLAATS.panelState.hasShownWelcomeToast ||
        location.pathname !== '/' ||
        !/^www\.(?:marktplaats\.nl|2dehands\.be|2ememain\.be)$/.test(location.hostname)) {
        return;
    }

    const toast = document.createElement('div');
    toast.className = 'cleanplaats-toast';
    toast.id = 'cleanplaats-toast';

    const message = getPanelLocaleText().welcomeToast(CLEANPLAATS.stats.totalRemoved);

    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-toast-content">
            <span class="cleanplaats-toast-icon">✨</span>
            <span class="cleanplaats-toast-message">${message}</span>
        </div>
    `);

    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('visible'), 100);
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);

    CLEANPLAATS.panelState.hasShownWelcomeToast = true;
}

function showOnboarding(currentVersion = '') {
    if (CLEANPLAATS.featureFlags.firstRun) {
        if (currentVersion) {
            CLEANPLAATS.panelState.lastSeenVersion = currentVersion;
            saveSettings().catch(error => {
                console.error('Cleanplaats: Failed to store initial version state', error);
            });
        }
        showFirstTimeOnboarding();
    } else if (shouldShowUpdatePopup(currentVersion)) {
        CLEANPLAATS.panelState.lastSeenVersion = currentVersion;
        saveSettings().catch(error => {
            console.error('Cleanplaats: Failed to store seen update version', error);
        });
        showUpdatePopup(currentVersion);
    } else {
        showWelcomeToast();
    }
}

function checkForEmptyPage() {
    clearTimeout(notificationTimeout);

    notificationTimeout = setTimeout(() => {
        // Until the next page is in, these are still the results of the last one.
        if (isSearchLoading) {
            checkForEmptyPage();
            return;
        }

        performCleanup();

        const totalListings = [...getSearchResultCards()];
        const visibleListings = totalListings.filter(listing => !listing.hasAttribute('data-cleanplaats-hidden'));
        const hiddenCount = totalListings.length - visibleListings.length;

        if (hiddenCount === 0) return;

        clearAllNotifications();

        const panelText = getPanelLocaleText();
        if (visibleListings.length === 0) {
            showBubbleNotification(panelText.emptyPageToast);
        } else if (visibleListings.length < 5) {
            showBubbleNotification(panelText.fewResultsToast(visibleListings.length, hiddenCount));
        }
    }, 1000);
}

function getSellerAgeInfoFromPage() {
    const sellerRoot = document.querySelector(CLEANPLAATS_SELLER_INFO_SELECTOR);
    const sellerRows = Array.from(sellerRoot?.querySelectorAll(CLEANPLAATS_SELLER_INFO_ROW_SELECTOR) || []);
    const sellerAgeRow = sellerRows.find(row => parseSellerAgeToDays(row.textContent) !== null);
    const sellerNameElement = sellerRoot?.querySelector(CLEANPLAATS_SELLER_INFO_NAME_SELECTOR);
    const sellerAgeText = sellerAgeRow?.textContent?.trim() || '';
    const sellerName = sellerNameElement?.textContent?.trim() || getPanelLocaleText().sellerAgeFallbackName;
    const sellerAgeDays = parseSellerAgeToDays(sellerAgeText);

    if (!sellerAgeText || sellerAgeDays === null) {
        return null;
    }

    return {
        sellerName,
        sellerAgeText,
        sellerAgeDays
    };
}

function maybeShowSellerAgeWarning(options = {}) {
    const force = options.force === true;

    if (!isProductDetailPage()) {
        clearSellerAgeWarningToast();
        return;
    }

    if (!CLEANPLAATS.settings.sellerAgeWarningEnabled) {
        clearSellerAgeWarningToast();
        return;
    }

    const sellerAgeInfo = getSellerAgeInfoFromPage();
    if (!sellerAgeInfo) {
        clearSellerAgeWarningToast();
        return;
    }

    const thresholdDays = getSellerAgeWarningThresholdDays();
    if (sellerAgeInfo.sellerAgeDays >= thresholdDays) {
        clearSellerAgeWarningToast();
        return;
    }

    const warningKey = `${location.pathname}|${sellerAgeInfo.sellerAgeText}|${thresholdDays}`;
    if (!force && CLEANPLAATS.runtime.lastSellerAgeWarningKey === warningKey) {
        return;
    }

    CLEANPLAATS.runtime.lastSellerAgeWarningKey = warningKey;
    showSellerAgeWarningToast(sellerAgeInfo);
}

function scheduleSellerAgeWarningCheck(options = {}) {
    const force = options.force === true;
    const resetState = options.resetState === true;

    if (resetState) {
        CLEANPLAATS.runtime.lastSellerAgeWarningKey = '';
    }

    window.clearTimeout(CLEANPLAATS.runtime.sellerAgeCheckTimer);
    CLEANPLAATS.runtime.sellerAgeCheckTimer = window.setTimeout(() => {
        maybeShowSellerAgeWarning({ force });
    }, 180);
}

function clearAllNotifications() {
    const notifications = document.querySelectorAll('[id^="cleanplaats-"]');
    notifications.forEach(notification => {
        if (notification.classList.contains('cleanplaats-empty-notification') ||
            notification.id === 'cleanplaats-loading' ||
            notification.id === 'cleanplaats-seller-age-warning-toast') {
            notification.remove();
        }
    });
    notificationVisible = false;
}

function clearBubbleNotification() {
    const toast = document.getElementById('cleanplaats-bubble-notification');
    if (toast) {
        toast.classList.remove('visible');
        setTimeout(() => {
            if (toast) {
                toast.remove();
            }
        }, 300);
    }
}

// On a page change the site jumps to the top and leaves the old results there
// until the new ones are in, as if nothing happened. Above 30 results per page
// that takes longer, because search-bridge.js needs a second round of requests.
// A quick answer shows no sign at all, and the sign stays until the site has
// had time to draw the new results.
var SEARCH_LOADING_SHOW_AFTER_MS = 300;
// The wait at 30 is the site's own and usually short: a flash on every page
// would be more restless than no sign.
var SEARCH_LOADING_SHOW_AFTER_AT_30_MS = 1000;
var SEARCH_LOADING_HIDE_AFTER_MS = 300;
var searchLoadingTimer = 0;
var isSearchLoading = false;

function updateSearchLoadingSign(isLoading) {
    clearTimeout(searchLoadingTimer);
    const sign = document.getElementById('cleanplaats-search-loading');

    if (!isLoading) {
        searchLoadingTimer = setTimeout(() => {
            isSearchLoading = false;
            sign?.remove();
        }, SEARCH_LOADING_HIDE_AFTER_MS);
        return;
    }
    isSearchLoading = true;
    if (sign) return;
    // Opening a page makes the site search again, once or twice, over results
    // that are already there. Only a search someone asked for here counts.
    if (navigator.userActivation?.hasBeenActive === false) return;

    searchLoadingTimer = setTimeout(() => {
        const newSign = document.createElement('div');
        newSign.id = 'cleanplaats-search-loading';
        newSign.setAttribute('role', 'status');
        const squares = document.createElement('span');
        squares.className = 'cleanplaats-search-loading-squares';
        squares.append(...[1, 2, 3].map(() => document.createElement('i')));
        const label = document.createElement('div');
        label.className = 'cleanplaats-search-loading-label';
        label.append(squares, getPanelLocaleText().searchLoading);
        newSign.append(label);
        document.body.appendChild(newSign);
    }, Number(CLEANPLAATS.settings.resultsPerPage) > 30 ? SEARCH_LOADING_SHOW_AFTER_MS : SEARCH_LOADING_SHOW_AFTER_AT_30_MS);
}

function showSettingFeedback() {
    return;
}

function showBlacklistToast(sellerName, onUndo) {
    const panelText = getPanelLocaleText();
    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast';

    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon eye">👁</span>
            <div class="cleanplaats-toast-message">
                <strong>${sellerName} ${panelText.blacklistToastHiddenSuffix}</strong>
                <span>${panelText.blacklistToastHint}</span>
            </div>
        </div>
    `);

    // Gone at once on an undo, to make room for the toast that says the seller
    // is back.
    if (onUndo) {
        addToastUndoButton(toast, () => {
            clearTimeout(toast.timeoutId);
            toast.remove();
            onUndo();
        });
    }

    appendBlacklistToast(toast);
    setTimeout(() => {
        requestAnimationFrame(() => toast.classList.add('visible'));
    }, 50);

    scheduleToastDismiss(toast, onUndo ? CLEANPLAATS_UNDO_TOAST_MS : 3000);
}

function showBulkBlacklistToast(count) {
    const panelText = getPanelLocaleText();
    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast';

    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon eye">👁</span>
            <div class="cleanplaats-toast-message">
                <strong>${count} ${panelText.blacklistToastHiddenPluralSuffix}</strong>
                <span>${panelText.blacklistToastHint}</span>
            </div>
        </div>
    `);

    appendBlacklistToast(toast);
    setTimeout(() => {
        requestAnimationFrame(() => toast.classList.add('visible'));
    }, 50);

    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function showUnblacklistToast(sellerName) {
    const panelText = getPanelLocaleText();
    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast';

    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon eye">👁</span>
            <div class="cleanplaats-toast-message">
                <strong>${sellerName} ${panelText.blacklistToastShownSuffix}</strong>
                <span>${panelText.blacklistToastShownHint}</span>
            </div>
        </div>
    `);

    appendBlacklistToast(toast);
    setTimeout(() => {
        requestAnimationFrame(() => toast.classList.add('visible'));
    }, 50);

    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function showBlacklistTermToast(term) {
    const panelText = getPanelLocaleText();
    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast';
    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon">🔎</span>
            <div class="cleanplaats-toast-message">
                <strong>'${term}' ${panelText.blacklistToastHiddenSuffix}</strong>
                <span>${panelText.termToastHidden(term)}</span>
            </div>
        </div>
    `);
    appendBlacklistToast(toast);
    setTimeout(() => { requestAnimationFrame(() => toast.classList.add('visible')); }, 50);
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function showUnblacklistTermToast(term) {
    const panelText = getPanelLocaleText();
    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast';
    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon">🔎</span>
            <div class="cleanplaats-toast-message">
                <strong>'${term}' ${panelText.blacklistToastShownSuffix}</strong>
                <span>${panelText.termToastShown(term)}</span>
            </div>
        </div>
    `);
    appendBlacklistToast(toast);
    setTimeout(() => { requestAnimationFrame(() => toast.classList.add('visible')); }, 50);
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}
