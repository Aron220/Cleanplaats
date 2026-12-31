/**
 * The parts of the panel that are not about Marktplaats: its header, rows and
 * foot, how it folds and changes view, the ? tooltip and the message with undo.
 *
 * content/ui.js builds the panel from them. They expect CLEANPLAATS with its
 * settings and panelState, saveSettings() and getPanelLocaleText(). The looks
 * are in content.css and content/panel.css.
 */

/**
 * Crisp inline SVG icons (stroke = currentColor, so they follow text color
 * and dark mode for free). Emoji rendered tiny/blurry and ignored theming.
 */
var ALERTS_ICONS = {
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    send: '<path d="m22 2-11 11"/><path d="m22 2-7 20-4-9-9-4 20-7z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    key: '<path d="m21 2-2 2"/><path d="m15.5 7.5 3 3L22 7l-3-3-3.5 3.5z"/><path d="M11.39 11.61a5.5 5.5 0 1 0 1 1z"/><path d="m11.39 11.61 4.11-4.11"/>',
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    eyeOff: '<path d="m3 3 18 18"/><path d="M10.6 5.1A10 10 0 0 1 22 12a12 12 0 0 1-2.2 3.2M6.3 6.3A12 12 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4.7-1.2"/>',
    cup: '<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3v2.5M13 3v2.5"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2 7.5 14 3 9.6l6.2-.9z"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    out: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
    // The rows in the panel that lead to a list or a view, see content/ui.js.
    type: '<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    sliders: '<path d="M4 6h8"/><path d="M18 6h2"/><circle cx="15" cy="6" r="2.5"/><path d="M4 18h2"/><path d="M12 18h8"/><circle cx="9" cy="18" r="2.5"/>'
};

function alertIcon(name, size) {
    const s = size || 16;
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ALERTS_ICONS[name] || ''}</svg>`;
}

var cleanplaatsFontsLoaded = false;

function loadPanelFonts() {
    if (cleanplaatsFontsLoaded || typeof FontFace !== 'function') return;
    cleanplaatsFontsLoaded = true;
    [['Cleanplaats Display', 'wix-madefor-display'], ['Cleanplaats Text', 'wix-madefor-text']].forEach(([family, file]) => {
        const font = new FontFace(family, `url("${browserAPI.runtime.getURL(`fonts/${file}.woff2`)}")`, { weight: '400 800' });
        // Without it the site's own letter does the job.
        font.load().then(loaded => document.fonts.add(loaded)).catch(() => {});
    });
}

/* ===== What it is built from ===== */

function panelHeaderHtml(name, panelText) {
    return `<div class="cleanplaats-header" id="cleanplaats-header">
        <div class="cleanplaats-header-main">
            <h3>
                <img id="cleanplaats-header-logo" class="cleanplaats-header-logo" alt="${name} logo" />
                ${name}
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
                    <span class="cleanplaats-theme-toggle-icon cleanplaats-theme-toggle-icon-moon"><svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"></path></svg></span>
                    <span class="cleanplaats-theme-toggle-icon cleanplaats-theme-toggle-icon-sun"><svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"></path></svg></span>
                </button>
                <button id="cleanplaats-toggle" class="cleanplaats-toggle" type="button" aria-label="${panelText.panelToggleAriaLabel}">${alertIcon('chevron', 18)}</button>
            </div>
        </div>
    </div>`;
}

/** One switch. `id` is also the name of its setting. */
function panelOptionHtml(id, label, tooltip, extraClass = '') {
    return `<div class="cleanplaats-option ${extraClass}">
        <label class="cleanplaats-switch">
            <input type="checkbox" id="${id}" ${CLEANPLAATS.settings[id] ? 'checked' : ''}>
            <span class="cleanplaats-switch-slider"></span>
        </label>
        <label for="${id}" class="cleanplaats-option-label">
            <span class="cleanplaats-option-label-text">${label}</span>
            <span class="cleanplaats-tooltip-icon" data-tooltip="${tooltip}">?</span>
        </label>
    </div>`;
}

/** The switch for the warning about new sellers, with the age below which it warns. */
function sellerAgeOptionHtml(panelText) {
    return `<div class="cleanplaats-option cleanplaats-option-preference cleanplaats-option-preference-block">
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
    </div>`;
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

function panelSupportHtml(panelText) {
    return `<a
        href="https://buymeacoffee.com/cleanplaats"
        class="cleanplaats-bmc-button"
        target="_blank"
        rel="noopener"
        title="${panelText.supportTitle}"
    >${alertIcon('cup', 18)}<span class="cleanplaats-bmc-text">${panelText.supportButton}</span></a>`;
}

function getReviewCTAConfig() {
    const runtimeUrl = browserAPI?.runtime?.getURL ? browserAPI.runtime.getURL('') : '';
    const isFirefox = runtimeUrl.startsWith('moz-extension://') || navigator.userAgent.includes('Firefox');

    if (isFirefox) {
        return {
            linkLabel: 'Firefox Add-ons',
            url: 'https://addons.mozilla.org/nl/firefox/addon/cleanplaats-marktplaats-filter/reviews/'
        };
    }

    return {
        linkLabel: 'Chrome Web Store',
        url: 'https://chromewebstore.google.com/detail/cleanplaats-marktplaats-z/peebdbeclpkljmfocjifjpjlngfpfhjp/reviews'
    };
}

// A panel without these texts has no Delen.
function shareHtml(panelText) {
    if (!panelText.shareLabel) return '';
    return `<button type="button" class="cleanplaats-contact cleanplaats-contact-compact" id="cleanplaats-share-toggle" aria-expanded="false" aria-controls="cleanplaats-share">
            <span class="cleanplaats-contact-icon" aria-hidden="true">${alertIcon('share', 17)}</span>
            <span class="cleanplaats-contact-title">${panelText.shareLabel}</span>
        </button>
        <div class="cleanplaats-share" id="cleanplaats-share" hidden>
            <p class="cleanplaats-ask-title">${panelText.shareTitle}</p>
            <p>${panelText.shareText}</p>
            <button type="button" class="cleanplaats-ask-button" id="cleanplaats-share-copy">${alertIcon('copy', 17)}<span aria-live="polite">${panelText.shareCopy}</span></button>
        </div>`;
}

function panelContactHtml(panelText) {
    const reviewCTA = getReviewCTAConfig();
    return `<div class="cleanplaats-contact-grid">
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
            <span class="cleanplaats-contact-icon" aria-hidden="true">${alertIcon('star', 17)}</span>
            <span class="cleanplaats-contact-title">${panelText.reviewLabel}</span>
        </a>
        ${shareHtml(panelText)}
    </div>`;
}

function setupGlobalTooltip() {
    let tooltip = document.getElementById('cleanplaats-global-tooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'cleanplaats-global-tooltip';
        tooltip.className = 'cleanplaats-global-tooltip';
        tooltip.style.display = 'none';
        document.body.appendChild(tooltip);
    }

    const hide = () => {
        tooltip.style.opacity = '0';
        tooltip.style.display = 'none';
        cleanplaatsTooltipIcon = null;
    };

    const show = icon => {
        const text = icon.getAttribute('data-tooltip');
        if (!text) return;
        cleanplaatsTooltipIcon = icon;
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
    };

    document.querySelectorAll('.cleanplaats-tooltip-icon').forEach(icon => {
        if (icon.getAttribute('role') === 'button') return;
        icon.setAttribute('role', 'button');
        icon.tabIndex = 0;
        icon.setAttribute('aria-label', icon.getAttribute('data-tooltip') || '');
        // The ? sits in the label of its switch, whose name would otherwise be
        // the whole explanation too.
        const label = icon.closest('label');
        const name = label?.querySelector('.cleanplaats-option-label-text')?.textContent.trim();
        if (name) label.control?.setAttribute('aria-label', name);

        // Only a mouse hovers. A finger sends these too, just before its click.
        icon.addEventListener('pointerenter', event => event.pointerType === 'mouse' && show(icon));
        icon.addEventListener('pointerleave', event => event.pointerType === 'mouse' && hide());
        icon.addEventListener('blur', hide);
        // Not a press on the label, which would turn the switch.
        icon.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            const isHovered = event.pointerType === 'mouse';
            if (cleanplaatsTooltipIcon === icon && !isHovered) hide();
            else show(icon);
        });
        icon.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            icon.click();
        });
    });

    if (cleanplaatsTooltipWired) return;
    cleanplaatsTooltipWired = true;
    const hideOutside = event => {
        if (cleanplaatsTooltipIcon && !cleanplaatsTooltipIcon.contains(event.target)) hide();
    };
    document.addEventListener('pointerdown', hideOutside, true);
    document.addEventListener('scroll', hideOutside, true);
    document.addEventListener('keydown', event => event.key === 'Escape' && hide(), true);
}

// The ? whose explanation is showing.
var cleanplaatsTooltipIcon = null;
var cleanplaatsTooltipWired = false;

/* ===== Folding, and light or dark ===== */

function getCollapsedPanelIconUrl() {
    const iconPath = CLEANPLAATS.settings.darkMode ? 'icons/darkmode_icon.svg' : 'icons/icon.svg';
    return browserAPI.runtime.getURL(iconPath);
}

function updateCollapsedPanelIcon(panel = document.getElementById('cleanplaats-panel')) {
    if (!panel) return;

    if (panel.classList.contains('collapsed-ready')) {
        panel.style.backgroundImage = `url('${getCollapsedPanelIconUrl()}')`;
        return;
    }

    panel.style.backgroundImage = '';
}

function syncDarkModeToggle(enabled) {
    const toggle = document.getElementById('cleanplaats-theme-toggle');
    if (!toggle) return;

    const isEnabled = Boolean(enabled);
    toggle.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
    toggle.setAttribute('aria-checked', isEnabled ? 'true' : 'false');
    toggle.dataset.theme = isEnabled ? 'dark' : 'light';
}

/**
 * Folded, the panel is one button. What is in it can't be seen then, so the
 * keyboard and a screen reader skip it.
 */
function syncFoldedPanelButton(panel) {
    const isFolded = panel.classList.contains('collapsed');
    panel.querySelectorAll('.cleanplaats-header, .cleanplaats-content').forEach(part => { part.inert = isFolded; });
    if (!isFolded) {
        ['role', 'tabindex', 'aria-label', 'aria-expanded'].forEach(name => panel.removeAttribute(name));
        return;
    }
    panel.setAttribute('role', 'button');
    panel.tabIndex = 0;
    panel.setAttribute('aria-label', panel.querySelector('#cleanplaats-toggle')?.getAttribute('aria-label') || '');
    panel.setAttribute('aria-expanded', 'false');
}

function setupPanelToggle(panel) {
    syncFoldedPanelButton(panel);

    panel.addEventListener('keydown', event => {
        if (event.target !== panel || !panel.classList.contains('collapsed')) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        setPanelCollapsed(false);
    });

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
            setPanelCollapsed(!isPanelCollapsed);
        }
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
    // The panel itself, for another tab can change the saved state.
    if (panel.classList.contains('collapsed') === targetCollapsed) return;

    // What has the focus is about to go: the button that folds it, or the folded
    // panel itself.
    const hadFocus = panel.contains(document.activeElement);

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
    // Less motion: content.css has no transitions then, so nothing to wait for.
    const animated = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.classList.toggle('animating', animated);

    // An open header carries no max-height, so it can never clip a row of its
    // own; `none` cannot animate to zero though, so pin the measured height for
    // a frame and fold from there. Unpinning on the way out hands it back to
    // the stylesheet.
    const header = document.getElementById('cleanplaats-header');
    if (header) {
        if (targetCollapsed && animated) {
            header.style.maxHeight = `${header.scrollHeight}px`;
            void header.offsetHeight;
            header.style.maxHeight = '0px';
        } else {
            header.style.maxHeight = '';
        }
    }

    CLEANPLAATS.panelState.isCollapsed = targetCollapsed;
    panel.classList.toggle('collapsed', targetCollapsed);
    syncFoldedPanelButton(panel);
    if (hadFocus) (targetCollapsed ? panel : document.getElementById('cleanplaats-toggle'))?.focus({ preventScroll: true });

    if (!targetCollapsed) {
        const activeViewEl = document.getElementById(
            CLEANPLAATS.panelState.activeView === 'preferences'
                ? 'cleanplaats-view-preferences'
                : 'cleanplaats-view-filters'
        );
        syncPanelViewContainerHeight(activeViewEl);
    }

    if (animated) {
        finishFoldingWhenStill(panel, targetCollapsed);
    } else if (targetCollapsed) {
        panel.classList.add('collapsed-ready');
        updateCollapsedPanelIcon(panel);
    }

    if (persist) saveSettings();
    // Only when someone opens it by hand, not when a window folds it away and back.
    if (persist && !targetCollapsed) panel.dispatchEvent(new CustomEvent('cleanplaats-panel-opened'));
}

function finishFoldingWhenStill(panel, targetCollapsed) {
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
}

/* ===== The two views ===== */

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

/* ===== Messages at the bottom ===== */

function showBubbleNotification(message, onUndo) {
    let toast = document.getElementById('cleanplaats-bubble-notification');

    if (toast) {
        const messageElement = toast.querySelector('.cleanplaats-toast-message span');
        if (messageElement) {
            messageElement.textContent = message;
        }
    } else {
        toast = document.createElement('div');
        toast.className = 'cleanplaats-blacklist-toast';
        toast.id = 'cleanplaats-bubble-notification';

        toast.innerHTML = DOMPurify.sanitize(`
            <div class="cleanplaats-blacklist-toast-content">
                <span class="cleanplaats-toast-icon">✨</span>
                <div class="cleanplaats-toast-message">
                    <span>${message}</span>
                </div>
            </div>
        `);

        document.body.appendChild(toast);
        setTimeout(() => requestAnimationFrame(() => toast.classList.add('visible')), 0);
    }

    removeOtherBlacklistToasts(toast);

    // The bubble is reused, so an undo from the message before goes with it.
    // Its own undo only takes the button away: what the undo does says so with
    // a message of its own, in this same bubble.
    toast.querySelector('.cleanplaats-toast-undo')?.remove();
    if (onUndo) {
        addToastUndoButton(toast, () => {
            toast.querySelector('.cleanplaats-toast-undo')?.remove();
            onUndo();
        });
    }

    scheduleToastDismiss(toast, onUndo ? CLEANPLAATS_UNDO_TOAST_MS : 5000);
}

// These toasts all sit in the same spot at the bottom of the screen, so a new
// one takes the place of the one before instead of landing on top of it, where
// an undo underneath could no longer be reached. The seller age warning on an
// ad page is left alone: it is not about something the user just did.
function removeOtherBlacklistToasts(keep) {
    document.querySelectorAll('.cleanplaats-blacklist-toast:not(.cleanplaats-blacklist-toast-warning)').forEach(toast => {
        if (toast === keep) return;
        clearTimeout(toast.timeoutId);
        toast.remove();
    });
}

function appendBlacklistToast(toast) {
    removeOtherBlacklistToasts(toast);
    document.body.appendChild(toast);
}

// A toast with an undo stays up longer than one without: it takes a moment to
// see that the wrong thing went, and then to get to the button.
var CLEANPLAATS_UNDO_TOAST_MS = 7000;

// The toast stays while the pointer is on it, since that is someone on their
// way to its button, and goes a little after the pointer leaves.
function scheduleToastDismiss(toast, delay) {
    clearTimeout(toast.timeoutId);
    toast.timeoutId = setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, delay);

    if (toast.dataset.cleanplaatsHoverPause) return;
    toast.dataset.cleanplaatsHoverPause = 'true';
    toast.addEventListener('mouseenter', () => clearTimeout(toast.timeoutId));
    toast.addEventListener('mouseleave', () => scheduleToastDismiss(toast, 2000));
}

function addToastUndoButton(toast, onUndo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cleanplaats-toast-undo';
    button.textContent = getPanelLocaleText().toastUndoButton;
    button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        onUndo();
    });
    toast.querySelector('.cleanplaats-blacklist-toast-content').appendChild(button);
}

/* ===== The warning about a new seller ===== */

function getSellerAgeWarningThresholdDays() {
    const value = Math.max(1, parseInt(CLEANPLAATS.settings.sellerAgeWarningThresholdValue, 10) || 1);
    const unit = CLEANPLAATS.settings.sellerAgeWarningThresholdUnit;

    if (unit === 'days') {
        return value;
    }

    if (unit === 'weeks') {
        return value * 7;
    }

    if (unit === 'years') {
        return value * 365;
    }

    return value * 30;
}

function getSellerAgeWarningThresholdLabel() {
    const panelText = getPanelLocaleText();
    const value = Math.max(1, parseInt(CLEANPLAATS.settings.sellerAgeWarningThresholdValue, 10) || 1);
    const unit = CLEANPLAATS.settings.sellerAgeWarningThresholdUnit;
    const unitLabel = panelText.sellerAgeWarningThresholdUnits[unit] || panelText.sellerAgeWarningThresholdUnits.months;

    return `${value} ${unitLabel}`;
}

function clearSellerAgeWarningToast() {
    const toast = document.getElementById('cleanplaats-seller-age-warning-toast');
    if (toast) {
        toast.classList.remove('visible');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }
}

function showSellerAgeWarningToast({ sellerName, sellerAgeText }) {
    const panelText = getPanelLocaleText();
    const thresholdLabel = getSellerAgeWarningThresholdLabel();

    clearSellerAgeWarningToast();

    const toast = document.createElement('div');
    toast.className = 'cleanplaats-blacklist-toast cleanplaats-blacklist-toast-warning';
    toast.id = 'cleanplaats-seller-age-warning-toast';

    toast.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-toast-content">
            <span class="cleanplaats-toast-icon">!</span>
            <div class="cleanplaats-toast-message">
                <strong>${panelText.sellerAgeWarningToastTitle}</strong>
                <span>${panelText.sellerAgeWarningToastMessage(sellerName, sellerAgeText, thresholdLabel)}</span>
            </div>
        </div>
    `);

    document.body.appendChild(toast);
    setTimeout(() => {
        requestAnimationFrame(() => toast.classList.add('visible'));
    }, 50);

    toast.timeoutId = setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 300);
    }, 5200);
}
