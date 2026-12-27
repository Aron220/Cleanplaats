/**
 * Content-script control panel rendering and UI event handling.
 */

// Zoekopdrachten (search alerts). Kill switch for the whole feature: flipping
// this to false hides the entry point, though content/alerts.js also has to be
// listed in manifest.json for the modal to exist at all.
const CLEANPLAATS_ALERTS_FEATURE_ENABLED = true;

function isAlertsEntryPointVisible() {
    // Which sites the feature runs on is decided in content/alerts.js, next to
    // the copy that has to exist for each of them. Guarded because that file
    // being absent from the manifest is the other half of the kill switch
    // above, and a missing helper should hide the entry point, not throw.
    return CLEANPLAATS_ALERTS_FEATURE_ENABLED
        && typeof isAlertsSiteSupported === 'function'
        && isAlertsSiteSupported();
}

/**
 * Subtitle and unread pill for the compact card. Falls back to the pitch until
 * the modal has been opened once, because "0 meldingen" reads as a broken
 * feature rather than an invitation.
 *
 * The pill is returned separately: the panel is 280px wide, and keeping it
 * inside the subtitle wraps the row onto three lines.
 */
function getAlertsPromoStatus(panelText) {
    const summary = CLEANPLAATS.settings.alertsSummary;
    if (!summary || typeof summary.totalCount !== 'number') {
        return { sub: panelText.alertsPromoTagline, count: 0 };
    }
    if (summary.totalCount === 0) {
        return { sub: panelText.alertsPromoNoAlerts, count: 0 };
    }

    const activeCount = typeof summary.activeCount === 'number' ? summary.activeCount : summary.totalCount;
    return {
        sub: panelText.alertsPromoActiveCount(activeCount),
        count: summary.newMatchCount || 0
    };
}

function getAlertsPromoHtml(panelText) {
    if (!isAlertsEntryPointVisible()) return '';

    const title = panelText.alertsManageButton || 'Zoekopdrachten';
    const icon = `<span class="cleanplaats-alerts-promo-icon" aria-hidden="true"><img class="cleanplaats-alerts-promo-img" alt="" width="34" height="34"></span>`;

    // First encounter: pitch the feature and offer the walkthrough. Everything
    // after that is a compact row that opens the modal straight away.
    if (!CLEANPLAATS.settings.alertsIntroDismissed) {
        return `<div class="cleanplaats-alerts-promo cleanplaats-alerts-promo-intro" id="cleanplaats-alerts-promo">
            <div class="cleanplaats-alerts-promo-head">
                ${icon}
                <span class="cleanplaats-alerts-promo-copy">
                    <span class="cleanplaats-alerts-promo-title">${title}<span class="cleanplaats-alerts-promo-badge">${panelText.alertsPromoNewBadge}</span></span>
                    <span class="cleanplaats-alerts-promo-sub">${panelText.alertsPromoTagline}</span>
                </span>
            </div>
            <p class="cleanplaats-alerts-promo-text">${panelText.alertsPromoIntroText}</p>
            <div class="cleanplaats-alerts-promo-actions">
                <button type="button" class="cleanplaats-alerts-promo-start" id="cleanplaats-alerts-promo-start">${panelText.alertsPromoIntroStart}</button>
                <button type="button" class="cleanplaats-alerts-promo-later" id="cleanplaats-alerts-promo-later">${panelText.alertsPromoIntroLater}</button>
            </div>
        </div>`;
    }

    const status = getAlertsPromoStatus(panelText);
    const ariaLabel = status.count > 0
        ? panelText.alertsPromoAriaLabelWithNew(status.count)
        : panelText.alertsPromoAriaLabel;
    return `<button type="button" class="cleanplaats-alerts-promo cleanplaats-alerts-promo-compact" id="cleanplaats-alerts-promo" aria-label="${ariaLabel}">
        ${icon}
        <span class="cleanplaats-alerts-promo-copy">
            <span class="cleanplaats-alerts-promo-title">${title}</span>
            <span class="cleanplaats-alerts-promo-sub">${status.sub}</span>
        </span>
        ${status.count > 0 ? `<span class="cleanplaats-alerts-promo-count" aria-hidden="true">${panelText.alertsPromoNewMatches(status.count)}</span>` : ''}
        <span class="cleanplaats-alerts-promo-arrow" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        </span>
    </button>`;
}

/**
 * DOMPurify strips the chrome-extension:// scheme, so the icon source has to be
 * assigned after the markup is sanitized — same reason as the modal's header.
 */
function applyAlertsPromoIcon(root) {
    const image = (root || document).querySelector('.cleanplaats-alerts-promo-img');
    if (image) image.src = browserAPI.runtime.getURL('icons/alert-icon.png');
}

function dismissAlertsPromoIntro() {
    CLEANPLAATS.settings.alertsIntroDismissed = true;
    return saveSettings().catch(error => {
        console.error('Cleanplaats: Failed to store alerts intro state', error);
    });
}

var ALERTS_EMAIL_INVITE_MAX = 2;
var ALERTS_EMAIL_INVITE_EVERY_MS = 24 * 60 * 60 * 1000;
var alertsEmailInviteChecked = false;

function storeAlertsEmailInvite(change) {
    CLEANPLAATS.settings.alertsEmailInvite = { ...CLEANPLAATS.settings.alertsEmailInvite, ...change };
    return saveSettings().catch(error => {
        console.error('Cleanplaats: Failed to store the e-mail invitation', error);
    });
}

/**
 * Someone with an account but neither Telegram nor e-mail hears nothing from
 * their searches. They are told that e-mail exists, twice at most and never on
 * the same day, and only in an open panel, where it is actually seen. Anyone
 * who never logged in costs no request: without a summary there is no account.
 */
function maybeInviteToAlertsEmail() {
    const invite = CLEANPLAATS.settings.alertsEmailInvite || { shown: 0, askedAt: 0 };
    if (alertsEmailInviteChecked || !CLEANPLAATS.settings.alertsSummary || CLEANPLAATS.panelState?.isCollapsed
        || invite.shown >= ALERTS_EMAIL_INVITE_MAX || Date.now() - invite.askedAt < ALERTS_EMAIL_INVITE_EVERY_MS) return;
    alertsEmailInviteChecked = true;

    fetchAlertsEmailInvitee().then(invitee => {
        const card = invitee && !invitee.done && showAlertsEmailInvite(invitee.email);
        return storeAlertsEmailInvite({
            askedAt: Date.now(),
            shown: invitee?.done ? ALERTS_EMAIL_INVITE_MAX : invite.shown + (card ? 1 : 0)
        });
    }).catch(() => {
        // No consent, no connection, or a session that ended: nothing to say.
    });
}

function showAlertsEmailInvite(email) {
    const promo = document.getElementById('cleanplaats-alerts-promo');
    if (!promo) return false;
    const panelText = getPanelLocaleText();
    const invite = document.createElement('div');
    invite.id = 'cleanplaats-alerts-email-invite';
    invite.className = 'cleanplaats-alerts-promo cleanplaats-alerts-promo-invite';
    invite.innerHTML = DOMPurify.sanitize(`
        <p class="cleanplaats-alerts-promo-text">${panelText.alertsEmailInviteText}</p>
        <div class="cleanplaats-alerts-promo-actions">
            <button type="button" class="cleanplaats-alerts-promo-start">${panelText.alertsEmailInviteOn}</button>
            <button type="button" class="cleanplaats-alerts-promo-later">${panelText.alertsPromoIntroLater}</button>
        </div>`);
    promo.after(invite);

    const on = invite.querySelector('.cleanplaats-alerts-promo-start');
    on.addEventListener('click', () => {
        on.disabled = true;
        setAlertsEmail(true).then(() => {
            showBubbleNotification(ALERTS_TEXT.emailOnToast(email));
            invite.remove();
            return storeAlertsEmailInvite({ shown: ALERTS_EMAIL_INVITE_MAX });
        }).catch(error => {
            on.disabled = false;
            notifyAlertsError(error);
        });
    });
    invite.querySelector('.cleanplaats-alerts-promo-later').addEventListener('click', () => invite.remove());
    return true;
}

function wireAlertsPromoEvents() {
    const promo = document.getElementById('cleanplaats-alerts-promo');
    if (!promo) return;

    // The compact card is itself the button; the intro card carries two.
    if (promo.classList.contains('cleanplaats-alerts-promo-compact')) {
        promo.addEventListener('click', (event) => {
            event.preventDefault();
            showAlertsModal();
        });
        maybeInviteToAlertsEmail();
        return;
    }

    document.getElementById('cleanplaats-alerts-promo-start')?.addEventListener('click', () => {
        dismissAlertsPromoIntro().then(() => {
            refreshAlertsPromo();
            showAlertsModal({ walkthrough: true });
        });
    });

    document.getElementById('cleanplaats-alerts-promo-later')?.addEventListener('click', () => {
        dismissAlertsPromoIntro().then(() => refreshAlertsPromo());
    });
}

function refreshAlertsPromo() {
    const panel = document.getElementById('cleanplaats-panel');
    if (!panel) return;
    const existing = panel.querySelector('#cleanplaats-alerts-promo');
    if (!existing) return;

    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize(getAlertsPromoHtml(getPanelLocaleText()));
    const replacement = container.firstElementChild;
    if (!replacement) {
        existing.remove();
        return;
    }
    existing.replaceWith(replacement);
    applyAlertsPromoIcon(panel);
    wireAlertsPromoEvents();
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
            ><span class="cleanplaats-bmc-emoji">☕</span><span class="cleanplaats-bmc-text">${panelText.supportButton}</span></a>
            <button class="cleanplaats-donation-nudge-dismiss" id="cleanplaats-donation-dismiss">${panelText.donationNudgeDismiss}</button>
        </div>`;
    }
    return `<a
        href="https://buymeacoffee.com/cleanplaats"
        class="cleanplaats-bmc-button"
        target="_blank"
        rel="noopener"
        title="${panelText.supportTitle}"
    ><span class="cleanplaats-bmc-emoji">☕</span><span class="cleanplaats-bmc-text">${panelText.supportButton}</span></a>`;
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

    const panelText = getPanelLocaleText();
    const reviewCTA = getReviewCTAConfig();

    panel.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-header" id="cleanplaats-header">
            <div class="cleanplaats-header-main">
                <h3>
                    <img id="cleanplaats-header-logo" class="cleanplaats-header-logo" alt="Cleanplaats logo" />
                    Cleanplaats
                    <!-- Total removed badge disabled for now.
                    <span class="cleanplaats-badge" id="cleanplaats-total-count">0</span>
                    -->
                </h3>
                <div class="cleanplaats-header-actions">
                    <button
                        id="cleanplaats-theme-toggle"
                        class="cleanplaats-theme-toggle"
                        type="button"
                        role="switch"
                        aria-label="${panelText.darkModeLabel}"
                        aria-checked="${CLEANPLAATS.settings.darkMode ? 'true' : 'false'}"
                        aria-pressed="${CLEANPLAATS.settings.darkMode ? 'true' : 'false'}"
                        data-theme="${CLEANPLAATS.settings.darkMode ? 'dark' : 'light'}"
                        title="${panelText.darkModeTooltip}"
                    >
                        <span class="cleanplaats-theme-toggle-track" aria-hidden="true">
                            <span class="cleanplaats-theme-toggle-icon cleanplaats-theme-toggle-icon-moon">
                                <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
                                    <path d="M14.8 2.2a.75.75 0 0 1 .79 1.07A8.25 8.25 0 1 0 20.73 8.4a.75.75 0 0 1 1.07.79A9.75 9.75 0 1 1 14.8 2.2Z" fill="currentColor"></path>
                                </svg>
                            </span>
                            <span class="cleanplaats-theme-toggle-icon cleanplaats-theme-toggle-icon-sun">
                                <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
                                    <circle cx="12" cy="12" r="4.25" fill="currentColor"></circle>
                                    <path d="M12 1.75a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Zm0 17.75a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Zm10.25-7.5a.75.75 0 0 1-.75.75h-2a.75.75 0 0 1 0-1.5h2a.75.75 0 0 1 .75.75ZM4.5 12.75h-2a.75.75 0 0 1 0-1.5h2a.75.75 0 0 1 0 1.5Zm14.42 6.73a.75.75 0 0 1-1.06 0l-1.42-1.41a.75.75 0 0 1 1.06-1.06l1.42 1.41a.75.75 0 0 1 0 1.06Zm-11.36-11.36a.75.75 0 0 1-1.06 0L5.08 6.7a.75.75 0 1 1 1.06-1.06l1.42 1.42a.75.75 0 0 1 0 1.06Zm0 9.94-1.42 1.41a.75.75 0 1 1-1.06-1.06l1.42-1.41a.75.75 0 0 1 1.06 1.06Zm11.36-11.36-1.42 1.42a.75.75 0 0 1-1.06-1.06l1.42-1.42a.75.75 0 1 1 1.06 1.06Z" fill="currentColor"></path>
                                </svg>
                            </span>
                            <span class="cleanplaats-theme-toggle-thumb">
                                <span class="cleanplaats-theme-toggle-thumb-icon cleanplaats-theme-toggle-thumb-icon-moon">
                                    <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
                                        <path d="M14.8 2.2a.75.75 0 0 1 .79 1.07A8.25 8.25 0 1 0 20.73 8.4a.75.75 0 0 1 1.07.79A9.75 9.75 0 1 1 14.8 2.2Z" fill="currentColor"></path>
                                    </svg>
                                </span>
                                <span class="cleanplaats-theme-toggle-thumb-icon cleanplaats-theme-toggle-thumb-icon-sun">
                                    <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
                                        <circle cx="12" cy="12" r="4.25" fill="currentColor"></circle>
                                        <path d="M12 1.75a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Zm0 17.75a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75Zm10.25-7.5a.75.75 0 0 1-.75.75h-2a.75.75 0 0 1 0-1.5h2a.75.75 0 0 1 .75.75ZM4.5 12.75h-2a.75.75 0 0 1 0-1.5h2a.75.75 0 0 1 0 1.5Zm14.42 6.73a.75.75 0 0 1-1.06 0l-1.42-1.41a.75.75 0 0 1 1.06-1.06l1.42 1.41a.75.75 0 0 1 0 1.06Zm-11.36-11.36a.75.75 0 0 1-1.06 0L5.08 6.7a.75.75 0 1 1 1.06-1.06l1.42 1.42a.75.75 0 0 1 0 1.06Zm0 9.94-1.42 1.41a.75.75 0 1 1-1.06-1.06l1.42-1.41a.75.75 0 0 1 1.06 1.06Zm11.36-11.36-1.42 1.42a.75.75 0 0 1-1.06-1.06l1.42-1.42a.75.75 0 1 1 1.06 1.06Z" fill="currentColor"></path>
                                    </svg>
                                </span>
                            </span>
                        </span>
                    </button>
                    <button id="cleanplaats-toggle" class="cleanplaats-toggle" type="button" aria-label="${panelText.panelToggleAriaLabel}">▲</button>
                </div>
            </div>
        </div>
        <div class="cleanplaats-content">
            <div class="cleanplaats-panel-views" id="cleanplaats-panel-views">
            <div class="cleanplaats-panel-view" id="cleanplaats-view-filters">
                ${getAlertsPromoHtml(panelText)}
                <button id="cleanplaats-open-assistant" class="cleanplaats-button secondary cleanplaats-panel-nav-button" type="button" hidden><span class="cleanplaats-row-label">${ASSISTANT_TEXT.name}</span></button>
                <div class="cleanplaats-options">
                    <div class="cleanplaats-section-title">${panelText.optionsTitle}</div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeTopAds" ${CLEANPLAATS.settings.removeTopAds ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeTopAds" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.topAdLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.topAdTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeDagtoppers" ${CLEANPLAATS.settings.removeDagtoppers ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeDagtoppers" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.dagtoppersLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.dagtoppersTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removePromotedListings" ${CLEANPLAATS.settings.removePromotedListings ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removePromotedListings" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.promotedListingsLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.promotedListingsTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeOpvalStickers" ${CLEANPLAATS.settings.removeOpvalStickers ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeOpvalStickers" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.stickersLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.stickersTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-section-title cleanplaats-section-title-next">${panelText.searchResultsTitle}</div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeReservedListings" ${CLEANPLAATS.settings.removeReservedListings ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeReservedListings" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.reservedLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.reservedTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeListingsWithBids" ${CLEANPLAATS.settings.removeListingsWithBids ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeListingsWithBids" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.bidsLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.bidsTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option cleanplaats-results-dropdown-row">
                        <label for="cleanplaats-results-dropdown" class="cleanplaats-option-label" style="min-width:120px;">${panelText.resultsPerPageLabel}</label>
                        <select id="cleanplaats-results-dropdown" class="cleanplaats-results-dropdown">
                            <option value="30" ${CLEANPLAATS.settings.resultsPerPage == 30 ? 'selected' : ''}>30</option>
                            <option value="50" ${CLEANPLAATS.settings.resultsPerPage == 50 ? 'selected' : ''}>50</option>
                            <option value="100" ${CLEANPLAATS.settings.resultsPerPage == 100 ? 'selected' : ''}>100</option>
                        </select>
                    </div>
                    <div class="cleanplaats-option cleanplaats-results-dropdown-row">
                        <label for="cleanplaats-sort-dropdown" class="cleanplaats-option-label" style="min-width:120px;">${panelText.defaultSortLabel}</label>
                        <select id="cleanplaats-sort-dropdown" class="cleanplaats-results-dropdown">
                            <option value="standard" ${CLEANPLAATS.settings.defaultSortMode == 'standard' ? 'selected' : ''}>${panelText.sortOptions.standard}</option>
                            <option value="date_new_old" ${CLEANPLAATS.settings.defaultSortMode == 'date_new_old' ? 'selected' : ''}>${panelText.sortOptions.date_new_old}</option>
                            <option value="date_old_new" ${CLEANPLAATS.settings.defaultSortMode == 'date_old_new' ? 'selected' : ''}>${panelText.sortOptions.date_old_new}</option>
                            <option value="price_low_high" ${CLEANPLAATS.settings.defaultSortMode == 'price_low_high' ? 'selected' : ''}>${panelText.sortOptions.price_low_high}</option>
                            <option value="price_high_low" ${CLEANPLAATS.settings.defaultSortMode == 'price_high_low' ? 'selected' : ''}>${panelText.sortOptions.price_high_low}</option>
                            <option value="distance" ${CLEANPLAATS.settings.defaultSortMode == 'distance' ? 'selected' : ''}>${panelText.sortOptions.distance}</option>
                        </select>
                    </div>
                    <button id="cleanplaats-open-preferences" class="cleanplaats-button secondary cleanplaats-panel-nav-button" type="button"><span class="cleanplaats-row-icon">${alertIcon('sliders', 16)}</span><span class="cleanplaats-row-label">${panelText.preferencesLabel}</span></button>
                </div>

                ${CLEANPLAATS.featureFlags.showStats ? `
                <details class="cleanplaats-stats cleanplaats-stats-compact" id="cleanplaats-stats" ${CLEANPLAATS.panelState.statsExpanded ? 'open' : ''}>
                    <summary class="cleanplaats-stats-summary">
                        <span class="cleanplaats-section-title">${panelText.statsTitle}</span>
                        <span class="cleanplaats-stat-value" id="cleanplaats-total-count-stats">0</span>
                        <svg class="cleanplaats-stats-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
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
                ` : ''}

                <div class="cleanplaats-section-title cleanplaats-section-title-next">${panelText.manageSectionTitle}</div>
                <div class="cleanplaats-manage-list">
                    <button id="cleanplaats-manage-terms" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('type', 16)}</span><span class="cleanplaats-row-label">${panelText.manageTerms}</span></button>
                    <button id="cleanplaats-manage-blacklist" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('user', 16)}</span><span class="cleanplaats-row-label">${panelText.manageSellers}</span></button>
                    <button id="cleanplaats-manage-blocked-listings" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('tag', 16)}</span><span class="cleanplaats-row-label">${panelText.manageBlockedListings}</span></button>
                    <button id="cleanplaats-manage-categories" class="cleanplaats-button cleanplaats-blacklist-manage-btn" type="button"><span class="cleanplaats-row-icon">${alertIcon('grid', 16)}</span><span class="cleanplaats-row-label">${panelText.manageCategories}</span></button>
                </div>
                ${getDonationSectionHtml(panelText)}
            <div class="cleanplaats-contact-grid">
                <a
                    href="mailto:info@cleanplaats.com"
                    class="cleanplaats-contact cleanplaats-contact-wide"
                    aria-label="${panelText.contactAriaLabel}"
                >
                    <span class="cleanplaats-contact-icon" aria-hidden="true">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="2" y="4" width="20" height="16" rx="2"></rect>
                            <path d="m2 7 10 6 10-6"></path>
                        </svg>
                    </span>
                    <span class="cleanplaats-contact-copy">
                        <span class="cleanplaats-contact-title">${panelText.contactLabel}</span>
                        <span class="cleanplaats-contact-text">${panelText.contactText}</span>
                    </span>
                </a>
                <a
                    href="https://github.com/Aron220/Cleanplaats/issues"
                    class="cleanplaats-contact cleanplaats-contact-compact cleanplaats-external-link"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="${panelText.feedbackAriaLabel}"
                    aria-label="${panelText.feedbackAriaLabel}"
                >
                    <span class="cleanplaats-contact-icon" aria-hidden="true">
                        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.9.58.1.79-.25.79-.56v-2.17c-3.2.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.75 1.18 1.75 1.18 1.02 1.76 2.68 1.25 3.34.95.1-.74.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.28 1.18-3.08-.12-.29-.51-1.47.11-3.07 0 0 .97-.31 3.18 1.18a10.96 10.96 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.62 1.6.23 2.78.11 3.07.73.8 1.18 1.82 1.18 3.08 0 4.42-2.68 5.4-5.24 5.68.41.35.78 1.04.78 2.1v3.11c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"></path>
                        </svg>
                    </span>
                    <span class="cleanplaats-contact-title">${panelText.feedbackText}</span>
                </a>
                <a
                    href="${reviewCTA.url}"
                    class="cleanplaats-contact cleanplaats-contact-compact cleanplaats-external-link"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="${panelText.reviewAriaLabel(reviewCTA.linkLabel)}"
                    aria-label="${panelText.reviewAriaLabel(reviewCTA.linkLabel)}"
                >
                    <span class="cleanplaats-contact-icon" aria-hidden="true">★</span>
                    <span class="cleanplaats-contact-title">${panelText.reviewLabel}</span>
                </a>
            </div>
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
                    <div class="cleanplaats-option cleanplaats-option-preference">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="expandPanelOnPageLoad" ${CLEANPLAATS.settings.expandPanelOnPageLoad ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="expandPanelOnPageLoad" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.expandPanelOnPageLoadLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.expandPanelOnPageLoadTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option cleanplaats-option-preference" id="cleanplaats-assistant-option" hidden>
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="showAssistantBar" ${CLEANPLAATS.settings.showAssistantBar ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="showAssistantBar" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.assistantBarLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.assistantBarTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option cleanplaats-option-preference">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="showUpdatePopups" ${CLEANPLAATS.settings.showUpdatePopups ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="showUpdatePopups" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.showUpdatePopupsLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.showUpdatePopupsTooltip}">?</span>
                        </label>
                    </div>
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
                    <div class="cleanplaats-option cleanplaats-option-preference">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="removeFavoriteRelatedAds" ${CLEANPLAATS.settings.removeFavoriteRelatedAds ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="removeFavoriteRelatedAds" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.favoriteRelatedAdsLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.favoriteRelatedAdsTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option cleanplaats-option-preference">
                        <label class="cleanplaats-switch">
                            <input type="checkbox" id="sellerVerificationPanelEnabled" ${CLEANPLAATS.settings.sellerVerificationPanelEnabled ? 'checked' : ''}>
                            <span class="cleanplaats-switch-slider"></span>
                        </label>
                        <label for="sellerVerificationPanelEnabled" class="cleanplaats-option-label">
                            <span class="cleanplaats-option-label-text">${panelText.sellerVerificationLabel}</span>
                            <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.sellerVerificationTooltip}">?</span>
                        </label>
                    </div>
                    <div class="cleanplaats-option cleanplaats-option-preference cleanplaats-option-preference-block">
                        <div class="cleanplaats-option-main">
                            <label class="cleanplaats-switch">
                                <input type="checkbox" id="sellerAgeWarningEnabled" ${CLEANPLAATS.settings.sellerAgeWarningEnabled ? 'checked' : ''}>
                                <span class="cleanplaats-switch-slider"></span>
                            </label>
                            <label for="sellerAgeWarningEnabled" class="cleanplaats-option-label">
                                <span class="cleanplaats-option-label-text">${panelText.sellerAgeWarningLabel}</span>
                                <span class="cleanplaats-tooltip-icon" data-tooltip="${panelText.sellerAgeWarningTooltip}">?</span>
                            </label>
                        </div>
                        <div class="cleanplaats-threshold-controls ${CLEANPLAATS.settings.sellerAgeWarningEnabled ? '' : 'is-disabled'}" id="cleanplaats-seller-age-threshold-controls">
                            <label for="cleanplaats-seller-age-threshold-value" class="cleanplaats-threshold-label">${panelText.sellerAgeWarningThresholdLabel}</label>
                            <input
                                type="number"
                                min="1"
                                max="99"
                                step="1"
                                id="cleanplaats-seller-age-threshold-value"
                                class="cleanplaats-threshold-input"
                                aria-label="${panelText.sellerAgeWarningThresholdValueAriaLabel}"
                                value="${Math.max(1, parseInt(CLEANPLAATS.settings.sellerAgeWarningThresholdValue, 10) || 1)}"
                            >
                            <select
                                id="cleanplaats-seller-age-threshold-unit"
                                class="cleanplaats-results-dropdown cleanplaats-threshold-unit"
                                aria-label="${panelText.sellerAgeWarningThresholdUnitAriaLabel}"
                            >
                                <option value="days" ${CLEANPLAATS.settings.sellerAgeWarningThresholdUnit === 'days' ? 'selected' : ''}>${panelText.sellerAgeWarningThresholdUnits.days}</option>
                                <option value="weeks" ${CLEANPLAATS.settings.sellerAgeWarningThresholdUnit === 'weeks' ? 'selected' : ''}>${panelText.sellerAgeWarningThresholdUnits.weeks}</option>
                                <option value="months" ${CLEANPLAATS.settings.sellerAgeWarningThresholdUnit === 'months' ? 'selected' : ''}>${panelText.sellerAgeWarningThresholdUnits.months}</option>
                                <option value="years" ${CLEANPLAATS.settings.sellerAgeWarningThresholdUnit === 'years' ? 'selected' : ''}>${panelText.sellerAgeWarningThresholdUnits.years}</option>
                            </select>
                        </div>
                    </div>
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

    applyAlertsPromoIcon(panel);
    wireAlertsPromoEvents();
    wireDonationNudgeEvents();

    if (!document.getElementById('cleanplaats-global-tooltip')) {
        const tooltip = document.createElement('div');
        tooltip.id = 'cleanplaats-global-tooltip';
        tooltip.className = 'cleanplaats-global-tooltip';
        tooltip.style.display = 'none';
        document.body.appendChild(tooltip);
    }

    setupGlobalTooltip();
    setActivePanelView(getStoredPanelView(), { persist: false, animated: false });
}

function getStoredPanelView() {
    return CLEANPLAATS.panelState.activeView === 'preferences' ? 'preferences' : 'filters';
}

function getPanelViewDirection(fromView, toView) {
    if (fromView === toView) {
        return 'none';
    }
    return toView === 'preferences' ? 'down' : 'up';
}

function clearPanelViewAnimationState(viewElement) {
    if (!viewElement) {
        return;
    }
    viewElement.classList.remove(
        'active',
        'is-entering',
        'is-leaving',
        'is-entering-down',
        'is-entering-up',
        'is-leaving-down',
        'is-leaving-up'
    );
}

function syncPanelViewContainerHeight(activeView) {
    const viewsContainer = document.getElementById('cleanplaats-panel-views');
    if (!viewsContainer || !activeView) {
        return;
    }

    viewsContainer.style.height = '';
}

function measurePanelViewHeight(viewElement) {
    const viewsContainer = document.getElementById('cleanplaats-panel-views');
    if (!viewElement || !viewsContainer) {
        return 0;
    }

    const clone = viewElement.cloneNode(true);
    const measurementWrapper = document.createElement('div');
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((element) => {
        element.removeAttribute('id');
    });

    clearPanelViewAnimationState(clone);
    clone.classList.add('active');
    clone.setAttribute('aria-hidden', 'true');
    clone.style.position = 'relative';
    clone.style.visibility = 'hidden';
    clone.style.pointerEvents = 'none';
    clone.style.opacity = '0';
    clone.style.transform = 'translateY(0)';

    measurementWrapper.setAttribute('aria-hidden', 'true');
    measurementWrapper.style.position = 'absolute';
    measurementWrapper.style.top = '0';
    measurementWrapper.style.right = '0';
    measurementWrapper.style.left = '0';
    measurementWrapper.style.visibility = 'hidden';
    measurementWrapper.style.pointerEvents = 'none';
    measurementWrapper.style.opacity = '0';
    measurementWrapper.style.overflow = 'visible';

    measurementWrapper.appendChild(clone);
    viewsContainer.appendChild(measurementWrapper);
    const height = clone.getBoundingClientRect().height;
    measurementWrapper.remove();

    return height;
}

function setActivePanelView(view, options = {}) {
    const persist = options.persist !== false;
    const nextView = view === 'preferences' ? 'preferences' : 'filters';
    const animated = options.animated !== false;
    const viewsContainer = document.getElementById('cleanplaats-panel-views');
    const filtersView = document.getElementById('cleanplaats-view-filters');
    const preferencesView = document.getElementById('cleanplaats-view-preferences');

    if (!filtersView || !preferencesView || !viewsContainer) {
        return;
    }

    const currentView = CLEANPLAATS.panelState.activeView === 'preferences' ? 'preferences' : 'filters';
    const currentElement = currentView === 'preferences' ? preferencesView : filtersView;
    const nextElement = nextView === 'preferences' ? preferencesView : filtersView;

    if (currentView === nextView) {
        clearPanelViewAnimationState(filtersView);
        clearPanelViewAnimationState(preferencesView);
        nextElement.classList.add('active');
        syncPanelViewContainerHeight(nextElement);
        CLEANPLAATS.panelState.activeView = nextView;

        if (persist) {
            saveSettings().catch(error => {
                console.error('Cleanplaats: Failed to store active panel view', error);
            });
        }
        return;
    }

    if (!animated) {
        clearPanelViewAnimationState(filtersView);
        clearPanelViewAnimationState(preferencesView);
        nextElement.classList.add('active');
        syncPanelViewContainerHeight(nextElement);
        CLEANPLAATS.panelState.activeView = nextView;

        if (persist) {
            saveSettings().catch(error => {
                console.error('Cleanplaats: Failed to store active panel view', error);
            });
        }
        return;
    }

    const direction = getPanelViewDirection(currentView, nextView);
    const fromHeight = currentElement.scrollHeight;
    const nextHeight = measurePanelViewHeight(nextElement);

    clearPanelViewAnimationState(filtersView);
    clearPanelViewAnimationState(preferencesView);

    currentElement.classList.add('active', 'is-leaving', direction === 'down' ? 'is-leaving-up' : 'is-leaving-down');
    nextElement.classList.add('active', 'is-entering', direction === 'down' ? 'is-entering-down' : 'is-entering-up');

    viewsContainer.style.height = `${fromHeight}px`;
    void viewsContainer.offsetHeight;

    requestAnimationFrame(() => {
        viewsContainer.style.height = `${nextHeight}px`;
        currentElement.classList.remove(direction === 'down' ? 'is-leaving-up' : 'is-leaving-down');
        nextElement.classList.remove(direction === 'down' ? 'is-entering-down' : 'is-entering-up');
    });

    window.clearTimeout(viewsContainer._cleanplaatsViewAnimationTimer);
    viewsContainer._cleanplaatsViewAnimationTimer = window.setTimeout(() => {
        clearPanelViewAnimationState(currentElement);
        clearPanelViewAnimationState(nextElement);
        nextElement.classList.add('active');
        syncPanelViewContainerHeight(nextElement);
    }, 340);

    CLEANPLAATS.panelState.activeView = nextView;

    if (persist) {
        saveSettings().catch(error => {
            console.error('Cleanplaats: Failed to store active panel view', error);
        });
    }
}

function setupGlobalTooltip() {
    const tooltip = document.getElementById('cleanplaats-global-tooltip');
    if (!tooltip) return;
    document.querySelectorAll('.cleanplaats-tooltip-icon').forEach(icon => {
        icon.addEventListener('mouseenter', function () {
            const text = icon.getAttribute('data-tooltip');
            if (!text) return;
            tooltip.textContent = text;
            tooltip.style.display = 'block';
            const rect = icon.getBoundingClientRect();
            const tooltipRect = tooltip.getBoundingClientRect();
            let left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
            left = Math.max(8, Math.min(left, window.innerWidth - tooltipRect.width - 8));
            let top = rect.top - tooltipRect.height - 8;
            if (top < 8) {
                top = rect.bottom + 8;
            }
            tooltip.style.left = left + 'px';
            tooltip.style.top = top + 'px';
            tooltip.style.opacity = '1';
        });
        icon.addEventListener('mouseleave', function () {
            tooltip.style.opacity = '0';
            tooltip.style.display = 'none';
        });
    });
}

// Each of these is both a settings key and the id of its checkbox.
var CLEANPLAATS_PANEL_CHECKBOX_SETTINGS = ['removeTopAds', 'removeDagtoppers', 'removePromotedListings',
    'removeOpvalStickers', 'removeReservedListings', 'removeListingsWithBids', 'expandPanelOnPageLoad', 'showUpdatePopups', 'showAssistantBar', 'showViewedListingsIndicator', 'removeFavoriteRelatedAds', 'sellerAgeWarningEnabled', 'sellerVerificationPanelEnabled'];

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

function syncSellerAgeThresholdControlsState() {
    const controls = document.getElementById('cleanplaats-seller-age-threshold-controls');
    const valueInput = document.getElementById('cleanplaats-seller-age-threshold-value');
    const unitSelect = document.getElementById('cleanplaats-seller-age-threshold-unit');
    const isEnabled = Boolean(CLEANPLAATS.settings.sellerAgeWarningEnabled);

    if (controls) {
        controls.classList.toggle('is-disabled', !isEnabled);
    }

    if (valueInput) {
        valueInput.disabled = !isEnabled;
    }

    if (unitSelect) {
        unitSelect.disabled = !isEnabled;
    }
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

/**
 * Collapse or expand the control panel programmatically, driving the same
 * animation the header click uses. Used both by the header toggle and by the
 * Zoekopdrachten modal (which tucks the panel away while it's open).
 *
 * @param {boolean} targetCollapsed - desired collapsed state
 * @param {{persist?: boolean}} [options] - persist:false for temporary,
 *        modal-driven collapses that shouldn't change the saved preference.
 */
function setPanelCollapsed(targetCollapsed, options = {}) {
    const { persist = true } = options;
    const panel = document.getElementById('cleanplaats-panel');
    if (!panel || panel.classList.contains('animating')) return;
    if (CLEANPLAATS.panelState.isCollapsed === targetCollapsed) return;

    const toggle = document.getElementById('cleanplaats-toggle');

    // Anchored sub-modals (blacklist/terms/blocked listings) hang off the panel,
    // so fold them away with it. The alerts modal is intentionally left alone —
    // it lives independently and manages the panel itself.
    ['cleanplaats-blacklist-modal', 'cleanplaats-terms-modal', 'cleanplaats-blocked-listings-modal', 'cleanplaats-categories-modal'].forEach(id => {
        const subModal = document.getElementById(id);
        if (subModal && subModal.style.display === 'block') {
            subModal.style.display = 'none';
        }
    });

    panel.classList.remove('collapsed-ready');
    updateCollapsedPanelIcon(panel);
    panel.classList.add('animating');

    // An open header carries no max-height, so it can never clip a row of its
    // own; `none` cannot animate to zero though, so pin the measured height for
    // a frame and fold from there. Unpinning on the way out hands it back to
    // the stylesheet.
    const header = document.getElementById('cleanplaats-header');
    if (header) {
        if (targetCollapsed) {
            header.style.maxHeight = `${header.scrollHeight}px`;
            void header.offsetHeight;
            header.style.maxHeight = '0px';
        } else {
            header.style.maxHeight = '';
        }
    }

    CLEANPLAATS.panelState.isCollapsed = targetCollapsed;
    if (!targetCollapsed && document.querySelector('.cleanplaats-alerts-promo-compact')) maybeInviteToAlertsEmail();
    panel.classList.toggle('collapsed', targetCollapsed);

    if (!targetCollapsed) {
        const activeViewEl = document.getElementById(
            CLEANPLAATS.panelState.activeView === 'preferences'
                ? 'cleanplaats-view-preferences'
                : 'cleanplaats-view-filters'
        );
        syncPanelViewContainerHeight(activeViewEl);
    }

    if (toggle) {
        toggle.textContent = targetCollapsed ? '▲' : '▼';
    }

    const fallbackTimeout = setTimeout(() => {
        panel.classList.remove('animating');
        if (targetCollapsed) {
            panel.classList.add('collapsed-ready');
            updateCollapsedPanelIcon(panel);
        }
    }, 600);

    const onTransitionEnd = (event) => {
        if (targetCollapsed && event.propertyName === 'width') {
            panel.classList.add('collapsed-ready');
            updateCollapsedPanelIcon(panel);
            panel.classList.remove('animating');
            panel.removeEventListener('transitionend', onTransitionEnd);
            clearTimeout(fallbackTimeout);
        } else if (!targetCollapsed && event.propertyName === 'max-height') {
            panel.classList.remove('animating');
            updateCollapsedPanelIcon(panel);
            panel.removeEventListener('transitionend', onTransitionEnd);
            clearTimeout(fallbackTimeout);
        }
    };
    panel.addEventListener('transitionend', onTransitionEnd);

    if (persist) saveSettings();
}

function setupEventListeners() {
    const panel = document.getElementById('cleanplaats-panel');
    const toggle = document.getElementById('cleanplaats-toggle');
    const openPreferencesButton = document.getElementById('cleanplaats-open-preferences');
    const backToFiltersButton = document.getElementById('cleanplaats-back-to-filters');

    if (panel) {
        panel.addEventListener('click', (e) => {
            if (panel.classList.contains('animating')) {
                return;
            }

            const isPanelCollapsed = panel.classList.contains('collapsed');
            let canToggle = false;

            if (isPanelCollapsed) {
                if (e.target === panel) {
                    canToggle = true;
                }
            } else {
                const header = document.getElementById('cleanplaats-header');
                if (header && header.contains(e.target)) {
                    if (
                        e.target.id === 'cleanplaats-toggle' ||
                        !e.target.closest('input, button, a, .cleanplaats-tooltip, .cleanplaats-switch')
                    ) {
                        canToggle = true;
                    }
                }
            }

            if (canToggle) {
                e.preventDefault();
                e.stopPropagation();
                setPanelCollapsed(!CLEANPLAATS.panelState.isCollapsed);
            }
        });
    }

    document.getElementById('cleanplaats-stats')?.addEventListener('toggle', (event) => {
        CLEANPLAATS.panelState.statsExpanded = event.currentTarget.open;
        saveSettings().catch(() => {});
    });

    openPreferencesButton?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setActivePanelView('preferences');
    });

    setupAssistantEntry();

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

            if (setting === 'showAssistantBar') {
                ensureAssistantBar();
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

function applySettings() {
    saveSettings()
        .then(() => {
            applyDarkModeToDocument(CLEANPLAATS.settings.darkMode);
            resetPreviousChanges();
            performCleanup();
        })
        .catch(error => {
            console.error('Cleanplaats: Failed to apply settings', error);
        });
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
