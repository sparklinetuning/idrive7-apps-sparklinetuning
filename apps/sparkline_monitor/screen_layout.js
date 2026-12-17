'use strict';

const WIDTH = 1600;
const HEIGHT = 520;
const WIDE_WIDTH = 2048;
const LEFT = 25;
const RIGHT = 1535;

function pageBounds(frame, id8) {
    if (!id8) return { left: LEFT, width: RIGHT - LEFT };
    const p = frame.place;
    if (p && p.full && p.scale > 0 && p.w > 1000 && isFinite(p.ox)) {
        // The kit's iDrive 8 viewport excludes the native system and climate bars.
        // Convert the surface's side margins back through its uniform placement.
        const gutter = 22;
        return { left: (gutter - p.ox) / p.scale, width: (p.w - gutter * 2) / p.scale };
    }
    return { left: 24, width: frame.w - 48 };
}

function open(ctx) {
    const id8 = !!ctx.ui.id8;
    const frame = ctx.canvas(id8 ? WIDE_WIDTH : WIDTH, HEIGHT);
    const bounds = pageBounds(frame, id8);
    if (!id8) return { frame, canvas: frame, mapX: x => x, mapWidth: w => w, bounds, id8 };

    // The cards and touch regions stretch horizontally. Typography and the
    // round gauge sub-drawings keep the kit's native uniform scale.
    const scale = bounds.width / (RIGHT - LEFT);
    const mapX = x => bounds.left + (x - LEFT) * scale;
    const mapWidth = w => w * scale;
    const box = key => (x, y, w, h, ...rest) => frame[key](mapX(x), y, mapWidth(w), h, ...rest);
    const canvas = {
        chrome: frame.chrome,
        clear: color => frame.clear(color),
        fillRect: box('fillRect'),
        roundRect: box('roundRect'),
        strokeRoundRect: box('strokeRoundRect'),
        card: box('card'),
        target: box('target'),
        text: (str, x, y, ...rest) => frame.text(str, mapX(x), y, ...rest),
        line: (x, y, X, Y, ...rest) => frame.line(mapX(x), y, mapX(X), Y, ...rest),
        circle: (x, y, ...rest) => frame.circle(mapX(x), y, ...rest),
        arc: (x, y, ...rest) => frame.arc(mapX(x), y, ...rest)
    };
    return { frame, canvas, mapX, mapWidth, bounds, id8 };
}

module.exports = { open, pageBounds };
