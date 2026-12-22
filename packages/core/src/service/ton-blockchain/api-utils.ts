import { APIConfig } from '../../entries/apis';
import { Account, AccountsApi } from '../../tonApiV2';
import { Address } from '@ton/core';

export async function fetchAccountBatched(api: APIConfig, address: string) {
    return new Promise<Account>((resolve, reject) => {
        addAccountToFetchBatch(api, address, { resolve, reject });
    });
}

interface AccountCallbacks {
    resolve: (account: Account) => void;
    reject: (reason: unknown) => void;
}

let batchedAccountsFetcher: BatchedAccountsFetcher | undefined;
function addAccountToFetchBatch(api: APIConfig, address: string, callbacks: AccountCallbacks) {
    if (batchedAccountsFetcher?.isFlushed) {
        batchedAccountsFetcher = undefined;
    }

    if (!batchedAccountsFetcher) {
        batchedAccountsFetcher = new BatchedAccountsFetcher(api);
    }

    batchedAccountsFetcher.addAccount(address, callbacks);
}

export class BatchedAccountsFetcher {
    private accountsFetchRequest: { address: string; callbacks: AccountCallbacks }[] = [];

    public isFlushed = false;

    private timeout: ReturnType<typeof setTimeout> | undefined;

    constructor(private readonly api: APIConfig) {}

    addAccount(address: string, callbacks: AccountCallbacks) {
        if (this.isFlushed) {
            throw new Error('Flushed');
        }

        this.accountsFetchRequest.push({
            address,
            callbacks
        });

        if (this.accountsFetchRequest.length === 1) {
            this.timeout = setTimeout(() => this.flush(), 100);
        } else if (this.accountsFetchRequest.length === 100) {
            clearTimeout(this.timeout);
            this.flush();
        }
    }

    private async flush() {
        if (this.isFlushed) {
            return;
        }

        this.isFlushed = true;

        let accounts: Account[];
        try {
            const response = await new AccountsApi(this.api.tonApiV2).getAccounts({
                getBlockchainRawAccountsRequest: {
                    accountIds: this.accountsFetchRequest.map(item =>
                        Address.parse(item.address).toRawString()
                    )
                }
            });
            accounts = response.accounts;
        } catch (error) {
            this.accountsFetchRequest.forEach(item => item.callbacks.reject(error));
            return;
        }

        this.accountsFetchRequest.forEach(item => {
            const rawAddress = Address.parse(item.address).toRawString();
            const account = accounts.find((a: Account) => a.address === rawAddress);
            if (account) {
                item.callbacks.resolve(account);
            } else {
                item.callbacks.reject(new Error(`Account ${item.address} is missing in response`));
            }
        });
    }
}
