/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { StoryIdSchema } from './StoryIdSchema';
/**
 * A user opened an in-app Story.
 */
export type StoryOpenSchema = {
    eventName: string;
    story_id: StoryIdSchema;
    /**
     * Where the story was opened from:
     *
     * - wallet: iOS — a story the app shows on its own: the stories
     * shown at launch, and the Battery story shown once when an
     * empty Battery opens. Android sent it in 26.06 and older.
     * - auto: Android — the stories the app shows on its own at launch,
     * raffle stories included
     * - deep-link: a deep link, and a story opened from a button in
     * the app (Perps "Learn the basics": iOS without the terms page,
     * Android with the page but without its button)
     * - required: iOS — the Perps terms story shown before Perps opens,
     * until the user accepts the terms
     * - perps-gate: Android — the same Perps terms story
     * - updates: the Updates / What's-new surface, iOS 26.06 and older;
     * no longer sent
     * - raffle-banner: iOS — a raffle story opened from the raffle banner
     * - raffle-launch: iOS — the raffle story shown at launch
     * - raffle-cta: iOS — a raffle story opened from a call to action on
     * the raffle screen: its button, or an earn-task row whose link
     * names the story
     * - raffle-auto: iOS — a raffle story shown on its own when the
     * raffle screen opens
     *
     * NOTE: `deep-link` mixes an external link with the in-app "Learn
     * the basics" button: `from` cannot tell them apart. It is also
     * emitted with a hyphen, unlike the repo-wide `deep_link`
     * (underscore) convention used by the other flows. The two platforms
     * name the same entry differently (`wallet` / `auto`, `required` /
     * `perps-gate`, `raffle-*` / `auto`). All three are normalization
     * candidates.
     *
     */
    from: 'wallet' | 'auto' | 'deep-link' | 'required' | 'perps-gate' | 'updates' | 'raffle-banner' | 'raffle-launch' | 'raffle-cta' | 'raffle-auto';
};

