# MultichainApi

All URIs are relative to *https://battery.tonkeeper.com*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**estimate**](MultichainApi.md#estimateoperation) | **POST** /estimate |  |
| [**getTransaction**](MultichainApi.md#gettransaction) | **GET** /transaction |  |
| [**send**](MultichainApi.md#sendoperation) | **POST** /send |  |



## estimate

> EstimateResponse estimate(estimateRequest, acceptLanguage, xTonConnectAuth, xWalletID, authorization, xWalletAuthorization, xEnterpriseAuth, xProAuth)



Estimate what an operation will cost, on any chain. The request body is picked by its \&quot;chain\&quot; field, and each chain takes the values its own estimator needs.

### Example

```ts
import {
  Configuration,
  MultichainApi,
} from '';
import type { EstimateOperationRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new MultichainApi();

  const body = {
    // EstimateRequest
    estimateRequest: ...,
    // string (optional)
    acceptLanguage: ru-RU,ru;q=0.5,
    // string (optional)
    xTonConnectAuth: NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. (optional)
    xWalletID: aia4kzm6zmtrdhv3iqy3knmnjaxoqy54migq,
    // string | Bearer token for WalletID-based requests, \"Bearer <token>\". A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. (optional)
    authorization: Bearer NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\"keeper.wallet.auth.v1\") | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. (optional)
    xWalletAuthorization: MCr-AZmLXTXN5MxMMpzx3k3XHQYxn3qE967viec3RQd-rCdDXZ3HHPj9addvd2QzJTxN1LOe0imcQ8MOqdSYpgA,
    // string | Enterprise access token; use with Tron battery billing for enterprise accounts (optional)
    xEnterpriseAuth: NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | JWT token from Pro service for free charges verification (optional)
    xProAuth: xProAuth_example,
  } satisfies EstimateOperationRequest;

  try {
    const data = await api.estimate(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **estimateRequest** | [EstimateRequest](EstimateRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xTonConnectAuth** | `string` |  | [Optional] [Defaults to `undefined`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **xEnterpriseAuth** | `string` | Enterprise access token; use with Tron battery billing for enterprise accounts | [Optional] [Defaults to `undefined`] |
| **xProAuth** | `string` | JWT token from Pro service for free charges verification | [Optional] [Defaults to `undefined`] |

### Return type

[**EstimateResponse**](EstimateResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The estimate, shaped by the chain it was asked for. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## getTransaction

> GetTransaction200Response getTransaction(chain, hash)



Return how many battery charges a transaction consumed. Public: it exposes only the charge cost of a transaction the caller already knows the hash of.

### Example

```ts
import {
  Configuration,
  MultichainApi,
} from '';
import type { GetTransactionRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new MultichainApi();

  const body = {
    // 'tron' | 'ton' | 'sol' | 'eth' | 'bsc' | 'arb' | 'base' | 'polygon' | 'robinhood' | tron, ton, sol, or an EVM network the relay serves: eth, bsc, arb, base, polygon, robinhood.
    chain: chain_example,
    // string | transaction hash. For TRON this is the txid. For TON it is either the on-chain transaction hash or the hash of the external message the wallet signed; both hex and base64 are accepted. For an EVM network it is the hash /send returned, 0x-prefixed hex. For Solana it is the transaction signature, base58.
    hash: 6c4e6d3a2b1f0e9d8c7b6a5948372615043f2e1d0c9b8a7968574635241302f1,
  } satisfies GetTransactionRequest;

  try {
    const data = await api.getTransaction(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **chain** | `tron`, `ton`, `sol`, `eth`, `bsc`, `arb`, `base`, `polygon`, `robinhood` | tron, ton, sol, or an EVM network the relay serves: eth, bsc, arb, base, polygon, robinhood. | [Defaults to `undefined`] [Enum: tron, ton, sol, eth, bsc, arb, base, polygon, robinhood] |
| **hash** | `string` | transaction hash. For TRON this is the txid. For TON it is either the on-chain transaction hash or the hash of the external message the wallet signed; both hex and base64 are accepted. For an EVM network it is the hash /send returned, 0x-prefixed hex. For Solana it is the transaction signature, base58. | [Defaults to `undefined`] |

### Return type

[**GetTransaction200Response**](GetTransaction200Response.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | success |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## send

> SendResponse send(sendRequest, xTonConnectAuth, xWalletID, authorization, xWalletAuthorization, xEnterpriseAuth, xPromo, xProAuth)



Send an operation, on any chain. The request body is picked by its \&quot;chain\&quot; field, and each chain takes the values its own relayer needs.

### Example

```ts
import {
  Configuration,
  MultichainApi,
} from '';
import type { SendOperationRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new MultichainApi();

  const body = {
    // SendRequest
    sendRequest: ...,
    // string (optional)
    xTonConnectAuth: NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. (optional)
    xWalletID: aia4kzm6zmtrdhv3iqy3knmnjaxoqy54migq,
    // string | Bearer token for WalletID-based requests, \"Bearer <token>\". A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. (optional)
    authorization: Bearer NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\"keeper.wallet.auth.v1\") | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. (optional)
    xWalletAuthorization: MCr-AZmLXTXN5MxMMpzx3k3XHQYxn3qE967viec3RQd-rCdDXZ3HHPj9addvd2QzJTxN1LOe0imcQ8MOqdSYpgA,
    // string | Enterprise access token; use with Tron battery billing for enterprise accounts (optional)
    xEnterpriseAuth: NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Promo code the client wants applied. For now it is only accepted, nothing is redeemed by it. (optional)
    xPromo: HAMSTER,
    // string | JWT token from Pro service for free charges verification (optional)
    xProAuth: xProAuth_example,
  } satisfies SendOperationRequest;

  try {
    const data = await api.send(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sendRequest** | [SendRequest](SendRequest.md) |  | |
| **xTonConnectAuth** | `string` |  | [Optional] [Defaults to `undefined`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **xEnterpriseAuth** | `string` | Enterprise access token; use with Tron battery billing for enterprise accounts | [Optional] [Defaults to `undefined`] |
| **xPromo** | `string` | Promo code the client wants applied. For now it is only accepted, nothing is redeemed by it. | [Optional] [Defaults to `undefined`] |
| **xProAuth** | `string` | JWT token from Pro service for free charges verification | [Optional] [Defaults to `undefined`] |

### Return type

[**SendResponse**](SendResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The result, shaped by the chain it was sent on. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

