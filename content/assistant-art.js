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
    rearing: { '#c58a5c': 'M16 4h1v1h-1zM10 5h1v1h-1zM13 5h2v1h-2zM16 5h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM16 6h1v1h-1zM19 6h1v1h-1zM12 7h1v1h-1zM15 7h1v1h-1zM6 8h1v1h-1zM8 8h1v1h-1zM11 8h1v1h-1zM14 8h1v1h-1zM18 8h1v1h-1zM21 8h1v1h-1zM7 9h1v1h-1zM10 9h1v1h-1zM17 9h1v1h-1zM20 9h1v1h-1zM4 10h1v1h-1zM6 10h1v1h-1zM9 10h1v1h-1zM13 10h1v1h-1zM16 10h1v1h-1zM19 10h1v1h-1zM5 11h1v1h-1zM12 11h1v1h-1zM15 11h1v1h-1zM22 11h1v1h-1zM3 12h2v1h-2zM8 12h1v1h-1zM11 12h1v1h-1zM14 12h1v1h-1zM18 12h1v1h-1zM21 12h1v1h-1zM3 13h1v1h-1zM7 13h1v1h-1zM10 13h1v1h-1zM17 13h1v1h-1zM20 13h1v1h-1zM2 14h1v1h-1zM6 14h1v1h-1zM9 14h1v1h-1zM13 14h1v1h-1zM16 14h1v1h-1zM19 14h1v1h-1zM5 15h1v1h-1zM12 15h1v1h-1zM15 15h1v1h-1zM2 16h1v1h-1zM4 16h1v1h-1zM8 16h1v1h-1zM11 16h1v1h-1zM7 17h1v1h-1z', '#86553a': 'M15 5h1v1h-1zM9 6h1v1h-1zM11 6h1v1h-1zM13 6h1v1h-1zM15 6h1v1h-1zM11 7h1v1h-1zM14 7h1v1h-1zM18 7h1v1h-1zM7 8h1v1h-1zM10 8h1v1h-1zM17 8h1v1h-1zM20 8h1v1h-1zM6 9h1v1h-1zM9 9h1v1h-1zM13 9h1v1h-1zM16 9h1v1h-1zM19 9h1v1h-1zM5 10h1v1h-1zM12 10h1v1h-1zM15 10h1v1h-1zM22 10h1v1h-1zM4 11h1v1h-1zM8 11h1v1h-1zM11 11h1v1h-1zM14 11h1v1h-1zM18 11h1v1h-1zM21 11h1v1h-1zM7 12h1v1h-1zM10 12h1v1h-1zM17 12h1v1h-1zM20 12h1v1h-1zM6 13h1v1h-1zM9 13h1v1h-1zM13 13h1v1h-1zM16 13h1v1h-1zM19 13h1v1h-1zM5 14h1v1h-1zM12 14h1v1h-1zM15 14h1v1h-1zM4 15h1v1h-1zM8 15h1v1h-1zM11 15h1v1h-1zM14 15h1v1h-1zM18 15h1v1h-1zM3 16h1v1h-1zM7 16h1v1h-1zM10 16h1v1h-1zM6 17h1v1h-1z', '#5a3b2e': 'M14 6h1v1h-1zM17 6h2v1h-2zM9 7h2v1h-2zM13 7h1v1h-1zM16 7h2v1h-2zM19 7h2v1h-2zM9 8h1v1h-1zM12 8h2v1h-2zM15 8h2v1h-2zM19 8h1v1h-1zM8 9h1v1h-1zM11 9h2v1h-2zM14 9h2v1h-2zM18 9h1v1h-1zM21 9h1v1h-1zM7 10h2v1h-2zM10 10h2v1h-2zM14 10h1v1h-1zM17 10h2v1h-2zM20 10h2v1h-2zM6 11h2v1h-2zM9 11h2v1h-2zM13 11h1v1h-1zM16 11h2v1h-2zM19 11h2v1h-2zM5 12h2v1h-2zM9 12h1v1h-1zM12 12h2v1h-2zM15 12h2v1h-2zM19 12h1v1h-1zM22 12h1v1h-1zM4 13h2v1h-2zM8 13h1v1h-1zM11 13h2v1h-2zM14 13h2v1h-2zM18 13h1v1h-1zM21 13h2v1h-2zM3 14h2v1h-2zM7 14h2v1h-2zM10 14h2v1h-2zM14 14h1v1h-1zM17 14h2v1h-2zM20 14h2v1h-2zM3 15h1v1h-1zM6 15h2v1h-2zM9 15h2v1h-2zM13 15h1v1h-1zM16 15h2v1h-2zM19 15h2v1h-2zM5 16h2v1h-2zM9 16h1v1h-1zM12 16h7v1h-7zM4 17h2v1h-2zM8 17h6v1h-6zM5 18h4v1h-4z' },
    rearFace: { '#f6d9b8': 'M18 6h3v1h-3zM17 7h5v1h-5zM16 8h7v1h-7zM16 9h4v1h-4zM21 9h2v1h-2zM16 10h3v1h-3zM20 10h1v1h-1zM22 10h2v1h-2zM16 11h2v1h-2zM19 11h4v1h-4zM16 12h6v1h-6zM16 13h8v1h-8zM17 14h6v1h-6z', '#33231f': 'M20 9h1v1h-1zM19 10h1v1h-1zM21 10h1v1h-1zM23 11h2v1h-2zM22 12h3v1h-3z', '#eda184': 'M18 11h1v1h-1z' },
    rearFoot: { '#c58a5c': 'M7 19h2v1h-2zM7 20h2v1h-2z' },
    armUp: { '#c58a5c': 'M26 7h1v1h-1zM28 7h1v1h-1zM30 7h1v1h-1zM26 8h5v1h-5zM26 9h5v1h-5zM26 10h5v1h-5zM27 11h3v1h-3zM27 12h3v1h-3zM27 13h2v1h-2zM25 14h3v1h-3zM23 15h4v1h-4zM23 16h3v1h-3z', '#86553a': 'M26 13h1v1h-1zM24 14h1v1h-1zM22 15h1v1h-1zM22 16h1v1h-1zM23 17h2v1h-2z' },
    armOut: { '#c58a5c': 'M27 9h1v1h-1zM29 9h1v1h-1zM27 10h4v1h-4zM27 11h5v1h-5zM28 12h4v1h-4zM26 13h4v1h-4zM25 14h4v1h-4zM24 15h4v1h-4zM22 16h4v1h-4zM22 17h3v1h-3z', '#86553a': 'M23 15h1v1h-1zM21 16h1v1h-1zM21 17h1v1h-1zM22 18h2v1h-2z' },
    body: { '#c58a5c': 'M10 6h1v1h-1zM13 6h1v1h-1zM16 6h1v1h-1zM10 7h1v1h-1zM12 7h1v1h-1zM14 7h1v1h-1zM16 7h1v1h-1zM6 8h1v1h-1zM8 8h1v1h-1zM12 8h1v1h-1zM16 8h1v1h-1zM7 9h1v1h-1zM11 9h1v1h-1zM15 9h1v1h-1zM19 9h1v1h-1zM4 10h1v1h-1zM6 10h1v1h-1zM10 10h1v1h-1zM14 10h1v1h-1zM18 10h1v1h-1zM5 11h1v1h-1zM9 11h1v1h-1zM13 11h1v1h-1zM17 11h1v1h-1zM21 11h1v1h-1zM3 12h2v1h-2zM8 12h1v1h-1zM12 12h1v1h-1zM16 12h1v1h-1zM20 12h1v1h-1zM3 13h1v1h-1zM7 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM19 13h1v1h-1zM2 14h1v1h-1zM6 14h1v1h-1zM10 14h1v1h-1zM14 14h1v1h-1zM18 14h1v1h-1zM22 14h1v1h-1zM5 15h1v1h-1zM9 15h1v1h-1zM13 15h1v1h-1zM17 15h1v1h-1zM21 15h1v1h-1zM2 16h1v1h-1zM4 16h1v1h-1zM8 16h1v1h-1zM12 16h1v1h-1zM16 16h1v1h-1zM20 16h1v1h-1zM7 17h1v1h-1zM11 17h1v1h-1zM15 17h1v1h-1zM19 17h1v1h-1z', '#86553a': 'M9 7h1v1h-1zM11 7h1v1h-1zM13 7h1v1h-1zM15 7h1v1h-1zM7 8h1v1h-1zM11 8h1v1h-1zM15 8h1v1h-1zM6 9h1v1h-1zM10 9h1v1h-1zM14 9h1v1h-1zM18 9h1v1h-1zM5 10h1v1h-1zM9 10h1v1h-1zM13 10h1v1h-1zM17 10h1v1h-1zM4 11h1v1h-1zM8 11h1v1h-1zM12 11h1v1h-1zM16 11h1v1h-1zM20 11h1v1h-1zM7 12h1v1h-1zM11 12h1v1h-1zM15 12h1v1h-1zM19 12h1v1h-1zM6 13h1v1h-1zM10 13h1v1h-1zM14 13h1v1h-1zM18 13h1v1h-1zM22 13h1v1h-1zM5 14h1v1h-1zM9 14h1v1h-1zM13 14h1v1h-1zM17 14h1v1h-1zM21 14h1v1h-1zM4 15h1v1h-1zM8 15h1v1h-1zM12 15h1v1h-1zM16 15h1v1h-1zM20 15h1v1h-1zM3 16h1v1h-1zM7 16h1v1h-1zM11 16h1v1h-1zM15 16h1v1h-1zM19 16h1v1h-1zM6 17h1v1h-1zM10 17h1v1h-1zM14 17h1v1h-1zM18 17h1v1h-1z', '#5a3b2e': 'M9 8h2v1h-2zM13 8h2v1h-2zM17 8h2v1h-2zM8 9h2v1h-2zM12 9h2v1h-2zM16 9h2v1h-2zM7 10h2v1h-2zM11 10h2v1h-2zM15 10h2v1h-2zM19 10h2v1h-2zM6 11h2v1h-2zM10 11h2v1h-2zM14 11h2v1h-2zM18 11h2v1h-2zM5 12h2v1h-2zM9 12h2v1h-2zM13 12h2v1h-2zM17 12h2v1h-2zM21 12h1v1h-1zM4 13h2v1h-2zM8 13h2v1h-2zM12 13h2v1h-2zM16 13h2v1h-2zM20 13h2v1h-2zM3 14h2v1h-2zM7 14h2v1h-2zM11 14h2v1h-2zM15 14h2v1h-2zM19 14h2v1h-2zM3 15h1v1h-1zM6 15h2v1h-2zM10 15h2v1h-2zM14 15h2v1h-2zM18 15h2v1h-2zM22 15h1v1h-1zM5 16h2v1h-2zM9 16h2v1h-2zM13 16h2v1h-2zM17 16h2v1h-2zM21 16h2v1h-2zM4 17h2v1h-2zM8 17h2v1h-2zM12 17h2v1h-2zM16 17h2v1h-2zM20 17h2v1h-2zM5 18h16v1h-16z' },
    face: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h4v1h-4zM21 13h2v1h-2zM16 14h4v1h-4zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h4v1h-4zM16 16h7v1h-7zM16 17h8v1h-8zM17 18h6v1h-6z', '#33231f': 'M20 13h1v1h-1zM20 14h1v1h-1zM23 15h2v1h-2zM23 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    blink: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h7v1h-7zM16 14h3v1h-3zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h4v1h-4zM16 16h7v1h-7zM16 17h8v1h-8zM17 18h6v1h-6z', '#33231f': 'M19 14h2v1h-2zM23 15h2v1h-2zM23 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    happy: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h4v1h-4zM21 13h2v1h-2zM16 14h3v1h-3zM20 14h1v1h-1zM22 14h2v1h-2zM16 15h2v1h-2zM19 15h4v1h-4zM16 16h6v1h-6zM16 17h8v1h-8zM17 18h6v1h-6z', '#33231f': 'M20 13h1v1h-1zM19 14h1v1h-1zM21 14h1v1h-1zM23 15h2v1h-2zM22 16h3v1h-3z', '#eda184': 'M18 15h1v1h-1z' },
    down: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h7v1h-7zM16 13h7v1h-7zM16 14h8v1h-8zM16 15h2v1h-2zM19 15h1v1h-1zM22 15h1v1h-1zM16 16h7v1h-7zM16 17h8v1h-8zM17 18h6v1h-6z', '#eda184': 'M18 15h1v1h-1z', '#33231f': 'M20 15h2v1h-2zM23 15h2v1h-2zM23 16h2v1h-2z' },
    worried: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h5v1h-5zM16 12h5v1h-5zM22 12h1v1h-1zM16 13h4v1h-4zM21 13h2v1h-2zM16 14h4v1h-4zM21 14h3v1h-3zM16 15h2v1h-2zM19 15h4v1h-4zM16 16h7v1h-7zM16 17h4v1h-4zM22 17h2v1h-2zM17 18h6v1h-6z', '#33231f': 'M21 12h1v1h-1zM20 13h1v1h-1zM20 14h1v1h-1zM23 15h2v1h-2zM23 16h2v1h-2zM20 17h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    yawn: { '#f6d9b8': 'M18 10h3v1h-3zM17 11h7v1h-7zM16 12h2v1h-2zM20 12h6v1h-6zM16 13h9v1h-9zM16 14h6v1h-6zM16 15h2v1h-2zM19 15h3v1h-3zM16 16h6v1h-6zM16 17h9v1h-9zM17 18h6v1h-6z', '#33231f': 'M23 10h2v1h-2zM24 11h2v1h-2zM18 12h2v1h-2z', '#c4622d': 'M22 14h2v1h-2zM22 15h3v1h-3zM22 16h2v1h-2z', '#eda184': 'M18 15h1v1h-1z' },
    stepA: { '#c58a5c': 'M7 19h2v1h-2zM18 19h2v1h-2zM7 20h2v1h-2zM18 20h2v1h-2z' },
    stepB: { '#c58a5c': 'M9 19h2v1h-2zM16 19h2v1h-2zM9 20h2v1h-2zM16 20h2v1h-2z' },
    peek: { '#c58a5c': 'M14 7h1v1h-1zM10 8h1v1h-1zM13 8h1v1h-1zM17 8h2v1h-2zM12 9h1v1h-1zM16 9h1v1h-1zM11 10h1v1h-1zM15 10h1v1h-1zM19 10h1v1h-1zM10 11h1v1h-1zM14 11h1v1h-1zM18 11h1v1h-1zM6 12h1v1h-1zM9 12h1v1h-1zM13 12h1v1h-1zM21 12h1v1h-1zM23 12h1v1h-1zM8 13h1v1h-1zM12 13h1v1h-1zM7 14h1v1h-1zM11 14h1v1h-1zM15 14h1v1h-1zM10 15h1v1h-1zM14 15h1v1h-1zM22 15h1v1h-1zM6 16h1v1h-1zM9 16h1v1h-1zM13 16h1v1h-1zM21 16h1v1h-1zM23 16h1v1h-1zM8 17h1v1h-1zM12 17h1v1h-1zM16 17h1v1h-1zM11 18h1v1h-1zM15 18h1v1h-1zM19 18h1v1h-1zM10 19h1v1h-1zM14 19h1v1h-1zM18 19h1v1h-1zM13 20h1v1h-1zM17 20h1v1h-1z', '#86553a': 'M12 8h1v1h-1zM16 8h1v1h-1zM11 9h1v1h-1zM15 9h1v1h-1zM19 9h1v1h-1zM10 10h1v1h-1zM14 10h1v1h-1zM18 10h1v1h-1zM9 11h1v1h-1zM13 11h1v1h-1zM17 11h1v1h-1zM21 11h1v1h-1zM8 12h1v1h-1zM12 12h1v1h-1zM16 12h1v1h-1zM20 12h1v1h-1zM7 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM10 14h1v1h-1zM14 14h1v1h-1zM22 14h1v1h-1zM9 15h1v1h-1zM13 15h1v1h-1zM8 16h1v1h-1zM12 16h1v1h-1zM11 17h1v1h-1zM15 17h1v1h-1zM10 18h1v1h-1zM14 18h1v1h-1zM18 18h1v1h-1zM13 19h1v1h-1zM17 19h1v1h-1zM12 20h1v1h-1zM16 20h1v1h-1z', '#5a3b2e': 'M14 8h2v1h-2zM10 9h1v1h-1zM13 9h2v1h-2zM17 9h2v1h-2zM9 10h1v1h-1zM12 10h2v1h-2zM16 10h2v1h-2zM20 10h1v1h-1zM8 11h1v1h-1zM11 11h2v1h-2zM15 11h2v1h-2zM19 11h2v1h-2zM7 12h1v1h-1zM10 12h2v1h-2zM14 12h2v1h-2zM22 12h1v1h-1zM9 13h2v1h-2zM13 13h2v1h-2zM21 13h2v1h-2zM8 14h2v1h-2zM12 14h2v1h-2zM7 15h2v1h-2zM11 15h2v1h-2zM15 15h1v1h-1zM7 16h1v1h-1zM10 16h2v1h-2zM14 16h2v1h-2zM22 16h1v1h-1zM9 17h2v1h-2zM13 17h2v1h-2zM21 17h1v1h-1zM9 18h1v1h-1zM12 18h2v1h-2zM16 18h2v1h-2zM20 18h1v1h-1zM11 19h2v1h-2zM15 19h2v1h-2zM19 19h1v1h-1zM14 20h2v1h-2z', '#f6d9b8': 'M17 12h3v1h-3zM16 13h5v1h-5zM16 14h2v1h-2zM19 14h2v1h-2zM16 15h2v1h-2zM19 15h1v1h-1zM17 16h4v1h-4zM17 17h3v1h-3z', '#33231f': 'M18 14h1v1h-1zM21 14h1v1h-1zM18 15h1v1h-1zM20 15h2v1h-2zM20 17h1v1h-1z', '#eda184': 'M16 16h1v1h-1z' },
    wide: { '#c58a5c': 'M14 7h1v1h-1zM10 8h1v1h-1zM13 8h1v1h-1zM17 8h2v1h-2zM12 9h1v1h-1zM16 9h1v1h-1zM11 10h1v1h-1zM15 10h1v1h-1zM19 10h1v1h-1zM10 11h1v1h-1zM14 11h1v1h-1zM18 11h1v1h-1zM6 12h1v1h-1zM9 12h1v1h-1zM13 12h1v1h-1zM21 12h1v1h-1zM23 12h1v1h-1zM8 13h1v1h-1zM12 13h1v1h-1zM7 14h1v1h-1zM11 14h1v1h-1zM15 14h1v1h-1zM10 15h1v1h-1zM14 15h1v1h-1zM22 15h1v1h-1zM6 16h1v1h-1zM9 16h1v1h-1zM13 16h1v1h-1zM21 16h1v1h-1zM23 16h1v1h-1zM8 17h1v1h-1zM12 17h1v1h-1zM16 17h1v1h-1zM11 18h1v1h-1zM15 18h1v1h-1zM19 18h1v1h-1zM10 19h1v1h-1zM14 19h1v1h-1zM18 19h1v1h-1zM13 20h1v1h-1zM17 20h1v1h-1z', '#86553a': 'M12 8h1v1h-1zM16 8h1v1h-1zM11 9h1v1h-1zM15 9h1v1h-1zM19 9h1v1h-1zM10 10h1v1h-1zM14 10h1v1h-1zM18 10h1v1h-1zM9 11h1v1h-1zM13 11h1v1h-1zM17 11h1v1h-1zM21 11h1v1h-1zM8 12h1v1h-1zM12 12h1v1h-1zM16 12h1v1h-1zM20 12h1v1h-1zM7 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM10 14h1v1h-1zM14 14h1v1h-1zM22 14h1v1h-1zM9 15h1v1h-1zM13 15h1v1h-1zM8 16h1v1h-1zM12 16h1v1h-1zM11 17h1v1h-1zM15 17h1v1h-1zM10 18h1v1h-1zM14 18h1v1h-1zM18 18h1v1h-1zM13 19h1v1h-1zM17 19h1v1h-1zM12 20h1v1h-1zM16 20h1v1h-1z', '#5a3b2e': 'M14 8h2v1h-2zM10 9h1v1h-1zM13 9h2v1h-2zM17 9h2v1h-2zM9 10h1v1h-1zM12 10h2v1h-2zM16 10h2v1h-2zM20 10h1v1h-1zM8 11h1v1h-1zM11 11h2v1h-2zM15 11h2v1h-2zM19 11h2v1h-2zM7 12h1v1h-1zM10 12h2v1h-2zM14 12h2v1h-2zM22 12h1v1h-1zM9 13h2v1h-2zM13 13h2v1h-2zM21 13h2v1h-2zM8 14h2v1h-2zM12 14h2v1h-2zM7 15h2v1h-2zM11 15h2v1h-2zM15 15h1v1h-1zM7 16h1v1h-1zM10 16h2v1h-2zM14 16h2v1h-2zM22 16h1v1h-1zM9 17h2v1h-2zM13 17h2v1h-2zM21 17h1v1h-1zM9 18h1v1h-1zM12 18h2v1h-2zM16 18h2v1h-2zM20 18h1v1h-1zM11 19h2v1h-2zM15 19h2v1h-2zM19 19h1v1h-1zM14 20h2v1h-2z', '#f6d9b8': 'M17 12h3v1h-3zM16 13h5v1h-5zM17 14h3v1h-3zM17 15h3v1h-3zM17 16h4v1h-4zM17 17h3v1h-3z', '#33231f': 'M16 14h1v1h-1zM20 14h2v1h-2zM16 15h1v1h-1zM20 15h2v1h-2zM20 17h1v1h-1z', '#eda184': 'M16 16h1v1h-1z' },
    nap: { '#c58a5c': 'M14 7h1v1h-1zM10 8h1v1h-1zM13 8h1v1h-1zM17 8h2v1h-2zM12 9h1v1h-1zM16 9h1v1h-1zM11 10h1v1h-1zM15 10h1v1h-1zM19 10h1v1h-1zM10 11h1v1h-1zM14 11h1v1h-1zM18 11h1v1h-1zM6 12h1v1h-1zM9 12h1v1h-1zM13 12h1v1h-1zM21 12h1v1h-1zM23 12h1v1h-1zM8 13h1v1h-1zM12 13h1v1h-1zM7 14h1v1h-1zM11 14h1v1h-1zM15 14h1v1h-1zM10 15h1v1h-1zM14 15h1v1h-1zM22 15h1v1h-1zM6 16h1v1h-1zM9 16h1v1h-1zM13 16h1v1h-1zM21 16h1v1h-1zM23 16h1v1h-1zM8 17h1v1h-1zM12 17h1v1h-1zM16 17h1v1h-1zM11 18h1v1h-1zM15 18h1v1h-1zM19 18h1v1h-1zM10 19h1v1h-1zM14 19h1v1h-1zM18 19h1v1h-1zM13 20h1v1h-1zM17 20h1v1h-1z', '#86553a': 'M12 8h1v1h-1zM16 8h1v1h-1zM11 9h1v1h-1zM15 9h1v1h-1zM19 9h1v1h-1zM10 10h1v1h-1zM14 10h1v1h-1zM18 10h1v1h-1zM9 11h1v1h-1zM13 11h1v1h-1zM17 11h1v1h-1zM21 11h1v1h-1zM8 12h1v1h-1zM12 12h1v1h-1zM16 12h1v1h-1zM20 12h1v1h-1zM7 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM10 14h1v1h-1zM14 14h1v1h-1zM22 14h1v1h-1zM9 15h1v1h-1zM13 15h1v1h-1zM8 16h1v1h-1zM12 16h1v1h-1zM11 17h1v1h-1zM15 17h1v1h-1zM10 18h1v1h-1zM14 18h1v1h-1zM18 18h1v1h-1zM13 19h1v1h-1zM17 19h1v1h-1zM12 20h1v1h-1zM16 20h1v1h-1z', '#5a3b2e': 'M14 8h2v1h-2zM10 9h1v1h-1zM13 9h2v1h-2zM17 9h2v1h-2zM9 10h1v1h-1zM12 10h2v1h-2zM16 10h2v1h-2zM20 10h1v1h-1zM8 11h1v1h-1zM11 11h2v1h-2zM15 11h2v1h-2zM19 11h2v1h-2zM7 12h1v1h-1zM10 12h2v1h-2zM14 12h2v1h-2zM22 12h1v1h-1zM9 13h2v1h-2zM13 13h2v1h-2zM21 13h2v1h-2zM8 14h2v1h-2zM12 14h2v1h-2zM7 15h2v1h-2zM11 15h2v1h-2zM15 15h1v1h-1zM7 16h1v1h-1zM10 16h2v1h-2zM14 16h2v1h-2zM22 16h1v1h-1zM9 17h2v1h-2zM13 17h2v1h-2zM21 17h1v1h-1zM9 18h1v1h-1zM12 18h2v1h-2zM16 18h2v1h-2zM20 18h1v1h-1zM11 19h2v1h-2zM15 19h2v1h-2zM19 19h1v1h-1zM14 20h2v1h-2z', '#f6d9b8': 'M17 12h3v1h-3zM16 13h5v1h-5zM16 14h4v1h-4zM16 15h1v1h-1zM19 15h1v1h-1zM17 16h4v1h-4zM17 17h3v1h-3z', '#33231f': 'M20 14h2v1h-2zM17 15h2v1h-2zM20 15h2v1h-2zM20 17h1v1h-1z', '#eda184': 'M16 16h1v1h-1z' },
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
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]],
        [['body', 0, 1], ['stepA', 0, 0], ['face', 0, 1]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0]]
    ],
    think: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0], ['dots', 34, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['trail', 24, 6], ['bubble', 26, -2], ['dots', 28, 0], ['dots', 31, 0], ['dots', 34, 0]]
    ],
    // The search without the slips: for the small panel, where nobody asked yet.
    sniff: [
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2]],
        [['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1]],
        [['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2]]
    ],
    search: [
        [['slip', 26, 18], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['slip', 5, 5], ['slip', 10, 4]],
        [['slip', 23, 18], ['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2], ['slip', 5, 6], ['slip', 10, 5]],
        [['slip', 20, 18], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 1], ['slip', 5, 5], ['slip', 10, 4]],
        [['slip', 17, 18], ['body', 0, 0], ['stepB', 0, 0], ['down', 0, 2], ['slip', 5, 6], ['slip', 10, 5]]
    ],
    read: [
        [['page', 25, 8], ['line', 26, 9], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]],
        [['page', 25, 8], ['line', 26, 11], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]],
        [['page', 25, 8], ['line', 26, 13], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0]],
        [['page', 25, 8], ['line', 26, 15], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0]]
    ],
    compare: [
        [['page', 25, 8], ['page', 36, 8], ['line', 26, 9], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 26, 11], ['body', 0, 0], ['stepA', 0, 0], ['down', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 37, 9], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]],
        [['page', 25, 8], ['page', 36, 8], ['line', 37, 11], ['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0]]
    ],
    found: [
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['tag', 6, 4], ['star', 24, 3], ['dot', 2, 6]],
        [['body', 0, -2], ['stepA', 0, -2], ['happy', 0, -2], ['tag', 6, 2], ['dot', 25, 4], ['star', 1, 5]],
        [['body', 0, -2], ['stepA', 0, -2], ['happy', 0, -2], ['tag', 6, 2], ['star', 24, 3], ['dot', 2, 6]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['tag', 6, 4], ['dot', 25, 4], ['star', 1, 5]]
    ],
    proud: [
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0]],
        [['body', 0, 1], ['stepA', 0, 0], ['happy', 0, 1]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0]]
    ],
    nothing: [
        [['peek', 0, 0]],
        [['peek', 0, 0]],
        [['wide', 0, 0]],
        [['nap', 0, 0]]
    ],
    failed: [
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['plug', 20, 16], ['socket', 33, 16], ['what', 27, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['plug', 20, 16], ['socket', 33, 16], ['what', 27, 2]],
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['plug', 21, 16], ['socket', 33, 16], ['what', 27, 3]],
        [['body', 0, 0], ['stepA', 0, 0], ['worried', 0, 0], ['plug', 20, 16], ['socket', 33, 16], ['what', 27, 2]]
    ],
    sleep: [
        [['nap', 0, 0], ['z', 23, 7], ['zz', 28, 1]],
        [['nap', 0, 0]],
        [['nap', 0, 0], ['z', 23, 7]],
        [['nap', 0, 0], ['z', 23, 7], ['zz', 28, 1]]
    ],
    wave: [
        [['rearing', 0, 0], ['rearFoot', 0, 0], ['rearFace', 0, 0], ['armUp', 0, 0]],
        [['rearing', 0, 0], ['rearFoot', 0, 0], ['rearFace', 0, 0], ['armOut', 0, 0]],
        [['rearing', 0, 0], ['rearFoot', 0, 0], ['rearFace', 0, 0], ['armUp', 0, 0]],
        [['rearing', 0, 0], ['rearFoot', 0, 0], ['rearFace', 0, 0], ['armOut', 0, 0]]
    ],
    yawn: [
        [['body', 0, 0], ['stepA', 0, 0], ['yawn', 0, 0]],
        [['body', 0, 1], ['stepA', 0, 0], ['yawn', 0, 1]],
        [['body', 0, 0], ['stepA', 0, 0], ['yawn', 0, 0]],
        [['body', 0, 0], ['stepA', 0, 0], ['blink', 0, 0]]
    ],
    leaf: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['leaf', 12, -4]],
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['leaf', 9, 0]],
        [['body', 0, 1], ['stepA', 0, 0], ['blink', 0, 1], ['leaf', 8, 4]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['leaf', 8, 3]]
    ],
    snack: [
        [['body', 0, 0], ['stepA', 0, 0], ['face', 0, 0], ['apple', 25, 14]],
        [['body', 0, 1], ['stepA', 0, 0], ['happy', 0, 1], ['bite', 25, 14]],
        [['body', 0, 0], ['stepA', 0, 0], ['happy', 0, 0], ['bite', 25, 14]],
        [['body', 0, 1], ['stepA', 0, 0], ['happy', 0, 1], ['core', 25, 14]]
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
