
# EvmBatteryPurchaseQuote


## Properties

Name | Type
------------ | -------------
`quote` | [EvmEstimateResponse](EvmEstimateResponse.md)
`operation` | [GaslessV2Operation](GaslessV2Operation.md)
`expiresAt` | Date
`chain` | string
`fundsReceiver` | string
`token` | string
`tokenAddress` | string
`amount` | string
`minAmount` | string
`markupPercent` | string
`grossCharges` | number
`gasCharges` | number
`charges` | number

## Example

```typescript
import type { EvmBatteryPurchaseQuote } from ''

// TODO: Update the object below with actual values
const example = {
  "quote": null,
  "operation": null,
  "expiresAt": null,
  "chain": null,
  "fundsReceiver": null,
  "token": null,
  "tokenAddress": null,
  "amount": null,
  "minAmount": null,
  "markupPercent": null,
  "grossCharges": null,
  "gasCharges": null,
  "charges": null,
} satisfies EvmBatteryPurchaseQuote

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmBatteryPurchaseQuote
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


