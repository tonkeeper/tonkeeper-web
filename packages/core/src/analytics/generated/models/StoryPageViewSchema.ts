/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { StoryIdSchema } from './StoryIdSchema';
import type { StoryPageNumberSchema } from './StoryPageNumberSchema';
/**
 * A single page / slide within a Story was viewed. Fires once per page, so a single story_open is typically followed by several story_page_view events. A page fires again when the user comes back to it.
 *
 */
export type StoryPageViewSchema = {
    eventName: string;
    story_id: StoryIdSchema;
    page_number?: StoryPageNumberSchema;
};

