/**
 * Cleanplaats zoekopdrachten (search alerts), as far as the extension goes.
 *
 * Everything about them is on cleanplaats.com: starting one, changing it, what
 * was found, the plan. What is here is the way there. The card in the panel
 * hands over the search on screen, a second one opens your searches and says
 * how many finds are new. Logging in is only for that number, and so that what
 * is hidden here stays out of the messages too.
 *
 * The server behind both (api.cleanplaats.com) looks at the site around the
 * clock. An account works with a code by e-mail; this device keeps the token.
 */

// Our own zone, not the workers.dev host: only a zone we own can carry WAF and
// rate limiting rules, and those are what keep the API from being a bill.
var CLEANPLAATS_ALERTS_API_BASE = 'https://api.cleanplaats.com';
var CLEANPLAATS_ALERTS_TOKEN_KEY = 'cleanplaatsAlertsToken';
var CLEANPLAATS_ALERTS_API_BASE_KEY = 'cleanplaatsAlertsApiBase';

var CLEANPLAATS_ALERTS_SYNCED_KEY = 'cleanplaatsAlertsSynced';
var CLEANPLAATS_ALERTS_WEBSITE = 'https://www.cleanplaats.com';

// How long the number of new finds may be old before it is asked for again. The
// server looks every five minutes at most.
var CLEANPLAATS_ALERTS_SUMMARY_MS = 5 * 60 * 1000;
var CLEANPLAATS_ALERTS_SYNC_DELAY_MS = 2000;

/**
 * The sites the server can look at. `comingSoon` keeps one out of the panel
 * while the rest of it already works.
 */
var CLEANPLAATS_ALERT_SITES = {
    marktplaats: { origin: 'https://www.marktplaats.nl', name: 'Marktplaats' },
    '2dehands': { origin: 'https://www.2dehands.be', name: '2dehands' },
    '2ememain': { origin: 'https://www.2ememain.be', name: '2ememain' }
};

function isAlertsSiteSupported() {
    const site = CLEANPLAATS_ALERT_SITES[getCleanplaatsSiteKey()];
    return Boolean(site) && !site.comingSoon;
}

// The site this page is on, falling back to Marktplaats so the copy still reads
// as a sentence if this ever runs somewhere unexpected.
function getAlertsSiteName(siteKey) {
    const site = CLEANPLAATS_ALERT_SITES[siteKey || getCleanplaatsSiteKey()];
    return site ? site.name : CLEANPLAATS_ALERT_SITES.marktplaats.name;
}

// The language the panel is written in, which the server is told on every call
// so its answers come back in the same one.
var CLEANPLAATS_ALERTS_LANG = is2ememainLocale() ? 'fr' : 'nl';

var cleanplaatsAlertsRuntime = {
    token: '',
    // Firefox without permission to send anything.
    consentMissing: false,
    apiBase: '',
    pendingEmail: '',
    // Remembers whether the control panel was expanded when the window opened:
    // it folds away meanwhile and comes back on close.
    panelWasExpanded: false,
    // Whatever had focus when the window opened, so closing it puts focus back.
    returnFocusTo: null,
    // The focus listener that waits for the Firefox data consent, while the
    // consent view is on screen.
    consentWatcher: null,
    summaryLoading: false,
    syncTimer: null,
    syncing: null,
    // The address the watch card was last drawn for.
    watchedHref: ''
};

/**
 * One word per thing, here and on the website:
 *   zoekopdracht - the saved search we watch (never "alert")
 *   melding      - the message it sends, never the search itself
 */
var ALERTS_TEXT_NL = {
    watch: 'Houd in de gaten',
    watchHow: 'Komt er een nieuwe bij, dan krijg je een bericht. Aanzetten doe je op cleanplaats.com.',
    watchLabel: name => `Houd ${name} in de gaten, opent cleanplaats.com`,
    allPrices: 'Alle prijzen',
    priceTo: amount => `Tot ${amount}`,
    priceFrom: amount => `Vanaf ${amount}`,
    priceBetween: (from, to) => `${from} tot ${to}`,
    within: (km, postcode) => `binnen ${km} km van ${postcode}`,
    inCategory: name => `in ${name}`,
    extraFilters: count => `met ${count} extra ${count === 1 ? 'filter' : 'filters'}`,
    loginLine: ['Log in', ', dan komt wat je hier verbergt ook niet in je meldingen.'],
    loggedIn: 'Je bent ingelogd. Termen, verkopers en advertenties die je verbergt, komen ook niet in je meldingen.',
    consentLine: ['Geef Firefox toestemming', ', dan komt wat je hier verbergt ook niet in je meldingen.'],
    logout: 'Uitloggen',
    logoutToast: 'Je bent uitgelogd.',
    loginToast: 'Je bent ingelogd.',
    loginTitle: 'Inloggen',
    loginIntro: 'Wat je hier verbergt, komt dan ook niet in je meldingen. Wat je al op een ander apparaat verbergt, wordt hier ook verborgen. En je ziet in het paneel hoeveel er nieuw is.',
    loginEmail: 'Je e-mailadres',
    loginHint: 'We mailen je een code. Een wachtwoord heb je niet nodig.',
    closeButton: 'Sluiten',
    errorToast: 'Er ging iets mis bij het verbinden met de meldingenserver.',
    consentTitle: 'Eerst even toestemming',
    consentBody: 'Met een account stuurt Cleanplaats je e-mailadres en wat je verbergt naar onze server, zodat het niet in je meldingen komt. ' +
        'Firefox vraagt je daar apart toestemming voor. Zonder account stuurt Cleanplaats niets naar ons.',
    consentButton: 'Toestemming geven',
    consentHint: 'Er opent een klein venster. Intrekken kan later in Firefox, via Add-ons en thema’s.',
    emailPlaceholder: 'jouw@email.nl',
    emailButton: 'Stuur inlogcode',
    emailSending: 'Versturen…',
    emailInvalid: 'Vul een geldig e-mailadres in.',
    loginPrivacyLink: 'Privacybeleid',
    loginTermsLink: 'Voorwaarden',
    codeSentTo: email => `We hebben een 6-cijferige code gestuurd naar ${email}.`,
    codePlaceholder: '000000',
    codeButton: 'Inloggen',
    codeSixDigits: 'Vul de 6-cijferige code in.',
    codeChecking: 'Controleren…',
    codeResend: 'Stuur nieuwe code',
    codeOtherEmail: 'Ander e-mailadres',
    codeResending: 'Versturen…',
    codeResent: 'Nieuwe code verstuurd.',
    filtersTrimmedToast: count => `Je blokkeerlijsten zijn erg lang. Je zoekopdrachten gebruiken de eerste ${count} per lijst.`,
    filtersTooLargeToast: 'Je blokkeerlijsten zijn te groot om mee te sturen. Je zoekopdrachten gebruiken nu een oudere versie.',
};

var ALERTS_TEXT_FR = {
    watch: 'Surveiller',
    watchHow: 'Dès qu’une nouvelle annonce arrive, vous recevez un message. L’activation se fait sur cleanplaats.com.',
    watchLabel: name => `Surveiller ${name}, ouvre cleanplaats.com`,
    allPrices: 'Tous les prix',
    priceTo: amount => `Jusqu’à ${amount}`,
    priceFrom: amount => `À partir de ${amount}`,
    priceBetween: (from, to) => `De ${from} à ${to}`,
    within: (km, postcode) => `à moins de ${km} km de ${postcode}`,
    inCategory: name => `dans ${name}`,
    extraFilters: count => `avec ${count} ${count === 1 ? 'filtre' : 'filtres'} en plus`,
    loginLine: ['Connectez-vous', ' : ce que vous masquez ici n’arrivera pas non plus dans vos notifications.'],
    loggedIn: 'Vous êtes connecté. Les termes, vendeurs et annonces que vous masquez n’arrivent pas non plus dans vos notifications.',
    consentLine: ['Donnez votre accord à Firefox', ' : ce que vous masquez ici n’arrivera pas non plus dans vos notifications.'],
    logout: 'Se déconnecter',
    logoutToast: 'Vous êtes déconnecté.',
    loginToast: 'Vous êtes connecté.',
    loginTitle: 'Se connecter',
    loginIntro: 'Ce que vous masquez ici n’arrivera alors pas non plus dans vos notifications. Ce que vous masquez déjà sur un autre appareil sera aussi masqué ici. Et le panneau vous dit combien il y a de nouvelles annonces.',
    loginEmail: 'Votre adresse e-mail',
    loginHint: 'Nous vous envoyons un code par e-mail. Pas besoin de mot de passe.',
    closeButton: 'Fermer',
    errorToast: 'Un problème est survenu lors de la connexion au serveur de notifications.',
    consentTitle: 'D’abord, votre accord',
    consentBody: 'Avec un compte, Cleanplaats envoie votre adresse e-mail et ce que vous masquez à notre serveur, pour que cela n’arrive pas dans vos notifications. ' +
        'Firefox vous demande votre accord séparément. Sans compte, Cleanplaats ne nous envoie rien.',
    consentButton: 'Donner mon accord',
    consentHint: 'Une petite fenêtre va s’ouvrir. Vous pourrez retirer votre accord plus tard dans Firefox, via Modules complémentaires et thèmes.',
    emailPlaceholder: 'votre@email.be',
    emailButton: 'Envoyer le code',
    emailSending: 'Envoi…',
    emailInvalid: 'Saisissez une adresse e-mail valide.',
    loginPrivacyLink: 'Politique de confidentialité',
    loginTermsLink: 'Conditions',
    codeSentTo: email => `Nous avons envoyé un code à 6 chiffres à ${email}.`,
    codePlaceholder: '000000',
    codeButton: 'Se connecter',
    codeSixDigits: 'Saisissez le code à 6 chiffres.',
    codeChecking: 'Vérification…',
    codeResend: 'Envoyer un nouveau code',
    codeOtherEmail: 'Autre adresse e-mail',
    codeResending: 'Envoi…',
    codeResent: 'Nouveau code envoyé.',
    filtersTrimmedToast: count => `Vos listes de blocage sont très longues. Vos recherches utilisent les ${count} premiers éléments de chaque liste.`,
    filtersTooLargeToast: 'Vos listes de blocage sont trop volumineuses pour être envoyées. Vos recherches utilisent pour l’instant une version plus ancienne.',
};

var ALERTS_TEXT = is2ememainLocale() ? ALERTS_TEXT_FR : ALERTS_TEXT_NL;

/* ===== The search on screen ===== */

/**
 * Extracts the current search as server-ready /lrp/api/search params.
 * Mirrors buildSearchApiUrl() in cleanup.js — it leans on the same two readers,
 * so the panel and the page filter can never disagree about what is on screen —
 * but returns the params instead of a URL, so the server can re-run the search
 * on its own schedule.
 */
function getAlertSearchContext() {
    if (!isAlertsSiteSupported()) return null;

    const href = window.location.href;
    if (!href.includes('/q/') && !href.includes('/l/')) return null;

    // The term is not always where you would expect it: /q/<term>/ pages carry
    // it in the path, category pages in the hash (/l/<cat>/#q:<term>), and a
    // hash never reaches the server, so __NEXT_DATA__ reports an empty
    // searchQuery there. getSearchQueryFromUrl() knows both spots;
    // getNextDataQuery() pairs the term with the filters of the search on
    // screen, and returns null when __NEXT_DATA__ still describes an older one.
    // keepPlus: the term as typed, so "VU+" stays "VU+" here even though the
    // page itself searched for "vu".
    const urlQuery = getSearchQueryFromUrl({ keepPlus: true });
    const pageQuery = getNextDataQuery();

    let searchParams = {};

    if (pageQuery) {
        if (pageQuery.searchQuery) searchParams.query = urlQuery || String(pageQuery.searchQuery);
        // Only the names /lrp/api/search answers to. The path-shaped ones the
        // page also carries (attributesValuesIds and friends) are accepted by
        // the endpoint and then ignored — sending them would look like a filter
        // and behave like none. readSearchFilters() in cleanup.js has already
        // put the facets under these keys, fragment included.
        ['l1CategoryId', 'postcode', 'distanceMeters',
            'attributesById', 'attributesByKey', 'attributeRanges'].forEach(key => {
            const value = pageQuery[key];
            if (value !== undefined && value !== null && value !== ''
                && !(Array.isArray(value) && value.length === 0)) {
                searchParams[key] = value;
            }
        });

        // The subcategory is a list on the page and a single value on an alert,
        // so only one of them transfers. Two is not a choice to make on the
        // user's behalf: the alert keeps the main category then, broader than
        // the page but never a different search than the one on screen.
        const l2Ids = pageQuery.l2CategoryIds || [];
        if (l2Ids.length === 1) searchParams.l2CategoryId = String(l2Ids[0]);
    } else if (urlQuery) {
        // No filters we can still trust: the term on its own makes a correct
        // alert, just a broader one than the page the user is looking at. What
        // stands behind the # does belong to this search, like its price.
        searchParams = { query: urlQuery, ...readSearchFilters(null) };
    }

    // Hash params override (same precedence as buildSearchApiUrl).
    const hashParams = parseLocationHashParams();
    if (hashParams.postcode) searchParams.postcode = hashParams.postcode;
    if (hashParams.distanceMeters) searchParams.distanceMeters = hashParams.distanceMeters;

    if (Object.keys(searchParams).length === 0) return null;

    // No searchInTitleAndDescription here on purpose. Marktplaats searches
    // descriptions by default and ignores the parameter entirely (checked
    // against /lrp/api/search: absent, 'true' and 'false' return identical
    // totals, and results include ads with the term only in the description).
    // Sending nothing means an alert keeps matching whatever the search page
    // itself matches, even if that default ever changes.

    return {
        searchParams,
        searchUrl: href.slice(0, 500)
    };
}

/** Its categories by name, for the ones the page itself names. */
function getAlertCategoryNames(searchParams) {
    try {
        const { searchRequestAndResponse } = JSON.parse(document.getElementById('__NEXT_DATA__').textContent).props.pageProps;
        const categories = searchRequestAndResponse.searchRequest?.categories || {};
        const known = [categories.l1Category, ...(categories.l2Categories || []), ...(searchRequestAndResponse.searchCategoryOptions || [])];
        return [searchParams.l1CategoryId, searchParams.l2CategoryId].map(id => {
            const category = id && known.find(item => item && String(item.id) === String(id) && (item.fullName || item.name));
            // The site writes "Fietsen | Racefietsen".
            return category ? (category.fullName || category.name).replace(' | ', ', ') : '';
        });
    } catch (error) {
        return ['', ''];
    }
}

/** "Tot € 400, binnen 25 km van 3511AB, in Racefietsen", in the words the website uses. */
function describeAlertSearch(searchParams, categoryName) {
    const ranges = searchParams.attributeRanges || [];
    const [, from, to] = (ranges.find(range => range.startsWith('PriceCents:')) || '').split(':');
    // Both sites write "€ 1.850", the French one included.
    const euro = cents => (/^\d+$/.test(cents || '') ? `€\u00a0${Math.round(cents / 100).toLocaleString('nl-NL')}` : '');
    const [low, high] = [euro(from), euro(to)];
    const extra = ranges.filter(range => !range.startsWith('PriceCents:')).length
        + (searchParams.attributesById || []).length + (searchParams.attributesByKey || []).length;
    return [
        low && high ? ALERTS_TEXT.priceBetween(low, high)
            : high ? ALERTS_TEXT.priceTo(high)
                : low ? ALERTS_TEXT.priceFrom(low) : ALERTS_TEXT.allPrices,
        searchParams.postcode && searchParams.distanceMeters
            && ALERTS_TEXT.within(searchParams.distanceMeters / 1000, searchParams.postcode),
        categoryName && ALERTS_TEXT.inCategory(categoryName),
        extra > 0 && ALERTS_TEXT.extraFilters(extra)
    ].filter(Boolean).join(', ');
}

/** What there is to watch on this page: a name, what it is about and its search. Null when that is nothing. */
function getAlertWatch() {
    // The server cannot search inside one shop, and without it this is another search.
    if (SEARCH_SELLER_PREFIX.test(window.location.pathname)) return null;
    const searchParams = getAlertSearchContext()?.searchParams;
    if (!searchParams) return null;
    const [main, sub] = getAlertCategoryNames(searchParams);
    const name = searchParams.query || sub || main;
    // A whole main category is thousands of ads a day, and the website refuses it.
    const narrowed = searchParams.query || searchParams.l2CategoryId || (searchParams.postcode && searchParams.distanceMeters)
        || ['attributeRanges', 'attributesById', 'attributesByKey'].some(key => searchParams[key]?.length);
    if (!name || !narrowed) return null;
    return { name, about: describeAlertSearch(searchParams, searchParams.query ? sub || main : ''), searchParams };
}

/**
 * The website with a search filled in. It goes behind the #, which a browser
 * never sends along, so the search and the postcode end up in no log. Nothing
 * runs until its owner says so there.
 */
function getAlertWebsiteLink(searchParams) {
    const settings = CLEANPLAATS.settings;
    return `${CLEANPLAATS_ALERTS_WEBSITE}/volgen#${encodeURIComponent(JSON.stringify({
        v: 1,
        site: getCleanplaatsSiteKey(),
        searchParams,
        filters: {
            removeDagtoppers: Boolean(settings.removeDagtoppers),
            removeReservedListings: Boolean(settings.removeReservedListings),
            removeOpvalStickers: Boolean(settings.removeOpvalStickers)
        }
    }))}`;
}

function openAlertsWebsite(searchParams) {
    window.open(getAlertWebsiteLink(searchParams), '_blank', 'noopener');
}

/* ===== The account ===== */

function initAlertsRuntime() {
    return new Promise(resolve => {
        const keys = [CLEANPLAATS_ALERTS_TOKEN_KEY, CLEANPLAATS_ALERTS_API_BASE_KEY];
        browserAPI.storage.local.get(keys, items => {
            cleanplaatsAlertsRuntime.apiBase = items[CLEANPLAATS_ALERTS_API_BASE_KEY] || CLEANPLAATS_ALERTS_API_BASE;
            cleanplaatsAlertsRuntime.token = items[CLEANPLAATS_ALERTS_TOKEN_KEY] || '';
            resolve();
        });
    });
}

/** Keeps the login, or lets go of it and of everything that came with it. */
function storeAlertsToken(token) {
    cleanplaatsAlertsRuntime.token = token || '';
    clearTimeout(cleanplaatsAlertsRuntime.syncTimer);
    return new Promise(resolve => {
        // Another account has not had these filters yet, see sendAlertFilters().
        if (token) {
            browserAPI.storage.local.set({
                [CLEANPLAATS_ALERTS_TOKEN_KEY]: token,
                [CLEANPLAATS_ALERTS_SYNCED_KEY]: { joining: true }
            }, resolve);
            return;
        }
        runAddOns('account', null);
        browserAPI.storage.local.remove([CLEANPLAATS_ALERTS_TOKEN_KEY, CLEANPLAATS_ALERTS_SYNCED_KEY], resolve);
    }).then(() => (token ? undefined : storeAlertsSummary(null)));
}

function storeAlertsSummary(summary) {
    CLEANPLAATS.settings.alertsSummary = summary;
    return saveSettings().catch(error => {
        console.error('Cleanplaats: Failed to store alerts summary', error);
    });
}

function logOutOfAlerts() {
    // Gone here either way; the server forgets a session it never hears from.
    const headers = { Authorization: `Bearer ${cleanplaatsAlertsRuntime.token}` };
    alertsApiFetch('/api/auth/logout', { method: 'POST', headers }).catch(() => {});
    storeAlertsToken('').then(() => {
        refreshAlertsPanel();
        showBubbleNotification(ALERTS_TEXT.logoutToast);
    });
}

/**
 * How many searches run and how many finds are new, once in a while. Asking
 * marks nothing as seen: that only happens on the website.
 */
function loadAlertsSummary() {
    const age = Date.now() - (CLEANPLAATS.settings.alertsSummary?.updatedAt || 0);
    if (!cleanplaatsAlertsRuntime.token || cleanplaatsAlertsRuntime.summaryLoading || document.hidden
        || age < CLEANPLAATS_ALERTS_SUMMARY_MS) return Promise.resolve();
    cleanplaatsAlertsRuntime.summaryLoading = true;
    const { token } = cleanplaatsAlertsRuntime;

    return Promise.all([alertsApiFetch('/api/me'), alertsApiFetch('/api/summary')]).then(([me, summary]) => {
        // Of someone who has logged out by now.
        if (cleanplaatsAlertsRuntime.token !== token) return;
        runAddOns('account', me);
        return storeAlertsSummary({
            totalCount: summary.searches,
            activeCount: summary.running,
            newMatchCount: summary.newFinds,
            updatedAt: Date.now()
        });
    }).then(refreshAlertsPanel).catch(error => {
        // The card says what it said before, or nothing about it.
        if (!isAnsweredAlertsError(error)) console.error('Cleanplaats: Failed to load alerts summary', error);
    }).finally(() => {
        cleanplaatsAlertsRuntime.summaryLoading = false;
    });
}

/**
 * Someone goes to look at the finds. Whether they get to see them is up to the
 * website, where they may still have to log in, so the number stays until the
 * server says otherwise: asked as soon as they are back here.
 */
function askAlertsSummaryAgain() {
    const summary = CLEANPLAATS.settings.alertsSummary;
    if (summary) storeAlertsSummary({ ...summary, updatedAt: 0 });
}

/** Logging in or out in one tab counts for all of them. */
function followAlertsLogin() {
    browserAPI.storage.onChanged?.addListener((changes, areaName) => {
        const change = areaName === 'local' && changes[CLEANPLAATS_ALERTS_TOKEN_KEY];
        const token = change ? change.newValue || '' : cleanplaatsAlertsRuntime.token;
        if (token === cleanplaatsAlertsRuntime.token) return;
        cleanplaatsAlertsRuntime.token = token;
        clearTimeout(cleanplaatsAlertsRuntime.syncTimer);
        if (!token) runAddOns('account', null);
        refreshAlertsPanel();
    });
}

function startAlerts() {
    if (!isAlertsSiteSupported()) return Promise.resolve();
    return initAlertsRuntime().then(() => {
        followAlertsLogin();
        refreshAlertsAccountLine();
        // Taken back in Firefox since the login, or never given to this version.
        if (cleanplaatsAlertsRuntime.token) checkAlertsDataConsent();
        document.addEventListener('visibilitychange', loadAlertsSummary);
        scheduleAlertFiltersSync();
        return loadAlertsSummary();
    });
}

/* ===== The server ===== */

/**
 * Every call to the server goes through here, so this is where the data
 * consent is enforced: without it nothing leaves the browser, whichever button
 * asked. Asked again on every call rather than cached, because the user can
 * take it back in about:addons while the panel is open.
 */
function alertsApiFetch(path, options = {}) {
    const { token } = cleanplaatsAlertsRuntime;
    return checkAlertsDataConsent().then(granted => {
        // Logged out, or in as someone else, since this was asked for.
        if (token && token !== cleanplaatsAlertsRuntime.token && !options.headers?.Authorization) {
            throw Object.assign(new Error('Alerts API blocked: another login'), { loginChanged: true });
        }
        if (!granted) {
            const error = new Error('Alerts API blocked: no data consent');
            error.consentMissing = true;
            if (document.getElementById('cleanplaats-alerts-body')) renderAlertsConsentView();
            throw error;
        }
        return sendAlertsApiRequest(path, options);
    });
}

function sendAlertsApiRequest(path, options) {
    const token = cleanplaatsAlertsRuntime.token;
    const headers = {
        'Content-Type': 'application/json',
        // The server answers in the language the panel is drawn in. The account
        // cannot say which that is: the same user can hold a Dutch and a French
        // zoekopdracht at once, so it travels with the request.
        'X-Cleanplaats-Lang': CLEANPLAATS_ALERTS_LANG,
        ...(options.headers || {})
    };
    if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;

    return fetch(`${cleanplaatsAlertsRuntime.apiBase}${path}`, { ...options, headers })
        .then(response => response.json().catch(() => ({})).then(data => {
            if (!response.ok) {
                const error = new Error(data.error || `Alerts API error ${response.status}`);
                // Kept apart from .message, which also holds the technical text
                // of a failure the server never answered: that one is for logs.
                error.serverMessage = typeof data.error === 'string' ? data.error : '';
                error.status = response.status;
                error.details = data;
                if (response.status === 401) {
                    error.sessionExpired = true;
                    handleExpiredAlertsSession(token);
                }
                throw error;
            }
            return data;
        }));
}

/**
 * The server answers 401 from one place only: the session gate that every
 * logged-in route sits behind. It can therefore never mean "wrong login code",
 * only "this token is no longer a session", and that is answered here: drop the
 * token, and show the login view when the window is open.
 */
function handleExpiredAlertsSession(token) {
    if (!token) return;
    browserAPI.storage.local.get(CLEANPLAATS_ALERTS_TOKEN_KEY, items => {
        const stored = items[CLEANPLAATS_ALERTS_TOKEN_KEY] || '';
        // Another tab has logged in since: that login is not the one refused here.
        if (stored && stored !== token) {
            cleanplaatsAlertsRuntime.token = stored;
            return;
        }
        if (cleanplaatsAlertsRuntime.token !== token) return;
        storeAlertsToken('').then(() => {
            refreshAlertsPanel();
            if (document.getElementById('cleanplaats-alerts-body')) renderAlertsLoginView();
        });
    });
}

/**
 * A failure that already has a view of its own: the login view for an expired
 * session, the consent view for missing data consent. Whoever logged out has
 * nothing to be told either.
 */
function isAnsweredAlertsError(error) {
    return Boolean(error && (error.sessionExpired || error.consentMissing || error.loginChanged));
}

/**
 * What to tell the user about a failed call. A refusal the server explains,
 * such as the running limit after a downgrade, is shown in its own words:
 * "could not connect" over an answer that says exactly what to do sends people
 * looking for a network problem. Anything else gets the fallback, never the
 * raw "Failed to fetch" or "Alerts API error 500".
 */
function alertsErrorText(error, fallback = ALERTS_TEXT.errorToast) {
    return (error && error.serverMessage) || fallback;
}

/* ===== What is hidden here stays out of the messages too ===== */

/** A copy: something may be hidden while this is on its way, and that has to go along the next time. */
function buildAlertFiltersPayload() {
    const s = CLEANPLAATS.settings;
    return structuredClone({
        blacklistedSellers: s.blacklistedSellers || [],
        blacklistedTerms: s.blacklistedTerms || [],
        blacklistedDescriptionTerms: s.blacklistedDescriptionTerms || [],
        blockedListings: getBlockedListingIds(s.blockedListings || []),
        removeDagtoppers: Boolean(s.removeDagtoppers),
        removeReservedListings: Boolean(s.removeReservedListings),
        removeOpvalStickers: Boolean(s.removeOpvalStickers)
    });
}

/** The title is only for the list in the panel, so it stays in this browser. */
function getBlockedListingIds(listings) {
    return listings.map(({ id }) => ({ id }));
}

// Said once per page: a list that is too long stays too long until it is shortened.
var alertFiltersSizeWarned = false;

/** Short enough to keep beside the settings; it only has to change when the lists do. */
function alertFiltersMark(body) {
    let hash = 0;
    for (let i = 0; i < body.length; i += 1) hash = (Math.imul(hash, 31) + body.charCodeAt(i)) | 0;
    return `${body.length}:${hash}`;
}

/** After every saved setting and on every page. It costs a request only when something changed. */
function scheduleAlertFiltersSync() {
    if (!cleanplaatsAlertsRuntime.token) return;
    clearTimeout(cleanplaatsAlertsRuntime.syncTimer);
    cleanplaatsAlertsRuntime.syncTimer = setTimeout(syncAlertFilters, CLEANPLAATS_ALERTS_SYNC_DELAY_MS);
}

/** The lists that go along, each with how an entry is read and what makes it the same one. */
function getAlertFilterLists() {
    return {
        blacklistedSellers: [normalizeBlacklistedSellerEntry, getBlacklistedSellerKey],
        // The server keeps a term as far as a file does, so that is what makes it the same.
        blacklistedTerms: [normalizeImportedTerm, normalizeImportedTerm],
        blacklistedDescriptionTerms: [normalizeImportedTerm, normalizeImportedTerm],
        blockedListings: [normalizeImportedBlockedListing, entry => entry.id]
    };
}

/** The given filters with the lists of the server added to them. */
function withServerFilters(filters, stored) {
    const lists = Object.entries(getAlertFilterLists())
        .map(([name, rules]) => [name, mergeSettingsList(filters[name], stored[name], ...rules).list]);
    return { ...filters, ...Object.fromEntries(lists) };
}

/**
 * The server has one set of lists for all devices of an account. So this one
 * says what it added and removed since the last time, and never sends its lists
 * as the whole truth: a new phone with nothing on it would wipe everything. The
 * first time after logging in, what the server has is added here as well, so
 * that whoever hid it can see it and take it back on any device.
 *
 * A login from before 3.2.0 has nothing stored about that last time. Its lists
 * were the whole truth to the server then, and what the server has more was
 * taken back here since. So that is not added here, but removed there.
 */
function sendAlertFilters() {
    const token = cleanplaatsAlertsRuntime.token;
    if (!token) return Promise.resolve();

    return new Promise(resolve => {
        browserAPI.storage.local.get(CLEANPLAATS_ALERTS_SYNCED_KEY, items => resolve(items[CLEANPLAATS_ALERTS_SYNCED_KEY]));
    }).then(synced => {
        const filters = buildAlertFiltersPayload();
        const mark = alertFiltersMark(JSON.stringify(filters));
        if (synced?.mark === mark || cleanplaatsAlertsRuntime.token !== token) return;

        const keep = value => browserAPI.storage.local.set({ [CLEANPLAATS_ALERTS_SYNCED_KEY]: value });
        const lists = Object.entries(getAlertFilterLists());
        const { blacklistedSellers, blacklistedTerms, blacklistedDescriptionTerms, blockedListings, ...toggles } = filters;
        const change = { add: {}, remove: {}, toggles };
        lists.forEach(([name, [, keyOf]]) => {
            const before = new Set(synced?.keys?.[name]);
            const now = new Set(filters[name].map(keyOf));
            change.add[name] = filters[name].filter(entry => !before.has(keyOf(entry)));
            change.remove[name] = [...new Set([...before, ...(synced?.maybe?.[name] || [])])].filter(key => !now.has(key));
        });
        const isOldLogin = (!synced || synced.oldLogin === true) && lists.some(([name]) => filters[name].length);

        // The answer can get lost after the server did as it was told. So until
        // it is here, what goes along may be there and may not: `maybe`.
        const maybe = {};
        const sure = {};
        lists.forEach(([name, [, keyOf]]) => {
            const removed = new Set(change.remove[name]);
            maybe[name] = [...new Set([...(synced?.maybe?.[name] || []), ...change.add[name].map(keyOf), ...removed])];
            sure[name] = (synced?.keys?.[name] || []).filter(key => !removed.has(key));
        });
        keep({ ...synced, ...(isOldLogin ? { oldLogin: true } : {}), ...(synced?.keys ? { keys: sure } : {}), mark: '', maybe });

        return alertsApiFetch('/api/filters', { method: 'PATCH', body: JSON.stringify(change) }).then(response => {
            // Logged out, or in as someone else, while this was on its way.
            if (cleanplaatsAlertsRuntime.token !== token) return;
            const { filters: stored, maxEntriesPerList: most } = response;

            let sent = filters;
            let saved = Promise.resolve();
            if (!synced?.keys && !isOldLogin) {
                // What was taken back while this was on its way stays gone.
                lists.forEach(([name, [, keyOf]]) => {
                    const now = new Set((CLEANPLAATS.settings[name] || []).map(keyOf));
                    const undone = new Set(filters[name].map(keyOf).filter(key => !now.has(key)));
                    stored[name] = (stored[name] || []).filter(entry => !undone.has(keyOf(entry)));
                });
                sent = withServerFilters(filters, stored);
                sent.blockedListings = getBlockedListingIds(sent.blockedListings);
                // Something may have been hidden in the meantime, so onto what is here now.
                applySettingsFromOtherTab(JSON.stringify(withServerFilters(CLEANPLAATS.settings, stored)));
                saved = saveSettings();
            }

            // Lists that would cost the server too much are shortened. What was
            // left out stops nothing from arriving, so that has to be said, and
            // it is offered again with the next change.
            const keys = {};
            let trimmed = false;
            lists.forEach(([name, [, keyOf]]) => {
                const there = new Set((stored[name] || []).map(keyOf));
                const here = sent[name].map(keyOf);
                keys[name] = here.filter(key => there.has(key));
                trimmed = trimmed || (there.size >= most && keys[name].length < here.length);
            });

            if (isOldLogin) {
                // Counted as sent from here, so that the next round removes it.
                let extra = false;
                lists.forEach(([name, [normalize, keyOf]]) => {
                    const here = new Set(filters[name].map(normalize).filter(Boolean).map(keyOf));
                    const gone = (stored[name] || []).map(keyOf).filter(key => !here.has(key) && !keys[name].includes(key));
                    keys[name].push(...gone);
                    extra = extra || gone.length > 0;
                });
                if (extra) {
                    keep({ keys });
                    scheduleAlertFiltersSync();
                    return;
                }
            }
            // Only once they are stored here: what is missing here counts as taken
            // back, and would be removed there.
            return saved.then(() => {
                if (cleanplaatsAlertsRuntime.token !== token) return;
                keep({ mark: alertFiltersMark(JSON.stringify(sent)), keys });
                if (trimmed) warnAlertFiltersSize(ALERTS_TEXT.filtersTrimmedToast(most));
            });
        }).catch(error => {
            if (!isAnsweredAlertsError(error)) console.error('Cleanplaats: Failed to sync filters to alerts server', error);
            // A body too big to be read at all comes back as 400, and it is the one
            // failure the user has to know about: nothing was stored, so the alerts
            // keep running on an older copy of the blocklists. Everything else is a
            // transient problem that the next page fixes by itself.
            if (error?.status !== 400) return;
            // The same lists would be refused again, so only new ones are worth a try.
            keep({ ...synced, mark });
            warnAlertFiltersSize(ALERTS_TEXT.filtersTooLargeToast);
        });
    });
}

/** One after the other: each says what changed since the one before it. */
function syncAlertFilters() {
    cleanplaatsAlertsRuntime.syncing = Promise.resolve(cleanplaatsAlertsRuntime.syncing).then(sendAlertFilters, sendAlertFilters);
    return cleanplaatsAlertsRuntime.syncing;
}

function warnAlertFiltersSize(message) {
    if (alertFiltersSizeWarned) return;
    alertFiltersSizeWarned = true;
    showBubbleNotification(message);
}

/* ===== The window to log in ===== */

function getAlertsOverlay() {
    const overlay = document.createElement('div');
    overlay.id = 'cleanplaats-alerts-modal';
    overlay.className = 'cleanplaats-alerts-overlay';
    overlay.addEventListener('click', event => {
        if (event.target === overlay) hideAlertsModal();
    });
    document.body.appendChild(overlay);
    return overlay;
}

/**
 * Keyboard behaviour for a dialog on top of somebody else's page: Escape closes
 * it, and Tab stays inside it instead of walking off into the page behind.
 */
var CLEANPLAATS_FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled])';

function handleAlertsModalKeydown(event) {
    if (event.key === 'Escape') {
        event.preventDefault();
        hideAlertsModal();
        return;
    }

    if (event.key !== 'Tab') return;

    const card = document.querySelector('#cleanplaats-alerts-modal .cleanplaats-alerts-card');
    if (!card) return;
    const focusable = [...card.querySelectorAll(CLEANPLAATS_FOCUSABLE)]
        .filter(element => element.offsetParent !== null || element === document.activeElement);
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function hideAlertsModal() {
    const overlay = document.getElementById('cleanplaats-alerts-modal');
    if (overlay) overlay.remove();

    document.removeEventListener('keydown', handleAlertsModalKeydown, true);
    document.documentElement.classList.remove('cleanplaats-alerts-modal-open');

    if (cleanplaatsAlertsRuntime.panelWasExpanded) setPanelCollapsed(false, { persist: false });
    cleanplaatsAlertsRuntime.panelWasExpanded = false;
    refreshAlertsPanel();

    // Back to whatever opened it, so keyboard users don't restart at the top of
    // the page. The panel may have drawn that button again meanwhile.
    const returnTo = cleanplaatsAlertsRuntime.returnFocusTo;
    cleanplaatsAlertsRuntime.returnFocusTo = null;
    const target = returnTo?.isConnected ? returnTo : document.querySelector('#cleanplaats-alerts-account button');
    target?.focus({ preventScroll: true });
}

/** Logging in, with the Firefox consent before it where that is needed. Nothing to see for who has both. */
function showAlertsModal() {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return initAlertsRuntime().then(checkAlertsDataConsent).then(granted => {
        if ((granted && cleanplaatsAlertsRuntime.token) || document.getElementById('cleanplaats-alerts-modal')) return;
        cleanplaatsAlertsRuntime.returnFocusTo = opener;

        loadPanelFonts();
        renderAlertsShell(getAlertsOverlay());
        // Capture phase: the site's own key handlers sit on the page behind us.
        document.addEventListener('keydown', handleAlertsModalKeydown, true);
        document.documentElement.classList.add('cleanplaats-alerts-modal-open');
        cleanplaatsAlertsRuntime.panelWasExpanded = !CLEANPLAATS.panelState.isCollapsed;
        if (cleanplaatsAlertsRuntime.panelWasExpanded) setPanelCollapsed(true, { persist: false });

        if (granted) renderAlertsLoginView();
        else renderAlertsConsentView();
    });
}

function openAlertsFirstView() {
    if (!cleanplaatsAlertsRuntime.token) return renderAlertsLoginView();
    hideAlertsModal();
    scheduleAlertFiltersSync();
    loadAlertsSummary();
}

/* ===== Toestemming (Firefox) =====
   Firefox asks for data consent per extension, and ours is optional: only an
   account sends anything anywhere. The background answers whether it has been
   given (always yes in Chrome, which has no such thing). A failed answer counts
   as no, since the alternative is sending without knowing. */

function checkAlertsDataConsent() {
    return Promise.resolve()
        .then(() => browserAPI.runtime.sendMessage({ action: 'getAlertsDataConsent' }))
        .then(response => Boolean(response && response.granted))
        .catch(error => {
            console.error('Cleanplaats: Could not check data consent', error);
            return false;
        })
        .then(granted => {
            if (cleanplaatsAlertsRuntime.consentMissing === granted) {
                cleanplaatsAlertsRuntime.consentMissing = !granted;
                refreshAlertsAccountLine();
            }
            return granted;
        });
}

function renderAlertsConsentView() {
    if (document.getElementById('cleanplaats-alerts-consent')) return;

    const body = setAlertsBody(`
        <div class="cleanplaats-alerts-sell" id="cleanplaats-alerts-consent">
            <h4 class="cleanplaats-alerts-sell-title">${ALERTS_TEXT.consentTitle}</h4>
            <p class="cleanplaats-alerts-sell-intro">${ALERTS_TEXT.consentBody}</p>
            <div>
                <button id="cleanplaats-alerts-consent-btn" class="cleanplaats-alerts-primary-btn">${ALERTS_TEXT.consentButton}</button>
            </div>
            <p class="cleanplaats-alerts-sell-privacy">${ALERTS_TEXT.consentHint}</p>
        </div>
    `);
    if (!body) return;

    // The question itself is asked on an extension page: a content script
    // cannot call permissions.request(). See openAlertsDataConsentPage().
    document.getElementById('cleanplaats-alerts-consent-btn').onclick = () => {
        browserAPI.runtime.sendMessage({ action: 'openAlertsDataConsent', lang: CLEANPLAATS_ALERTS_LANG })
            .catch(error => console.error('Cleanplaats: Could not open consent page', error));
    };
    watchForAlertsDataConsent();
}

/**
 * The answer comes in another window, so the panel learns about it when this
 * page gets the focus back (the consent window closing, or switching back to
 * this tab on Android) and moves on to where it was headed.
 */
function watchForAlertsDataConsent() {
    if (cleanplaatsAlertsRuntime.consentWatcher) return;

    const stop = () => {
        window.removeEventListener('focus', recheck);
        document.removeEventListener('visibilitychange', recheck);
        cleanplaatsAlertsRuntime.consentWatcher = null;
    };
    const recheck = () => {
        if (document.visibilityState !== 'visible') return;
        if (!document.getElementById('cleanplaats-alerts-consent')) {
            stop();
            return;
        }
        checkAlertsDataConsent().then(granted => {
            if (!granted || !document.getElementById('cleanplaats-alerts-consent')) return;
            stop();
            openAlertsFirstView();
        });
    };

    cleanplaatsAlertsRuntime.consentWatcher = recheck;
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
}

function renderAlertsShell(overlay) {
    overlay.innerHTML = DOMPurify.sanitize(`
        <div class="cleanplaats-alerts-card" role="dialog" aria-modal="true" aria-label="${ALERTS_TEXT.loginTitle}">
            <div class="cleanplaats-alerts-header">
                <div class="cleanplaats-alerts-header-title">
                    <span class="cleanplaats-alerts-bell"><img id="cleanplaats-alerts-bell-img" alt="" width="42" height="42"></span>
                    <h3>Cleanplaats</h3>
                </div>
                <button class="cleanplaats-alerts-close" id="cleanplaats-alerts-close" aria-label="${ALERTS_TEXT.closeButton}">${alertIcon('close', 16)}</button>
            </div>
            <div class="cleanplaats-alerts-body" id="cleanplaats-alerts-body"></div>
        </div>
    `);
    // DOMPurify strips the chrome-extension:// scheme, so this comes after it.
    document.getElementById('cleanplaats-alerts-bell-img').src = browserAPI.runtime.getURL('icons/icon.svg');
    document.getElementById('cleanplaats-alerts-close').onclick = hideAlertsModal;
}

function setAlertsBody(html) {
    const body = document.getElementById('cleanplaats-alerts-body');
    if (body) body.innerHTML = DOMPurify.sanitize(html);
    return body;
}

function showAlertsInlineError(message) {
    const errorEl = document.getElementById('cleanplaats-alerts-form-error');
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.style.display = 'block';
    }
}

function renderAlertsLoginView() {
    const body = setAlertsBody(`
        <div class="cleanplaats-alerts-sell">
            <h4 class="cleanplaats-alerts-sell-title">${ALERTS_TEXT.loginTitle}</h4>
            <p class="cleanplaats-alerts-sell-intro">${ALERTS_TEXT.loginIntro}</p>
            <div class="cleanplaats-alerts-sell-form">
                <label class="cleanplaats-alerts-sell-form-head" for="cleanplaats-alerts-email-input">
                    <span class="cleanplaats-alerts-sell-form-title">${ALERTS_TEXT.loginEmail}</span>
                    <span class="cleanplaats-alerts-sell-form-hint">${ALERTS_TEXT.loginHint}</span>
                </label>
                <div class="cleanplaats-alerts-form-row">
                    <input type="email" id="cleanplaats-alerts-email-input" placeholder="${ALERTS_TEXT.emailPlaceholder}" autocomplete="email">
                    <button id="cleanplaats-alerts-email-submit" class="cleanplaats-alerts-primary-btn">${ALERTS_TEXT.emailButton}</button>
                </div>
                <div class="cleanplaats-alerts-form-error" id="cleanplaats-alerts-form-error" role="alert" style="display:none;"></div>
                <p class="cleanplaats-alerts-sell-privacy">
                    <a href="${CLEANPLAATS_ALERTS_WEBSITE}/privacy" target="_blank" rel="noopener noreferrer">${ALERTS_TEXT.loginPrivacyLink}</a>
                    ·
                    <a href="${CLEANPLAATS_ALERTS_WEBSITE}/voorwaarden" target="_blank" rel="noopener noreferrer">${ALERTS_TEXT.loginTermsLink}</a>
                </p>
            </div>
        </div>
    `);
    if (!body) return;

    const input = document.getElementById('cleanplaats-alerts-email-input');
    const submit = document.getElementById('cleanplaats-alerts-email-submit');
    if (cleanplaatsAlertsRuntime.pendingEmail) input.value = cleanplaatsAlertsRuntime.pendingEmail;

    const send = () => {
        const email = input.value.trim();
        if (!email || !email.includes('@')) {
            showAlertsInlineError(ALERTS_TEXT.emailInvalid);
            return;
        }
        submit.disabled = true;
        submit.textContent = ALERTS_TEXT.emailSending;
        alertsApiFetch('/api/auth/request-code', {
            method: 'POST',
            body: JSON.stringify({ email })
        }).then(() => {
            cleanplaatsAlertsRuntime.pendingEmail = email;
            renderAlertsCodeView();
        }).catch(error => {
            submit.disabled = false;
            submit.textContent = ALERTS_TEXT.emailButton;
            showAlertsInlineError(alertsErrorText(error));
        });
    };

    submit.onclick = send;
    input.onkeydown = event => { if (event.key === 'Enter') send(); };
    input.focus();
}

function renderAlertsCodeView() {
    const email = cleanplaatsAlertsRuntime.pendingEmail;
    const body = setAlertsBody(`
        <div class="cleanplaats-alerts-login">
            <div class="cleanplaats-alerts-login-icon">${alertIcon('key', 24)}</div>
            <h4>${ALERTS_TEXT.loginTitle}</h4>
            <p>${escapeHtmlText(ALERTS_TEXT.codeSentTo(email))}</p>
            <div class="cleanplaats-alerts-form-row">
                <input type="text" id="cleanplaats-alerts-code-input" class="cleanplaats-alerts-code-input" inputmode="numeric" maxlength="6" placeholder="${ALERTS_TEXT.codePlaceholder}" autocomplete="one-time-code" aria-label="${ALERTS_TEXT.codeSixDigits}">
                <button id="cleanplaats-alerts-code-submit" class="cleanplaats-alerts-primary-btn">${ALERTS_TEXT.codeButton}</button>
            </div>
            <div class="cleanplaats-alerts-form-error" id="cleanplaats-alerts-form-error" role="alert" style="display:none;"></div>
            <div class="cleanplaats-alerts-login-links">
                <button class="cleanplaats-alerts-text-btn" id="cleanplaats-alerts-resend">${ALERTS_TEXT.codeResend}</button>
                <button class="cleanplaats-alerts-text-btn" id="cleanplaats-alerts-other-email">${ALERTS_TEXT.codeOtherEmail}</button>
            </div>
        </div>
    `);
    if (!body) return;

    const input = document.getElementById('cleanplaats-alerts-code-input');
    const submit = document.getElementById('cleanplaats-alerts-code-submit');

    const verify = () => {
        const code = input.value.trim();
        if (!/^\d{6}$/.test(code)) {
            showAlertsInlineError(ALERTS_TEXT.codeSixDigits);
            return;
        }
        submit.disabled = true;
        submit.textContent = ALERTS_TEXT.codeChecking;
        alertsApiFetch('/api/auth/verify', {
            method: 'POST',
            body: JSON.stringify({ email, code })
        }).then(data => {
            return storeAlertsToken(data.token).then(() => {
                syncAlertFilters();
                // The number of new finds was somebody else's, if there was one.
                CLEANPLAATS.settings.alertsSummary = null;
                loadAlertsSummary();
                hideAlertsModal();
                showBubbleNotification(ALERTS_TEXT.loginToast);
            });
        }).catch(error => {
            submit.disabled = false;
            submit.textContent = ALERTS_TEXT.codeButton;
            showAlertsInlineError(alertsErrorText(error));
        });
    };

    submit.onclick = verify;
    input.onkeydown = event => { if (event.key === 'Enter') verify(); };
    input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); };
    input.focus();

    document.getElementById('cleanplaats-alerts-other-email').onclick = () => renderAlertsLoginView();

    // Disabled while the request is in flight and for a short cooldown after a
    // successful send, but re-enabled on failure: a resend that fails used to
    // leave the only way forward greyed out permanently.
    const resend = document.getElementById('cleanplaats-alerts-resend');
    resend.onclick = () => {
        resend.disabled = true;
        resend.textContent = ALERTS_TEXT.codeResending;
        alertsApiFetch('/api/auth/request-code', {
            method: 'POST',
            body: JSON.stringify({ email })
        }).then(() => {
            resend.textContent = ALERTS_TEXT.codeResent;
            setTimeout(() => {
                if (!resend.isConnected) return;
                resend.disabled = false;
                resend.textContent = ALERTS_TEXT.codeResend;
            }, 30000);
        }).catch(error => {
            resend.disabled = false;
            resend.textContent = ALERTS_TEXT.codeResend;
            showAlertsInlineError(alertsErrorText(error));
        });
    };
}
