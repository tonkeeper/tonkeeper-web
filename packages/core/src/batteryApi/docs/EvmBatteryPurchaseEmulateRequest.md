
# EvmBatteryPurchaseEmulateRequest


## Properties

Name | Type
------------ | -------------
`chain` | string
`token` | string
`amount` | string
`from` | string
`promo` | string

## Example

```typescript
import type { EvmBatteryPurchaseEmulateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": base,
  "token": USDC,
  "amount": 10,
  "from": null,
  "promo": null,
} satisfies EvmBatteryPurchaseEmulateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmBatteryPurchaseEmulateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


