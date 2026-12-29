import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

function load(files, globals = {}) {
    const window = { addEventListener() {}, removeEventListener() {}, location: new URL('https://www.marktplaats.nl/') };
    const context = vm.createContext({
        URL, URLSearchParams, console, setTimeout, clearTimeout, setInterval() {}, clearInterval() {},
        window, location: window.location, navigator: { userAgent: '' }, chrome: { runtime: {} },
        document: { addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [], visibilityState: 'visible' },
        ...globals
    });
    for (const file of files) {
        vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context, { filename: file });
    }
    return context;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('a trial user who comes back without paying is not told Premium was bought', async () => {
    const content = load(['content/shared.js', 'content/alerts.js']);
    content.document.getElementById = () => ({});
    const toasts = [];
    content.showBubbleNotification = message => toasts.push(message);
    content.loadAlertsDashboard = () => {};
    content.alertsApiFetch = async () => content.me;
    const watch = content.watchForAlertsPremium();

    content.me = { tier: 'premium', subscription: { trial: true, granted: true } };
    assert.equal(await watch.check(true), false);
    assert.equal(toasts.length, 0);

    content.me = { tier: 'premium', subscription: { trial: false, granted: false } };
    assert.equal(await watch.check(true), true);
    assert.equal(toasts.length, 1);
});

test('a saved ad-type filter survives re-rendering the list', async () => {
    const content = load(['content/shared.js', 'content/alerts.js']);
    const keys = plain(content.ALERT_FILTER_DEFS.map(def => def.key));
    const alert = { id: 7, filters_json: JSON.stringify(Object.fromEntries(keys.map(key => [key, false]))) };
    content.cleanplaatsAlertsRuntime.cachedAlerts = [alert];
    content.alertsApiFetch = async () => ({ ok: true });

    const block = { querySelector: () => null, querySelectorAll: () => boxes };
    const boxes = keys.map(key => ({
        checked: true, dataset: { alertId: '7', filterKey: key }, closest: () => block,
        addEventListener(_, handler) { this.change = handler; }
    }));
    content.wireAlertFilterControls({ querySelectorAll: selector => (selector.includes('checkbox') ? boxes : []) });

    boxes[0].checked = false;
    boxes[0].change();
    await new Promise(resolve => setTimeout(resolve));

    assert.equal(content.parseAlertFilters(alert)[keys[0]], true);
});

test('opening another site does not bring back its old dark mode', async () => {
    const saved = { darkMode: true };
    const content = load(['content/shared.js', 'content/storage.js'], {
        chrome: { runtime: {}, storage: { local: { get: (_, done) => done({ cleanplaatsSettings: JSON.stringify(saved) }) } } }
    });
    // 2dehands was last visited in light mode; dark was switched on on Marktplaats since.
    content.window.localStorage = { getItem: () => 'false', setItem() {} };
    Object.assign(content, { isSearchResultsPage: () => true, setListingBidsFromStorage() {} });

    await content.loadSettings();

    assert.equal(content.CLEANPLAATS.settings.darkMode, true);
});

for (const resultsPerPage of [30, 50, 100]) {
    test('all ads of a blocked seller are found at ' + resultsPerPage + ' results per page', async () => {
        const content = load(['content/shared.js', 'content/feed-sellers.js']);
        content.CLEANPLAATS.settings.resultsPerPage = resultsPerPage;
        const total = 230;
        content.fetch = async url => {
            const params = new URL(url, 'https://www.marktplaats.nl').searchParams;
            // The background's rule rewrites the limit of every search request, ours included.
            const limit = resultsPerPage === 30 ? Number(params.get('limit')) : resultsPerPage;
            const offset = Math.floor(Number(params.get('offset')) / limit) * limit;
            const listings = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
                itemId: 'm' + (offset + i + 1), sellerInformation: { sellerId: 5, sellerName: 'Shop' }
            }));
            return { ok: true, status: 200, json: async () => ({ listings, totalResultCount: total }) };
        };

        const { sellerAds } = content.CLEANPLAATS.runtime;
        await content.fetchSellerAds(['5'], true);
        for (let i = 0; i < 20 && sellerAds.chains['5'] && !sellerAds.chains['5'].done; i++) await content.fetchDeeperSellerAds('5');

        assert.equal(Object.keys(sellerAds.ads).length, total);
    });
}

test('a trial needs e-mail or Telegram, and turns e-mail on where neither is', async () => {
    const content = load(['content/shared.js', 'content/alerts.js']);
    const me = { tier: 'free', emailAvailable: true, emailAlerts: false, emailSuppressed: false, telegramLinked: false, plans: { premium: { trialDays: 7, trialAvailable: true } } };
    const action = change => content.buildAlertsTrialButtonHtml({ ...me, ...change }).match(/data-billing="([^"]+)"/)[1];

    assert.equal(action({}), 'trial-email');
    assert.equal(action({ emailAlerts: true }), 'trial');
    assert.equal(action({ telegramLinked: true }), 'trial');
    assert.equal(action({ emailAlerts: true, emailSuppressed: true }), 'trial-link');
    assert.equal(action({ emailAvailable: false }), 'trial-link');

    const calls = [];
    content.showBubbleNotification = () => {};
    content.loadAlertsDashboard = () => {};
    content.cleanplaatsAlertsRuntime.me = me;
    content.alertsApiFetch = async (path, options) => { calls.push(options.method + ' ' + path); };
    content.startAlertsTrial({ textContent: '' }, true);
    await new Promise(resolve => setTimeout(resolve));

    assert.deepEqual(calls, ['PATCH /api/me', 'POST /api/billing/trial']);
    assert.equal(me.emailAlerts, true);
});

function adPage() {
    const content = load(['content/shared.js', 'content/seller-verification.js']);
    const seller = id => ({ id, name: `Seller ${id}`, showVerifications: true });
    const visit = (ad, configAd = ad) => {
        content.window.location = content.location = new URL(`https://www.marktplaats.nl/v/fietsen/m${ad}-fiets`);
        content.document.querySelectorAll = () => [{ textContent: `window.__CONFIG__ = ${JSON.stringify({ listing: { itemId: `m${configAd}`, seller: seller(configAd) } })};` }];
        content.CLEANPLAATS.runtime.sellerVerification = { key: '', status: 'idle', profile: null };
        return content.maybeShowSellerVerificationPanel();
    };
    content.document.querySelector = () => ({});
    content.CLEANPLAATS.settings.sellerVerificationPanelEnabled = true;

    const page = { visit, answers: {}, shown: null };
    content.fetchSellerVerification = id => new Promise(resolve => { page.answers[id] = resolve; });
    content.buildSellerVerificationMarkup = profile => profile.of;
    content.mountSellerVerificationPanel = markup => { page.shown = markup; };
    content.removeSellerVerificationPanel = () => { page.shown = null; };
    return page;
}

test('the checks of one seller never appear with the ad of another', async () => {
    const page = adPage();
    const first = page.visit(1);
    const second = page.visit(2);
    page.answers[1]({ of: 'seller 1', bankAccount: true });
    await first;
    assert.equal(page.shown, null);

    page.answers[2]({ of: 'seller 2', bankAccount: false });
    await second;
    assert.equal(page.shown, 'seller 2');

    // Nor while the answer for the next one is still on its way.
    const third = page.visit(3);
    assert.equal(page.shown, null);
    page.answers[3]({ of: 'seller 3', bankAccount: true });
    await third;
    assert.equal(page.shown, 'seller 3');
});

test('a page that still describes the previous ad says nothing about this seller', async () => {
    const page = adPage();
    page.visit(2, 1);
    assert.equal(page.shown, null);
    assert.deepEqual(page.answers, {});
});

test('a block made in another tab while this one loads is kept', async () => {
    let listener, answerSettings, answerSellers;
    const saved = [];
    const content = load(['content/shared.js', 'content/storage.js'], {
        chrome: {
            runtime: {},
            storage: {
                local: { get: (_, done) => { answerSettings = done; }, set: (items, done) => { saved.push(items); done(); } },
                onChanged: { addListener: added => { listener = added; } }
            }
        }
    });
    content.window.localStorage = { getItem: () => null, setItem() {} };
    Object.assign(content, {
        isSearchResultsPage: () => false, setListingBidsFromStorage() {}, applyDarkModeToDocument() {}, persistDarkModePreference() {}, updateBlacklistModal() {},
        updateTermsModal() {}, updateBlockedListingsModal() {}, loadSellerAds: () => new Promise(done => { answerSellers = done; })
    });

    const loading = content.loadSettings();
    answerSettings({ cleanplaatsSettings: JSON.stringify({ blacklistedTerms: ['kapot'] }) });
    const newValue = JSON.stringify({ blacklistedTerms: ['kapot', 'defect'] });
    listener({ cleanplaatsSettings: { newValue }, cleanplaatsSettingsWriter: { newValue: 'another-tab:1' } }, 'local');
    answerSellers();
    await loading;

    assert.deepEqual(plain(content.CLEANPLAATS.settings.blacklistedTerms), ['kapot', 'defect']);
    assert.equal(saved.length, 0);
});

test('opening a page saves nothing', () => {
    const applySettings = readFileSync(new URL('../content/ui.js', import.meta.url), 'utf8').match(/function applySettings\(\) \{[\s\S]*?\n\}/)[0];
    assert.doesNotMatch(applySettings, /saveSettings/);
});

test('on a photo tile without a link, the search answer says what is for sale and by whom', () => {
    class Element {}
    const content = load(['content/shared.js', 'content/cleanup.js'], { Element });
    content.isSearchResultsPage = () => true;
    const photo = { getAttribute: name => (name === 'src' ? 'https://images.marktplaats.com/x/images/ab/abcdef01-1111?rule=x' : null) };
    const tile = Object.assign(new Element(), {
        classList: { contains: name => name === 'hz-StructuredListing' },
        closest: () => tile,
        querySelector: selector => (selector.includes('img') ? photo
            : selector.includes('hz-StructuredListing-body') ? { textContent: '€ 50 Fiets Amsterdam' } : null)
    });
    assert.equal(content.getListingTitleText(tile), '');

    content.indexApiListings([{
        itemId: 'm1', title: 'Fiets', imageUrls: ['//images.marktplaats.com/x/images/ab/abcdef01-1111?rule=y'],
        sellerInformation: { sellerId: 13, sellerName: 'Demi' }
    }]);
    // Not the place, which is on the tile as well.
    assert.equal(content.getListingTitleText(tile), 'fiets');
    assert.equal(content.getListingSellerId(tile), '13');
    // Stored fingerprints are made from this.
    assert.equal(content.getListingTitleBlockText(tile), '€ 50 fiets amsterdam');
});
