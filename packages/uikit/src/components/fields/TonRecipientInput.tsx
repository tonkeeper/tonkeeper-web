import { TonRecipient } from '@tonkeeper/core/dist/entries/send';
import {
    formatAddress,
    seeIfValidTonAddress,
    toShortValue
} from '@tonkeeper/core/dist/utils/common';
import React, { ForwardedRef, forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorOption, UseFormSetError } from 'react-hook-form';
import styled from 'styled-components';
import { XMarkCircleIcon } from '../Icon';
import { Loader } from '../Loader';
import { Body2 } from '../Text';
import { useTranslation } from '../../hooks/translation';
import { useAsyncValidator } from '../../hooks/useAsyncValidator';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import { LegacyIconButton } from './IconButton';
import { BLOCKCHAIN_NAME } from '@tonkeeper/core/dist/entries/crypto';
import { seeIfInvalidDns } from '../transfer/RecipientView';
import { DNSApi } from '@tonkeeper/core/dist/tonApiV2';
import { TextareaAutosize } from './TextareaAutosize';
import { InputBlock, Label } from './Input';
import { userInputAddressIsBounceable } from '@tonkeeper/core/dist/service/ton-blockchain/utils';
import { useActiveApi } from '../../state/wallet';

const SpinnerRingStyled = styled(Loader)`
    transform: scale(1.2);
    color: ${p => p.theme.iconSecondary};
`;

const Body2Secondary = styled(Body2)`
    white-space: nowrap;
    color: ${p => p.theme.textSecondary};
`;

const AddressText = styled(Body2Secondary)`
    white-space: nowrap;
    cursor: pointer;
`;

const AlignCenter = styled.div`
    align-self: center;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 6px;

    > * {
        flex-shrink: 0;
    }
`;

const InputBlockStyled = styled(InputBlock)`
    padding-right: 1rem;
`;

export const ACCOUNT_STATUS_ERROR = 'Account status unavailable';

const fieldName = 'field';
type FieldValues = Record<typeof fieldName, TonRecipient>;

export const TonRecipientInput = forwardRef<
    HTMLInputElement,
    {
        onChange?: (recipient: TonRecipient | undefined) => void;
        onIsErroredChange?: (isErrored: boolean) => void;
        onIsLoadingChange?: (isLoading: boolean) => void;
        onStateChange?: (state: {
            isLoading: boolean;
            isErrored: boolean;
            value: TonRecipient | undefined;
        }) => void;
        className?: string;
        placeholder?: string;
        isFormSubmitted?: boolean;
    }
>(
    (
        {
            onStateChange,
            onChange,
            onIsErroredChange,
            onIsLoadingChange,
            className,
            placeholder,
            isFormSubmitted
        },
        ref
    ) => {
        const { t } = useTranslation();
        const [focus, setFocus] = useState(false);
        const [inputValue, setInputValue] = useState('');
        const inputTouched = useRef(false);

        const validator = useTonRecipientValidator();

        const [error, setError] = useState<ErrorOption>();
        const clearErrors = useCallback(() => {
            setError(undefined);
        }, []);

        const setErrorMethod: UseFormSetError<FieldValues> = useCallback((_, e) => {
            setError(e);
        }, []);

        useEffect(() => {
            onIsErroredChange?.(!!error);
        }, [onIsErroredChange, error]);

        useEffect(() => {
            if (isFormSubmitted) {
                setError({
                    message: 'Required'
                });
            }
        }, [isFormSubmitted]);

        const [validationState, validationProduct] = useAsyncValidator<
            string,
            string,
            TonRecipient
        >(
            {
                clearErrors: clearErrors,
                setError: setErrorMethod
            },
            inputValue,
            fieldName,
            validator
        );
        const isValidating = validationState === 'validating';

        useEffect(() => {
            onIsLoadingChange?.(isValidating);
        }, [onIsLoadingChange, isValidating]);

        useEffect(() => {
            if (!inputTouched.current) {
                return;
            }
            onChange?.(validationProduct);
        }, [onChange, validationProduct]);

        useEffect(() => {
            if (!inputTouched.current) {
                return;
            }

            onStateChange?.({
                isErrored: !!error,
                isLoading: isValidating,
                value: validationProduct
            });
        }, [onStateChange, validationProduct, isValidating, error]);

        const { onCopy, copied } = useCopyToClipboard(validationProduct?.address ?? '');

        return (
            <>
                <InputBlockStyled focus={focus} valid={!error} scanner className={className}>
                    <TextareaAutosize
                        ref={ref as ForwardedRef<HTMLTextAreaElement>}
                        value={inputValue}
                        onChange={e => {
                            inputTouched.current = true;
                            setInputValue(e.target.value);
                        }}
                        onFocus={() => setFocus(true)}
                        onBlur={() => setFocus(false)}
                    />
                    <Label active={!!inputValue}>
                        {placeholder ?? t('transactionDetails_recipient')}
                    </Label>

                    <AlignCenter>
                        {isValidating && <SpinnerRingStyled size="small" />}
                        {!isValidating &&
                            validationProduct &&
                            'dns' in validationProduct &&
                            (copied ? (
                                <Body2Secondary>{t('address_copied')}</Body2Secondary>
                            ) : (
                                <AddressText onClick={onCopy}>
                                    {toShortValue(formatAddress(validationProduct.address))}
                                </AddressText>
                            ))}
                        {!isValidating && inputValue && (
                            <LegacyIconButton
                                onClick={() => {
                                    inputTouched.current = true;
                                    setInputValue('');
                                }}
                            >
                                <XMarkCircleIcon />
                            </LegacyIconButton>
                        )}
                    </AlignCenter>
                </InputBlockStyled>
                {error?.message === ACCOUNT_STATUS_ERROR && (
                    <Body2 className={'block mt-2 text-accentRed'}>
                        {t('error_action_failed')}
                    </Body2>
                )}
            </>
        );
    }
);

export const useTonRecipientValidator = () => {
    const api = useActiveApi();
    const getBounce = useCallback(
        async (address: string): Promise<boolean | undefined> => {
            try {
                return await userInputAddressIsBounceable(api, address, { batched: true });
            } catch (e) {
                console.error(e);
                return undefined;
            }
        },
        [api]
    );
    return useCallback<
        (
            val: string
        ) => Promise<ErrorOption | undefined | null | { success: true; result: TonRecipient }>
    >(
        async (value: string) => {
            value = value.trim();

            if (!value) {
                return {
                    message: 'Empty receiver'
                };
            }

            if (seeIfValidTonAddress(value)) {
                const bounce = await getBounce(value);
                if (bounce === undefined) {
                    return { message: ACCOUNT_STATUS_ERROR };
                }
                return {
                    success: true,
                    result: {
                        address: value,
                        bounce,
                        blockchain: BLOCKCHAIN_NAME.TON
                    }
                };
            }

            if (seeIfInvalidDns(value)) {
                return {
                    message: 'Wrong address format'
                };
            }
            value = value.toLowerCase();

            let wallet;
            try {
                wallet = (await new DNSApi(api.tonApiV2).dnsResolve({ domainName: value })).wallet;
            } catch (e) {
                console.error(e);
                return {
                    message: 'Wrong DNS wallet'
                };
            }
            if (!wallet) {
                return {
                    message: 'Wrong DNS wallet'
                };
            }

            const bounce = await getBounce(wallet.address);
            if (bounce === undefined) {
                return { message: ACCOUNT_STATUS_ERROR };
            }
            return {
                success: true,
                result: {
                    address: wallet.address,
                    dns: wallet,
                    bounce,
                    blockchain: BLOCKCHAIN_NAME.TON
                }
            };
        },
        [api, getBounce]
    );
};
