/**
 * Content-script control panel rendering and UI event handling.
 */

/* ===== Zoekopdrachten: the way to the website ===== */

/** What the card says about someone's searches, and how many finds are new. */
function getAlertsPromoStatus(panelText) {
    const summary = CLEANPLAATS.settings.alertsSummary;
    if (typeof summary?.totalCount !== 'number') return { sub: panelText.alertsPromoWebsite, count: 0 };
    if (summary.totalCount === 0) return { sub: panelText.alertsPromoNoAlerts, count: 0 };
    return {
        sub: summary.activeCount ? panelText.alertsPromoActiveCount(summary.activeCount) : panelText.alertsPromoStopped,
        count: summary.newMatchCount || 0
    };
}

function getAlertsPromoHtml(panelText) {
    if (!isAlertsSiteSupported()) return '';
    const { sub, count } = getAlertsPromoStatus(panelText);
    const link = `id="cleanplaats-alerts-promo" href="${CLEANPLAATS_ALERTS_WEBSITE}/dashboard"`;
    const title = `<span class="cleanplaats-card-title">${panelText.alertsManageButton}${alertIcon('out', 16)}</span>`;

    if (count > 0) {
        return `<a class="cleanplaats-card cleanplaats-card-wall" ${link} aria-label="${panelText.alertsPromoAriaLabelWithNew(count)}" data-scene="rest">
            ${title}
            <span class="cleanplaats-card-text">${sub}</span>
            <span class="cleanplaats-alerts-promo-count">${panelText.alertsPromoNewMatches(count)}</span>
        </a>`;
    }
    return `<a class="cleanplaats-card" ${link} aria-label="${panelText.alertsPromoAriaLabel}">
        <img class="cleanplaats-alerts-promo-img" alt="" width="36" height="36">
        <span class="cleanplaats-card-copy">
            ${title}
            <span class="cleanplaats-card-text">${sub}</span>
        </span>
    </a>`;
}

/**
 * DOMPurify strips the chrome-extension:// scheme and the target of a link, so
 * both come after it.
 */
function wireAlertsPromo(root) {
    const image = root.querySelector('.cleanplaats-alerts-promo-img');
    if (image) image.src = browserAPI.runtime.getURL('icons/alert-icon.png');
    const promo = root.querySelector('#cleanplaats-alerts-promo');
    if (promo) {
        Object.assign(promo, { target: '_blank', rel: 'noopener' });
        promo.addEventListener('click', askAlertsSummaryAgain);
    }
    runAddOns('decorate', root);
}

function refreshAlertsPromo() {
    const panel = document.getElementById('cleanplaats-panel');
    const existing = panel?.querySelector('#cleanplaats-alerts-promo');
    if (!existing) return;
    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize(getAlertsPromoHtml(getPanelLocaleText()));
    // The same card again: then whoever is on it with the keyboard stays there.
    if (existing.getAttribute('aria-label') === container.firstElementChild.getAttribute('aria-label')
        && existing.textContent === container.firstElementChild.textContent) return;
    existing.replaceWith(container.firstElementChild);
    wireAlertsPromo(panel);
}

/** The search on this page, with the button that takes it to the website. Drawn again when the address changes. */
function refreshAlertsWatch() {
    const card = document.getElementById('cleanplaats-alerts-watch');
    if (!card || cleanplaatsAlertsRuntime.watchedHref === location.href) return;
    cleanplaatsAlertsRuntime.watchedHref = location.href;

    const watch = getAlertWatch();
    card.hidden = !watch;
    if (!watch) return;
    card.querySelector('.cleanplaats-card-title').textContent = watch.name;
    card.querySelector('.cleanplaats-card-text').textContent = watch.about;
    const link = card.querySelector('a');
    link.href = getAlertWebsiteLink(watch.searchParams);
    link.setAttribute('aria-label', ALERTS_TEXT.watchLabel(watch.name));
}

/**
 * A letterbox in pixels. With the pointer or the keyboard on the button the
 * letter goes in and the flag goes up, see panel.css. The letter slides behind
 * the box, so the order of the parts matters. Every part is [colour, x, y, width, height].
 */
var LETTERBOX = {
    post: [['wood', 12, 13, 2, 4], ['wood-dark', 14, 13, 1, 4]],
    inside: [['dark', 6, 4, 6, 1], ['dark', 5, 5, 7, 8]],
    letter: [
        ['edge', 0, 6, 9, 6], ['paper', 1, 7, 7, 4],
        ['edge', 1, 7, 2, 1], ['edge', 3, 8, 1, 1], ['edge', 4, 9, 1, 1], ['edge', 5, 8, 1, 1], ['edge', 6, 7, 2, 1]
    ],
    box: [['pine', 9, 4, 9, 1], ['pine', 10, 5, 9, 7], ['light', 11, 5, 6, 1], ['dark', 10, 12, 9, 1], ['dark', 5, 12, 5, 1]],
    'flag-down': [['flag', 13, 8, 4, 1], ['flag', 16, 9, 2, 1], ['flag', 16, 8, 2, 1]],
    'flag-up': [['flag', 13, 1, 1, 8], ['flag', 14, 1, 3, 2]]
};

function letterboxHtml() {
    const parts = Object.entries(LETTERBOX).map(([part, blocks]) => `<g class="cleanplaats-letterbox-${part}">${
        blocks.map(([color, x, y, width, height]) => `<rect class="is-${color}" x="${x}" y="${y}" width="${width}" height="${height}"/>`).join('')}</g>`);
    return `<svg class="cleanplaats-letterbox" viewBox="0 1 19 16" width="57" height="48" aria-hidden="true">${parts.join('')}</svg>`;
}

function getAlertsWatchHtml() {
    if (!isAlertsSiteSupported()) return '';
    return `<div class="cleanplaats-alerts-watch" id="cleanplaats-alerts-watch" hidden>
        ${letterboxHtml()}
        <span class="cleanplaats-card-title"></span>
        <span class="cleanplaats-card-text"></span>
        <p class="cleanplaats-alerts-watch-how">${ALERTS_TEXT.watchHow}</p>
        <a class="cleanplaats-alerts-watch-button">${ALERTS_TEXT.watch}${alertIcon('out', 16)}</a>
    </div>`;
}

function wireAlertsWatch(root) {
    const link = root.querySelector('.cleanplaats-alerts-watch-button');
    if (!link) return;
    Object.assign(link, { target: '_blank', rel: 'noopener' });
    // The filters may have been changed since it was drawn.
    link.addEventListener('click', () => {
        const watch = getAlertWatch();
        if (watch) link.href = getAlertWebsiteLink(watch.searchParams);
    });
    cleanplaatsAlertsRuntime.watchedHref = '';
    refreshAlertsWatch();
}

/** Under the lists of what someone hides: whether that counts for their messages too. */
function refreshAlertsAccountLine() {
    const line = document.getElementById('cleanplaats-alerts-account');
    if (!line) return;
    const button = (text, action) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = text;
        element.addEventListener('click', action);
        return element;
    };
    // Not with which address: the site can read everything on its own page.
    const { token, consentMissing } = cleanplaatsAlertsRuntime;
    const [action, why] = token ? ALERTS_TEXT.consentLine : ALERTS_TEXT.loginLine;
    line.replaceChildren(
        ...(token && !consentMissing ? [ALERTS_TEXT.loggedIn] : [button(action, showAlertsModal), why]),
        ...(token ? [' ', button(ALERTS_TEXT.logout, logOutOfAlerts)] : [])
    );
}

function refreshAlertsPanel() {
    refreshAlertsPromo();
    refreshAlertsAccountLine();
}

function shouldShowDonationNudge() {
    const s = CLEANPLAATS.settings;
    if (s.donationNudgeClickedBmc) return false;
    if ((s.totalActionsCount || 0) < 5) return false;
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    if (s.donationNudgeDismissedAt && (Date.now() - s.donationNudgeDismissedAt) < thirtyDays) return false;
    return true;
}

function getDonationSectionHtml(panelText) {
    if (shouldShowDonationNudge()) {
        const count = CLEANPLAATS.settings.totalActionsCount || 0;
        return `<div class="cleanplaats-donation-nudge" id="cleanplaats-donation-nudge">
            <p class="cleanplaats-donation-nudge-text">${panelText.donationNudgeText(count)}</p>
            <a
                href="https://buymeacoffee.com/cleanplaats"
                class="cleanplaats-bmc-button cleanplaats-donation-nudge-bmc"
                id="cleanplaats-donation-bmc-link"
                target="_blank"
                rel="noopener"
                title="${panelText.supportTitle}"
            >${alertIcon('cup', 18)}<span class="cleanplaats-bmc-text">${panelText.supportButton}</span></a>
            <button class="cleanplaats-donation-nudge-dismiss" id="cleanplaats-donation-dismiss">${panelText.donationNudgeDismiss}</button>
        </div>`;
    }
    return panelSupportHtml(panelText);
}

function wireDonationNudgeEvents() {
    const bmcLink = document.getElementById('cleanplaats-donation-bmc-link');
    if (bmcLink) {
        bmcLink.addEventListener('click', () => {
            CLEANPLAATS.settings.donationNudgeClickedBmc = true;
            saveSettings();
        });
    }
    const dismissBtn = document.getElementById('cleanplaats-donation-dismiss');
    if (dismissBtn) {
        dismissBtn.addEventListener('click', () => {
            CLEANPLAATS.settings.donationNudgeDismissedAt = Date.now();
            saveSettings().then(() => refreshDonationNudge());
        });
    }
}

function refreshDonationNudge() {
    const panel = document.getElementById('cleanplaats-panel');
    if (!panel) return;
    const panelText = getPanelLocaleText();
    const existing = panel.querySelector('#cleanplaats-donation-nudge, .cleanplaats-bmc-button:not(.cleanplaats-donation-nudge-bmc)');
    if (!existing) return;
    const newHtml = DOMPurify.sanitize(getDonationSectionHtml(panelText));
    const container = document.createElement('div');
    container.innerHTML = newHtml;
    existing.replaceWith(...container.childNodes);
    wireDonationNudgeEvents();
}

function applyInitialPanelStateForPageLoad() {
    if (CLEANPLAATS.featureFlags.firstRun) {
        CLEANPLAATS.panelState.isCollapsed = false;
        CLEANPLAATS.panelState.activeView = 'filters';
        return;
    }

    if (!CLEANPLAATS.settings.expandPanelOnPageLoad) {
        CLEANPLAATS.panelState.isCollapsed = true;
        CLEANPLAATS.panelState.activeView = 'filters';
    }
}

function createControlPanel() {
    if (document.getElementById('cleanplaats-panel')) return;

    applyInitialPanelStateForPageLoad();

    const panel = document.createElement('div');
    panel.id = 'cleanplaats-panel';
    panel.className = 'cleanplaats-panel';
    panel.classList.toggle(CLEANPLAATS_DARK_MODE_CLASS, CLEANPLAATS.settings.darkMode);

    if (CLEANPLAATS.featureFlags.autoCollapse || CLEANPLAATS.panelState.isCollapsed) {
        panel.classList.add('collapsed');
        panel.classList.add('collapsed-ready');
        updateCollapsedPanelIcon(panel);
    }

    loadPanelFonts();

    const panelText = getPanelLocaleText();

    panel.innerHTML = DOMPurify.sanitize(`
        ${panelHeaderHtml('Cleanplaats', panelText)}
        <div class="cleanplaats-content">
            <div class="cleanplaats-panel-views" id="cleanplaats-panel-views">
            <div class="cleanplaats-panel-view" id="cleanplaats-view-filters">
                ${getAlertsWatchHtml()}
                ${getAlertsPromoHtml(panelText)}
                ${runAddOns('panelCards', panelText).join('')}
                <div class="cleanplaats-options">
                    <div class="cleanplaats-section-title">${panelText.optionsTitle}</div>
                    ${panelOptionHtml('removeTopAds', panelText.topAdLabel, panelText.topAdTooltip)}
                    ${panelOptionHtml('removeDagtoppers', panelText.dagtoppersLabel, panelText.dagtoppersTooltip)}
                    ${panelOptionHtml('removePromotedListings', panelText.promotedListingsLabel, panelText.promotedListingsTooltip)}
                    ${panelOptionHtml('removeOpvalStickers', panelText.stickersLabel, panelText.stickersTooltip)}
                    <div class="cleanplaats-section-title cleanplaats-section-title-next">${panelText.searchResultsTitle}</div>
                    ${panelOptionHtml('removeReservedListings', panelText.reservedLabel, panelText.reservedTooltip)}
                    ${panelOptionHtml('removeListingsWithBids', panelText.bidsLabel, panelText.bidsTooltip)}
                    <div class="cleanplaats-option cleanplaats-results-dropdown-row">
                        <label for="cleanplaats-results-dropdown" class="cleanplaats-option-label">${panelText.resultsPerPageLabel}</label>
                        <select id="cleanplaats-results-dropdown" class="cleanplaats-results-dropdown">
                            <option value="30" ${CLEANPLAATS.settings.resultsPerPage == 30 ? 'selected' : ''}>30</option>
                            <option value="50" ${CLEANPLAATS.settings.resultsPerPage == 50 ? 'selected' : ''}>50</option>
                            <option value="100" ${CLEANPLAATS.settings.resultsPerPage == 100 ? 'selected' : ''}>100</option>
                        </select>
                    </div>
                    <div class="cleanplaats-option cleanplaats-results-dropdown-row">
                        <label for="cleanplaats-sort-dropdown" class="cleanplaats-option-label">${panelText.defaultSortLabel}</label>
                        <select id="cleanplaats-sort-dropdown" class="cleanplaats-results-dropdown">
                            <option value="standard" ${CLEANPLAATS.settings.defaultSortMode == 'standard' ? 'selected' : ''}>${panelText.sortOptions.standard}</option>
                            <option value="date_new_old" ${CLEANPLAATS.settings.defaultSortMode == 'date_new_old' ? 'selected' : ''}>${panelText.sortOptions.date_new_old}</option>
                            <option value="date_old_new" ${CLEANPLAATS.settings.defaultSortMode == 'date_old_new' ? 'selected' : ''}>${panelText.sortOptions.date_old_new}</option>
                            <option value="price_low_high" ${CLEANPLAATS.settings.defaultSortMode == 'price_low_high' ? 'selected' : ''}>${panelText.sortOptions.price_low_high}</option>
                            <option value="price_high_low" ${CLEANPLAATS.settings.defaultSortMode == 'price_high_low' ? 'selected' : ''}>${panelText.sortOptions.price_high_low}</option>
                            <option value="distance" ${CLEANPLAATS.settings.defaultSortMode == 'distance' ? 'selected' : ''}>${panelText.sortOptions.distance}</option>
                        </select>
                    </div>
                    <button id="cleanplaats-open-preferences" class="cleanplaats-button secondary cleanplaats-panel-nav-button" type="button"><span class="cleanplaats-row-icon">${alertIcon('sliders', 17)}</span><span class="cleanplaats-row-label">${panelText.preferencesLabel}</span></button>
                </div>

                ${CLEANPLAATS.featureFlags.showStats ? `
                <details class="cleanplaats-stats cleanplaats-stats-compact" id="cleanplaats-stats" ${CLEANPLAATS.panelState.statsExpanded ? 'open' : ''}>
                    <summary class="cleanplaats-stats-summary">
                        <span class="cleanplaats-row-icon">${alertIcon('eyeOff', 17)}</span>
                        <span class="cleanplaats-row-label">${panelText.statsTitle}</span>
                        <span class="cleanplaats-stat-value" id="cleanplaats-total-count-stats">0</span>
                        ${alertIcon('chevron', 14)}
                    </summary>
                    <div class="cleanplaats-stats-grid">
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsTop}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-topads-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsDagtoppers}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-dagtoppers-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsBusiness}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-promoted-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsStickers}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-stickers-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsReserved}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-reserved-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsBids}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-bids-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsUserBlocked}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-userblocked-count">0</span>
                        </div>
                        <div class="cleanplaats-stat-item">
                            <span class="cleanplaats-stat-label">${panelText.statsOther}</span>
                            <span class="cleanplaats-stat-value" id="cleanplaats-otherads-count">0</span>
                        </div>
                    </div>
                </details>
                <button id="cleanplaats-peek" class="cleanplaats-inline-button cleanplaats-peek-button" type="button" hidden></button>
                ` : ''}

                <div class="cleanplaats-section-title cleanplaats-section-title-next">${panelText.manageSectionTitle}</div>
                <div class="cleanplaats-manage-list">
                    <button id="cleanplaats-manage-terms" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('type', 17)}</span><span class="cleanplaats-row-label">${panelText.manageTerms}</span></button>
                    <button id="cleanplaats-manage-blacklist" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('user', 17)}</span><span class="cleanplaats-row-label">${panelText.manageSellers}</span></button>
                    <button id="cleanplaats-manage-blocked-listings" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('tag', 17)}</span><span class="cleanplaats-row-label">${panelText.manageBlockedListings}</span></button>
                    <button id="cleanplaats-manage-categories" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('grid', 17)}</span><span class="cleanplaats-row-label">${panelText.manageCategories}</span></button>
                </div>
                ${isAlertsSiteSupported() ? '<p class="cleanplaats-alerts-account" id="cleanplaats-alerts-account"></p>' : ''}
                ${getDonationSectionHtml(panelText)}
            ${panelContactHtml(panelText)}
            </div>
            <div class="cleanplaats-panel-view" id="cleanplaats-view-preferences">
                <div class="cleanplaats-panel-view-header">
                    <div class="cleanplaats-panel-view-topline">
                        <button id="cleanplaats-back-to-filters" class="cleanplaats-panel-back" type="button">${panelText.backLabel}</button>
                        <div class="cleanplaats-panel-view-title">${panelText.preferencesLabel}</div>
                    </div>
                    ${panelText.preferencesIntro ? `
                    <div class="cleanplaats-panel-view-copy">
                        ${panelText.preferencesIntro}
                    </div>
                    ` : ''}
                </div>
                <div class="cleanplaats-options">
                    ${panelOptionHtml('expandPanelOnPageLoad', panelText.expandPanelOnPageLoadLabel, panelText.expandPanelOnPageLoadTooltip, 'cleanplaats-option-preference')}
                    ${panelOptionHtml('showUpdatePopups', panelText.showUpdatePopupsLabel, panelText.showUpdatePopupsTooltip, 'cleanplaats-option-preference')}
                    <div class="cleanplaats-option cleanplaats-option-preference cleanplaats-option-preference-block">
                        <div class="cleanplaats-option-main">
                            <label class="cleanplaats-switch">
                                <input type="checkbox" id="showViewedListingsIndicator" ${CLEANPLAATS.settings.showViewedListingsIndicator ? 'checked' : ''}>
                                <span class="cleanplaats-switch-slider"></span>
                            </label>
                            <label for="showViewedListingsIndicator" class="cleanplaats-option-label">
                                <span class="cleanplaats-option-label-text">${panelText.viewedListingsLabel}</span>
                                <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.viewedListingsTooltip}">?</span>
                            </label>
                        </div>
                        <button
                            id="cleanplaats-clear-viewed-listings"
                            class="cleanplaats-inline-button cleanplaats-option-sub-button"
                            type="button"
                            aria-label="${panelText.viewedListingsClearButtonAriaLabel}"
                            title="${panelText.viewedListingsClearButtonAriaLabel}"
                        >
                            ${panelText.viewedListingsClearButton}
                        </button>
                    </div>
                    <div class="cleanplaats-option cleanplaats-option-preference cleanplaats-option-preference-block">
                        <div class="cleanplaats-option-main">
                            <label class="cleanplaats-switch">
                                <input type="checkbox" id="showNewSinceVisit" ${CLEANPLAATS.settings.showNewSinceVisit ? 'checked' : ''}>
                                <span class="cleanplaats-switch-slider"></span>
                            </label>
                            <label for="showNewSinceVisit" class="cleanplaats-option-label">
                                <span class="cleanplaats-option-label-text">${panelText.newSinceVisitLabel}</span>
                                <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.newSinceVisitTooltip}">?</span>
                            </label>
                        </div>
                        <button id="cleanplaats-clear-visits" class="cleanplaats-inline-button cleanplaats-option-sub-button" type="button">${panelText.visitsClearButton}</button>
                    </div>
                    ${runAddOns('panelOptions', panelText).join('')}
                    ${panelOptionHtml('removeFavoriteRelatedAds', panelText.favoriteRelatedAdsLabel, panelText.favoriteRelatedAdsTooltip, 'cleanplaats-option-preference')}
                    ${panelOptionHtml('sellerVerificationPanelEnabled', panelText.sellerVerificationLabel, panelText.sellerVerificationTooltip, 'cleanplaats-option-preference')}
                    ${sellerAgeOptionHtml(panelText)}
                    <div class="cleanplaats-option cleanplaats-option-preference cleanplaats-option-preference-block cleanplaats-settings-transfer">
                        <div class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.settingsTransferLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.settingsTransferTooltip}">?</span>
                        </div>
                        <div class="cleanplaats-settings-transfer-buttons">
                            <button id="cleanplaats-export-settings" class="cleanplaats-inline-button" type="button">${panelText.settingsExportButton}</button>
                            <button id="cleanplaats-import-settings" class="cleanplaats-inline-button" type="button">${panelText.settingsImportButton}</button>
                            <input id="cleanplaats-import-settings-file" type="file" accept="application/json,.json" hidden>
                        </div>
                    </div>
                </div>
            </div>
            </div>
            <div id="cleanplaats-blacklist-modal" class="cleanplaats-blacklist-modal" style="display:none;"></div>
            <div id="cleanplaats-terms-modal" class="cleanplaats-terms-modal" style="display:none;"></div>
            <div id="cleanplaats-blocked-listings-modal" class="cleanplaats-blacklist-modal" style="display:none;"></div>
            <div id="cleanplaats-categories-modal" class="cleanplaats-terms-modal cleanplaats-categories-modal" style="display:none;"></div>
        </div>
    `);

    document.body.appendChild(panel);
    const logoImg = panel.querySelector('#cleanplaats-header-logo');
    if (logoImg) {
        logoImg.src = browserAPI.runtime.getURL('icons/icon.svg');
    }
    panel.querySelectorAll('.cleanplaats-external-link').forEach(link => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            window.open(link.href, '_blank', 'noopener,noreferrer');
        });
    });
    setupEventListeners();
    syncDarkModeToggle(CLEANPLAATS.settings.darkMode);

    document.getElementById('cleanplaats-peek')?.addEventListener('click', () => setPeeking(!isPeeking()));

    document.getElementById('cleanplaats-manage-blacklist').addEventListener('click', (e) => {
        e.preventDefault();
        showBlacklistModal(e.currentTarget);
    });

    document.getElementById('cleanplaats-manage-terms').addEventListener('click', (e) => {
        e.preventDefault();
        showTermsModal(e.currentTarget);
    });

    document.getElementById('cleanplaats-manage-blocked-listings').addEventListener('click', (e) => {
        e.preventDefault();
        showBlockedListingsModal(e.currentTarget);
    });

    document.getElementById('cleanplaats-manage-categories').addEventListener('click', (e) => {
        e.preventDefault();
        showCategoriesModal(e.currentTarget);
    });

    wireSettingsTransferEvents();

    wireAlertsPromo(panel);
    wireAlertsWatch(panel);
    wireDonationNudgeEvents();

    setupGlobalTooltip();
    setActivePanelView(getStoredPanelView(), { persist: false, animated: false });
}

// Each of these is both a settings key and the id of its checkbox.
var CLEANPLAATS_PANEL_CHECKBOX_SETTINGS = ['removeTopAds', 'removeDagtoppers', 'removePromotedListings',
    'removeOpvalStickers', 'removeReservedListings', 'removeListingsWithBids', 'expandPanelOnPageLoad', 'showUpdatePopups', 'showViewedListingsIndicator', 'showNewSinceVisit', 'removeFavoriteRelatedAds', 'sellerAgeWarningEnabled', 'sellerVerificationPanelEnabled'];

// The panel is rendered from the settings once, at page load. When another tab
// changes them this brings the controls in line, so the next click here does
// not act on a checkbox showing the old value.
function syncPanelControlsToSettings() {
    const settings = CLEANPLAATS.settings;

    CLEANPLAATS_PANEL_CHECKBOX_SETTINGS.forEach(id => {
        const checkbox = document.getElementById(id);
        if (checkbox) checkbox.checked = Boolean(settings[id]);
    });

    const resultsDropdown = document.getElementById('cleanplaats-results-dropdown');
    if (resultsDropdown) resultsDropdown.value = String(settings.resultsPerPage);

    const sortDropdown = document.getElementById('cleanplaats-sort-dropdown');
    if (sortDropdown) sortDropdown.value = settings.defaultSortMode;

    const thresholdValue = document.getElementById('cleanplaats-seller-age-threshold-value');
    if (thresholdValue && document.activeElement !== thresholdValue) {
        thresholdValue.value = Math.max(1, parseInt(settings.sellerAgeWarningThresholdValue, 10) || 1);
    }

    const thresholdUnit = document.getElementById('cleanplaats-seller-age-threshold-unit');
    if (thresholdUnit) thresholdUnit.value = settings.sellerAgeWarningThresholdUnit;

    syncSellerAgeThresholdControlsState();

    if (typeof refreshDonationNudge === 'function') refreshDonationNudge();
}

function syncViewedListingsControlsState() {
    const clearButton = document.getElementById('cleanplaats-clear-viewed-listings');
    if (!clearButton) {
        return;
    }

    const hasViewedListings = getViewedListingsCount() > 0;
    clearButton.disabled = !hasViewedListings;
}

function handleClearViewedListings() {
    clearViewedListings()
        .then(() => {
            applyViewedListingIndicators();
            syncViewedListingsControlsState();
            showBubbleNotification(getPanelLocaleText().viewedListingsClearedToast);
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to clear viewed listings', error);
        });
}

function handleSellerAgeThresholdChange() {
    const valueInput = document.getElementById('cleanplaats-seller-age-threshold-value');
    const unitSelect = document.getElementById('cleanplaats-seller-age-threshold-unit');

    if (!valueInput || !unitSelect) {
        return;
    }

    const nextValue = Math.min(99, Math.max(1, parseInt(valueInput.value, 10) || 1));
    valueInput.value = String(nextValue);
    CLEANPLAATS.settings.sellerAgeWarningThresholdValue = nextValue;
    CLEANPLAATS.settings.sellerAgeWarningThresholdUnit = unitSelect.value;
    CLEANPLAATS.runtime.lastSellerAgeWarningKey = '';

    saveSettings()
        .then(() => {
            showSettingFeedback();
            scheduleSellerAgeWarningCheck({ force: true });
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to save seller age threshold', error);
        });
}

function handleSellerAgeThresholdInput() {
    const valueInput = document.getElementById('cleanplaats-seller-age-threshold-value');
    if (!valueInput) {
        return;
    }

    const rawValue = String(valueInput.value || '').replace(/[^\d]/g, '');
    if (!rawValue) {
        return;
    }

    const nextValue = Math.min(99, Math.max(1, parseInt(rawValue, 10) || 1));
    valueInput.value = String(nextValue);
    CLEANPLAATS.settings.sellerAgeWarningThresholdValue = nextValue;
    CLEANPLAATS.runtime.lastSellerAgeWarningKey = '';

    saveSettings()
        .then(() => {
            // Persist immediately so refreshes don't lose the typed value,
            // but avoid re-triggering the warning toast on every keystroke.
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to store seller age threshold value during input', error);
        });
}

function setupEventListeners() {
    const panel = document.getElementById('cleanplaats-panel');
    const openPreferencesButton = document.getElementById('cleanplaats-open-preferences');
    const backToFiltersButton = document.getElementById('cleanplaats-back-to-filters');

    setupPanelToggle(panel);

    document.getElementById('cleanplaats-stats')?.addEventListener('toggle', (event) => {
        CLEANPLAATS.panelState.statsExpanded = event.currentTarget.open;
        saveSettings().catch(() => {});
    });

    openPreferencesButton?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setActivePanelView('preferences');
    });

    runAddOns('panelReady');

    backToFiltersButton?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setActivePanelView('filters');
    });

    CLEANPLAATS_PANEL_CHECKBOX_SETTINGS.forEach(id => {
        const checkbox = document.getElementById(id);
        if (checkbox) {
            checkbox.addEventListener('change', handleCheckboxChange);
        }
    });

    const sellerAgeThresholdValue = document.getElementById('cleanplaats-seller-age-threshold-value');
    const sellerAgeThresholdUnit = document.getElementById('cleanplaats-seller-age-threshold-unit');
    const clearViewedListingsButton = document.getElementById('cleanplaats-clear-viewed-listings');
    sellerAgeThresholdValue?.addEventListener('input', handleSellerAgeThresholdInput);
    sellerAgeThresholdValue?.addEventListener('change', handleSellerAgeThresholdChange);
    sellerAgeThresholdUnit?.addEventListener('change', handleSellerAgeThresholdChange);
    clearViewedListingsButton?.addEventListener('click', handleClearViewedListings);
    document.getElementById('cleanplaats-clear-visits')?.addEventListener('click', () => {
        clearSearchVisits()
            .then(() => showBubbleNotification(getPanelLocaleText().visitsClearedToast))
            .catch(error => console.error('Cleanplaats: Failed to clear the visits', error));
    });
    syncSellerAgeThresholdControlsState();
    syncViewedListingsControlsState();

    const themeToggle = document.getElementById('cleanplaats-theme-toggle');
    if (themeToggle) {
        themeToggle.addEventListener('click', handleThemeToggle);
        themeToggle.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            handleThemeToggle();
        });
    }

    setupReloadingDropdownListener('cleanplaats-results-dropdown', 'resultsPerPage', value => parseInt(value, 10));
    setupReloadingDropdownListener('cleanplaats-sort-dropdown', 'defaultSortMode');
    setupMarketplaceSortSync();
}

function handleThemeToggle() {
    const nextValue = !CLEANPLAATS.settings.darkMode;
    CLEANPLAATS.settings.darkMode = nextValue;
    applyDarkModeToDocument(nextValue);
    syncDarkModeToggle(nextValue);

    saveSettings()
        .then(() => {
            showSettingFeedback();
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to apply dark mode', error);
            CLEANPLAATS.settings.darkMode = !nextValue;
            applyDarkModeToDocument(!nextValue);
            syncDarkModeToggle(!nextValue);
        });
}

function handleCheckboxChange(event) {
    const setting = event.target.id;
    const value = event.target.checked;

    CLEANPLAATS.settings[setting] = value;

    if (setting === 'sellerAgeWarningEnabled') {
        CLEANPLAATS.runtime.lastSellerAgeWarningKey = '';
        syncSellerAgeThresholdControlsState();
    }

    saveSettings()
        .then(() => {
            if (setting === 'darkMode') {
                applyDarkModeToDocument(value);
                showSettingFeedback();
                return;
            }

            if (setting === 'expandPanelOnPageLoad' || setting === 'showUpdatePopups') {
                showSettingFeedback();
                return;
            }

            if (runAddOns('settingChanged', setting).includes(true)) {
                showSettingFeedback();
                return;
            }

            if (setting === 'sellerAgeWarningEnabled') {
                showSettingFeedback();
                scheduleSellerAgeWarningCheck({ force: true });
                return;
            }

            if (setting === 'sellerVerificationPanelEnabled') {
                showSettingFeedback();
                scheduleSellerVerificationCheck({ force: true });
                return;
            }

            // This one also decides the order of newest first, and which ads the
            // server sends with it, see askByRealDate() in search-bridge.js.
            if (setting === 'removeTopAds' && isNewestFirstOnScreen()) {
                showSettingFeedback();
                setTimeout(reloadFromFirstPage, 1000);
                return;
            }

            resetPreviousChanges();
            performCleanup();

            clearBubbleNotification();
            showSettingFeedback();
            checkForEmptyPage();
            updateStatsDisplay();
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to apply setting', error);
            event.target.checked = !value;
            if (setting === 'darkMode') {
                CLEANPLAATS.settings[setting] = !value;
                applyDarkModeToDocument(!value);
            }
        });
}

function reloadFromFirstPage() {
    const firstPage = buildPageUrl(1);
    // Assigning the address the page already has loads nothing.
    if (firstPage.startsWith(window.location.pathname)) window.location.reload();
    else window.location.assign(firstPage);
}

// Only applies, never saves: what was just read is already stored, and saving it
// again could put back what another tab changed since.
function applySettings() {
    applyDarkModeToDocument(CLEANPLAATS.settings.darkMode);
    resetPreviousChanges();
    performCleanup();
}

/**
 * Both search dropdowns change what the *server* returns, so unlike the
 * checkboxes they cannot be applied to the page already in front of the user:
 * the setting is saved and the page reloaded. The second of delay leaves the
 * "Opgeslagen" feedback visible long enough to be read before it goes.
 *
 * @param {string} elementId - id of the <select> in the panel
 * @param {string} settingKey - CLEANPLAATS.settings key it writes
 * @param {(value: string) => *} [parseValue] - defaults to the raw string
 */
function setupReloadingDropdownListener(elementId, settingKey, parseValue) {
    const dropdown = document.getElementById(elementId);
    if (!dropdown) return;

    dropdown.addEventListener('change', (e) => {
        CLEANPLAATS.settings[settingKey] = parseValue ? parseValue(e.target.value) : e.target.value;
        wakeUpBackground();

        saveSettings().then(() => {
            showSettingFeedback();

            if (isSearchResultsPage()) {
                setTimeout(() => {
                    window.location.reload();
                }, 1000);
            }
        });
    });
}
