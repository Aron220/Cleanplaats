/**
 * Passing Cleanplaats on, and the one time it asks for a review.
 *
 * What the invitation needs to know stays in this browser: when counting
 * started, on how many days Cleanplaats was used, and whether it was shown.
 */

var CLEANPLAATS_SHARE_URL = 'https://www.cleanplaats.com/extensie';

/* ===== Delen ===== */

function wireShare(panel) {
    const toggle = panel.querySelector('#cleanplaats-share-toggle');
    const box = panel.querySelector('#cleanplaats-share');
    if (!toggle || !box) return;

    toggle.addEventListener('click', () => {
        box.hidden = !box.hidden;
        toggle.setAttribute('aria-expanded', String(!box.hidden));
        if (!box.hidden) box.scrollIntoView({ block: 'nearest' });
    });

    const copy = box.querySelector('#cleanplaats-share-copy');
    let backTimer = 0;
    copy.addEventListener('click', async () => {
        const panelText = getPanelLocaleText();
        const label = copy.querySelector('span');
        clearTimeout(backTimer);
        try {
            await navigator.clipboard.writeText(CLEANPLAATS_SHARE_URL);
            label.textContent = panelText.shareCopied;
            backTimer = setTimeout(() => { label.textContent = panelText.shareCopy; }, 2500);
        } catch {
            // Copying is not allowed here: show the link, to select by hand.
            label.textContent = CLEANPLAATS_SHARE_URL.replace('https://www.', '');
        }
    });
}

/* ===== The review, once ===== */

var CLEANPLAATS_REVIEW_INVITE_KEY = 'cleanplaatsReviewInvite';
var CLEANPLAATS_REVIEW_INVITE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
var CLEANPLAATS_REVIEW_INVITE_DAYS = 5;
// Kept here as well, for when the browser refuses to save it.
var cleanplaatsReviewInviteShown = false;

function countDayOfUse(record, now) {
    const date = new Date(now);
    const today = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    if (!record) return { since: now, days: 1, lastDay: today, shown: false };
    if (record.shown || record.lastDay === today) return record;
    return { ...record, days: record.days + 1, lastDay: today };
}

function isReviewInviteDue(record, now) {
    return Boolean(record) && !record.shown
        && record.days >= CLEANPLAATS_REVIEW_INVITE_DAYS
        && now - record.since >= CLEANPLAATS_REVIEW_INVITE_AFTER_MS;
}

// Safari has no store page of ours, and whether Edge lets someone review in the
// Chrome store is not known. No invitation there then.
function canReviewHere() {
    const agent = navigator.userAgent;
    return /Firefox\//.test(agent) || (/Chrome\//.test(agent) && !/Edg/.test(agent));
}

function readReviewInvite() {
    return new Promise(resolve => {
        browserAPI.storage.local.get([CLEANPLAATS_REVIEW_INVITE_KEY], items => {
            resolve(browserAPI.runtime.lastError ? undefined : items[CLEANPLAATS_REVIEW_INVITE_KEY] || null);
        });
    });
}

function saveReviewInvite(record) {
    browserAPI.storage.local.set({ [CLEANPLAATS_REVIEW_INVITE_KEY]: record }, () => void browserAPI.runtime.lastError);
}

async function wireReviewInvite(panel) {
    if (!canReviewHere()) return;
    panel.addEventListener('cleanplaats-panel-opened', () => offerReview(panel));
    browserAPI.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local') dropAnsweredInvite(panel, changes[CLEANPLAATS_REVIEW_INVITE_KEY]?.newValue);
    });

    const record = await readReviewInvite();
    if (record === undefined) return;
    const counted = countDayOfUse(record, Date.now());
    if (counted !== record) saveReviewInvite(counted);
}

// Shown in another tab: gone here too, unless someone is looking at it in this
// one. Answered there: gone everywhere.
function dropAnsweredInvite(panel, record) {
    if (!record?.shown) return;
    cleanplaatsReviewInviteShown = true;
    const invite = panel.querySelector('#cleanplaats-review-invite');
    if (invite && (record.answered || !invite.dataset.seen)) invite.replaceWith(supportButton());
}

async function offerReview(panel) {
    const open = panel.querySelector('#cleanplaats-review-invite');
    // Seen before the panel was folded: that was the one time.
    if (open?.dataset.seen) open.replaceWith(supportButton());
    if (open || cleanplaatsReviewInviteShown) return;

    // From storage, for another tab may have asked by now.
    const record = await readReviewInvite();
    const support = panel.querySelector('.cleanplaats-bmc-button');
    if (!support || cleanplaatsReviewInviteShown || !isReviewInviteDue(record, Date.now()) || panel.querySelector('#cleanplaats-review-invite')) return;

    const panelText = getPanelLocaleText();
    const invite = document.createElement('div');
    invite.id = 'cleanplaats-review-invite';
    invite.className = 'cleanplaats-review-invite';
    invite.innerHTML = DOMPurify.sanitize(`
        <p class="cleanplaats-ask-title">${panelText.reviewInviteTitle}</p>
        <p>${panelText.reviewInviteText}</p>
        <a class="cleanplaats-ask-button" href="${getReviewCTAConfig().url}" target="_blank" rel="noopener noreferrer">${alertIcon('star', 17)}<span>${panelText.reviewInviteWrite}</span></a>
        <button type="button" class="cleanplaats-review-invite-dismiss">${panelText.reviewInviteDismiss}</button>`,
        { ADD_ATTR: ['target'] });
    // In the place of the support button, so there is one question at a time.
    support.replaceWith(invite);

    const seen = () => {
        if (invite.dataset.seen) return;
        invite.dataset.seen = 'true';
        cleanplaatsReviewInviteShown = true;
        watcher.disconnect();
        saveReviewInvite({ ...record, shown: true });
    };
    // It stands low in the panel. Who never scrolled to it has not been asked.
    let seenTimer = 0;
    const watcher = new IntersectionObserver(entries => {
        clearTimeout(seenTimer);
        if (entries.at(-1).intersectionRatio >= 0.9) seenTimer = setTimeout(seen, 1000);
    }, { threshold: [0, 0.9] });
    watcher.observe(invite);

    const close = () => {
        clearTimeout(seenTimer);
        watcher.disconnect();
        cleanplaatsReviewInviteShown = true;
        saveReviewInvite({ ...record, shown: true, answered: true });
        invite.replaceWith(supportButton());
    };
    invite.querySelector('a').addEventListener('click', () => setTimeout(close));
    invite.querySelector('button').addEventListener('click', close);
}

function supportButton() {
    const holder = document.createElement('div');
    holder.innerHTML = DOMPurify.sanitize(panelSupportHtml(getPanelLocaleText()), { ADD_ATTR: ['target'] });
    return holder.firstElementChild;
}
