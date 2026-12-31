import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(2027, 0, 10, 12).getTime();

function load(userAgent = '') {
    const context = vm.createContext({ navigator: { userAgent } });
    vm.runInContext(readFileSync(new URL('../content/share-and-review.js', import.meta.url), 'utf8'), context);
    return context;
}

function useOn(content, days) {
    return days.reduce((record, day) => content.countDayOfUse(record, start + day * DAY), null);
}

test('the review question waits for 14 days and 5 days of use', () => {
    const content = load();
    const due = (days, now) => content.isReviewInviteDue(useOn(content, days), start + now * DAY);

    assert.equal(due([0, 1, 2, 3, 4], 5), false, 'five days in a row, but too soon');
    assert.equal(due([0, 20], 20), false, 'long ago, but hardly used');
    assert.equal(due([0, 0, 0, 0, 0, 20], 20), false, 'one day counts once');
    assert.equal(due([0, 3, 6, 9, 14], 14), true);
});

test('once shown it never comes back', () => {
    const content = load();
    const shown = { ...useOn(content, [0, 3, 6, 9, 14]), shown: true };
    const later = content.countDayOfUse(shown, start + 400 * DAY);

    assert.equal(later, shown);
    assert.equal(content.isReviewInviteDue(later, start + 400 * DAY), false);
});

test('it only asks where the review link leads to the right store', () => {
    const chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
    assert.equal(load(chrome).canReviewHere(), true);
    assert.equal(load('Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0').canReviewHere(), true);
    assert.equal(load(chrome + ' Edg/143.0.0.0').canReviewHere(), false);
    assert.equal(load('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15').canReviewHere(), false);
});
