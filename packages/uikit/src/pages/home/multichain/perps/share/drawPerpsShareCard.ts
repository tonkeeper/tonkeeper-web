import { KEEPER_WORDMARK, perpsShareBackdropSvg } from './perpsShareArt';

export const PERPS_SHARE_CARD_WIDTH = 358;
export const PERPS_SHARE_CARD_HEIGHT = 364;

export interface PerpsShareCardContent {
    /** The market's name, such as `Bitcoin`. */
    name: string;
    /** Grey tags after the name: the leverage and the side. */
    tags: string[];
    /** The result as it is shown, such as `+128.97%`. */
    result: string;
    tone: 'up' | 'down';
    items: { label: string; value: string }[];
    /** The market's icon; a disc with the name's first letter stands in when it cannot be drawn. */
    image?: string;
}

export interface PerpsShareCardStyle {
    fontFamily: string;
    background: string;
    tint: string;
    textPrimary: string;
    textSecondary: string;
    accentGreen: string;
    accentRed: string;
}

const PADDING = 24;
const ICON_SIZE = 56;
const STAT_GAP = 24;

/**
 * An image drawn to a canvas must come with CORS headers, or the canvas can
 * no longer be read back as a file. One that does not load that way is left
 * out instead.
 */
const loadCorsImage = (src: string): Promise<HTMLImageElement | undefined> =>
    new Promise(resolve => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => resolve(undefined);
        image.src = src;
    });

/**
 * The source behind a tonapi imgproxy URL, whose last segment is the source
 * in URL-safe base64. The proxy sends no CORS headers; market icons' own
 * hosts do.
 */
const imgproxySource = (src: string): string | undefined => {
    if (!src.includes('/imgproxy/')) return undefined;
    const encoded = src
        .split('/')
        .pop()
        ?.replace(/\.[a-z]+$/, '');
    if (!encoded) return undefined;
    try {
        const source = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
        return source.startsWith('https://') ? source : undefined;
    } catch {
        return undefined;
    }
};

const loadImage = async (src: string): Promise<HTMLImageElement | undefined> => {
    const image = await loadCorsImage(src);
    if (image) return image;
    const source = imgproxySource(src);
    return source ? loadCorsImage(source) : undefined;
};

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const roundedRect = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
) => {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
};

/**
 * Draws the share card: the market with its tags, the result in large type,
 * the detail columns and the Keeper wordmark over the glow. The canvas is
 * both the preview and the image that is shared, so the two cannot differ.
 * `scale` is the pixel density of the image.
 */
export const drawPerpsShareCard = async (
    canvas: HTMLCanvasElement,
    content: PerpsShareCardContent,
    style: PerpsShareCardStyle,
    scale = 2
): Promise<void> => {
    const [backdrop, icon] = await Promise.all([
        loadImage(svgUrl(perpsShareBackdropSvg(content.tone, style.background))),
        content.image ? loadImage(content.image) : undefined,
        document.fonts?.ready
    ]);

    canvas.width = PERPS_SHARE_CARD_WIDTH * scale;
    canvas.height = PERPS_SHARE_CARD_HEIGHT * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    const font = (weight: number, size: number) => `${weight} ${size}px ${style.fontFamily}`;

    // Square and opaque: a messenger fills transparent corners with white. The
    // preview gets its rounding from CSS.
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, PERPS_SHARE_CARD_WIDTH, PERPS_SHARE_CARD_HEIGHT);
    if (backdrop) {
        ctx.drawImage(backdrop, 0, 0, PERPS_SHARE_CARD_WIDTH, PERPS_SHARE_CARD_HEIGHT);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(PADDING + ICON_SIZE / 2, PADDING + ICON_SIZE / 2, ICON_SIZE / 2, 0, Math.PI * 2);
    ctx.clip();
    if (icon) {
        ctx.drawImage(icon, PADDING, PADDING, ICON_SIZE, ICON_SIZE);
    } else {
        ctx.fillStyle = style.tint;
        ctx.fillRect(PADDING, PADDING, ICON_SIZE, ICON_SIZE);
        ctx.fillStyle = style.textSecondary;
        ctx.font = font(600, 24);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
            content.name.slice(0, 1).toUpperCase(),
            PADDING + ICON_SIZE / 2,
            PADDING + ICON_SIZE / 2 + 1
        );
    }
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Tags keep their room: a long name gives way to them.
    ctx.font = font(600, 13);
    const tags = content.tags.map(tag => tag.toUpperCase());
    const tagWidths = tags.map(tag => ctx.measureText(tag).width + 10);
    const tagsWidth = tagWidths.reduce((sum, width) => sum + width + 6, 4);
    ctx.font = font(600, 20);
    const nameRoom = PERPS_SHARE_CARD_WIDTH - PADDING * 2 - tagsWidth;
    let name = content.name;
    while (name.length > 1 && ctx.measureText(name).width > nameRoom) {
        name = `${name.slice(0, -2).trimEnd()}…`;
    }
    ctx.fillStyle = style.textPrimary;
    ctx.fillText(name, PADDING, 113);
    let x = PADDING + ctx.measureText(name).width + 10;
    ctx.font = font(600, 13);
    tags.forEach((tag, index) => {
        ctx.fillStyle = style.tint;
        roundedRect(ctx, x, 95, tagWidths[index], 22, 4);
        ctx.fill();
        ctx.fillStyle = style.textSecondary;
        ctx.fillText(tag, x + 5, 111);
        x += tagWidths[index] + 6;
    });

    ctx.fillStyle = content.tone === 'up' ? style.accentGreen : style.accentRed;
    let resultSize = 46;
    ctx.font = font(600, resultSize);
    while (
        resultSize > 20 &&
        ctx.measureText(content.result).width > PERPS_SHARE_CARD_WIDTH - PADDING * 2
    ) {
        resultSize -= 2;
        ctx.font = font(600, resultSize);
    }
    ctx.fillText(content.result, PADDING, 172);

    // As on iOS, the columns shrink to 80% before they overflow the card; past
    // that the gaps between them give way.
    const columnWidth = (item: { label: string; value: string }, size: number) => {
        ctx.font = font(500, size);
        const valueWidth = ctx.measureText(item.value).width;
        ctx.font = font(400, size);
        return Math.max(valueWidth, ctx.measureText(item.label).width);
    };
    const room = PERPS_SHARE_CARD_WIDTH - PADDING * 2;
    const gaps = Math.max(content.items.length - 1, 0);
    const fullWidth = content.items.reduce((sum, item) => sum + columnWidth(item, 16), 0);
    const statSize = 16 * Math.min(1, Math.max(0.8, (room - gaps * STAT_GAP) / fullWidth));
    const widths = content.items.map(item => columnWidth(item, statSize));
    const textWidth = widths.reduce((sum, width) => sum + width, 0);
    const gap = gaps ? Math.min(STAT_GAP, Math.max(0, (room - textWidth) / gaps)) : 0;

    x = PADDING;
    content.items.forEach((item, index) => {
        ctx.fillStyle = style.textPrimary;
        ctx.font = font(400, statSize);
        ctx.globalAlpha = 0.48;
        ctx.fillText(item.label, x, 220);
        ctx.globalAlpha = 1;
        ctx.font = font(500, statSize);
        ctx.fillText(item.value, x, 244);
        x += widths[index] + gap;
    });

    ctx.save();
    ctx.translate(PADDING, 314);
    ctx.fillStyle = '#FFFFFF';
    KEEPER_WORDMARK.paths.forEach(path => ctx.fill(new Path2D(path)));
    ctx.restore();
};
