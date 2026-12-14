import { FC } from 'react';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { formatAddress } from '@tonkeeper/core/dist/utils/common';
import { Loading } from '../../components/Loading';
import { useSearchParams } from '../../hooks/router/useSearchParams';
import { useTranslation } from '../../hooks/translation';
import { Button } from '../../primitives';
import { useAccountsStateQuery } from '../../state/accounts';
import { useAddSignerWallet, useSignerLinkPreview } from '../../state/wallet';
import { useNavigate } from '../../hooks/router/useNavigate';
import { AppRoute } from '../../libs/routes';

export const SignerLinkConfirmation: FC<{
    name: string;
    address: string;
    alreadyAdded: boolean;
    isLoading: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}> = ({ name, address, alreadyAdded, isLoading, onConfirm, onCancel }) => {
    const { t } = useTranslation();

    return (
        <div className="mx-auto box-border flex w-full max-w-[min(480px,100vw)] flex-col gap-4 p-4">
            <h2 className="text-h3 text-textPrimary">{t('signer_link_title')}</h2>
            <div className="flex flex-col gap-3 rounded-large bg-backgroundContent p-4">
                <div className="flex flex-col gap-1">
                    <span className="text-body2 text-textSecondary">{t('signer_link_name')}</span>
                    <span
                        className="text-label1 text-textPrimary break-words"
                        data-testid="signer-link-name"
                    >
                        {name}
                    </span>
                </div>
                <div className="flex flex-col gap-1">
                    <span className="text-body2 text-textSecondary">
                        {t('signer_link_address')}
                    </span>
                    <span
                        className="text-label1 text-textPrimary break-all"
                        data-testid="signer-link-address"
                    >
                        {address}
                    </span>
                </div>
            </div>
            <p className="text-body2 text-textSecondary">
                {alreadyAdded ? t('signer_link_already_added') : t('signer_link_note')}
            </p>
            <div className="flex flex-col gap-2">
                {!alreadyAdded && (
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        loading={isLoading}
                        onClick={onConfirm}
                        data-testid="signer-link-confirm"
                    >
                        {t('signer_link_confirm')}
                    </Button>
                )}
                <Button
                    variant="secondary"
                    size="large"
                    fullWidth
                    disabled={isLoading}
                    onClick={onCancel}
                    data-testid="signer-link-cancel"
                >
                    {alreadyAdded ? t('signer_link_close') : t('cancel')}
                </Button>
            </div>
        </div>
    );
};

const SignerLinkPage = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const publicKey = searchParams.get('pk');
    const name = searchParams.get('name');

    const preview = useSignerLinkPreview(publicKey, name);
    const accounts = useAccountsStateQuery();
    const { mutate, isLoading } = useAddSignerWallet();

    const goHome = () => navigate(AppRoute.home);

    if (preview.isError || publicKey === null) {
        return (
            <div className="mx-auto box-border flex w-full max-w-[min(480px,100vw)] flex-col gap-4 p-4">
                <p className="text-body1 text-textPrimary" data-testid="signer-link-invalid">
                    {t('signer_link_invalid')}
                </p>
                <Button variant="secondary" size="large" fullWidth onClick={goHome}>
                    {t('signer_link_close')}
                </Button>
            </div>
        );
    }

    if (!preview.data || !accounts.data) {
        return <Loading />;
    }

    const account = preview.data;
    return (
        <SignerLinkConfirmation
            name={account.name}
            address={formatAddress(account.activeTonWallet.rawAddress, Network.MAINNET)}
            alreadyAdded={accounts.data.some(a => a.id === account.id)}
            isLoading={isLoading}
            onConfirm={() => mutate({ publicKey, name, source: 'deeplink', activate: false })}
            onCancel={goHome}
        />
    );
};

export default SignerLinkPage;
