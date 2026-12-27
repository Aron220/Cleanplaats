/**
 * The pixel drawings of the search assistant: the hedgehog, the things on its
 * shelf, and the small icons.
 *
 * Each drawing is { colour: path data } on a grid of whole pixels. The hedgehog
 * is put together from parts: every mood has four frames, and a frame is a list
 * of [part, right, down], drawn in that order. It stands on row 20, looks to
 * the right, and may reach over the 32 columns of its own place with what it
 * is busy with. See assistantHedgehog() in content/assistant.js.
 */
var CLEANPLAATS_ASSISTANT_PARTS = {
    body: { '#c58a5c': 'M9 5h1v1h-1zM12 5h1v1h-1zM15 5h1v1h-1zM6 6h1v1h-1zM18 6h1v1h-1zM4 8h1v1h-1zM12 8h1v1h-1zM8 9h1v1h-1zM2 10h1v1h-1zM6 12h1v1h-1zM10 12h1v1h-1zM14 12h1v1h-1zM1 13h1v1h-1zM4 15h1v1h-1zM8 15h1v1h-1zM12 15h1v1h-1zM1 16h1v1h-1z', '#8a5a3c': 'M9 6h2v1h-2zM12 6h2v1h-2zM15 6h2v1h-2zM6 7h2v1h-2zM9 7h8v1h-8zM18 7h2v1h-2zM7 8h5v1h-5zM13 8h7v1h-7zM4 9h4v1h-4zM9 9h4v1h-4zM14 9h6v1h-6zM3 10h1v1h-1zM5 10h4v1h-4zM10 10h4v1h-4zM15 10h6v1h-6zM3 11h7v1h-7zM11 11h11v1h-11zM4 12h2v1h-2zM7 12h3v1h-3zM11 12h3v1h-3zM15 12h7v1h-7zM2 13h5v1h-5zM8 13h3v1h-3zM12 13h3v1h-3zM16 13h6v1h-6zM2 14h6v1h-6zM9 14h3v1h-3zM13 14h3v1h-3zM17 14h5v1h-5zM3 15h1v1h-1zM5 15h3v1h-3zM9 15h3v1h-3zM13 15h9v1h-9zM2 16h3v1h-3zM6 16h3v1h-3zM10 16h3v1h-3zM14 16h8v1h-8zM2 17h4v1h-4zM7 17h3v1h-3zM11 17h3v1h-3zM15 17h7v1h-7zM4 18h18v1h-18z', '#5a3b2e': 'M13 9h1v1h-1zM9 10h1v1h-1zM14 10h1v1h-1zM10 11h1v1h-1zM7 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM8 14h1v1h-1zM12 14h1v1h-1zM16 14h1v1h-1zM5 16h1v1h-1zM9 16h1v1h-1zM13 16h1v1h-1zM6 17h1v1h-1zM10 17h1v1h-1zM14 17h1v1h-1z' },
    ear: { '#c58a5c': 'M15 9h2v1h-2zM15 10h2v1h-2z' },
    face: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h4v1h-4zM21 13h2v1h-2zM16 14h4v1h-4zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h3v1h-3zM16 16h6v1h-6zM16 17h7v1h-7zM17 18h5v1h-5z', '#33231f': 'M20 13h1v1h-1zM20 14h1v1h-1zM22 15h2v1h-2zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    blink: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h7v1h-7zM16 14h3v1h-3zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h3v1h-3zM16 16h6v1h-6zM16 17h7v1h-7zM17 18h5v1h-5z', '#33231f': 'M19 14h2v1h-2zM22 15h2v1h-2zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    happy: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h4v1h-4zM21 13h2v1h-2zM16 14h3v1h-3zM20 14h1v1h-1zM22 14h2v1h-2zM16 15h2v1h-2zM19 15h3v1h-3zM16 16h6v1h-6zM16 17h7v1h-7zM17 18h5v1h-5z', '#33231f': 'M20 13h1v1h-1zM19 14h1v1h-1zM21 14h1v1h-1zM22 15h2v1h-2zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    down: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h7v1h-7zM16 14h4v1h-4zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h1v1h-1zM21 15h1v1h-1zM16 16h6v1h-6zM16 17h7v1h-7zM17 18h5v1h-5z', '#33231f': 'M20 14h1v1h-1zM20 15h1v1h-1zM22 15h2v1h-2zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    worried: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h5v1h-5zM22 12h1v1h-1zM16 13h7v1h-7zM16 14h4v1h-4zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h3v1h-3zM16 16h6v1h-6zM16 17h7v1h-7zM17 18h5v1h-5z', '#33231f': 'M21 12h1v1h-1zM20 14h1v1h-1zM22 15h2v1h-2zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    stepA: { '#c58a5c': 'M7 19h2v1h-2zM18 19h2v1h-2zM7 20h2v1h-2zM18 20h2v1h-2z' },
    stepB: { '#c58a5c': 'M9 19h2v1h-2zM16 19h2v1h-2zM9 20h2v1h-2zM16 20h2v1h-2z' },
    peek: { '#c58a5c': 'M14 7h1v1h-1zM10 8h1v1h-1zM10 9h1v1h-1zM14 9h1v1h-1zM6 12h1v1h-1zM8 12h1v1h-1zM23 12h1v1h-1zM12 13h1v1h-1zM6 16h1v1h-1zM10 16h1v1h-1zM23 16h1v1h-1z', '#8a5a3c': 'M12 8h7v1h-7zM11 9h3v1h-3zM15 9h5v1h-5zM9 10h2v1h-2zM12 10h3v1h-3zM16 10h5v1h-5zM8 11h4v1h-4zM13 11h3v1h-3zM17 11h5v1h-5zM7 12h1v1h-1zM9 12h8v1h-8zM20 12h3v1h-3zM7 13h2v1h-2zM10 13h2v1h-2zM13 13h3v1h-3zM21 13h2v1h-2zM7 14h3v1h-3zM11 14h2v1h-2zM14 14h2v1h-2zM22 14h1v1h-1zM7 15h7v1h-7zM15 15h1v1h-1zM22 15h1v1h-1zM7 16h3v1h-3zM11 16h5v1h-5zM21 16h2v1h-2zM8 17h3v1h-3zM12 17h5v1h-5zM20 17h2v1h-2zM9 18h3v1h-3zM13 18h8v1h-8zM10 19h10v1h-10zM12 20h6v1h-6z', '#5a3b2e': 'M11 10h1v1h-1zM15 10h1v1h-1zM12 11h1v1h-1zM16 11h1v1h-1zM9 13h1v1h-1zM10 14h1v1h-1zM13 14h1v1h-1zM14 15h1v1h-1zM11 17h1v1h-1zM12 18h1v1h-1z', '#f6d9b8': 'M17 12h3v1h-3zM16 13h5v1h-5zM16 14h1v1h-1zM18 14h2v1h-2zM16 15h1v1h-1zM18 15h2v1h-2zM16 16h5v1h-5zM17 17h3v1h-3z', '#33231f': 'M17 14h1v1h-1zM20 14h2v1h-2zM17 15h1v1h-1zM20 15h2v1h-2z' },
    nap: { '#c58a5c': 'M14 7h1v1h-1zM10 8h1v1h-1zM10 9h1v1h-1zM14 9h1v1h-1zM6 12h1v1h-1zM8 12h1v1h-1zM23 12h1v1h-1zM12 13h1v1h-1zM6 16h1v1h-1zM10 16h1v1h-1zM23 16h1v1h-1z', '#8a5a3c': 'M12 8h7v1h-7zM11 9h3v1h-3zM15 9h5v1h-5zM9 10h2v1h-2zM12 10h3v1h-3zM16 10h5v1h-5zM8 11h4v1h-4zM13 11h3v1h-3zM17 11h5v1h-5zM7 12h1v1h-1zM9 12h8v1h-8zM20 12h3v1h-3zM7 13h2v1h-2zM10 13h2v1h-2zM13 13h3v1h-3zM21 13h2v1h-2zM7 14h3v1h-3zM11 14h2v1h-2zM14 14h2v1h-2zM22 14h1v1h-1zM7 15h7v1h-7zM15 15h1v1h-1zM22 15h1v1h-1zM7 16h3v1h-3zM11 16h5v1h-5zM21 16h2v1h-2zM8 17h3v1h-3zM12 17h5v1h-5zM20 17h2v1h-2zM9 18h3v1h-3zM13 18h8v1h-8zM10 19h10v1h-10zM12 20h6v1h-6z', '#5a3b2e': 'M11 10h1v1h-1zM15 10h1v1h-1zM12 11h1v1h-1zM16 11h1v1h-1zM9 13h1v1h-1zM10 14h1v1h-1zM13 14h1v1h-1zM14 15h1v1h-1zM11 17h1v1h-1zM12 18h1v1h-1z', '#f6d9b8': 'M17 12h3v1h-3zM16 13h5v1h-5zM16 14h4v1h-4zM18 15h2v1h-2zM16 16h5v1h-5zM17 17h3v1h-3z', '#33231f': 'M20 14h2v1h-2zM16 15h2v1h-2zM20 15h2v1h-2z' },
    tag: { '#fffaf5': 'M0 0h8v1h-8zM0 1h1v1h-1zM7 1h1v1h-1zM0 2h8v1h-8zM0 3h1v1h-1zM5 3h3v1h-3zM0 4h8v1h-8z', '#1f5e4b': 'M1 1h6v1h-6zM1 3h4v1h-4z' },
    star: { '#f0913f': 'M1 0h1v1h-1zM0 1h3v1h-3zM1 2h1v1h-1z' },
    dot: { '#f0913f': 'M0 0h1v1h-1z' },
    slip: { '#fffaf5': 'M0 0h6v1h-6zM0 1h1v1h-1zM5 1h1v1h-1zM0 2h6v1h-6z', '#b39c8c': 'M1 1h4v1h-4z' },
    page: { '#fffaf5': 'M0 0h9v1h-9zM0 1h1v1h-1zM8 1h1v1h-1zM0 2h9v1h-9zM0 3h1v1h-1zM8 3h1v1h-1zM0 4h9v1h-9zM0 5h1v1h-1zM8 5h1v1h-1zM0 6h9v1h-9zM0 7h1v1h-1zM6 7h3v1h-3zM0 8h9v1h-9z', '#b39c8c': 'M1 1h7v1h-7zM1 3h7v1h-7zM1 5h7v1h-7zM1 7h5v1h-5z' },
    line: { '#1f5e4b': 'M0 0h7v1h-7z' },
    z: { '#8f7d74': 'M0 0h4v1h-4zM2 1h1v1h-1zM1 2h1v1h-1zM0 3h4v1h-4z' },
    zz: { '#8f7d74': 'M0 0h4v1h-4zM2 1h1v1h-1zM1 2h1v1h-1zM0 3h4v1h-4z' },
    bubble: { '#fffaf5': 'M1 0h9v1h-9zM0 1h11v1h-11zM0 2h11v1h-11zM0 3h11v1h-11zM0 4h11v1h-11zM1 5h9v1h-9z' },
    trail: { '#fffaf5': 'M0 0h2v1h-2zM0 1h2v1h-2z' },
    dots: { '#f0913f': 'M0 0h2v1h-2zM0 1h2v1h-2z' },
    what: { '#f0913f': 'M1 0h2v1h-2zM0 1h1v1h-1zM3 1h1v1h-1zM2 2h1v1h-1zM1 3h1v1h-1zM1 5h1v1h-1z' },
    leaf: { '#3f8a70': 'M4 0h2v1h-2zM1 1h5v1h-5zM0 2h2v1h-2zM3 2h3v1h-3zM0 3h1v1h-1zM2 3h3v1h-3z', '#1f5e4b': 'M2 2h1v1h-1zM1 3h1v1h-1zM0 4h1v1h-1z' },
    apple: { '#1f5e4b': 'M3 0h1v1h-1zM2 1h1v1h-1z', '#c4622d': 'M1 2h4v1h-4zM0 3h6v1h-6zM0 4h6v1h-6zM0 5h6v1h-6zM1 6h4v1h-4z' },
    bite: { '#1f5e4b': 'M3 0h1v1h-1zM2 1h1v1h-1z', '#c4622d': 'M2 2h3v1h-3zM2 3h4v1h-4zM2 4h4v1h-4zM2 5h4v1h-4zM1 6h4v1h-4z', '#fffaf5': 'M1 3h1v1h-1zM0 4h2v1h-2zM1 5h1v1h-1z' },
    core: { '#1f5e4b': 'M3 0h1v1h-1zM2 1h1v1h-1z', '#c4622d': 'M1 2h4v1h-4zM1 6h4v1h-4z', '#fffaf5': 'M2 3h2v1h-2zM2 4h2v1h-2zM2 5h2v1h-2z' },
    plug: { '#c4622d': 'M5 0h3v1h-3zM5 1h3v1h-3zM5 2h3v1h-3zM5 3h3v1h-3zM0 4h8v1h-8z', '#33231f': 'M8 1h2v1h-2zM8 3h2v1h-2z' },
    socket: { '#fffaf5': 'M0 0h5v1h-5zM0 1h1v1h-1zM2 1h3v1h-3zM0 2h5v1h-5zM0 3h1v1h-1zM2 3h3v1h-3zM0 4h5v1h-5z', '#33231f': 'M1 1h1v1h-1zM1 3h1v1h-1z' }
};

var CLEANPLAATS_ASSISTANT_HEDGEHOG = {
    rest: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, -1]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0]]
    ],
    hello: [
        [['body', 0, 1], ['stepA', 0, 0], ['blink', 0, 1], ['ear', 0, 1]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, -1]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, -1]]
    ],
    think: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0], ['dots', 34, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0], ['dots', 34, 0]]
    ],
    sniff: [
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['ear', 0, 0]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 1], ['ear', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['ear', 0, 0]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 1], ['ear', 0, 0]]
    ],
    // The search without the slips: for the small panel, where nobody asked yet.
    sniff: [
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2]],
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2]]
    ],
    search: [
        [['slip', 26, 18], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['ear', 0, 0], ['slip', 7, 5], ['slip', 12, 6]],
        [['slip', 23, 18], ['body', 0, 0], ['stepB', 0, 0], ['down', 0, 1], ['ear', 0, 0], ['slip', 7, 5], ['slip', 12, 6]],
        [['slip', 20, 18], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['ear', 0, 0], ['slip', 7, 5], ['slip', 12, 6]],
        [['slip', 17, 18], ['body', 0, 0], ['stepB', 0, 0], ['down', 0, 1], ['ear', 0, 0], ['slip', 7, 5], ['slip', 12, 6]]
    ],
    read: [
        [['page', 25, 8], ['line', 26, 9], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['line', 26, 11], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['line', 26, 13], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['line', 26, 15], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0], ['ear', 0, 0]]
    ],
    compare: [
        [['page', 25, 8], ['page', 36, 8], ['line', 26, 9], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 26, 11], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 37, 9], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 37, 11], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0]]
    ],
    found: [
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, 0], ['tag', 6, 4], ['star', 24, 3]],
        [['body', 0, -1], ['stepA', 0, -1], ['happy', 0, -1], ['ear', 0, -1], ['tag', 6, 3], ['dot', 25, 4]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, 0], ['tag', 6, 4], ['star', 24, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, 0], ['tag', 6, 4], ['dot', 25, 4]]
    ],
    proud: [
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, 0], ['tag', 6, 4]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, 0], ['tag', 6, 4]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['ear', 0, -1], ['tag', 6, 4]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['tag', 6, 4]]
    ],
    nothing: [
        [['peek', 0, 0]],
        [['peek', 0, 0]],
        [['peek', 0, 0]],
        [['nap', 0, 0]]
    ],
    failed: [
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['ear', 0, 0], ['plug', 21, 16], ['socket', 34, 16], ['what', 27, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['ear', 0, 0], ['plug', 21, 16], ['socket', 34, 16], ['what', 27, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['ear', 0, 0], ['plug', 21, 16], ['socket', 34, 16], ['what', 27, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['plug', 21, 16], ['socket', 34, 16], ['what', 27, 3]]
    ],
    sleep: [
        [['nap', 0, 0], ['z', 23, 7], ['zz', 28, 1]],
        [['nap', 0, 0]],
        [['nap', 0, 0], ['z', 23, 7]],
        [['nap', 0, 0], ['z', 23, 7], ['zz', 28, 1]]
    ],
    leaf: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['leaf', 12, -4]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['leaf', 9, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['leaf', 8, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['leaf', 8, 3]]
    ],
    snack: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['apple', 25, 14]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['bite', 25, 14]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['ear', 0, 0], ['bite', 25, 14]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0], ['ear', 0, 0], ['core', 25, 14]]
    ]
};

var CLEANPLAATS_ASSISTANT_PROPS = {
    laptop: { '#33231f': 'M5 0h18v1h-18zM4 1h1v1h-1zM23 1h1v1h-1zM4 2h1v1h-1zM23 2h1v1h-1zM4 3h1v1h-1zM23 3h1v1h-1zM4 4h1v1h-1zM23 4h1v1h-1zM4 5h1v1h-1zM23 5h1v1h-1zM4 6h1v1h-1zM23 6h1v1h-1zM4 7h1v1h-1zM23 7h1v1h-1zM4 8h1v1h-1zM23 8h1v1h-1zM4 9h1v1h-1zM23 9h1v1h-1zM4 10h1v1h-1zM23 10h1v1h-1zM4 11h1v1h-1zM23 11h1v1h-1zM4 12h1v1h-1zM23 12h1v1h-1zM4 13h20v1h-20zM5 15h1v1h-1zM7 15h1v1h-1zM9 15h1v1h-1zM11 15h1v1h-1zM13 15h1v1h-1zM15 15h1v1h-1zM17 15h1v1h-1zM19 15h1v1h-1zM21 15h1v1h-1zM11 16h6v1h-6zM1 18h26v1h-26z', '#5a4038': 'M5 1h18v1h-18zM5 2h18v1h-18zM5 3h2v1h-2zM15 3h8v1h-8zM5 4h2v1h-2zM15 4h8v1h-8zM5 5h18v1h-18zM5 6h2v1h-2zM20 6h3v1h-3zM5 7h2v1h-2zM20 7h3v1h-3zM5 8h18v1h-18zM5 9h2v1h-2zM12 9h11v1h-11zM5 10h2v1h-2zM12 10h11v1h-11zM5 11h18v1h-18zM5 12h18v1h-18z', '#f0913f': 'M7 3h8v1h-8zM7 4h8v1h-8z', '#fabd7c': 'M7 6h13v1h-13zM7 7h13v1h-13z', '#7fb09b': 'M7 9h5v1h-5zM7 10h5v1h-5z', '#6b5349': 'M4 14h20v1h-20zM3 15h2v1h-2zM6 15h1v1h-1zM8 15h1v1h-1zM10 15h1v1h-1zM12 15h1v1h-1zM14 15h1v1h-1zM16 15h1v1h-1zM18 15h1v1h-1zM20 15h1v1h-1zM22 15h3v1h-3zM2 16h9v1h-9zM17 16h9v1h-9zM1 17h26v1h-26z' },
    chair: { '#c4622d': 'M0 0h1v1h-1zM0 1h1v1h-1zM0 2h1v1h-1zM0 3h1v1h-1zM0 4h6v1h-6zM0 5h1v1h-1zM5 5h1v1h-1zM0 6h1v1h-1zM5 6h1v1h-1zM0 7h1v1h-1zM5 7h1v1h-1z' }
};

// Drawn in the text's own colour; [width, height, path].
var CLEANPLAATS_ASSISTANT_ICONS = {
    arrow: [10, 7, 'M6 0h1v1h-1zM7 1h1v1h-1zM8 2h1v1h-1zM0 3h10v1h-10zM8 4h1v1h-1zM7 5h1v1h-1zM6 6h1v1h-1z'],
    close: [9, 7, 'M0 0h2v1h-2zM7 0h2v1h-2zM1 1h2v1h-2zM6 1h2v1h-2zM2 2h2v1h-2zM5 2h2v1h-2zM3 3h3v1h-3zM2 4h2v1h-2zM5 4h2v1h-2zM1 5h2v1h-2zM6 5h2v1h-2zM0 6h2v1h-2zM7 6h2v1h-2z'],
    check: [8, 6, 'M7 0h1v1h-1zM6 1h2v1h-2zM0 2h1v1h-1zM5 2h2v1h-2zM0 3h2v1h-2zM4 3h2v1h-2zM1 4h4v1h-4zM2 5h2v1h-2z'],
    question: [6, 7, 'M1 0h4v1h-4zM0 1h2v1h-2zM4 1h2v1h-2zM4 2h2v1h-2zM3 3h2v1h-2zM2 4h2v1h-2zM2 6h2v1h-2z'],
    bell: [9, 9, 'M4 0h1v1h-1zM2 1h5v1h-5zM1 2h2v1h-2zM6 2h2v1h-2zM1 3h1v1h-1zM7 3h1v1h-1zM1 4h1v1h-1zM7 4h1v1h-1zM1 5h1v1h-1zM7 5h1v1h-1zM0 6h2v1h-2zM7 6h2v1h-2zM0 7h9v1h-9zM3 8h3v1h-3z'],
    down: [9, 5, 'M0 0h2v1h-2zM7 0h2v1h-2zM1 1h2v1h-2zM6 1h2v1h-2zM2 2h2v1h-2zM5 2h2v1h-2zM3 3h3v1h-3zM4 4h1v1h-1z'],
    cross: [5, 5, 'M0 0h1v1h-1zM4 0h1v1h-1zM1 1h1v1h-1zM3 1h1v1h-1zM2 2h1v1h-1zM1 3h1v1h-1zM3 3h1v1h-1zM0 4h1v1h-1zM4 4h1v1h-1z']
};
