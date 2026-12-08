/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { IsColdStartSchema } from './IsColdStartSchema';
import type { WidgetFamilySchema } from './WidgetFamilySchema';
import type { WidgetKindSchema } from './WidgetKindSchema';
/**
 * iOS only. A tap on a home or lock screen widget opened the app. The tap does not go through the deep link parser, so it is not counted as `deeplink_open`. The flow a button opens (send, deposit, swap, staking) carries `utm_source: tonkeeper`, `utm_medium: widget` and `utm_content: <widget>_<family>` on its events; send and deposit also report `from: deep_link`; the swap events have no `from` and `staking_open.from` names no widget, so attribute those two by `utm_medium`. Which action it was, the flow itself tells. `open` carries no utm further: it shows a screen, not a flow. `scan` opens the QR scanner: its `scan_open` carries the widget's utm, while `scan_success` and the flow the scan opens carry the scanned link's own (`scanner.md`). Flow drawn in `widget.md`.
 *
 */
export type WidgetClickSchema = {
    eventName: string;
    widget: WidgetKindSchema;
    family: WidgetFamilySchema;
    /**
     * What the tap asked for: `open` — the widget itself, which opens the wallet or the screen the widget is about (a price widget or a watchlist row opens the token's page, the rest of a watchlist the Trade tab), and a tap on a quick action button the wallet does not allow, which has no link of its own; `send` / `receive` / `buy` / `swap` / `stake` / `scan` — a quick action button on the widget: `buy` opens the deposit flow, the same as Buy on the wallet screen, `stake` the staking flow.
     *
     */
    action: 'open' | 'send' | 'receive' | 'buy' | 'swap' | 'stake' | 'scan';
    is_cold_start: IsColdStartSchema;
};

