import { FC } from 'react';
import { WalletVersion, walletVersionText } from '@tonkeeper/core/dist/entries/wallet';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { Checkbox } from '../../../../primitives';
import { WalletAvatar } from '../wallets/WalletAvatar';

export interface QuantumWalletRowData {
    accountId: string;
    name: string;
    emoji: string;
    /** A TON-only wallet carries its version next to the name. */
    isW5: boolean;
    /** Left out while it loads or when there is none to show. */
    balance?: string;
}

/** A wallet to check for the backup, or one that is ready and only shows it. */
export const QuantumWalletRow: FC<{
    wallet: QuantumWalletRowData;
    divider: boolean;
    checked?: boolean;
    /** Left out for a wallet that is ready. */
    onToggle?: () => void;
}> = ({ wallet, divider, checked = false, onToggle }) => {
    const { t } = useTranslation();

    const content = (
        <>
            <div className="shrink-0 py-4 pl-4">
                <WalletAvatar accountId={wallet.accountId} emoji={wallet.emoji} />
            </div>
            <div className="min-w-0 flex-1 p-4">
                <div className="flex items-center gap-1.5">
                    <span className="truncate text-label1 text-textPrimary">{wallet.name}</span>
                    {wallet.isW5 && (
                        <span className="shrink-0 rounded-extraExtraSmall bg-[color-mix(in_srgb,var(--tk-accent-green)_16%,transparent)] px-1.5 py-0.5 text-body4Caps uppercase text-accentGreen">
                            {walletVersionText(WalletVersion.V5R1)}
                        </span>
                    )}
                </div>
                {wallet.balance && (
                    <div className="truncate text-body2 text-textSecondary">{wallet.balance}</div>
                )}
            </div>
            <div className="flex shrink-0 items-center py-4 pr-4">
                {onToggle ? (
                    <Checkbox checked={checked} borderColor="textTertiary" />
                ) : (
                    <span className="text-label1 text-accentGreen">
                        {t('quantum_readiness_status_ready')}
                    </span>
                )}
            </div>
        </>
    );

    return (
        <div>
            {divider && <div className="ml-4 h-[0.5px] bg-separatorCommon" />}
            {onToggle ? (
                <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={onToggle}
                    className={cn(
                        'flex w-full cursor-pointer items-center text-left',
                        'transition-colors duration-100 hover:bg-backgroundContentTint'
                    )}
                >
                    {content}
                </button>
            ) : (
                <div className="flex w-full items-center">{content}</div>
            )}
        </div>
    );
};
