/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { StoryIdSchema } from './StoryIdSchema';
import type { StoryPageNumberSchema } from './StoryPageNumberSchema';
/**
 * The user answered the alert that the close button of a story opens. Only the Perps terms story has it (`from` = required on iOS, perps-gate on Android): its close button, and Back on Android, asks "Skip the intro?". Continue accepts the Perps terms, like the button on the story's last page, so acceptances are story_click on the last page plus outcome=continue. Sent once per alert; a user can close the alert and open it again: count users or alerts. A swipe down on iOS closes the story without the alert and sends nothing. An alert that closes without an answer from the user (the app is killed, or Android recreates the screen) sends nothing either. Sent by iOS (TK-6620) and Android (TK-6621).
 *
 */
export type StoryCloseAlertSchema = {
    eventName: string;
    story_id: StoryIdSchema;
    page_number: StoryPageNumberSchema;
    /**
     * How the user answered:
     *
     * - skip: Skip — the story closes, the terms stay not accepted and
     * Perps does not open
     * - continue: Continue — the terms are accepted and Perps opens
     * - dismiss: Android only — the alert closed without an answer (a
     * tap outside it or Back); the story stays open
     *
     */
    outcome: 'skip' | 'continue' | 'dismiss';
};

