import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import type { ButtonTypeEnum, StoryInfo } from '@tonkeeper/core/dist/tonkeeperApiGenerated';

import { useAppContext } from '../../hooks/appContext';
import { useAppSdk } from '../../hooks/appSdk';
import { useTranslation } from '../../hooks/translation';
import { QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';

export const PERPS_STORY_ID = 'perps';

export interface PerpsStoryPage {
    title: string;
    description: string;
    image?: string;
    /** Shown only on the agreement page, where it records consent. */
    button?: string;
    /** Where the backend points the button; analytics reports it with the tap. */
    buttonAction?: { type: ButtonTypeEnum; payload: string };
}

export interface PerpsStoryContent {
    basics: PerpsStoryPage[];
    agreement?: PerpsStoryPage;
}

/**
 * The agreement is the story's last page when it carries a button, the rule
 * both native apps apply: the intro shown on the first entry ends with it,
 * and Learn Basics leaves it out.
 */
export const splitPerpsStory = (story: StoryInfo | undefined): PerpsStoryContent => {
    const pages: PerpsStoryPage[] = (story?.pages ?? []).map(page => ({
        title: page.title,
        description: page.description,
        image: page.image || undefined,
        button: page.button?.title.trim() || undefined,
        buttonAction: page.button
            ? { type: page.button.type, payload: page.button.payload }
            : undefined
    }));
    const last = pages[pages.length - 1];
    if (!last?.button) {
        return {
            basics: pages.map(page => ({ ...page, button: undefined, buttonAction: undefined }))
        };
    }
    return {
        basics: pages
            .slice(0, -1)
            .map(page => ({ ...page, button: undefined, buttonAction: undefined })),
        agreement: last
    };
};

export const usePerpsStory = () => {
    const { tonendpoint } = useAppContext();
    const { i18n } = useTranslation();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    return useQuery(
        [QueryKey.perpsStory, i18n.language, walletId],
        async () =>
            splitPerpsStory(await tonendpoint.story(PERPS_STORY_ID, i18n.language, walletId)),
        { staleTime: 30 * 60 * 1000, retry: 1 }
    );
};

/** One answer for the whole device, as on native: consent is not tied to a wallet. */
export const usePerpsStoryAccepted = () => {
    const sdk = useAppSdk();
    return useQuery(
        [QueryKey.perpsStoryAccepted],
        async () => (await sdk.storage.get<boolean>(AppKey.PERPS_STORY_ACCEPTED)) === true
    );
};

export const useAcceptPerpsStory = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    return useMutation(
        async () => {
            await sdk.storage.set(AppKey.PERPS_STORY_ACCEPTED, true);
        },
        { onSuccess: () => client.setQueryData([QueryKey.perpsStoryAccepted], true) }
    );
};
