import { FC } from 'react';
import { formatAddress, toShortValue } from '@tonkeeper/core/dist/utils/common';
import { useAppSdk } from '../../hooks/appSdk';
import { useTranslation } from '../../hooks/translation';
import {
    diffAddressSlots,
    MultisigConfig
} from '@tonkeeper/core/dist/service/ton-blockchain/encoder/multisig-encoder';
import { useActiveConfig } from '../../state/wallet';
import { cn } from '../../libs/css';

const rowClass = 'flex items-center justify-between text-body2';

export const MultisigConfigDiff: FC<{
    prevConfig: Omit<MultisigConfig, 'allowArbitrarySeqno'>;
    newConfig: Omit<MultisigConfig, 'allowArbitrarySeqno'>;
    className?: string;
}> = ({ prevConfig, newConfig, className }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const config = useActiveConfig();

    const {
        added: signersToAdd,
        removed: signersToRemove,
        reordered
    } = diffAddressSlots(prevConfig.signers, newConfig.signers);

    const onOpenTonviewer = (address: string) => {
        sdk.openPage(config.accountExplorer.replace('%s', formatAddress(address)));
    };

    return (
        <div className={className}>
            {prevConfig.threshold !== newConfig.threshold && (
                <div className={rowClass}>
                    <span>{t('multisig_config_diff_quorum_updates')}</span>
                    <span>
                        {prevConfig.threshold} → {newConfig.threshold}{' '}
                        {t('create_multisig_quorum_participants')}
                    </span>
                </div>
            )}
            {reordered && (
                <div className={rowClass}>
                    <span>{t('multisig_config_diff_reorder')}</span>
                </div>
            )}
            {signersToAdd.map((s, i) => (
                <div key={`add-${i}-${s.toRawString()}`} className={rowClass}>
                    <span>{t('multisig_config_diff_add_participant')}</span>
                    <button
                        type="button"
                        className="cursor-pointer"
                        onClick={() => onOpenTonviewer(s.toString())}
                    >
                        {toShortValue(formatAddress(s))}
                    </button>
                </div>
            ))}
            {signersToRemove.map((s, i) => (
                <div
                    key={`remove-${i}-${s.toRawString()}`}
                    className={cn(rowClass, 'text-accentRed')}
                >
                    <span>{t('multisig_config_diff_remove_participant')}</span>
                    <button
                        type="button"
                        className="cursor-pointer"
                        onClick={() => onOpenTonviewer(s.toString())}
                    >
                        {toShortValue(formatAddress(s))}
                    </button>
                </div>
            ))}
        </div>
    );
};
