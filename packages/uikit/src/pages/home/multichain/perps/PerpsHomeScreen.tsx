import { FC, useEffect, useRef, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    depositIsInFlight,
    PerpsPendingDeposit
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingJournal';
import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import {
    PerpsPendingWithdrawal,
    withdrawalIsPending
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawJournal';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { cn } from '../../../../libs/css';
import { useAnalyticsTrack } from '../../../../hooks/analytics';
import { useNavigate } from '../../../../hooks/router/useNavigate';
import { useTranslation } from '../../../../hooks/translation';
import { multichainHistoryPerpsPath, MultichainRoute, PerpsRoute } from '../../../../libs/routes';
import { Button } from '../../../../primitives';
import IcClockOutline28 from '../../../../icons/components/IcClockOutline28';
import IcMagnifyingGlassOutline28 from '../../../../icons/components/IcMagnifyingGlassOutline28';
import { useOpenPerpsMarket } from '../../../../state/perps/perpsEntry';
import { usePerpsAccount } from '../../../../state/perps/usePerpsAccount';
import { usePerpsDeposits } from '../../../../state/perps/usePerpsDeposit';
import { usePerpsRegionRestricted } from '../../../../state/perps/usePerpsEnabled';
import { openPerpsRegionSheet } from '../../../../state/perps/perpsRegionSheet';
import { usePerpsMarketImages } from '../../../../state/perps/usePerpsMarkets';
import { usePerpsOpenOrders, usePerpsPositions } from '../../../../state/perps/usePerpsPositions';
import { usePerpsTrading } from '../../../../state/perps/usePerpsTrading';
import { usePerpsWithdrawals } from '../../../../state/perps/usePerpsWithdraw';
import { HomeHeaderIconButton } from '../HomeHeaderIconButton';
import { PerpsDepositFlow } from './deposit/PerpsDepositFlow';
import { PerpsDepositStatusToast } from './deposit/PerpsDepositStatusToast';
import { PerpsBalanceCard } from './PerpsBalanceCard';
import { PerpsFundingStep, PerpsFundingStepsSheet } from './PerpsFundingStepsSheet';
import { PerpsFundingStrip } from './PerpsFundingStrip';
import { PerpsExploreSection } from './PerpsExploreSection';
import { PerpsIntro } from './PerpsIntro';
import { PerpsOpenPositions } from './PerpsOpenPositions';
import { PerpsLimitOrders } from './order/PerpsLimitOrders';
import { PerpsRegionBanner } from './PerpsRegionBanner';
import { PerpsScreenHeader } from './PerpsScreenHeader';
import { PerpsWithdrawFlow } from './withdraw/PerpsWithdrawFlow';

type FundingSheet =
    | { kind: 'deposit'; deposit: PerpsPendingDeposit }
    | { kind: 'withdraw'; withdrawal: PerpsPendingWithdrawal };

const stepStates = (active: number, count: number): PerpsFundingStep['state'][] =>
    Array.from({ length: count }, (_, index) =>
        index < active ? 'done' : index === active ? 'active' : 'pending'
    );

export const PerpsHomeScreen: FC<{ compact: boolean }> = ({ compact }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { data: account } = usePerpsAccount();
    const openMarket = useOpenPerpsMarket();
    const openSearch = () => navigate(`${MultichainRoute.perps}${PerpsRoute.search}`);
    const restricted = usePerpsRegionRestricted();
    const track = useAnalyticsTrack();
    const bannerReported = useRef(false);
    // Once per opening of the screen, also when the region turns restricted while it is up.
    useEffect(() => {
        if (!restricted || bannerReported.current) return;
        bannerReported.current = true;
        void track({
            eventName: 'perps_region_restricted_shown',
            surface: 'banner',
            source: 'config',
            flow: 'home'
        });
    }, [restricted, track]);
    const neverFunded = account !== undefined && account.kind !== 'active';
    const unfunded = !restricted && neverFunded;
    const [depositOpen, setDepositOpen] = useState(false);
    const [withdrawOpen, setWithdrawOpen] = useState(false);
    const [preparingWithdraw, setPreparingWithdraw] = useState(false);
    const { ensureTradingKey } = usePerpsTrading();
    // Without the trading key on this device the service reads no free funds, so
    // the key is made ready first, as on the native apps, and Max has a balance.
    const openWithdraw = async () => {
        if (
            account?.kind === 'active' &&
            (!account.hasL2Key || account.availableBalance === undefined)
        ) {
            setPreparingWithdraw(true);
            try {
                await ensureTradingKey({ forTrade: false });
            } catch {
                return;
            } finally {
                setPreparingWithdraw(false);
            }
        }
        setWithdrawOpen(true);
    };
    const [basicsOpen, setBasicsOpen] = useState(false);
    const { deposits, markSeen } = usePerpsDeposits();
    const { withdrawals } = usePerpsWithdrawals();
    const pendingWithdrawals = withdrawals
        .filter(withdrawalIsPending)
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
    const pendingDeposits = deposits
        .filter(depositIsInFlight)
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
    const [fundingSheet, setFundingSheet] = useState<FundingSheet>();
    const openDeposit = () => setDepositOpen(true);
    const { data: positions = [] } = usePerpsPositions();
    const { data: openOrders = [] } = usePerpsOpenOrders();
    const marketImages = usePerpsMarketImages(
        Array.from(
            new Set([
                ...positions.map(position => position.marketId),
                ...openOrders.map(item => item.marketId)
            ])
        )
    );

    return (
        <div
            className={cn(
                'flex flex-col bg-backgroundPage',
                compact ? 'min-h-full' : 'min-h-screen'
            )}
        >
            <PerpsScreenHeader
                backTo={MultichainRoute.home}
                title={t('perps_title')}
                caption={{ label: t('perps_learn_basics'), onClick: () => setBasicsOpen(true) }}
                wide
                right={
                    <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
                        {!neverFunded && (
                            <HomeHeaderIconButton
                                label={t('perps_history')}
                                icon={<IcClockOutline28 />}
                                onClick={() => navigate(multichainHistoryPerpsPath())}
                            />
                        )}
                        <HomeHeaderIconButton
                            label={t('perps_search')}
                            icon={<IcMagnifyingGlassOutline28 />}
                            onClick={openSearch}
                        />
                    </div>
                }
            />
            <div className="flex flex-1 flex-col gap-4 px-4 pb-4 pt-2">
                {restricted ? (
                    <PerpsRegionBanner
                        onLearnMore={() =>
                            openPerpsRegionSheet({ source: 'config', flow: 'learn_more' })
                        }
                    />
                ) : (
                    <PerpsBalanceCard
                        state={account}
                        onDeposit={openDeposit}
                        onWithdraw={() => void openWithdraw()}
                        withdrawLoading={preparingWithdraw}
                    >
                        {pendingDeposits.map(deposit => {
                            const seconds = deposit.estimatedDurationSeconds;
                            return (
                                <PerpsFundingStrip
                                    key={deposit.operationId}
                                    title={t('perps_form_deposit_status_amount', {
                                        amount: formatPerpsUsd(
                                            new BigNumber(deposit.depositAmountUnits).shiftedBy(
                                                -PERPS_USDC_DECIMALS
                                            )
                                        )
                                    })}
                                    duration={
                                        seconds === undefined
                                            ? undefined
                                            : t('perps_form_approx_minutes', {
                                                  minutes: Math.max(1, Math.ceil(seconds / 60))
                                              })
                                    }
                                    onClick={() => setFundingSheet({ kind: 'deposit', deposit })}
                                />
                            );
                        })}
                        {pendingWithdrawals.map(withdrawal => (
                            <PerpsFundingStrip
                                key={withdrawal.operationId}
                                title={t('perps_form_withdraw_status_amount', {
                                    amount: formatPerpsUsd(
                                        new BigNumber(withdrawal.debitUnits).shiftedBy(
                                            -PERPS_USDC_DECIMALS
                                        )
                                    )
                                })}
                                duration={
                                    withdrawal.estimatedDurationSeconds === undefined
                                        ? undefined
                                        : t('perps_form_approx_minutes', {
                                              minutes: Math.max(
                                                  1,
                                                  Math.ceil(
                                                      withdrawal.estimatedDurationSeconds / 60
                                                  )
                                              )
                                          })
                                }
                                onClick={() => setFundingSheet({ kind: 'withdraw', withdrawal })}
                            />
                        ))}
                    </PerpsBalanceCard>
                )}
                <PerpsOpenPositions
                    positions={positions}
                    images={marketImages}
                    onOpen={marketId => openMarket(marketId, 'position')}
                />
                <PerpsLimitOrders
                    orders={openOrders}
                    images={marketImages}
                    onOpen={marketId => openMarket(marketId, 'position')}
                />
                <PerpsExploreSection onOpenSearch={openSearch} />
            </div>
            {unfunded && (
                <div className="sticky bottom-0 px-4 pb-4">
                    <Button variant="primaryBlue" size="large" fullWidth onClick={openDeposit}>
                        {t('perps_deposit')}
                    </Button>
                </div>
            )}
            <PerpsDepositStatusToast deposits={deposits} show="progress" onSeen={markSeen} />
            {/* Mounted once opened, so the page reads no wallet assets before that. */}
            {depositOpen && (
                <PerpsDepositFlow
                    isOpen
                    onClose={() => setDepositOpen(false)}
                    source="perps_home"
                />
            )}
            {fundingSheet?.kind === 'deposit' && (
                <PerpsFundingStepsSheet
                    isOpen
                    onClose={() => setFundingSheet(undefined)}
                    title={t('perps_form_deposit_status_title')}
                    steps={[
                        t('perps_form_deposit_step_sending'),
                        t('perps_form_deposit_step_converting'),
                        t('perps_form_deposit_step_transferring')
                    ].map((label, index) => ({
                        label,
                        state: stepStates(
                            fundingSheet.deposit.stage === 'sourcePending' ||
                                fundingSheet.deposit.stage === 'needsAuthorization'
                                ? 0
                                : 1,
                            3
                        )[index]
                    }))}
                    help={t('perps_form_deposit_status_help')}
                />
            )}
            {fundingSheet?.kind === 'withdraw' && (
                <PerpsFundingStepsSheet
                    isOpen
                    onClose={() => setFundingSheet(undefined)}
                    title={t('perps_form_withdraw_status_title')}
                    steps={[
                        t('perps_form_withdraw_step_withdrawing'),
                        t('perps_form_withdraw_step_converting', {
                            symbol: fundingSheet.withdrawal.destinationSymbol
                        }),
                        t('perps_form_withdraw_step_sending')
                    ].map((label, index) => ({
                        label,
                        state: stepStates(
                            fundingSheet.withdrawal.stage === 'signed' ||
                                fundingSheet.withdrawal.stage === 'sending'
                                ? 0
                                : 1,
                            3
                        )[index]
                    }))}
                    help={t('perps_form_withdraw_status_help')}
                />
            )}
            {withdrawOpen && <PerpsWithdrawFlow isOpen onClose={() => setWithdrawOpen(false)} />}
            {basicsOpen && <PerpsIntro mode="basics" onClose={() => setBasicsOpen(false)} />}
        </div>
    );
};
