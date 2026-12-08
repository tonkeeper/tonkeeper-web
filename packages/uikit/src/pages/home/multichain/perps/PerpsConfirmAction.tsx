import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { Button } from '../../../../primitives';

/** The confirm control of every Perps confirmation. */
export const PerpsConfirmAction: FC<{
    disabled?: boolean;
    loading?: boolean;
    onConfirm: () => void;
}> = ({ disabled, loading, onConfirm }) => {
    const { t } = useTranslation();
    return (
        <Button
            variant="primaryBlue"
            size="large"
            fullWidth
            disabled={disabled}
            loading={loading}
            onClick={onConfirm}
        >
            {t('confirm')}
        </Button>
    );
};
