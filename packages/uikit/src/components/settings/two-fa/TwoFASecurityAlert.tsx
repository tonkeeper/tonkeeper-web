import { FC, useState } from 'react';
import { TwoFASecurityState } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/two-fa-encoder';
import { useTranslation } from '../../../hooks/translation';
import { Button } from '../../../primitives/Button';
import { cn } from '../../../libs/css';
import { RemoveTwoFAPluginConfirmNotification } from './RemoveTwoFAPluginConfirmNotification';

export type TwoFAAlertState = Exclude<TwoFASecurityState, 'ok'>;

export const TWO_FA_ALERT_CONTENT: Record<
    TwoFAAlertState,
    { title: string; description?: string; button?: string; danger: boolean }
> = {
    unavailable: {
        title: 'two_fa_security_unavailable_title',
        description: 'two_fa_security_unavailable_description',
        danger: false
    },
    foreign_removable: {
        title: 'two_fa_security_foreign_title',
        description: 'two_fa_security_foreign_description',
        button: 'two_fa_security_remove_plugin_button',
        danger: true
    },
    foreign_compromised: {
        title: 'two_fa_security_compromised_title',
        danger: true
    },
    orphan_blocked: {
        title: 'two_fa_security_blocked_title',
        danger: true
    },
    orphan_removable: {
        title: 'two_fa_security_stale_title',
        description: 'two_fa_security_stale_description',
        button: 'two_fa_security_remove_entry_button',
        danger: false
    }
};

export const TwoFASecurityAlert: FC<{ state: TwoFAAlertState }> = ({ state }) => {
    const { t } = useTranslation();
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const content = TWO_FA_ALERT_CONTENT[state];

    return (
        <div
            data-testid={`two-fa-security-${state}`}
            className="mx-auto flex max-w-[468px] flex-col items-center gap-3 px-4 py-8 text-center"
        >
            <h2 className={cn('text-h3', content.danger ? 'text-accentRed' : 'text-accentOrange')}>
                {t(content.title)}
            </h2>
            {content.description && (
                <p className="text-body2 text-textSecondary text-balance">
                    {t(content.description)}
                </p>
            )}
            {content.button && (
                <Button
                    variant={content.danger ? 'primaryRed' : 'secondary'}
                    onClick={() => setIsConfirmOpen(true)}
                >
                    {t(content.button)}
                </Button>
            )}
            {content.button && (
                <RemoveTwoFAPluginConfirmNotification
                    isOpen={isConfirmOpen}
                    title={t(content.button)}
                    onClose={() => setIsConfirmOpen(false)}
                />
            )}
        </div>
    );
};
