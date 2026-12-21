import BigNumber from 'bignumber.js';
import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';
import { FC, ReactNode, useEffect, useMemo, useState } from 'react';
import { css, styled } from 'styled-components';
import { CryptoCurrency } from '@tonkeeper/core/dist/entries/crypto';
import { TonConnectTransactionPayload } from '@tonkeeper/core/dist/entries/tonConnect';
import { PoolInfo } from '@tonkeeper/core/dist/tonApiV2';
import { shiftedDecimals } from '@tonkeeper/core/dist/utils/balance';
import { SenderChoice } from '../../../hooks/blockchain/useSender';
import {
    toAnalyticsFeeAsset,
    useAnalyticsAssetId,
    useTrackTransactionSent
} from '../../../hooks/analytics/events-hooks';
import { useTranslation } from '../../../hooks/translation';
import { useDateFormat } from '../../../hooks/dateFormat';
import { useNavigate } from '../../../hooks/router/useNavigate';
import { useParams } from '../../../hooks/router/useParams';
import { AppRoute, StakingRoute } from '../../../libs/routes';
import { formatter, formatTokenDisplay } from '../../../hooks/balance';
import { useFormatFiat, useRate } from '../../../state/rates';
import { useJettonBalance, useJettonInfo } from '../../../state/jetton';
import { usePoolInfo } from '../../../state/staking/usePoolInfo';
import { usePoolStakedBalance } from '../../../state/staking/usePoolStakedBalance';
import { useStakingCycleCountdown } from '../../../state/staking/useStakingCycleCountdown';
import { getStakingPendingCycleLine } from '../../../state/staking/stakingPendingSubtitleLines';
import { useEncodeStakingUnstake } from '../../../state/staking/useEncodeStaking';
import { Body3, Label2, H3 } from '../../Text';
import { TonTransactionNotification } from '../../connect/TonTransactionNotification';
import { StakingPoolIcon } from '../StakingPoolIcon';
import { usePortfolioBalances } from '../../../state/portfolio/usePortfolioBalances';
import { useStakingPoolAccess } from '../../../state/staking/stakingPoolAccess';
import { StakingPoolNotice } from '../StakingPoolNotice';
import { InlineRetryRow } from '../../shared/InlineRetryRow';

const ContentArea = styled.div`
    display: flex;
    flex-direction: column;
    width: 100%;
`;

const HeaderSection = styled.div`
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 16px;
`;

const PoolIconWrapper = styled.div`
    position: relative;
    flex-shrink: 0;
    width: 56px;
    height: 56px;
`;

const AmountSection = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-top: 1px;
    padding-bottom: 2px;
    min-width: 0;
`;

const AmountText = styled(H3)`
    color: ${p => p.theme.textPrimary};
    font-weight: 510;
    overflow-wrap: anywhere;
`;

const FiatText = styled(Label2)`
    color: ${p => p.theme.textSecondary};
    font-weight: 400;
`;

const ButtonsRow = styled.div`
    display: flex;
    gap: 8px;

    ${p =>
        (p.theme.proDisplayType === 'mobile' || p.theme.displayType === 'compact') &&
        css`
            display: grid;
            grid-template-columns: 1fr 1fr;
        `}
`;

const ActionsRow = styled.div`
    display: flex;
    justify-content: space-between;
    padding: 0 16px 16px;
    ${p =>
        (p.theme.proDisplayType === 'mobile' || p.theme.displayType === 'compact') &&
        css`
            flex-direction: column;
            gap: 8px;
        `}
`;

const WithdrawInfo = styled.div`
    display: flex;
    align-items: center;
    background: ${p => p.theme.buttonSecondaryBackground};
    color: ${p => p.theme.buttonSecondaryForeground};
    padding: 10px 12px;
    border-radius: 8px;
`;

const Body3Secondary = styled(Body3)`
    color: ${p => p.theme.textSecondary};
`;

const ActionButton = styled.button`
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px;
    min-height: 36px;
    background: ${p => p.theme.buttonSecondaryBackground};
    color: ${p => p.theme.buttonSecondaryForeground};
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-size: 14px;
    font-weight: 510;
    line-height: 20px;
    letter-spacing: -0.15px;
    white-space: nowrap;
    justify-content: center;

    &:hover {
        opacity: 0.88;
    }

    &:disabled {
        opacity: 0.56;
        cursor: default;
    }
`;

const ActionSign = styled.span`
    font-size: 16px;
    line-height: 1;
`;

const Divider = styled.div`
    height: 0.5px;
    background: ${p => p.theme.separatorCommon};
    width: 100%;
`;

const InfoRow = styled.div`
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 12px 16px;
    width: 100%;
    box-sizing: border-box;
`;

const InfoLeft = styled(Body3)`
    flex: 1;
    color: ${p => p.theme.textSecondary};
`;

const InfoRight = styled(Body3)`
    color: ${p => p.theme.textSecondary};
    text-align: right;
`;

const TokenRow = styled.div`
    display: flex;
    align-items: center;
    cursor: pointer;
    width: 100%;

    &:hover {
        background: ${p => p.theme.backgroundContentTint};
    }
`;

const TokenIconWrapper = styled.div`
    padding: 8px 0 8px 16px;
    flex-shrink: 0;
`;

const TokenIconImg = styled.img`
    width: 40px;
    height: 40px;
    border-radius: 22px;
    object-fit: cover;
    background: ${p => p.theme.backgroundContent};
`;

const TokenIconFallback = styled.div`
    width: 40px;
    height: 40px;
    border-radius: 22px;
    background: ${p => p.theme.backgroundContent};
`;

const TokenCenter = styled.div`
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 36px;
    min-width: 1px;
    padding: 10px 16px 10px 12px;
    gap: 0;
`;

const TokenInfoRow = styled.div`
    display: flex;
    gap: 8px;
    align-items: flex-start;
    width: 100%;
`;

const TokenNameLabel = styled(Label2)`
    flex: 1;
    color: ${p => p.theme.textPrimary};
    font-weight: 510;
    white-space: nowrap;
`;

const TokenAmountLabel = styled(Label2)`
    color: ${p => p.theme.textPrimary};
    font-weight: 510;
    white-space: nowrap;
    text-align: right;
`;

const TokenPriceText = styled(Body3)`
    flex: 1;
    color: ${p => p.theme.textSecondary};
    white-space: nowrap;
`;

const TokenFiatText = styled(Body3)`
    color: ${p => p.theme.textSecondary};
    white-space: nowrap;
    text-align: right;
`;

const TokenPriceChange = styled(Body3)<{ $negative?: boolean }>`
    color: ${p => (p.$negative ? p.theme.accentRed : p.theme.accentGreen)};
    white-space: nowrap;
`;

const DescriptionText = styled(Body3)`
    color: ${p => p.theme.textTertiary};
    padding: 8px 16px 16px;
    max-width: 520px;
    line-height: 16px;
`;

function useClaimAction(
    pool: PoolInfo | undefined,
    isLiquid: boolean,
    readyWithdraw: number,
    canWithdraw: boolean
) {
    const [params, setParams] = useState<TonConnectTransactionPayload | null>(null);
    const { mutateAsync: encodeClaim, isLoading } = useEncodeStakingUnstake();
    const assetId = useAnalyticsAssetId();
    const trackTransactionSent = useTrackTransactionSent();

    const canClaim = readyWithdraw > 0 && !isLiquid && !!pool && canWithdraw;

    const handleClaim = async () => {
        if (!pool) return;
        try {
            const encoded = await encodeClaim({ pool, amount: 0n, isSendAll: true });
            setParams(encoded);
        } catch {
            // encode mutation tracks error state via React Query
        }
    };

    const closeClaim = (result?: { senderChoice: SenderChoice }) => {
        if (result && pool) {
            trackTransactionSent({
                category: 'staking',
                category_detail: 'claim',
                asset: assetId.tonCoin(),
                amount: shiftedDecimals(readyWithdraw).toNumber(),
                fee_asset: toAnalyticsFeeAsset(result.senderChoice.type),
                staking_provider: pool.address,
                // Only non-liquid pools have a claimable withdrawal.
                is_liquid: false
            });
        }
        setParams(null);
    };

    return {
        canClaim,
        handleClaim,
        claimDisabled: isLoading || !!params,
        claimParams: params,
        closeClaim
    };
}

interface PoolDetailTokenRowProps {
    jettonMaster: string;
    onClick: () => void;
}

const PoolDetailTokenRow: FC<PoolDetailTokenRowProps> = ({ jettonMaster, onClick }) => {
    const { data: jettonBalance } = useJettonBalance(jettonMaster);
    const { data: jettonInfo } = useJettonInfo(jettonMaster);
    const { data: jettonRate } = useRate(jettonMaster);

    const iconUrl =
        jettonBalance?.jetton?.image ?? jettonInfo?.metadata?.image ?? jettonInfo?.preview;

    const symbol = jettonBalance?.jetton?.symbol ?? jettonInfo?.metadata?.symbol ?? 'tsTON';

    const tokenAmount = useMemo(() => {
        if (!jettonBalance) return undefined;
        const decimals = jettonBalance.jetton?.decimals ?? 9;
        return new BigNumber(jettonBalance.balance).div(new BigNumber(10).pow(decimals));
    }, [jettonBalance]);

    const { fiatPrice, fiatAmount } = useFormatFiat(jettonRate, tokenAmount);
    const diff24h = jettonRate?.diff24h;
    const isNegative = diff24h ? diff24h.startsWith('−') : false;

    return (
        <TokenRow onClick={onClick}>
            <TokenIconWrapper>
                {iconUrl ? <TokenIconImg src={iconUrl} alt={symbol} /> : <TokenIconFallback />}
            </TokenIconWrapper>
            <TokenCenter>
                <TokenInfoRow>
                    <TokenNameLabel>{symbol}</TokenNameLabel>
                    <TokenAmountLabel>
                        {tokenAmount ? formatter.formatDisplay(tokenAmount) : '—'}
                    </TokenAmountLabel>
                </TokenInfoRow>
                <TokenInfoRow>
                    <TokenPriceText>
                        {fiatPrice}
                        {diff24h && (
                            <TokenPriceChange $negative={isNegative}> {diff24h}</TokenPriceChange>
                        )}
                    </TokenPriceText>
                    {fiatAmount && <TokenFiatText>{fiatAmount}</TokenFiatText>}
                </TokenInfoRow>
            </TokenCenter>
        </TokenRow>
    );
};

const PendingOperationsSection: FC<{
    pendingDeposit: number;
    readyWithdraw: number;
}> = ({ pendingDeposit, readyWithdraw }) => {
    const { t } = useTranslation();

    if (pendingDeposit <= 0 && readyWithdraw <= 0) return null;

    return (
        <>
            <Divider />
            <InfoRow>
                {pendingDeposit > 0 && (
                    <InfoLeft>
                        {t('staking_pending_deposit', {
                            amount: formatter.formatDisplay(shiftedDecimals(pendingDeposit))
                        })}
                    </InfoLeft>
                )}
                {readyWithdraw > 0 && (
                    <InfoRight>
                        {t('staking_ready_withdraw', {
                            amount: formatter.formatDisplay(shiftedDecimals(readyWithdraw))
                        })}
                    </InfoRight>
                )}
            </InfoRow>
        </>
    );
};

interface StakingPoolDetailContentProps {
    poolAddress?: string;
    renderHeader: (props: {
        title: string;
        hasMultipleStakingPositions: boolean;
        isError: boolean;
    }) => ReactNode;
}

export const StakingPoolDetailContent = ({
    poolAddress,
    renderHeader
}: StakingPoolDetailContentProps) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { address: routeAddress } = useParams() as { address?: string };
    const address = poolAddress ?? routeAddress;
    const { data: portfolio } = usePortfolioBalances();

    const stakingPositionsCount = useMemo(() => {
        if (!portfolio) return 0;

        const positionsCount = portfolio.stakingPositions.length;
        const stakingTokenBalancesCount = portfolio.tokenBalances.filter(
            token => token.stakingPool
        ).length;
        return positionsCount + stakingTokenBalancesCount;
    }, [portfolio]);

    const { data: pool, isError: isPoolError } = usePoolInfo(address);

    useEffect(() => {
        if (isPoolError) {
            navigate(AppRoute.staking);
        }
    }, [isPoolError, navigate]);

    const { tonAmount: stakedAmount, position, isLiquid } = usePoolStakedBalance(pool);
    const { data: tonRate } = useRate(CryptoCurrency.TON);
    const countdown = useStakingCycleCountdown(pool);
    const liquidJettonMaster = isLiquid ? pool?.liquidJettonMaster : undefined;
    const { data: poolIconJettonInfo } = useJettonInfo(liquidJettonMaster ?? '');
    const { fiatAmount } = useFormatFiat(tonRate, stakedAmount);
    const displayAmount = stakedAmount
        ? formatTokenDisplay(stakedAmount, BRAND_CONFIG.coinSymbol)
        : `— ${BRAND_CONFIG.coinSymbol}`;
    const { pendingWithdraw = 0, pendingDeposit = 0, readyWithdraw = 0 } = position ?? {};

    const cycleEndDate = pool && pendingWithdraw > 0 ? pool.cycleEnd * 1000 : undefined;
    const formattedCycleDate = useDateFormat(
        cycleEndDate,
        useMemo<Intl.DateTimeFormatOptions>(
            () => ({
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                hour: undefined,
                minute: undefined
            }),
            []
        )
    );

    const withdrawDateStr = useMemo(() => {
        if (pendingWithdraw <= 0 || !formattedCycleDate) return '';
        return getStakingPendingCycleLine(t, pendingWithdraw, countdown);
    }, [pendingWithdraw, formattedCycleDate, t, countdown]);

    const liquidDesc = useMemo(() => {
        if (!isLiquid || !pool) return '';
        const symbol = poolIconJettonInfo?.metadata?.symbol ?? 'tsTON';
        return t('staking_pool_liquid_desc', { pool: pool.name, token: symbol, tokenName: symbol });
    }, [isLiquid, pool, poolIconJettonInfo, t]);

    const access = useStakingPoolAccess(pool);
    const { canClaim, handleClaim, claimDisabled, claimParams, closeClaim } = useClaimAction(
        pool,
        isLiquid,
        readyWithdraw,
        access.canWithdraw
    );

    const navigateToPool = (route: string) => {
        if (!address) return;
        navigate(AppRoute.staking + route + '/' + address);
    };

    const handleTokenClick = () => {
        if (liquidJettonMaster) {
            navigate(AppRoute.coins + '/' + liquidJettonMaster);
        }
    };

    const hasMultipleStakingPositions = stakingPositionsCount > 1;

    if (isPoolError) {
        return (
            <>
                {renderHeader({ title: '', hasMultipleStakingPositions, isError: true })}
                <ContentArea>
                    <InfoRow>
                        <InfoLeft>{t('error_occurred')}</InfoLeft>
                    </InfoRow>
                </ContentArea>
            </>
        );
    }

    return (
        <>
            {renderHeader({
                title: pool?.name ?? '',
                hasMultipleStakingPositions,
                isError: false
            })}
            <ContentArea>
                <HeaderSection>
                    <PoolIconWrapper>
                        <StakingPoolIcon pool={pool} size={56} />
                    </PoolIconWrapper>
                    <AmountSection>
                        <AmountText>{displayAmount}</AmountText>
                        {fiatAmount && <FiatText>{fiatAmount}</FiatText>}
                    </AmountSection>
                </HeaderSection>
                <ActionsRow>
                    <ButtonsRow>
                        {(!pool || access.canDeposit) && (
                            <ActionButton onClick={() => navigateToPool(StakingRoute.stake)}>
                                <ActionSign>+</ActionSign>
                                {t('staking_action_stake')}
                            </ActionButton>
                        )}
                        {access.withdraw !== 'external' && (
                            <ActionButton
                                onClick={() => navigateToPool(StakingRoute.unstake)}
                                disabled={!access.canWithdraw}
                            >
                                <ActionSign>&mdash;</ActionSign>
                                {t('staking_action_unstake')}
                            </ActionButton>
                        )}
                        {canClaim && (
                            <ActionButton onClick={handleClaim} disabled={claimDisabled}>
                                {t('staking_claim')}
                            </ActionButton>
                        )}
                    </ButtonsRow>
                    {withdrawDateStr && (
                        <WithdrawInfo>
                            <Body3Secondary>{withdrawDateStr}</Body3Secondary>
                        </WithdrawInfo>
                    )}
                </ActionsRow>
                {access.notice && (
                    <div className="px-4 pb-4">
                        <StakingPoolNotice kind={access.notice} />
                    </div>
                )}
                {access.withdraw === 'pools-error' && (
                    <InlineRetryRow
                        text={t('staking_pools_load_error')}
                        onRetry={access.retryPools}
                    />
                )}
                <PendingOperationsSection
                    pendingDeposit={pendingDeposit}
                    readyWithdraw={readyWithdraw}
                />
                {liquidJettonMaster && (
                    <>
                        <Divider />
                        <PoolDetailTokenRow
                            jettonMaster={liquidJettonMaster}
                            onClick={handleTokenClick}
                        />
                        {liquidDesc && <DescriptionText>{liquidDesc}</DescriptionText>}
                    </>
                )}
                {countdown && (
                    <InfoRow>
                        <InfoLeft>{t('staking_next_cycle_message', { value: countdown })}</InfoLeft>
                    </InfoRow>
                )}
            </ContentArea>
            <TonTransactionNotification
                handleClose={closeClaim}
                params={claimParams}
                waitInvalidation
            />
        </>
    );
};
