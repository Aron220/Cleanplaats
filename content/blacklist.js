/**
 * Content-script seller and term blacklist management.
 */

function incrementActionCount(n = 1) {
    CLEANPLAATS.settings.totalActionsCount = (CLEANPLAATS.settings.totalActionsCount || 0) + n;
}

function showTermsModal(triggerButton) {
    const modal = document.getElementById('cleanplaats-terms-modal');
    if (!modal) return;
    const panelText = getPanelLocaleText();

    const blacklistModal = document.getElementById('cleanplaats-blacklist-modal');
    if (blacklistModal) blacklistModal.style.display = 'none';
    const blockedListingsModal = document.getElementById('cleanplaats-blocked-listings-modal');
    if (blockedListingsModal) blockedListingsModal.style.display = 'none';
    const categoriesModalFromTerms = document.getElementById('cleanplaats-categories-modal');
    if (categoriesModalFromTerms) categoriesModalFromTerms.style.display = 'none';

    if (modal.style.display === 'block') {
        modal.style.display = 'none';
        return;
    }

    const titleTerms = CLEANPLAATS.settings.blacklistedTerms;
    const descTerms = CLEANPLAATS.settings.blacklistedDescriptionTerms;

    modal.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-terms-modal-content">
            <h4><span class="cleanplaats-modal-title-icon">${alertIcon('type', 18)}</span>${panelText.termsModalTitle}</h4>

            <div class="cleanplaats-terms-section-label">${panelText.termsTitleSectionLabel}</div>
            <ul id="cleanplaats-terms-list">
                ${titleTerms.length === 0 ? `<li><em>${panelText.termsEmpty}</em></li>` : titleTerms.map(term => `
                    <li>
                        <span title="${escapeHtmlText(term)}">${escapeHtmlText(term)}</span>
                        <button class="cleanplaats-unblacklist-term-btn" data-term="${escapeHtmlText(term)}">${panelText.unhideButton}</button>
                    </li>
                `).join('')}
            </ul>
            <div class="cleanplaats-terms-input-row">
                <input type="text" id="cleanplaats-term-input" class="cleanplaats-term-input" placeholder="${panelText.termInputPlaceholder}">
                <button id="cleanplaats-add-term" class="cleanplaats-add-term-btn">${panelText.addButton}</button>
            </div>
            <div class="cleanplaats-input-help">${panelText.termInputHelp}</div>

            <div class="cleanplaats-terms-section">
                <div class="cleanplaats-terms-section-label">${panelText.termsDescriptionSectionLabel}</div>
                <ul id="cleanplaats-description-terms-list">
                    ${descTerms.length === 0 ? `<li><em>${panelText.descriptionTermsEmpty}</em></li>` : descTerms.map(term => `
                        <li>
                            <span title="${escapeHtmlText(term)}">${escapeHtmlText(term)}</span>
                            <button class="cleanplaats-unblacklist-description-term-btn" data-term="${escapeHtmlText(term)}">${panelText.unhideButton}</button>
                        </li>
                    `).join('')}
                </ul>
                <div class="cleanplaats-terms-input-row">
                    <input type="text" id="cleanplaats-description-term-input" class="cleanplaats-term-input" placeholder="${panelText.descriptionTermInputPlaceholder}">
                    <button id="cleanplaats-add-description-term" class="cleanplaats-add-term-btn">${panelText.addButton}</button>
                </div>
                <div class="cleanplaats-input-help">${panelText.descriptionTermInputHelp}</div>
            </div>

            <button id="cleanplaats-terms-close">${panelText.closeButton}</button>
        </div>
    `);
    placePanelModal(modal, triggerButton);

    document.getElementById('cleanplaats-terms-close').onclick = () => {
        modal.style.display = 'none';
    };

    const addTitleTerm = () => {
        const input = document.getElementById('cleanplaats-term-input');
        const term = input.value.trim();
        if (term && !CLEANPLAATS.settings.blacklistedTerms.includes(term)) {
            CLEANPLAATS.settings.blacklistedTerms.push(term);
            incrementActionCount();
            saveSettings().then(() => {
                input.value = '';
                updateTermsModal();
                performCleanup();
                showBlacklistTermToast(term);
                refreshDonationNudge();
            });
        }
    };

    const addDescriptionTerm = () => {
        const input = document.getElementById('cleanplaats-description-term-input');
        const term = input.value.trim();
        if (term && !CLEANPLAATS.settings.blacklistedDescriptionTerms.includes(term)) {
            CLEANPLAATS.settings.blacklistedDescriptionTerms.push(term);
            incrementActionCount();
            saveSettings().then(() => {
                input.value = '';
                updateTermsModal();
                performCleanup();
                showBubbleNotification(panelText.descriptionTermToastHidden(term));
                refreshDonationNudge();
            });
        }
    };

    document.getElementById('cleanplaats-add-term').onclick = addTitleTerm;
    document.getElementById('cleanplaats-term-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addTitleTerm(); }
    });

    document.getElementById('cleanplaats-add-description-term').onclick = addDescriptionTerm;
    document.getElementById('cleanplaats-description-term-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addDescriptionTerm(); }
    });

    setupTermsModalButtons();
    setupDescriptionTermsModalButtons();
}

function updateTermsModal() {
    const modal = document.getElementById('cleanplaats-terms-modal');
    if (!modal || modal.style.display === 'none') return;
    const panelText = getPanelLocaleText();

    const titleList = document.getElementById('cleanplaats-terms-list');
    if (titleList) {
        titleList.innerHTML = DOMPurify.sanitize(
            CLEANPLAATS.settings.blacklistedTerms.length === 0
                ? `<li><em>${panelText.termsEmpty}</em></li>`
                : CLEANPLAATS.settings.blacklistedTerms.map(term => `
                    <li>
                        <span title="${escapeHtmlText(term)}">${escapeHtmlText(term)}</span>
                        <button class="cleanplaats-unblacklist-term-btn" data-term="${escapeHtmlText(term)}">${panelText.unhideButton}</button>
                    </li>
                `).join('')
        );
        setupTermsModalButtons();
    }

    const descList = document.getElementById('cleanplaats-description-terms-list');
    if (descList) {
        descList.innerHTML = DOMPurify.sanitize(
            CLEANPLAATS.settings.blacklistedDescriptionTerms.length === 0
                ? `<li><em>${panelText.descriptionTermsEmpty}</em></li>`
                : CLEANPLAATS.settings.blacklistedDescriptionTerms.map(term => `
                    <li>
                        <span title="${escapeHtmlText(term)}">${escapeHtmlText(term)}</span>
                        <button class="cleanplaats-unblacklist-description-term-btn" data-term="${escapeHtmlText(term)}">${panelText.unhideButton}</button>
                    </li>
                `).join('')
        );
        setupDescriptionTermsModalButtons();
    }
    fitPanelModal(modal);
}

function setupTermsModalButtons() {
    document.querySelectorAll('.cleanplaats-unblacklist-term-btn').forEach(btn => {
        btn.onclick = () => {
            const term = btn.dataset.term;
            CLEANPLAATS.settings.blacklistedTerms = CLEANPLAATS.settings.blacklistedTerms.filter(t => t !== term);
            saveSettings().then(() => {
                updateTermsModal();
                unhideListingsByTerm(term);
                performCleanup();
                showUnblacklistTermToast(term);
            });
        };
    });
}

function setupDescriptionTermsModalButtons() {
    const panelText = getPanelLocaleText();
    document.querySelectorAll('.cleanplaats-unblacklist-description-term-btn').forEach(btn => {
        btn.onclick = () => {
            const term = btn.dataset.term;
            CLEANPLAATS.settings.blacklistedDescriptionTerms = CLEANPLAATS.settings.blacklistedDescriptionTerms.filter(t => t !== term);
            saveSettings().then(() => {
                updateTermsModal();
                unhideListingsByDescriptionTerm(term);
                performCleanup();
                showBubbleNotification(panelText.descriptionTermToastShown(term));
            });
        };
    });
}

function unhideListingsByDescriptionTerm(term) {
    getSearchResultCards().forEach(listing => {
        const description = getListingDescriptionText(listing);
        if (description.includes(term.toLowerCase())) {
            listing.removeAttribute('data-cleanplaats-hidden');
            listing.style.display = '';
        }
    });
}

function unhideListingsByTerm(term) {
    document.querySelectorAll('.hz-Link').forEach(link => {
        const title = getListingTitleText(link);
        if (title.includes(term.toLowerCase())) {
            const listingEl = link.closest(CLEANPLAATS_LISTING_SELECTOR) || link;
            listingEl.removeAttribute('data-cleanplaats-hidden');
            listingEl.style.display = '';
        }
    });
    document.querySelectorAll('.hz-Listing').forEach(listing => {
        const title = getListingTitleText(listing);
        if (title.includes(term.toLowerCase())) {
            listing.removeAttribute('data-cleanplaats-hidden');
            listing.style.display = '';
        }
    });
}

// What someone hides by hand folds away calmly, so they see which ad went and
// where the next one comes from. The cards are hidden at once for everything
// else that looks at them; only the drawing of it takes a moment, see
// .cleanplaats-leaving in content.css.
function foldAwayWhatHides(hide) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        hide();
        return;
    }

    const inView = [...document.querySelectorAll(CLEANPLAATS_LISTING_SELECTOR)]
        .filter(card => !card.hasAttribute('data-cleanplaats-hidden'))
        .map(card => ({ card, rect: card.getBoundingClientRect(), display: getComputedStyle(card).display }))
        .filter(({ rect }) => rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight);
    hide();

    // While someone looks at what is hidden it stays in view, with its label.
    inView.filter(({ card }) => card.isConnected && card.hasAttribute('data-cleanplaats-hidden') && !card.hasAttribute('data-cleanplaats-peek')).forEach(({ card, rect, display }) => {
        // hideElement() sets this with !important, which no class can undo.
        card.style.setProperty('display', 'none');
        card.style.setProperty('--cleanplaats-leaving-display', display);
        card.classList.add('cleanplaats-leaving');

        // Next to other cards, a lower one would only leave a gap: that one fades.
        const fillsRow = !inView.some(({ rect: other }) => other.top < rect.bottom && other.bottom > rect.top
            && (other.left >= rect.right || other.right <= rect.left));
        const from = { height: `${rect.height}px`, opacity: 1 };
        const gone = { height: 0, minHeight: 0, marginBlock: 0, paddingBlock: 0, borderBlockWidth: 0, opacity: 0 };
        const leaving = card.animate(fillsRow ? [from, gone] : { opacity: [1, 0] },
            { duration: fillsRow ? 300 : 200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
        leaving.onfinish = leaving.oncancel = () => {
            card.classList.remove('cleanplaats-leaving');
            card.style.removeProperty('--cleanplaats-leaving-display');
        };
    });
}

// sellerId is optional: the buttons on listings and on a detail page can supply
// one, the "add by name" input in the modal cannot.
function addSellerToBlacklist(sellerName, sellerId) {
    addSellersToBlacklist([{ id: sellerId || '', name: sellerName }]);
}

function addSellersToBlacklist(sellers) {
    const existingKeys = new Set(getBlacklistedSellerEntries().map(getBlacklistedSellerKey));

    const newEntries = sellers
        .map(normalizeBlacklistedSellerEntry)
        .filter(Boolean)
        .filter(entry => {
            const key = getBlacklistedSellerKey(entry);
            if (existingKeys.has(key)) return false;
            existingKeys.add(key);
            return true;
        });

    if (newEntries.length === 0) return;

    CLEANPLAATS.settings.blacklistedSellers.push(...newEntries);
    incrementActionCount(newEntries.length);
    saveSettings().then(() => {
        foldAwayWhatHides(() => {
            performCleanup();
            injectBlacklistButtons();
        });
        updateBlacklistModal();
        refreshDonationNudge();

        if (newEntries.length === 1) {
            const label = getBlacklistedSellerLabel(newEntries[0]);
            showBlacklistToast(label, () => {
                showUnblacklistToast(label);
                removeSellerFromBlacklist(getBlacklistedSellerKey(newEntries[0]));
            });
            return;
        }

        showBulkBlacklistToast(newEntries.length);
    });
}

function removeSellerFromBlacklist(entryKey) {
    const removed = getBlacklistedSellerEntries().find(entry => getBlacklistedSellerKey(entry) === entryKey);

    CLEANPLAATS.settings.blacklistedSellers = CLEANPLAATS.settings.blacklistedSellers
        .filter(entry => getBlacklistedSellerKey(entry) !== entryKey);

    saveSettings().then(() => {
        if (removed) {
            getSearchResultCards().forEach(listing => {
                const sellerName = getListingSellerName(listing);
                if (!sellerName) return;

                const matches = removed.id
                    ? getListingSellerId(listing) === removed.id
                    : sellerName === removed.name;

                if (matches) {
                    listing.removeAttribute('data-cleanplaats-hidden');
                    listing.style.display = '';
                }
            });
            showFeedCardsOfSeller(removed);
        }
        performCleanup();
        injectBlacklistButtons();
        updateBlacklistModal();
    });
}

function injectProductDetailBlacklistButton() {
    const panelText = getPanelLocaleText();
    const sellerRoot = document.querySelector(CLEANPLAATS_SELLER_INFO_SELECTOR);
    const sellerNameElement = sellerRoot?.querySelector(CLEANPLAATS_SELLER_INFO_NAME_SELECTOR);
    const existingRow = document.querySelector('.cleanplaats-detail-blacklist-row');

    if (!isProductDetailPage() || !sellerRoot || !sellerNameElement) {
        existingRow?.remove();
        return;
    }

    const sellerName = sellerNameElement.textContent?.trim();
    if (!sellerName) {
        existingRow?.remove();
        return;
    }

    const sellerId = getDetailPageSellerId();
    const isBlacklisted = isSellerBlacklisted(sellerId, sellerName);
    const detailRow = existingRow || document.createElement('div');
    detailRow.className = 'cleanplaats-detail-blacklist-row';

    const button = document.createElement('button');
    button.className = 'cleanplaats-blacklist-btn cleanplaats-detail-blacklist-btn';
    button.type = 'button';
    button.tabIndex = 0;
    button.textContent = isBlacklisted ? panelText.hiddenSellerButton : panelText.hideSellerButton;
    button.disabled = isBlacklisted;
    button.setAttribute('aria-disabled', isBlacklisted ? 'true' : 'false');

    if (!isBlacklisted) {
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            addSellerToBlacklist(sellerName, sellerId);
        });
    }

    detailRow.replaceChildren(button);

    const listingButton = createProductDetailListingButton(panelText);
    if (listingButton) detailRow.appendChild(listingButton);

    if (!existingRow) {
        sellerRoot.insertAdjacentElement('afterend', detailRow);
    }
}

// The advert's own id is in the URL, in the same form a search result card
// links to, so a block made here also hides the advert from search results.
function createProductDetailListingButton(panelText) {
    const listingId = getListingIdFromUrl(window.location.href);
    if (!listingId) return null;

    const isBlocked = (CLEANPLAATS.settings.blockedListings || []).some(b => b.id === listingId);

    const button = document.createElement('button');
    button.className = 'cleanplaats-blacklist-btn cleanplaats-detail-blacklist-btn';
    button.type = 'button';
    button.tabIndex = 0;
    button.textContent = isBlocked ? panelText.hiddenListingButton : panelText.hideListingButton;
    button.disabled = isBlocked;
    button.setAttribute('aria-disabled', isBlocked ? 'true' : 'false');

    if (!isBlocked) {
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            addListingToBlocklist(listingId, document.querySelector('h1')?.textContent?.trim());
        });
    }

    return button;
}

// Marktplaats renders desktop/tablet/mweb listing variants side by side and hides
// the inactive ones with CSS, so querySelector's first DOM match isn't necessarily
// the one currently on screen. Prefer a visible match, falling back to the first one.
function getVisibleMatch(listing, selector) {
    const matches = listing.querySelectorAll(selector);
    for (const el of matches) {
        if (el.offsetParent !== null) return el;
    }
    return matches[0] || null;
}

function getListingContentWrapper(listing) {
    const selectorsByPriority = [
        '.hz-Listing-listview-content--mweb',
        '.hz-Listing-listview-content--tablet',
        '.hz-Listing-listview-content--desktop',
        '.hz-Listing-listview-content-horizontal',
        '.hz-Listing-listview-content',
        '.hz-Listing-listview-content-new'
    ];
    for (const sel of selectorsByPriority) {
        const el = listing.querySelector(sel);
        if (el && el.offsetParent !== null) return el;
    }
    for (const sel of selectorsByPriority) {
        const el = listing.querySelector(sel);
        if (el) return el;
    }
    return null;
}

// Marktplaats ships one listview wrapper per breakpoint and switches between
// them with CSS alone, so no mutation tells us which one is live. Only the mweb
// wrapper stacks its children in a column; the tablet and horizontal ones are
// flex rows, and a seller row inserted as their first child turns into an extra
// column that shoves the image, title and price off the page. Ask the rendered
// layout instead of inferring it from the window width.
function listingLayoutStacksChildren(content) {
    if (!content) return false;
    const style = getComputedStyle(content);
    if (style.display !== 'flex' && style.display !== 'inline-flex') return true;
    return style.flexDirection.startsWith('column');
}

/**
 * Whose ad it is at the moment of the click. The site gives a card another ad
 * without making a new one, and until the next cleanup the button on it is still
 * the one of the ad before.
 */
function hideSellerOfCard(listing, nameElement, lastName, ask = false) {
    const id = getListingSellerId(listing);
    const name = (nameElement.isConnected && getOwnText(nameElement)) || getListingSellerName(listing) || lastName;
    if (ask && !confirm(getPanelLocaleText().blockSellerConfirm(name))) return;
    addSellerToBlacklist(name, id);
}

function injectBlacklistButtons() {
    if (!isPageHydrated()) return;

    const panelText = getPanelLocaleText();
    indexApiListingsFromNextData();
    // First look at every card, then change them. Asking what is visible after
    // each change makes the browser lay out the whole page again, a card at a
    // time: with 100 results that froze the page for seconds.
    const cards = [...document.querySelectorAll(CLEANPLAATS_SELLER_CARD_SELECTOR)].map(listing => {
        const carSellerElement = getVisibleMatch(listing, '.hz-Listing-sellerName, .hz-Listing-sellerName-new');
        const sellerNameEl = carSellerElement ? null : getVisibleMatch(listing, '.hz-Listing-seller-name, .hz-Listing-seller-name-new');
        const stackedContent = window.innerWidth < 700 ? getListingContentWrapper(listing) : null;
        return { listing, carSellerElement, sellerNameEl, stackedContent, stacks: listingLayoutStacksChildren(stackedContent) };
    });
    cards.forEach(({ listing, carSellerElement, sellerNameEl, stackedContent, stacks }) => {
        const oldBtn = listing.querySelector('.cleanplaats-blacklist-btn-row');
        const oldTopRight = listing.querySelector('.cleanplaats-seller-topright-mobile');
        const oldInlineBtn = listing.querySelector('.cleanplaats-inline-btn');

        let sellerName = listing.dataset.cleanplaatsSellerName || null;
        let sellerElement = null;
        let isCarAdvert = false;

        if (carSellerElement) {
            sellerName = getOwnText(carSellerElement);
            sellerElement = carSellerElement;
            isCarAdvert = true;
        } else if (sellerNameEl) {
            sellerName = getOwnText(sellerNameEl);
            const sellerLink = sellerNameEl.closest('a');
            sellerElement = sellerLink ? (sellerLink.parentElement || sellerLink) : sellerNameEl;
        }

        if (sellerName) {
            listing.dataset.cleanplaatsSellerName = sellerName;
        }

        if (!sellerName) return;

        const sellerId = getListingSellerId(listing);

        if (isSellerBlacklisted(sellerId, sellerName)) {
            hideElement(listing, 'seller');
            return;
        }

        if (stacks) {
            // By number too: another seller can have the same name.
            if (oldTopRight && oldTopRight.dataset.cleanplaatsSellerName === sellerName
                && oldTopRight.dataset.cleanplaatsSellerId === String(sellerId || '')) {
                return;
            }

            if (oldBtn) oldBtn.remove();
            if (oldInlineBtn) oldInlineBtn.remove();
            if (oldTopRight) oldTopRight.remove();

            const topRow = document.createElement('div');
            topRow.className = 'cleanplaats-seller-topright-mobile';
            topRow.dataset.cleanplaatsSellerName = sellerName;
            topRow.dataset.cleanplaatsSellerId = String(sellerId || '');
            topRow.innerHTML = DOMPurify.sanitize(`
                <span class="cleanplaats-seller-name-mobile">${sellerName}</span>
                <button class="cleanplaats-blacklist-btn-mobile" title="${panelText.hideSellerButtonAriaLabel}" aria-label="${panelText.hideSellerButtonAriaLabel}">
                  <svg xmlns="http://www.w3.org/2000/svg" height="18" width="18" viewBox="0 0 24 24" fill="none" stroke="#888" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.06 10.06 0 0 1 12 20C7 20 2.73 16.11 1 12c.74-1.61 1.81-3.09 3.06-4.31"/>
                    <path d="M22.54 12.88A10.06 10.06 0 0 0 12 4c-1.61 0-3.16.31-4.59.88"/>
                    <line x1="1" y1="1" x2="23" y2="23"/>
                    <circle cx="12" cy="12" r="3"/>
                  </svg>
                </button>
            `);
            if (stackedContent.firstChild) {
                stackedContent.insertBefore(topRow, stackedContent.firstChild);
            } else {
                stackedContent.appendChild(topRow);
            }
            topRow.querySelector('.cleanplaats-blacklist-btn-mobile').onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideSellerOfCard(listing, sellerNameEl || carSellerElement || topRow, sellerName, true);
            };
            return;
        }

        if (!sellerElement) return;

        if (oldBtn) oldBtn.remove();
        if (oldTopRight) oldTopRight.remove();
        if (oldInlineBtn) oldInlineBtn.remove();

        if (isCarAdvert) {
            carSellerElement.style.display = 'inline-flex';
            carSellerElement.style.alignItems = 'center';
            carSellerElement.style.gap = '8px';

            const btn = document.createElement('button');
            btn.className = 'cleanplaats-blacklist-btn cleanplaats-inline-btn';
            btn.textContent = panelText.hideSellerButton;
            btn.type = 'button';
            btn.tabIndex = 0;
            btn.style.marginLeft = '8px';

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideSellerOfCard(listing, sellerNameEl || carSellerElement, sellerName);
            });

            carSellerElement.appendChild(btn);
        } else {
            const btnRow = document.createElement('div');
            btnRow.className = 'cleanplaats-blacklist-btn-row';

            const btn = document.createElement('button');
            btn.className = 'cleanplaats-blacklist-btn';
            btn.textContent = panelText.hideSellerButton;
            btn.type = 'button';
            btn.tabIndex = 0;

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                hideSellerOfCard(listing, sellerNameEl || carSellerElement, sellerName);
            });

            btnRow.appendChild(btn);

            if (sellerElement.parentNode) {
                sellerElement.parentNode.insertBefore(btnRow, sellerElement.nextSibling);
            }
        }
    });

    injectListingBlockButtons();
    injectGalleryCardButtons();
    injectProductDetailBlacklistButton();
    injectFeedSellerButtons();
}

function showBlacklistModal(triggerButton) {
    const modal = document.getElementById('cleanplaats-blacklist-modal');
    if (!modal) return;
    const panelText = getPanelLocaleText();

    const termsModal = document.getElementById('cleanplaats-terms-modal');
    const descriptionTermsModal = document.getElementById('cleanplaats-description-terms-modal');
    const blockedListingsModal2 = document.getElementById('cleanplaats-blocked-listings-modal');
    if (termsModal) termsModal.style.display = 'none';
    if (descriptionTermsModal) descriptionTermsModal.style.display = 'none';
    if (blockedListingsModal2) blockedListingsModal2.style.display = 'none';
    const categoriesModalFromBlacklist = document.getElementById('cleanplaats-categories-modal');
    if (categoriesModalFromBlacklist) categoriesModalFromBlacklist.style.display = 'none';

    if (modal.style.display === 'block') {
        modal.style.display = 'none';
        return;
    }

    const sellers = getBlacklistedSellerEntries();

    modal.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-modal-content">
            <h4><span class="cleanplaats-modal-title-icon">${alertIcon('user', 18)}</span>${panelText.sellersModalTitle}</h4>
            <ul id="cleanplaats-blacklist-list">
                ${sellers.length === 0 ? `<li><em>${panelText.sellersEmpty}</em></li>` : sellers.map(seller => `
                    <li>
                        <span title="${escapeHtmlText(getBlacklistedSellerLabel(seller))}">${escapeHtmlText(getBlacklistedSellerLabel(seller))}</span>
                        <button class="cleanplaats-unblacklist-btn" data-seller-key="${escapeHtmlText(getBlacklistedSellerKey(seller))}">${panelText.unhideButton}</button>
                    </li>
                `).join('')}
            </ul>
            <div class="cleanplaats-terms-input-row">
                <input type="text" id="cleanplaats-seller-input" class="cleanplaats-term-input" placeholder="${panelText.sellerInputPlaceholder}">
                <button id="cleanplaats-add-seller" class="cleanplaats-add-term-btn">${panelText.addButton}</button>
            </div>
            <div class="cleanplaats-input-help">${panelText.sellerInputHelp}</div>
            <button id="cleanplaats-blacklist-close">${panelText.closeButton}</button>
        </div>
    `);
    placePanelModal(modal, triggerButton);

    document.getElementById('cleanplaats-blacklist-close').onclick = () => {
        modal.style.display = 'none';
    };

    const addSeller = () => {
        const input = document.getElementById('cleanplaats-seller-input');
        const sellerNames = input.value
            .split(/[;,]+/)
            .map(name => name.trim())
            .filter(Boolean);

        if (sellerNames.length === 0) return;

        // Typed by hand, so these stay name-based: the user has no way to know a
        // seller's id, and every seller carrying that name is what they mean.
        addSellersToBlacklist(sellerNames.map(name => ({ id: '', name })));
        input.value = '';
    };

    document.getElementById('cleanplaats-add-seller').onclick = addSeller;

    document.getElementById('cleanplaats-seller-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addSeller();
        }
    });

    setupBlacklistModalButtons();
}

function updateBlacklistModal() {
    const modal = document.getElementById('cleanplaats-blacklist-modal');
    if (!modal || modal.style.display === 'none') return;
    const panelText = getPanelLocaleText();

    const sellers = getBlacklistedSellerEntries();
    const list = document.getElementById('cleanplaats-blacklist-list');

    if (list) {
        list.innerHTML = DOMPurify.sanitize(
            sellers.length === 0
                ? `<li><em>${panelText.sellersEmpty}</em></li>`
                : sellers.map(seller => `
                    <li>
                        <span title="${escapeHtmlText(getBlacklistedSellerLabel(seller))}">${escapeHtmlText(getBlacklistedSellerLabel(seller))}</span>
                        <button class="cleanplaats-unblacklist-btn" data-seller-key="${escapeHtmlText(getBlacklistedSellerKey(seller))}">${panelText.unhideButton}</button>
                    </li>
                `).join('')
        );

        setupBlacklistModalButtons();
    }
    fitPanelModal(modal);
}

function setupBlacklistModalButtons() {
    document.querySelectorAll('.cleanplaats-unblacklist-btn').forEach(btn => {
        btn.onclick = () => {
            const entryKey = btn.dataset.sellerKey;
            const entry = getBlacklistedSellerEntries().find(e => getBlacklistedSellerKey(e) === entryKey);
            showUnblacklistToast(getBlacklistedSellerLabel(entry));
            removeSellerFromBlacklist(entryKey);
        };
    });
}

function addListingToBlocklist(listingId, title) {
    if (!listingId) return;
    const blockedListings = CLEANPLAATS.settings.blockedListings || [];
    if (blockedListings.some(b => b.id === listingId)) return;

    const displayTitle = (title || listingId).substring(0, 80);
    CLEANPLAATS.settings.blockedListings = [...blockedListings, { id: listingId, title: displayTitle }];
    incrementActionCount();
    saveSettings().then(() => {
        foldAwayWhatHides(performCleanup);
        injectProductDetailBlacklistButton();
        updateBlockedListingsModal();
        refreshDonationNudge();
        const panelText = getPanelLocaleText();
        showBubbleNotification(panelText.listingToastHidden(displayTitle), () => removeListingFromBlocklist(listingId));
    });
}

function removeListingFromBlocklist(listingId) {
    const entry = (CLEANPLAATS.settings.blockedListings || []).find(b => b.id === listingId);
    CLEANPLAATS.settings.blockedListings = (CLEANPLAATS.settings.blockedListings || []).filter(b => b.id !== listingId);
    saveSettings().then(() => {
        document.querySelectorAll(`[data-cleanplaats-listing-id="${CSS.escape(listingId)}"]`).forEach(listing => {
            listing.removeAttribute('data-cleanplaats-hidden');
            listing.style.display = '';
        });
        performCleanup();
        injectBlacklistButtons();
        updateBlockedListingsModal();
        const panelText = getPanelLocaleText();
        showBubbleNotification(panelText.listingToastShown(entry?.title || listingId));
    });
}

function injectListingBlockButtons() {
    const panelText = getPanelLocaleText();
    const blockedListings = CLEANPLAATS.settings.blockedListings || [];

    // Look first, then change, as in injectBlacklistButtons().
    [...document.querySelectorAll(CLEANPLAATS_SELLER_CARD_SELECTOR)].map(listing => ({
        listing,
        carSellerEl: getVisibleMatch(listing, '.hz-Listing-sellerName, .hz-Listing-sellerName-new'),
        sellerEl: getVisibleMatch(listing, '.hz-Listing-seller-name, .hz-Listing-seller-name-new, .hz-Listing-sellerName, .hz-Listing-sellerName-new')
    })).forEach(({ listing, carSellerEl, sellerEl }) => {
        if (listing.hasAttribute('data-cleanplaats-hidden')) return;

        const listingId = getListingCardId(listing);
        if (!listingId) return;

        listing.dataset.cleanplaatsListingId = listingId;

        if (blockedListings.some(b => b.id === listingId)) {
            hideElement(listing, 'listing');
            return;
        }

        if (listing.querySelector('.cleanplaats-listing-block-btn')) return;

        const btn = document.createElement('button');
        btn.className = 'cleanplaats-blacklist-btn cleanplaats-listing-block-btn';
        btn.textContent = panelText.hideListingButton;
        btn.type = 'button';
        btn.tabIndex = 0;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            // Read now: React can have put another ad in this card since.
            addListingToBlocklist(getListingCardId(listing), getListingDisplayTitle(listing));
        });

        const topRightMobile = listing.querySelector('.cleanplaats-seller-topright-mobile');
        if (topRightMobile) {
            topRightMobile.appendChild(btn);
            return;
        }

        if (carSellerEl && carSellerEl.querySelector('.cleanplaats-inline-btn')) {
            carSellerEl.appendChild(btn);
            return;
        }

        const sellerBtnRow = listing.querySelector('.cleanplaats-blacklist-btn-row');
        if (sellerBtnRow) {
            sellerBtnRow.appendChild(btn);
            return;
        }

        const row = document.createElement('div');
        row.className = 'cleanplaats-blacklist-btn-row';
        row.appendChild(btn);

        const injectionParent = sellerEl?.closest('a')?.parentElement || sellerEl?.parentElement;
        if (injectionParent) {
            injectionParent.insertBefore(row, sellerEl.nextSibling);
            return;
        }

        const content = getListingContentWrapper(listing);
        if (content) content.appendChild(row);
    });
}

// The photo grid ("Foto's") has no seller line to put the buttons under, so a
// card gets one icon on its photo, styled like the homepage feed's (see
// injectFeedSellerButtons()), and that opens a menu with the two ways to hide:
// the ad, or everything of its seller. Two icons on every photo were clutter,
// and the same eye twice could only be told apart by hovering, which a touch
// screen cannot. The menu says it in words, and names the seller, which the
// card itself does not: the name comes from the search payload.
function injectGalleryCardButtons() {
    const panelText = getPanelLocaleText();
    const blockedListings = CLEANPLAATS.settings.blockedListings || [];

    getGalleryCards().forEach(card => {
        if (card.hasAttribute('data-cleanplaats-hidden')) return;
        // Still a placeholder.
        if (!card.querySelector('img')) return;

        const listingId = getListingCardId(card);
        if (!listingId) return;

        card.dataset.cleanplaatsListingId = listingId;

        if (blockedListings.some(b => b.id === listingId)) {
            hideElement(card, 'listing');
            return;
        }

        if (card.querySelector('.cleanplaats-gallery-btn-row')) return;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cleanplaats-blacklist-btn cleanplaats-feed-seller-btn cleanplaats-gallery-menu-btn';
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-label', panelText.galleryMenuButton);

        const label = document.createElement('span');
        label.className = 'cleanplaats-feed-seller-label';
        label.textContent = panelText.galleryMenuButton;
        button.appendChild(label);

        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            toggleGalleryCardMenu(card, button);
        });

        // On the photo, next to the card's link rather than inside it, so a
        // click cannot open the ad.
        const row = document.createElement('div');
        row.className = 'cleanplaats-blacklist-btn-row cleanplaats-gallery-btn-row';
        row.appendChild(button);
        card.appendChild(row);
    });

    // React reuses a card for another ad when the results change in place, and
    // a menu left open would then offer to hide what is no longer there.
    const open = CLEANPLAATS.runtime.galleryCardMenu;
    if (open && (!open.button.isConnected || open.card.hasAttribute('data-cleanplaats-hidden')
        || getListingCardId(open.card) !== open.listingId)) {
        closeGalleryCardMenu();
    }
}

// The menu lives in the body, outside the card and the link it is wrapped in.
// What it offers is read off the card when it opens, and that is what a choice
// in it acts on: the seller it names is the seller who goes.
function toggleGalleryCardMenu(card, button) {
    const wasOpen = CLEANPLAATS.runtime.galleryCardMenu?.button === button;
    closeGalleryCardMenu();
    if (wasOpen) return;

    const panelText = getPanelLocaleText();
    const listingId = getListingCardId(card);
    if (!listingId) return;
    const title = getListingDisplayTitle(card);
    const sellerName = getListingSellerName(card);
    const sellerId = getListingSellerId(card);

    const menu = document.createElement('div');
    menu.className = 'cleanplaats-card-menu';
    menu.id = 'cleanplaats-card-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', panelText.galleryMenuButton);

    const addItem = (text, detail, onChoose) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'cleanplaats-card-menu-item';
        item.setAttribute('role', 'menuitem');

        const textEl = document.createElement('span');
        textEl.className = 'cleanplaats-card-menu-text';
        textEl.textContent = text;
        item.appendChild(textEl);

        if (detail) {
            const detailEl = document.createElement('span');
            detailEl.className = 'cleanplaats-card-menu-detail';
            detailEl.textContent = detail;
            item.appendChild(detailEl);
        }

        if (onChoose) {
            item.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                closeGalleryCardMenu();
                onChoose();
            });
        } else {
            item.disabled = true;
            item.setAttribute('aria-disabled', 'true');
        }

        menu.appendChild(item);
    };

    addItem(panelText.galleryMenuHideListing, '', () => addListingToBlocklist(listingId, title));
    // The seller is only known once the search response for this card is in.
    if (sellerName) {
        addItem(panelText.hideSellerButton, panelText.galleryMenuSellerDetail(sellerName), () => addSellerToBlacklist(sellerName, sellerId));
    } else {
        addItem(panelText.hideSellerButton, panelText.galleryMenuSellerLoading, null);
    }

    document.body.appendChild(menu);
    placeGalleryCardMenu(menu, button);
    button.setAttribute('aria-expanded', 'true');
    card.classList.add('cleanplaats-card-menu-open');

    const items = () => [...menu.querySelectorAll('.cleanplaats-card-menu-item:not(:disabled)')];

    const onPointerDown = event => {
        if (menu.contains(event.target) || button.contains(event.target)) return;
        closeGalleryCardMenu();
    };

    const onKeydown = event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeGalleryCardMenu();
            button.focus();
            return;
        }
        if (!menu.contains(document.activeElement)) return;

        const list = items();
        const index = list.indexOf(document.activeElement);
        let next = -1;
        if (event.key === 'ArrowDown') next = (index + 1) % list.length;
        else if (event.key === 'ArrowUp') next = (index - 1 + list.length) % list.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = list.length - 1;
        else if (event.key === 'Tab') {
            // Back on the icon, so the Tab carries on from the card it came from.
            closeGalleryCardMenu();
            button.focus();
            return;
        }
        if (next < 0) return;
        event.preventDefault();
        list[next].focus();
    };

    // Fixed in place, so it would float away from its card on a scroll. The
    // icon having moved is what counts, not the event as such: the last scroll
    // event of a fling can come in after the tap that opened the menu.
    const openedAt = button.getBoundingClientRect();
    const onScroll = () => {
        const rect = button.getBoundingClientRect();
        if (Math.abs(rect.top - openedAt.top) < 4 && Math.abs(rect.left - openedAt.left) < 4) return;
        closeGalleryCardMenu();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeydown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', closeGalleryCardMenu);

    CLEANPLAATS.runtime.galleryCardMenu = {
        menu, button, card, listingId,
        cleanup: () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeydown, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', closeGalleryCardMenu);
        }
    };

    items()[0]?.focus({ preventScroll: true });
}

function closeGalleryCardMenu() {
    const open = CLEANPLAATS.runtime.galleryCardMenu;
    if (!open) return;
    CLEANPLAATS.runtime.galleryCardMenu = null;
    open.cleanup();
    open.menu.remove();
    open.button.setAttribute('aria-expanded', 'false');
    open.card.classList.remove('cleanplaats-card-menu-open');
}

// Under the icon, or above it when the card is near the bottom of the screen,
// and never past the side of a narrow one.
function placeGalleryCardMenu(menu, button) {
    const rect = button.getBoundingClientRect();
    const gap = 6;
    const margin = 8;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;

    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    const below = rect.bottom + gap;
    const top = below + height <= window.innerHeight - margin || rect.top - gap - height < margin
        ? below
        : rect.top - gap - height;

    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
}

function showBlockedListingsModal(triggerButton) {
    const modal = document.getElementById('cleanplaats-blocked-listings-modal');
    if (!modal) return;
    const panelText = getPanelLocaleText();

    const blacklistModal = document.getElementById('cleanplaats-blacklist-modal');
    const termsModal = document.getElementById('cleanplaats-terms-modal');
    if (blacklistModal) blacklistModal.style.display = 'none';
    if (termsModal) termsModal.style.display = 'none';
    const categoriesModalFromBlocked = document.getElementById('cleanplaats-categories-modal');
    if (categoriesModalFromBlocked) categoriesModalFromBlocked.style.display = 'none';

    if (modal.style.display === 'block') {
        modal.style.display = 'none';
        return;
    }

    const listings = CLEANPLAATS.settings.blockedListings || [];

    modal.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-blacklist-modal-content">
            <h4><span class="cleanplaats-modal-title-icon">${alertIcon('tag', 18)}</span>${panelText.blockedListingsModalTitle}</h4>
            <ul id="cleanplaats-blocked-listings-list">
                ${listings.length === 0 ? `<li><em>${panelText.blockedListingsEmpty}</em></li>` : listings.map(item => `
                    <li>
                        <span title="${escapeHtmlText(item.title || item.id)}">${escapeHtmlText(item.title || item.id)}</span>
                        <button class="cleanplaats-unblock-listing-btn" data-listing-id="${escapeHtmlText(item.id)}">${panelText.unhideButton}</button>
                    </li>
                `).join('')}
            </ul>
            <button id="cleanplaats-blocked-listings-close">${panelText.closeButton}</button>
        </div>
    `);

    placePanelModal(modal, triggerButton);

    document.getElementById('cleanplaats-blocked-listings-close').onclick = () => {
        modal.style.display = 'none';
    };

    setupBlockedListingsModalButtons();
}

function updateBlockedListingsModal() {
    const modal = document.getElementById('cleanplaats-blocked-listings-modal');
    if (!modal || modal.style.display === 'none') return;
    const panelText = getPanelLocaleText();

    const listings = CLEANPLAATS.settings.blockedListings || [];
    const list = document.getElementById('cleanplaats-blocked-listings-list');

    if (list) {
        list.innerHTML = DOMPurify.sanitize(
            listings.length === 0
                ? `<li><em>${panelText.blockedListingsEmpty}</em></li>`
                : listings.map(item => `
                    <li>
                        <span title="${escapeHtmlText(item.title || item.id)}">${escapeHtmlText(item.title || item.id)}</span>
                        <button class="cleanplaats-unblock-listing-btn" data-listing-id="${escapeHtmlText(item.id)}">${panelText.unhideButton}</button>
                    </li>
                `).join('')
        );
        setupBlockedListingsModalButtons();
    }
    fitPanelModal(modal);
}

function setupBlockedListingsModalButtons() {
    document.querySelectorAll('.cleanplaats-unblock-listing-btn').forEach(btn => {
        btn.onclick = () => {
            const listingId = btn.dataset.listingId;
            removeListingFromBlocklist(listingId);
        };
    });
}
