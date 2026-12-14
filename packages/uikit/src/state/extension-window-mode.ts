import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    getExtensionOpenInWindow,
    setExtensionOpenInWindow
} from '@tonkeeper/core/dist/service/extensionWindowModeService';
import { useAppSdk } from '../hooks/appSdk';
import { QueryKey } from '../libs/queryKey';

export const useExtensionOpenInWindow = () => {
    const sdk = useAppSdk();
    return useQuery([QueryKey.extensionOpenInWindow], () => getExtensionOpenInWindow(sdk.storage), {
        enabled: !!sdk.openInSeparateWindowAvailable
    });
};

export const useMutateExtensionOpenInWindow = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    return useMutation<void, Error, boolean>(async value => {
        await setExtensionOpenInWindow(sdk.storage, value);
        await client.invalidateQueries([QueryKey.extensionOpenInWindow]);
    });
};
