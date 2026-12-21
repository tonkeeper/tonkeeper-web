import { useMutation, useQuery } from '@tanstack/react-query';
import { BLOCKCHAIN_NAME } from '@tonkeeper/core/dist/entries/crypto';
import { BaseRecipient, DnsRecipient, RecipientData } from '@tonkeeper/core/dist/entries/send';
import { Account, AccountsApi } from '@tonkeeper/core/dist/tonApiV2';
import {
    formatAddress,
    seeIfValidTonAddress,
    seeIfValidTronAddress
} from '@tonkeeper/core/dist/utils/common';
import React, { FC, useEffect, useMemo, useRef, useState } from 'react';
import { useAppContext } from '../../hooks/appContext';
import { useAppSdk } from '../../hooks/appSdk';
import { openIosKeyboard } from '../../hooks/ios';
import { useTranslation } from '../../hooks/translation';
import { useIsFullWidthMode } from '../../hooks/useIsFullWidthMode';
import { scrollToTop } from '../../libs/common';
import { cn } from '../../libs/css';
import { QueryKey } from '../../libs/queryKey';
import { useIsActiveWalletLedger } from '../../state/ledger';
import { useActiveApi, useActiveTonNetwork } from '../../state/wallet';
import { Gap } from '../Layout';
import {
    FullHeightBlock,
    NotificationFooter,
    NotificationFooterPortal,
    NotificationHeader,
    NotificationHeaderPortal
} from '../Notification';
import { Body2 } from '../Text';
import { TextArea } from '../fields/TextArea';
import { InputWithScanner } from '../fields/InputWithScanner';
import { ShowAddress, useShowAddress } from './ShowAddress';
import { useResolveDns } from '../../state/dns';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { isTonAddressForNetwork } from '@tonkeeper/core/dist/utils/addressNetwork';
import { isRateLimitError } from '@tonkeeper/core/dist/utils/rate-limit';

const hintClassName = '-mt-1 block w-full select-none';

export const useGetToAccount = () => {
    const api = useActiveApi();
    return useMutation<Account, Error, BaseRecipient | DnsRecipient>(recipient => {
        const accountId = 'dns' in recipient ? recipient.dns.address : recipient.address;
        return new AccountsApi(api.tonApiV2).getAccount({ accountId });
    });
};

const useToAccount = (isValid: boolean, recipient: BaseRecipient | DnsRecipient) => {
    const api = useActiveApi();
    const accountId = 'dns' in recipient ? recipient.dns.address : recipient.address;
    return useQuery<Account, Error>(
        [QueryKey.account, accountId],
        () => new AccountsApi(api.tonApiV2).getAccount({ accountId }),
        { enabled: isValid }
    );
};

export const seeIfInvalidDns = (value: string) => {
    return (
        value.length < 8 ||
        value.length === 48 ||
        value.length === 52 ||
        seeIfValidTonAddress(value) ||
        seeIfValidTronAddress(value)
    );
};

const seeIfValidTonRecipient = (recipient: BaseRecipient | DnsRecipient, tonNetwork: Network) => {
    if ('dns' in recipient && tonNetwork === Network.MAINNET) {
        return true;
    }

    return (
        seeIfValidTonAddress(recipient.address) &&
        isTonAddressForNetwork(recipient.address, tonNetwork)
    );
};

const defaultRecipient = { address: '' };

export const RecipientView: FC<{
    data?: RecipientData;
    setRecipient: (options: RecipientData) => void;
    keyboard?: 'decimal';
    onScan: (value: string) => void;
    onBack?: () => void;
    isExternalLoading?: boolean;
    acceptBlockchains?: BLOCKCHAIN_NAME[];
    MainButton: (props: { isLoading: boolean; onClick: () => void }) => JSX.Element;
    HeaderBlock: () => JSX.Element;
    fitContent?: boolean;
    isAnimationProcess?: boolean;
}> = ({
    data,
    setRecipient,
    keyboard,
    onScan,
    isExternalLoading,
    acceptBlockchains,
    HeaderBlock,
    MainButton,
    fitContent,
    isAnimationProcess
}) => {
    const sdk = useAppSdk();
    const [submitted, setSubmit] = useState(false);
    const network = useActiveTonNetwork();
    const { t } = useTranslation();
    const { standalone, ios } = useAppContext();
    const ref = useRef<HTMLTextAreaElement | null>(null);
    const isFullWidth = useIsFullWidthMode();
    const shouldHideHeaderAndFooter = isFullWidth && isAnimationProcess;

    const [comment, setComment] = useState(data && 'comment' in data ? data.comment : '');
    const [recipient, setAddress] = useState<BaseRecipient | DnsRecipient>(
        data?.address ?? defaultRecipient
    );

    useEffect(() => {
        if (data) {
            setAddress(data?.address);
        }
    }, [data]);

    const { data: dnsWallet, isFetching: isDnsFetching } = useResolveDns(recipient.address);

    useEffect(() => {
        const timer = setTimeout(() => scrollToTop(), 300);
        return () => {
            clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        if (dnsWallet) {
            setAddress(r => ({
                address: r.address,
                dns: dnsWallet,
                dnsName: r.address.toLowerCase()
            }));
        }
        if (dnsWallet == null) {
            setAddress(r => {
                if ('dns' in r) {
                    return { address: r.address };
                }
                return r;
            });
        }
    }, [setAddress, dnsWallet]);

    const isValidForBlockchain = useMemo(() => {
        if (acceptBlockchains && acceptBlockchains.length === 1) {
            return acceptBlockchains[0];
        }

        let validForBlockchain;
        if (seeIfValidTonRecipient(recipient, network)) {
            validForBlockchain = BLOCKCHAIN_NAME.TON;
        } else if (seeIfValidTronAddress(recipient.address)) {
            validForBlockchain = BLOCKCHAIN_NAME.TRON;
        }

        if (
            !acceptBlockchains ||
            (validForBlockchain && acceptBlockchains.includes(validForBlockchain))
        ) {
            return validForBlockchain;
        }

        return null;
    }, [recipient, acceptBlockchains, network]);

    const isValidAddress = useMemo(() => {
        if (acceptBlockchains && acceptBlockchains.length === 1) {
            return acceptBlockchains[0] === BLOCKCHAIN_NAME.TON
                ? seeIfValidTonRecipient(recipient, network)
                : seeIfValidTronAddress(recipient.address);
        } else {
            return true;
        }
    }, [acceptBlockchains, recipient, network]);

    const {
        data: toAccount,
        isFetching: isAccountFetching,
        error: accountError,
        refetch: refetchAccount
    } = useToAccount(
        isValidForBlockchain === BLOCKCHAIN_NAME.TON && seeIfValidTonRecipient(recipient, network),
        recipient
    );

    const isFetching = isAccountFetching || isExternalLoading;
    const accountLookupFailed = !!accountError && !toAccount && !isAccountFetching;

    const isLedger = useIsActiveWalletLedger();

    const isMemoValid = useMemo(() => {
        if (isLedger) {
            // only ascii symbols are supported by ledger
            if (!/^[ -~]*$/gm.test(comment)) {
                return false;
            }
        }

        if (!toAccount) return true;
        if (toAccount.memoRequired) {
            return comment.length > 0;
        }
        return true;
    }, [toAccount, comment, isLedger]);

    const formatted = useMemo(() => {
        if ('isFavorite' in recipient) {
            if (recipient.blockchain === BLOCKCHAIN_NAME.TRON) {
                return recipient.address;
            } else {
                return formatAddress(recipient.address, network);
            }
        }

        if ('dnsName' in recipient && typeof recipient.dnsName === 'string') {
            return recipient.dnsName;
        }

        return recipient.address;
    }, [recipient, network]);

    const showAddress = useShowAddress(ref, formatted, toAccount?.address);

    const handleSubmit = () => {
        setSubmit(true);
        let isValid;
        switch (isValidForBlockchain) {
            case BLOCKCHAIN_NAME.TON:
                isValid =
                    isMemoValid && toAccount && acceptBlockchains?.includes(BLOCKCHAIN_NAME.TON);
                break;
            case BLOCKCHAIN_NAME.TRON:
                isValid =
                    seeIfValidTronAddress(recipient.address) &&
                    acceptBlockchains?.includes(BLOCKCHAIN_NAME.TRON);
        }
        if (isValid) {
            if (ios && keyboard) openIosKeyboard(keyboard);
            if (isValidForBlockchain === BLOCKCHAIN_NAME.TON) {
                setRecipient({
                    address: { ...recipient, blockchain: BLOCKCHAIN_NAME.TON },
                    toAccount: toAccount!,
                    comment,
                    done: true
                });
            } else {
                setRecipient({
                    address: { ...recipient, blockchain: BLOCKCHAIN_NAME.TRON },
                    done: true
                });
            }
        } else {
            sdk.hapticNotification('error');
            if (accountLookupFailed) {
                refetchAccount();
            }
        }
    };

    const onSubmit: React.FormEventHandler<HTMLFormElement> = e => {
        e.stopPropagation();
        e.preventDefault();
        handleSubmit();
    };

    return (
        <FullHeightBlock
            onSubmit={onSubmit}
            standalone={standalone}
            fitContent={fitContent}
            noPadding
        >
            {!shouldHideHeaderAndFooter && (
                <NotificationHeaderPortal>
                    <NotificationHeader>
                        <HeaderBlock />
                    </NotificationHeader>
                </NotificationHeaderPortal>
            )}
            <ShowAddress value={showAddress}>
                <InputWithScanner
                    onSubmit={handleSubmit}
                    ref={ref}
                    value={formatted}
                    onScan={onScan}
                    onChange={address => setAddress({ address })}
                    label={t('transaction_recipient_address')}
                    isValid={!submitted || (!!isValidForBlockchain && isValidAddress)}
                    disabled={isExternalLoading}
                    autoFocusTimeout={300}
                />
            </ShowAddress>

            {isValidForBlockchain !== BLOCKCHAIN_NAME.TRON && (
                <TextArea
                    id="transaction-comment"
                    onSubmit={handleSubmit}
                    value={comment}
                    onChange={setComment}
                    label={t('txActions_signRaw_comment')}
                    isValid={!submitted || isMemoValid}
                    disabled={isExternalLoading}
                />
            )}
            {toAccount && toAccount.memoRequired && (
                <Body2 className={cn(hintClassName, 'text-accentOrange')}>
                    {t('send_screen_steps_comfirm_comment_required_text')}
                </Body2>
            )}
            {accountLookupFailed && (
                <Body2 className={cn(hintClassName, 'text-accentRed')}>
                    {t(
                        isRateLimitError(accountError)
                            ? 'error_rate_limited'
                            : 'please_try_again_later'
                    )}
                </Body2>
            )}

            <Gap />

            {!shouldHideHeaderAndFooter && (
                <NotificationFooterPortal>
                    <NotificationFooter>
                        <MainButton
                            isLoading={isFetching || isDnsFetching}
                            onClick={handleSubmit}
                        />
                    </NotificationFooter>
                </NotificationFooterPortal>
            )}
        </FullHeightBlock>
    );
};
