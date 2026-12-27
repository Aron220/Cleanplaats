import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// The parts of the search assistant that need no page: what to search, which
// results count and in what order they are shown.
function load(overrides = {}) {
    const context = vm.createContext({
        URL, URLSearchParams, console,
        window: { location: { origin: 'https://www.marktplaats.nl' } },
        isApiListingBlocked: listing => listing.blocked === true,
        formatAlertMatchPrice: ({ price_cents: cents }) => `€ ${cents / 100}`,
        quoteAlertPlusTerms: query => query,
        searchRangeParam: (key, from, to) => `${key}:${from ?? 'null'}:${to ?? 'null'}`,
        parseAlertPriceRange: ranges => {
            const [, min, max] = (ranges?.[0] || '').split(':').map(Number);
            return ranges ? { min: min || null, max: max || null } : null;
        },
        ...overrides
    });
    vm.runInContext(readFileSync(new URL('../content/assistant.js', import.meta.url), 'utf8'), context);
    return context;
}

const plain = value => JSON.parse(JSON.stringify(value));
const plan = (extra = {}) => ({ term: 'thinkpad', minPrice: null, maxPrice: 400, wishes: ['minstens 16 GB'], sameItem: true, ...extra });
const read = (meets, extra = {}) => ({ rightItem: true, warning: '', wishes: [{ meets, quote: meets === 'yes' ? '16GB' : '' }], ...extra });

test('keeps the category and distance of the page only for the same kind of thing', () => {
    const { assistantSearchParams } = load();
    const page = { query: 'laptop', l1CategoryId: 322, l2CategoryId: 1236, postcode: '3511AB', distanceMeters: 25000, attributeRanges: ['PriceCents:5000:20000'] };
    assert.deepEqual(plain(assistantSearchParams(plan(), page)), {
        query: 'thinkpad', l1CategoryId: 322, l2CategoryId: 1236, postcode: '3511AB', distanceMeters: 25000, attributeRanges: ['PriceCents:null:40000']
    });
    assert.deepEqual(plain(assistantSearchParams(plan({ maxPrice: null }), page)).attributeRanges, ['PriceCents:5000:20000']);
    assert.deepEqual(plain(assistantSearchParams(plan({ sameItem: false }), page)), { query: 'thinkpad', attributeRanges: ['PriceCents:null:40000'] });
    assert.deepEqual(plain(assistantSearchParams(plan({ maxPrice: null }), null)), { query: 'thinkpad' });
});

test('reads on through the pages, without hidden, reserved, repeated or look-alike ads', async () => {
    const asked = [];
    const { fetchAssistantAds } = load({
        fetch: async url => {
            const offset = Number(new URL(url, 'https://www.marktplaats.nl').searchParams.get('offset'));
            asked.push(offset);
            const listing = (n, extra) => ({ itemId: `m${n}`, title: `Ad ${n}`, priceInfo: { priceCents: 100 }, vipUrl: `/v/m${n}`, ...extra });
            return Response.json({
                totalResultCount: 250,
                listings: [listing(offset + 1), listing(1), listing(offset + 2, { blocked: true }), listing(offset + 3, { reserved: true }), listing(offset + 4, { searchType: 'kNN' })]
            });
        }
    });
    const ads = await fetchAssistantAds({ query: 'thinkpad' });
    assert.deepEqual(asked, [0, 100, 200]);
    assert.deepEqual(plain(ads.map(ad => ad.id)), ['m1', 'm101', 'm201']);
    assert.equal(ads[0].url, 'https://www.marktplaats.nl/v/m1');
});

test('mixes the picks of all lists, best of each first', () => {
    const { mergeAssistantPicks } = load();
    assert.deepEqual(plain(mergeAssistantPicks([['a', 'b', 'c'], [], ['d']])), ['a', 'd', 'b', 'c']);
    assert.deepEqual(plain(mergeAssistantPicks([])), []);
});

test('checks the price itself, and calls it unknown when there is none', () => {
    const { judgeAssistantAd } = load();
    const meets = cents => judgeAssistantAd({ cents, price: '' }, plan(), read('yes')).judged.map(entry => entry.meets);
    assert.deepEqual(plain(meets(40000)), ['yes', 'yes']);
    assert.deepEqual(plain(meets(40001)), ['no', 'yes']);
    assert.deepEqual(plain(meets(null)), ['unknown', 'yes']);
});

test('shows at most three, fullest first and then cheapest, never one that goes against a wish', () => {
    const { judgeAssistantAd, rankAssistantResults } = load();
    const result = (id, cents, answer) => judgeAssistantAd({ id, cents, price: '' }, plan(), answer);
    const ranked = rankAssistantResults([
        result('unknown', 1000, read('unknown')),
        result('against', 1000, read('no')),
        result('wrong item', 1000, read('yes', { rightItem: false })),
        result('dear', 30000, read('yes')),
        result('drawback', 10000, read('yes', { warning: 'kras' })),
        result('cheap', 20000, read('yes'))
    ]);
    assert.deepEqual(plain(ranked.best.map(({ ad }) => ad.id)), ['cheap', 'dear', 'drawback']);
    assert.equal(ranked.closest, null);
});

test('names the closest one when nothing fits, and nothing when all are something else', () => {
    const { judgeAssistantAd, rankAssistantResults } = load();
    const no = judgeAssistantAd({ id: 'no', cents: 100, price: '' }, plan(), read('no'));
    const other = judgeAssistantAd({ id: 'other', cents: 100, price: '' }, plan(), read('yes', { rightItem: false }));
    assert.equal(rankAssistantResults([other, no]).closest.ad.id, 'no');
    assert.equal(rankAssistantResults([other]).closest, null);
});

test('after a comparison its order counts, with its reasons', () => {
    const { judgeAssistantAd, rankAssistantResults } = load();
    const results = ['a', 'b', 'c'].map(id => judgeAssistantAd({ id, cents: 100, price: '' }, plan(), read('yes')));
    const { best } = rankAssistantResults(results, { read: 3, best: [{ id: 'c', reason: 'Nieuwer', quotes: ['i5'] }, { id: 'a', reason: '', quotes: [] }] });
    assert.deepEqual(plain(best.map(({ ad, reason }) => [ad.id, reason])), [['c', 'Nieuwer'], ['a', '']]);
});

test('going on: a known fact fills in what the ad leaves out, and says so', () => {
    const { judgeAssistantAd, judgeFromKnowledge } = load();
    const { judged } = judgeAssistantAd({ id: 'a', cents: 100, price: '€ 1' }, plan({ wishes: ['licht', 'metaal'] }), {
        rightItem: true, warning: '', wishes: [{ meets: 'yes', quote: '1,2 kg' }, { meets: 'unknown', quote: '' }]
    });
    const known = judgeFromKnowledge(judged, [{ meets: 'no', why: 'weegt 2 kilo' }, { meets: 'yes', why: 'van magnesium' }]);
    assert.deepEqual(plain(known.map(({ meets, why }) => [meets, why ?? null])), [['yes', null], ['yes', null], ['yes', 'van magnesium']]);
});

test('says why each earlier choice drops out, with our own finding first', () => {
    const { judgeAssistantAd, droppedAssistantAds } = load();
    const ads = ['dear', 'plastic', 'behind', 'best'].map(id => ({ id, cents: id === 'dear' ? 50000 : 100, price: '€ 500' }));
    const results = ads.map(ad => judgeAssistantAd(ad, plan(), read(ad.id === 'best' ? 'yes' : 'unknown')));
    const compared = { best: [{ id: 'best' }], dropped: [{ id: 'plastic', reason: 'van kunststof' }, { id: 'dear', reason: 'x' }, { id: 'behind', reason: '' }] };
    assert.deepEqual(plain(droppedAssistantAds(results, compared, ads)).map(({ ad, reason, estimate }) => [ad.id, reason, Boolean(estimate)]), [
        ['dear', '€ 500 valt buiten je budget', false], ['plastic', 'van kunststof', true], ['behind', 'andere passen nu beter', false]
    ]);
});

test('calls one the cheapest only when it is, and never on a starting bid', () => {
    const { labelAssistantBest } = load();
    const labels = (second, label = 'Laagste prijs') => plain(labelAssistantBest([{ id: 'a', judged: [], met: 0 }, { id: 'b', label, judged: [], met: 0 }], [
        { ad: { id: 'a', cents: 200, fixedPrice: true } }, { ad: { id: 'b', ...second } }
    ])).map(choice => choice.label);
    assert.deepEqual(labels({ cents: 100, fixedPrice: true }), ['Beste keus', 'Voordeligste']);
    assert.deepEqual(labels({ cents: 100, fixedPrice: false }), ['Beste keus', '']);
    assert.deepEqual(labels({ cents: 300, fixedPrice: true }, 'Meeste geheugen'), ['Beste keus', 'Meeste geheugen']);
});

test('types an example letter by letter, and puts its slip right', () => {
    const { assistantTypingSteps, ASSISTANT_TEXT } = load();
    const shown = plain(assistantTypingSteps({ text: 'fiets', slip: 'fite' })).map(([text]) => text);
    assert.deepEqual(shown, ['f', 'fi', 'fit', 'fite', 'fit', 'fi', 'fie', 'fiet', 'fiets']);
    ASSISTANT_TEXT.typed.forEach(example => {
        const steps = assistantTypingSteps(example);
        assert.equal(steps.at(-1)[0], example.text);
        assert.ok(steps.every(([, pause]) => pause > 0));
    });
});

test('has every part and a text for every mood of the hedgehog', () => {
    const context = load();
    vm.runInContext(readFileSync(new URL('../content/assistant-art.js', import.meta.url), 'utf8'), context);
    Object.entries(context.CLEANPLAATS_ASSISTANT_HEDGEHOG).forEach(([mood, frames]) => {
        assert.equal(frames.length, 4, mood);
        frames.flat().forEach(([part]) => assert.ok(context.CLEANPLAATS_ASSISTANT_PARTS[part], `${mood}: ${part}`));
    });
    Object.keys(context.ASSISTANT_TEXT.hedgehog).forEach(mood => assert.ok(context.CLEANPLAATS_ASSISTANT_HEDGEHOG[mood], mood));
});

test('says where every ad went, in numbers that add up', () => {
    const { assistantRestCounts } = load();
    const results = Array.from({ length: 16 }, (_, id) => ({ ad: { id } }));
    const counts = plain(assistantRestCounts({ seen: 122, unread: 1, results }, results.slice(0, 3)));
    assert.deepEqual(counts, { found: 122, skipped: 105, unread: 1, read: 13, shown: 3 });
    assert.equal(counts.skipped + counts.unread + counts.read + counts.shown, counts.found);
});

test('keeps the last results for a day, with what was read', () => {
    const { writeAssistantLast, readAssistantLast } = load();
    const now = Date.now();
    const ad = { id: 'm1', title: 'ThinkPad', text: '16GB' };
    const session = {
        question: 'thinkpad', changes: ['geen plastic'], askedAt: now - 1000, foundAt: now, plan: plan(), pageParams: null, shown: [ad],
        outcome: { seen: 1, unread: 0, results: [{ ad, judged: [], met: 0, missed: 0 }], dropped: [], compared: null },
        searches: new Map([['x', [ad]]]), reads: new Map([['m1 laptop', { rightItem: true, warning: '', wishes: new Map([['16 GB', { meets: 'yes', quote: '16GB' }]]) }]])
    };
    const kept = writeAssistantLast(session);
    const last = readAssistantLast(kept, now + 60 * 1000);
    assert.equal(last.question, 'thinkpad');
    assert.deepEqual(plain(last.outcome), plain(session.outcome));
    assert.equal(last.reads.get('m1 laptop').wishes.get('16 GB').quote, '16GB');
    assert.equal(last.searches.size, 0);
    assert.equal(readAssistantLast(kept, now + 25 * 60 * 60 * 1000), null);
    assert.equal(readAssistantLast(undefined), null);
    assert.equal(readAssistantLast('kapot'), null);
});

test('puts an ad that leaves a must unsaid below those that say it, and never calls it the best', async () => {
    const wishes = ['2 stuks', 'met lades', 'met pootjes'];
    const wanted = plan({ maxPrice: null, wishes, musts: ['2 stuks'], compareOn: 'prijs' });
    const kept = [];
    const context = load({
        alertsApiFetch: (path, { body }) => {
            const { ads } = JSON.parse(body);
            kept.push(ads.map(({ id }) => id));
            return Promise.resolve({ best: ads.map(({ id }) => ({ id, reason: '', quotes: [], known: [], label: 'Mooi' })) });
        }
    });
    const ad = (id, ...meets) => context.judgeAssistantAd({ id, cents: 100, price: '€ 1' }, wanted, {
        rightItem: true, warning: '', wishes: meets.map(value => ({ meets: value, quote: value === 'yes' ? 'x' : '' }))
    });
    const run = async results => {
        const compared = await context.compareAssistantResults(results, { ...wanted }, [], new AbortController().signal);
        return plain(context.rankAssistantResults(results, compared).best.map(result => [result.ad.id, result.label, context.isAssistantFit(result)]));
    };
    const vague = ad('vague', 'unknown', 'yes', 'yes');
    const single = ad('single', 'no', 'yes', 'yes');
    assert.deepEqual(await run([vague, single, ad('pair', 'yes', 'yes', 'yes')]), [['pair', 'Beste keus', true], ['vague', 'Komt in de buurt', false]]);
    await run([vague, ad('pair', 'yes', 'yes', 'yes'), ad('other', 'yes', 'unknown', 'yes')]);
    assert.deepEqual(kept.at(-1), ['pair', 'other'], 'enough that say how many: only those are compared');
    assert.deepEqual(await run([vague, ad('bare', 'unknown', 'unknown', 'yes')]), [['vague', '', false], ['bare', '', false]], 'nothing that surely fits');
    assert.deepEqual(plain(context.rankAssistantResults([ad('half', 'yes', 'unknown', 'unknown'), vague, ad('pair', 'yes', 'yes', 'unknown')]).best.map(result => result.ad.id)), ['pair', 'vague', 'half']);
});
