import { FC } from 'react';
import LottieReact from 'lottie-react';

import { NewMultichainNetwork } from '@tonkeeper/core/dist/service/multichainNewNetworks';

import confettiLeft from '../../../../components/lottie/NewNetworksConfettiLeft.json';
import confettiRight from '../../../../components/lottie/NewNetworksConfettiRight.json';
import { useTranslation } from '../../../../hooks/translation';
import IcLogo from '../../../../icons/components/IcLogo';
import { cn } from '../../../../libs/css';
import { Button, Loader, Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives';
import { networkIcon, networkLabel } from '../multichain-utils';

export type NewNetworksPhase =
    | { kind: 'loading' }
    | { kind: 'added'; networks: NewMultichainNetwork[] }
    | { kind: 'error' };

/** Icon centres sit on the middle ring: 136 of the orbit's 368, as a share of its side. */
const ICON_ORBIT_RADIUS = 136 / 368;
const FIRST_ICON_ANGLE = -135;

const SPIN = 'animate-[spin_5.7s_linear_infinite] motion-reduce:animate-none';
const COUNTER_SPIN = 'animate-[spin_5.7s_linear_infinite_reverse] motion-reduce:animate-none';

const iconPosition = (index: number, count: number) => {
    const angle = ((FIRST_ICON_ANGLE + (index * 360) / count) * Math.PI) / 180;
    return {
        left: `${(0.5 + ICON_ORBIT_RADIUS * Math.cos(angle)) * 100}%`,
        top: `${(0.5 + ICON_ORBIT_RADIUS * Math.sin(angle)) * 100}%`
    };
};

const NewNetworksOrbit: FC<{ networks: NewMultichainNetwork[]; phase: NewNetworksPhase }> = ({
    networks,
    phase
}) => {
    const spinning = phase.kind === 'loading';
    const paused = !spinning && '[animation-play-state:paused]';

    return (
        <div className="relative aspect-square w-full max-w-[368px]">
            <div className="absolute inset-0 rounded-full border border-separatorCommon opacity-50" />
            <div className="absolute inset-[13.04%] rounded-full border border-separatorCommon" />
            <div className="absolute inset-[26.09%] rounded-full border border-separatorCommon" />
            <div className={cn('absolute inset-0', SPIN, paused)}>
                {networks.map((network, index) => (
                    <div
                        key={network}
                        className="absolute size-[17.39%] -translate-x-1/2 -translate-y-1/2"
                        style={iconPosition(index, networks.length)}
                    >
                        {/* The backing stays opaque so the rings never show through a greyed icon. */}
                        <div
                            title={networkLabel(network)}
                            className={cn(
                                'size-full rounded-full bg-backgroundPage p-1',
                                COUNTER_SPIN,
                                paused
                            )}
                        >
                            <div
                                className={cn(
                                    'size-full overflow-hidden rounded-full transition-[filter,opacity] duration-500 [&>svg]:size-full',
                                    !(phase.kind === 'added' && phase.networks.includes(network)) &&
                                        'opacity-50 grayscale'
                                )}
                            >
                                {networkIcon(network)}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
            <IcLogo className="absolute left-1/2 top-1/2 size-[27.17%] -translate-x-1/2 -translate-y-1/2 text-iconPrimary" />
            {phase.kind === 'added' && (
                <div className="pointer-events-none absolute inset-x-0 top-0 flex h-full overflow-hidden motion-reduce:hidden">
                    <LottieReact
                        animationData={confettiLeft}
                        loop={false}
                        autoplay
                        className="w-1/2 self-start"
                    />
                    <LottieReact
                        animationData={confettiRight}
                        loop={false}
                        autoplay
                        className="w-1/2 self-start"
                    />
                </div>
            )}
        </div>
    );
};

export const MultichainNewNetworksModal: FC<{
    isOpen: boolean;
    onClose: () => void;
    onRetry: () => void;
    networks: NewMultichainNetwork[];
    phase: NewNetworksPhase;
}> = ({ isOpen, onClose, onRetry, networks, phase }) => {
    const { t } = useTranslation();

    const joinNames = (names: string[]) =>
        names.length > 1
            ? t('new_networks_list_last', {
                  first: names.slice(0, -1).join(', '),
                  last: names[names.length - 1]
              })
            : names[0] ?? '';

    let title: string;
    let subtitle: string;
    switch (phase.kind) {
        case 'loading':
            title = t('new_networks_loading_title');
            subtitle = t('new_networks_loading_subtitle');
            break;
        case 'added':
            title = t('new_networks_added_title');
            subtitle = t(
                phase.networks.length > 1
                    ? 'new_networks_added_subtitle_multiple'
                    : 'new_networks_added_subtitle_single',
                { networks: joinNames(phase.networks.map(networkLabel)) }
            );
            break;
        case 'error':
            title = t('new_networks_error_title');
            subtitle = t('new_networks_error_subtitle');
            break;
    }

    return (
        <Modal isOpen={isOpen} onClose={onClose} variant="content" mobileHeight="full">
            <div className="flex min-h-full flex-col items-center justify-center gap-4 px-4">
                <NewNetworksOrbit networks={networks} phase={phase} />
                <div className="flex flex-col items-center gap-1 px-4 pb-4 text-center text-balance">
                    <h2 className="text-h2 text-textPrimary">{title}</h2>
                    <p className="text-body1 text-textSecondary">{subtitle}</p>
                </div>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    {phase.kind === 'loading' && (
                        <div className="flex h-14 items-center justify-center">
                            <Loader />
                        </div>
                    )}
                    {phase.kind === 'added' && (
                        <Button variant="primaryBlue" size="large" fullWidth onClick={onClose}>
                            {t('new_networks_open_wallet')}
                        </Button>
                    )}
                    {phase.kind === 'error' && (
                        <div className="flex flex-col gap-2">
                            <Button variant="primaryBlue" size="large" fullWidth onClick={onRetry}>
                                {t('new_networks_try_again')}
                            </Button>
                            <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                                {t('new_networks_open_wallet')}
                            </Button>
                        </div>
                    )}
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
