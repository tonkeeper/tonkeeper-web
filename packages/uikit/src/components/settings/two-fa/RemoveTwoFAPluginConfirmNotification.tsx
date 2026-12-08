import React, { FC } from 'react';
import { Notification } from '../../Notification';
import {
    ConfirmView,
    ConfirmViewHeading,
    ConfirmViewHeadingSlot,
    ConfirmViewTitleSlot
} from '../../transfer/ConfirmView';
import {
    useEstimateRemoveTwoFAPlugin,
    useSendRemoveTwoFAPlugin
} from '../../../hooks/blockchain/two-fa/useRemoveTwoFAPlugin';
import { AssetAmount } from '@tonkeeper/core/dist/entries/crypto/asset/asset-amount';
import { TON_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { useTranslation } from '../../../hooks/translation';

export const RemoveTwoFAPluginConfirmNotification: FC<{
    isOpen: boolean;
    title: string;
    onClose: (confirmed?: boolean) => void;
}> = ({ isOpen, title, onClose }) => (
    <Notification isOpen={isOpen} handleClose={() => onClose(false)}>
        {() => <NotificationContent title={title} onClose={onClose} />}
    </Notification>
);

const zeroAmount = new AssetAmount({ asset: TON_ASSET, weiAmount: '0' });

const NotificationContent: FC<{
    title: string;
    onClose: (confirmed?: boolean) => void;
}> = ({ title, onClose }) => {
    const { t } = useTranslation();
    const estimation = useEstimateRemoveTwoFAPlugin();
    const mutation = useSendRemoveTwoFAPlugin(estimation.data!);

    return (
        <ConfirmView
            assetAmount={zeroAmount}
            onClose={onClose}
            estimation={estimation}
            {...mutation}
        >
            <ConfirmViewTitleSlot />
            <ConfirmViewHeadingSlot>
                <ConfirmViewHeading title={title || t('two_fa_security_remove_plugin_button')} />
            </ConfirmViewHeadingSlot>
        </ConfirmView>
    );
};
