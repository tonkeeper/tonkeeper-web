
# PurchaseBatteryEmulateRequest


## Properties

Name | Type
------------ | -------------
`chainId` | string
`senderAddress` | string
`assetId` | string
`amount` | string
`promo` | string

## Example

```typescript
import type { PurchaseBatteryEmulateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": base/mainnet,
  "senderAddress": null,
  "assetId": base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913,
  "amount": 10000000,
  "promo": null,
} satisfies PurchaseBatteryEmulateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PurchaseBatteryEmulateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


