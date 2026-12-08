import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import IcDoneBold16 from '../../../../../icons/components/IcDoneBold16';
import { Modal } from '../../../../../primitives/Modal';
import { PerpsDepositAsset, PerpsDepositAssetCell } from './PerpsDepositAssetCell';

/** The wallet's assets a deposit can be paid with; the chosen one carries a check mark. */
export const PerpsDepositAssetSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    assets: PerpsDepositAsset[];
    selectedAssetId?: string;
    onSelect: (asset: PerpsDepositAsset) => void;
    /** Leaves out the line that says the asset is converted to dollars. */
    withoutConversionNote?: boolean;
}> = ({ isOpen, onClose, assets, selectedAssetId, onSelect, withoutConversionNote }) => {
    const { t } = useTranslation();

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            heading={t('add_funds_choose_asset_title')}
            subheading={withoutConversionNote ? undefined : t('perps_deposit_converted_to_usd')}
            mobileHeight="auto"
        >
            <div className="mb-4 overflow-hidden rounded-medium bg-backgroundContent">
                {assets.map((asset, idx) => (
                    <div
                        key={asset.assetId}
                        className={idx === 0 ? undefined : 'border-t border-separatorCommon'}
                    >
                        <PerpsDepositAssetCell
                            asset={asset}
                            onClick={() => onSelect(asset)}
                            accessory={
                                asset.assetId === selectedAssetId && (
                                    <IcDoneBold16 className="size-4 shrink-0 text-accentBlue" />
                                )
                            }
                        />
                    </div>
                ))}
            </div>
        </Modal>
    );
};
