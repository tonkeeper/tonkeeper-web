
# GaslessV2EmulateResponse


## Properties

Name | Type
------------ | -------------
`chainId` | string
`senderAddress` | string
`createdAt` | Date
`expiresAt` | Date
`assetId` | string
`fee` | [GaslessV2Fee](GaslessV2Fee.md)
`account` | [EvmAccountState](EvmAccountState.md)
`gas` | [EvmGas](EvmGas.md)
`operation` | [GaslessV2Operation](GaslessV2Operation.md)

## Example

```typescript
import type { GaslessV2EmulateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "senderAddress": null,
  "createdAt": null,
  "expiresAt": null,
  "assetId": null,
  "fee": null,
  "account": null,
  "gas": null,
  "operation": null,
} satisfies GaslessV2EmulateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2EmulateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


