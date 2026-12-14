/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { IsColdStartSchema } from './IsColdStartSchema';
import type { WidgetFamilySchema } from './WidgetFamilySchema';
import type { WidgetKindSchema } from './WidgetKindSchema';
/**
 * iOS, and Android from TK-7657. A tap on a home or lock screen widget opened the app. The tap is not counted as `deeplink_open`: on iOS it does not go through the deep link parser, on Android the parser leaves it out. The flow a button opens (send, deposit, swap, staking) carries `utm_source: tonkeeper`, `utm_medium: widget` and `utm_content: <widget>_<family>` on its events; send and deposit also report `from: deep_link`; the swap events have no `from` and `staking_open.from` names no widget, so attribute those two by `utm_medium`. Which action it was, the flow itself tells. An `open` that lands on a token page (a price widget, a watchlist row) passes the same utm to the swap, send, deposit (Cash buy), staking and Battery flows started on that page while it stays open; their `from` keeps its in-app value (`send_open.from: jetton_screen`), so attribute them by `utm_medium`. An `open` that lands on the wallet or the Trade tab carries no utm further. `scan` opens the QR scanner: its `scan_open` carries the widget's utm, while `scan_success` and the flow the scan opens carry the scanned link's own (`scanner.md`). Flow drawn in `widget.md`. On Android: send opens the withdraw flow on a multichain wallet (`withdraw_started` and the rest of that flow with `from: deep_link`) and `send_open` with `from: deep_link` on a single-chain one; `staking_open.from` is `deeplink`; the token page an `open` lands on passes the utm as on iOS, but has no Battery flow; `is_cold_start` is also `true` when the app was still running but its screen had been closed with Back.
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

