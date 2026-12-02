# GaslessApi

All URIs are relative to *https://battery.tonkeeper.com*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**gaslessBatteryConfig**](GaslessApi.md#gaslessbatteryconfig) | **GET** /gasless/battery/config |  |
| [**gaslessEmulate**](GaslessApi.md#gaslessemulate) | **POST** /gasless/emulate |  |
| [**gaslessEstimate**](GaslessApi.md#gaslessestimate) | **POST** /gasless/estimate |  |
| [**gaslessSend**](GaslessApi.md#gaslesssend) | **POST** /gasless/send |  |
| [**purchaseBatteryEmulate**](GaslessApi.md#purchasebatteryemulateoperation) | **POST** /purchase-battery/emulate |  |
| [**purchaseBatteryEstimate**](GaslessApi.md#purchasebatteryestimate) | **POST** /purchase-battery/estimate |  |



## gaslessBatteryConfig

> GaslessV2Config gaslessBatteryConfig()



What the gasless 2.0 flow serves: the chains, the payload types each of them accepts, and the assets that can pay the relayer there. \&quot;battery/mainnet\&quot; is the user\&#39;s charges (\&quot;battery\&quot; is accepted too).

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { GaslessBatteryConfigRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  try {
    const data = await api.gaslessBatteryConfig();
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters

This endpoint does not need any parameter.

### Return type

[**GaslessV2Config**](GaslessV2Config.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The chains and assets served. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## gaslessEmulate

> GaslessV2EmulateResponse gaslessEmulate(gaslessV2EmulateRequest, acceptLanguage, xWalletID, authorization, xWalletAuthorization, xProAuth)



Builds the operation to sign from unsigned payloads and the asset chosen to pay the relayer, and emulates it. The operation is kept until expires_at and /gasless/send checks the signatures against it.

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { GaslessEmulateRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  const body = {
    // GaslessV2EmulateRequest
    gaslessV2EmulateRequest: ...,
    // string (optional)
    acceptLanguage: ru-RU,ru;q=0.5,
    // string | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. (optional)
    xWalletID: aia4kzm6zmtrdhv3iqy3knmnjaxoqy54migq,
    // string | Bearer token for WalletID-based requests, \"Bearer <token>\". A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. (optional)
    authorization: Bearer NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\"keeper.wallet.auth.v1\") | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. (optional)
    xWalletAuthorization: MCr-AZmLXTXN5MxMMpzx3k3XHQYxn3qE967viec3RQd-rCdDXZ3HHPj9addvd2QzJTxN1LOe0imcQ8MOqdSYpgA,
    // string | JWT token from Pro service. On TRON a Pro subscription\'s free transfers pay instead of charges, as on /tron/estimate and /tron/send. (optional)
    xProAuth: xProAuth_example,
  } satisfies GaslessEmulateRequest;

  try {
    const data = await api.gaslessEmulate(body);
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
| **gaslessV2EmulateRequest** | [GaslessV2EmulateRequest](GaslessV2EmulateRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **xProAuth** | `string` | JWT token from Pro service. On TRON a Pro subscription\&#39;s free transfers pay instead of charges, as on /tron/estimate and /tron/send. | [Optional] [Defaults to `undefined`] |

### Return type

[**GaslessV2EmulateResponse**](GaslessV2EmulateResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The operation to sign. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## gaslessEstimate

> GaslessV2EstimateResponse gaslessEstimate(gaslessV2EstimateRequest, acceptLanguage, xWalletID, authorization, xWalletAuthorization, xProAuth)



Prices one payload in every asset that can pay the relayer on its chain, and says which of them the sender can afford.

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { GaslessEstimateRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  const body = {
    // GaslessV2EstimateRequest
    gaslessV2EstimateRequest: ...,
    // string (optional)
    acceptLanguage: ru-RU,ru;q=0.5,
    // string | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. (optional)
    xWalletID: aia4kzm6zmtrdhv3iqy3knmnjaxoqy54migq,
    // string | Bearer token for WalletID-based requests, \"Bearer <token>\". A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. (optional)
    authorization: Bearer NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\"keeper.wallet.auth.v1\") | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. (optional)
    xWalletAuthorization: MCr-AZmLXTXN5MxMMpzx3k3XHQYxn3qE967viec3RQd-rCdDXZ3HHPj9addvd2QzJTxN1LOe0imcQ8MOqdSYpgA,
    // string | JWT token from Pro service. On TRON a Pro subscription\'s free transfers pay instead of charges, as on /tron/estimate and /tron/send. (optional)
    xProAuth: xProAuth_example,
  } satisfies GaslessEstimateRequest;

  try {
    const data = await api.gaslessEstimate(body);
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
| **gaslessV2EstimateRequest** | [GaslessV2EstimateRequest](GaslessV2EstimateRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **xProAuth** | `string` | JWT token from Pro service. On TRON a Pro subscription\&#39;s free transfers pay instead of charges, as on /tron/estimate and /tron/send. | [Optional] [Defaults to `undefined`] |

### Return type

[**GaslessV2EstimateResponse**](GaslessV2EstimateResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | One estimation per asset. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## gaslessSend

> GaslessV2SendResponse gaslessSend(gaslessV2SendRequest, acceptLanguage, xWalletID, authorization, xWalletAuthorization, xProAuth)



Takes the signed payloads of an emulated operation, checks them against it one to one, and broadcasts. A battery purchase from /purchase-battery/emulate is sent here as well: the balance grows once its transfer succeeds on chain.

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { GaslessSendRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  const body = {
    // GaslessV2SendRequest
    gaslessV2SendRequest: ...,
    // string (optional)
    acceptLanguage: ru-RU,ru;q=0.5,
    // string | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. (optional)
    xWalletID: aia4kzm6zmtrdhv3iqy3knmnjaxoqy54migq,
    // string | Bearer token for WalletID-based requests, \"Bearer <token>\". A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. (optional)
    authorization: Bearer NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2ODQ3...,
    // string | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\"keeper.wallet.auth.v1\") | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. (optional)
    xWalletAuthorization: MCr-AZmLXTXN5MxMMpzx3k3XHQYxn3qE967viec3RQd-rCdDXZ3HHPj9addvd2QzJTxN1LOe0imcQ8MOqdSYpgA,
    // string | JWT token from Pro service. On TRON a Pro subscription\'s free transfers pay instead of charges, as on /tron/estimate and /tron/send. (optional)
    xProAuth: xProAuth_example,
  } satisfies GaslessSendRequest;

  try {
    const data = await api.gaslessSend(body);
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
| **gaslessV2SendRequest** | [GaslessV2SendRequest](GaslessV2SendRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **xProAuth** | `string` | JWT token from Pro service. On TRON a Pro subscription\&#39;s free transfers pay instead of charges, as on /tron/estimate and /tron/send. | [Optional] [Defaults to `undefined`] |

### Return type

[**GaslessV2SendResponse**](GaslessV2SendResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The operation was broadcast. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## purchaseBatteryEmulate

> PurchaseBatteryEmulateResponse purchaseBatteryEmulate(purchaseBatteryEmulateRequest, acceptLanguage, xTonConnectAuth, xWalletID, authorization, xWalletAuthorization)



Quote a battery purchase paid in crypto on a chain other than TON, and build the operation to sign, in the shape of /gasless/emulate (docs/generic payload). &#x60;asset_id&#x60; is one of /recharge-methods?multichain&#x3D;true outside TON, on &#x60;chain_id&#x60;. The operation is a USDT TRC-20 transfer as a \&quot;prebuild\&quot; payload on TRON, a sponsored batch as an \&quot;eip7821/hermes/delegate\&quot; payload on an EVM chain (after an \&quot;eip7702/authorization\&quot; one for an account never delegated), and a \&quot;prebuild\&quot; payload on Solana. The battery pays the transfer\&#39;s network fee -- TRON energy and bandwidth, EVM gas, the Solana fee -- and &#x60;fee&#x60; is what it takes off the purchase, in charges: &#x60;charges&#x60; is what the balance grows by; /purchase-battery/estimate gives the same figures without building anything. Sign the operation as any other and send it to /gasless/send before &#x60;expires_at&#x60;; it checks the signatures against it. 

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { PurchaseBatteryEmulateOperationRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  const body = {
    // PurchaseBatteryEmulateRequest
    purchaseBatteryEmulateRequest: ...,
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
  } satisfies PurchaseBatteryEmulateOperationRequest;

  try {
    const data = await api.purchaseBatteryEmulate(body);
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
| **purchaseBatteryEmulateRequest** | [PurchaseBatteryEmulateRequest](PurchaseBatteryEmulateRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xTonConnectAuth** | `string` |  | [Optional] [Defaults to `undefined`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |

### Return type

[**PurchaseBatteryEmulateResponse**](PurchaseBatteryEmulateResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The operation to sign. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## purchaseBatteryEstimate

> PurchaseBatteryEstimateResponse purchaseBatteryEstimate(purchaseBatteryEmulateRequest, acceptLanguage, xTonConnectAuth, xWalletID, authorization, xWalletAuthorization)



What /purchase-battery/emulate would answer, without building or keeping the operation: the same checks and the same figures -- the network fee and the charges the purchase adds -- for a client to show while the amount is typed in. Nothing is to be signed or sent from it. 

### Example

```ts
import {
  Configuration,
  GaslessApi,
} from '';
import type { PurchaseBatteryEstimateRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new GaslessApi();

  const body = {
    // PurchaseBatteryEmulateRequest
    purchaseBatteryEmulateRequest: ...,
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
  } satisfies PurchaseBatteryEstimateRequest;

  try {
    const data = await api.purchaseBatteryEstimate(body);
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
| **purchaseBatteryEmulateRequest** | [PurchaseBatteryEmulateRequest](PurchaseBatteryEmulateRequest.md) |  | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xTonConnectAuth** | `string` |  | [Optional] [Defaults to `undefined`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |

### Return type

[**PurchaseBatteryEstimateResponse**](PurchaseBatteryEstimateResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The purchase\&#39;s figures. |  -  |
| **4XX** | An error in the gasless 2.0 format. Declared under 4XX only, but server-side failures (5xx) come in the same shape: ogen 1.1 cannot map one response to both ranges. |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

