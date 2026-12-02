import { MultisigOrderViolation } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/multisig-encoder';

export const multisigViolationKey = (violation: MultisigOrderViolation) => {
    switch (violation) {
        case 'duplicate_signers':
            return 'multisig_order_error_duplicate_signers';
        case 'duplicate_proposers':
            return 'multisig_order_error_duplicate_proposers';
        case 'threshold_above_unique':
            return 'multisig_order_error_threshold';
        default:
            return 'multisig_order_error_unsupported';
    }
};
