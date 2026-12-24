import { FC, useMemo } from 'react';

import { formatFiatCurrency } from '../../../../hooks/balance';
import { useUserFiat } from '../../../../state/fiat';
import { QuantumWallet } from '../../../../state/quantumReadiness';
import { useAccountsFiatTotals } from '../wallets/useAccountFiatTotal';
import { QuantumWalletRow } from './QuantumWalletRow';

/** Wallets not ready come first, with a check each; the ready ones follow. */
export const QuantumWalletsList: FC<{
    wallets: QuantumWallet[];
    /** Account ids. */
    checked: string[];
    onChange: (checked: string[]) => void;
}> = ({ wallets, checked, onChange }) => {
    const fiat = useUserFiat();
    const rows = useMemo(
        () => [
            ...wallets.filter(w => w.state === 'not-ready'),
            ...wallets.filter(w => w.state === 'ready')
        ],
        [wallets]
    );
    const { totals } = useAccountsFiatTotals(rows.map(({ account }) => account));

    const toggle = (id: string) =>
        onChange(checked.includes(id) ? checked.filter(c => c !== id) : [...checked, id]);

    return (
        <div className="overflow-hidden rounded-medium bg-backgroundContent">
            {rows.map(({ account, state }, index) => {
                const total = totals[index];
                return (
                    <QuantumWalletRow
                        key={account.id}
                        divider={index > 0}
                        wallet={{
                            accountId: account.id,
                            name: account.name,
                            emoji: account.emoji,
                            isW5: account.type === 'mnemonic',
                            balance: total ? formatFiatCurrency(fiat, total) : undefined
                        }}
                        checked={checked.includes(account.id)}
                        onToggle={state === 'not-ready' ? () => toggle(account.id) : undefined}
                    />
                );
            })}
        </div>
    );
};
