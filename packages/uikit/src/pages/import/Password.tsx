import { useQueryClient } from '@tanstack/react-query';
import { FC, useEffect } from 'react';
import { CheckLottieIcon } from '../../components/lottie/LottieIcons';
import { useTranslation } from '../../hooks/translation';

export const FinalView: FC<{ afterCompleted: () => void }> = ({ afterCompleted }) => {
    const { t } = useTranslation();
    const client = useQueryClient();

    useEffect(() => {
        client.invalidateQueries([]);
        setTimeout(afterCompleted, 3000);
    }, [client, afterCompleted]);

    // The modal body is inset 64px at the top (close button) and 16px at the
    // bottom; -mt-12 evens the insets so the content centers on the whole card.
    return (
        <div className="-mt-12 flex flex-1 flex-col items-center justify-center text-center">
            <CheckLottieIcon />
            <h2 className="text-h2 text-textPrimary">{t('check_words_success')}</h2>
        </div>
    );
};
