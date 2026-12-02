# EmulationApi

All URIs are relative to *https://battery.tonkeeper.com*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**emulateMessageToWallet**](EmulationApi.md#emulatemessagetowalletoperation) | **POST** /wallet/emulate |  |
| [**getJettonMetadata**](EmulationApi.md#getjettonmetadata) | **GET** /jetton-metadata/{name}.json |  |



## emulateMessageToWallet

> MessageConsequences emulateMessageToWallet(emulateMessageToWalletRequest, acceptLanguage, xTonConnectAuth, xWalletID, authorization, xWalletAuthorization, enableValidation)



Emulate sending message to blockchain

### Example

```ts
import {
  Configuration,
  EmulationApi,
} from '';
import type { EmulateMessageToWalletOperationRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new EmulationApi();

  const body = {
    // EmulateMessageToWalletRequest | bag-of-cells serialized to base64
    emulateMessageToWalletRequest: ...,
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
    // boolean (optional)
    enableValidation: true,
  } satisfies EmulateMessageToWalletOperationRequest;

  try {
    const data = await api.emulateMessageToWallet(body);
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
| **emulateMessageToWalletRequest** | [EmulateMessageToWalletRequest](EmulateMessageToWalletRequest.md) | bag-of-cells serialized to base64 | |
| **acceptLanguage** | `string` |  | [Optional] [Defaults to `&#39;en&#39;`] |
| **xTonConnectAuth** | `string` |  | [Optional] [Defaults to `undefined`] |
| **xWalletID** | `string` | Tonkeeper WalletID identifying the wallet, format 2 only: base32 lowercase 36-char, which carries its own format and kind and is the one X-Wallet-Authorization can be checked against. The earlier hex64 and base32 32-char spellings are no longer accepted — a proof is verified by recovering the signing key from it, which those derivations cannot do, so an id that cannot be proven cannot be trusted to name a wallet. When it comes with a valid access token in Authorization, the request is authenticated by the wallet id; otherwise X-TonConnect-Auth is used as before. The wallet id alone identifies the user; the public key is not sent by the client, it is taken from the message the request carries. | [Optional] [Defaults to `undefined`] |
| **authorization** | `string` | Bearer token for WalletID-based requests, \&quot;Bearer &lt;token&gt;\&quot;. A keeper-issued access token, verified against the published keys. A request that has X-Wallet-ID with a token that does not verify is rejected with 401 unless it also carries X-TonConnect-Auth. The token is issued to a device and says nothing about which wallet it speaks for, so on its own it does not authenticate the X-Wallet-ID beside it — that is what X-Wallet-Authorization is for. | [Optional] [Defaults to `undefined`] |
| **xWalletAuthorization** | `string` | Proof that the wallet owns the access token in Authorization, base64url of a 65-byte recoverable secp256k1 signature (R | S | V) over LP(\&quot;keeper.wallet.auth.v1\&quot;) | LP(blake2b256(access_token)), padding optional. It carries no operation of its own and is what guards the replies that would otherwise reveal which addresses sit behind a wallet_id. Mandatory, on every endpoint, whenever the request authenticates by a format 2 wallet_id: the access token belongs to a device and says nothing about which wallet it speaks for, so without this the wallet_id is unauthenticated. A request that names one and cannot prove it is answered with 401. Marked optional here because it is not always applicable, not because it can be skipped: callers authenticating by X-TonConnect-Auth or an enterprise token have no wallet_id to prove and never send it. It is bound to the access token, so it lives exactly as long as that token and has to be signed again after a device refresh. | [Optional] [Defaults to `undefined`] |
| **enableValidation** | `boolean` |  | [Optional] [Defaults to `false`] |

### Return type

[**MessageConsequences**](MessageConsequences.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | emulated message |  * Allowed-By-Battery -  <br>  * Supported-By-Battery -  <br>  * Reject-Reason -  <br>  * X-Battery-Protocol-Name -  <br>  * Excess -  <br>  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## getJettonMetadata

> { [key: string]: any; } getJettonMetadata(name)



### Example

```ts
import {
  Configuration,
  EmulationApi,
} from '';
import type { GetJettonMetadataRequest } from '';

async function example() {
  console.log("🚀 Testing  SDK...");
  const api = new EmulationApi();

  const body = {
    // string
    name: name_example,
  } satisfies GetJettonMetadataRequest;

  try {
    const data = await api.getJettonMetadata(body);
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
| **name** | `string` |  | [Defaults to `undefined`] |

### Return type

**{ [key: string]: any; }**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |
| **0** | Some error during request processing |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

