/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { PerpsEntryPointSchema } from './PerpsEntryPointSchema';
/**
 * User entered the Perps section: the perps flow starts, on the Perps home screen or straight on a market page. Every entry sends it, the ones from outside the in-app placements with entry_point other, so each user with a later perps event has this first step. Moving around inside the section (home to a market, the search inside the section, history) does not send it again. access is what the app config (`/keys`, feature_access.perps.state) says about Perps in the user's region as the section is entered, whatever screen the entry opens: users with access = restricted are the ones the region stops (the top-up and the actions that open or grow a position show the sheet of perps_region_restricted_shown instead). With hidden the section does not open and nothing is sent. It is the state the entry reads: the Perps home screen re-reads the config, so the banner can appear after an entry sent as available, and a refusal of the Perps service for the region comes with access = available. iOS sends access from TK-7027; older versions and Android do not, so take shares over the events that have it.
 *
 */
export type PerpsSectionOpenedSchema = {
    eventName: string;
    entry_point: PerpsEntryPointSchema;
    /**
     * What the app config says about Perps in the user's region as the section is entered:
     *
     * - available: nothing is stopped
     * - restricted: the section opens, but the top-up and the actions that open or grow a position are stopped
     *
     */
    access?: 'available' | 'restricted';
};

