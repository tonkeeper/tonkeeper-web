
# SolanaBatteryPurchaseQuote


## Properties

Name | Type
------------ | -------------
`id` | string
`operation` | [GaslessV2Operation](GaslessV2Operation.md)
`transaction` | string
`fundsReceiver` | string
`token` | string
`tokenMint` | string
`amount` | string
`minAmount` | string
`markupPercent` | string
`grossCharges` | number
`gasCharges` | number
`charges` | number
`feeLamports` | number
`lastValidBlockHeight` | number
`expiresAt` | Date

## Example

```typescript
import type { SolanaBatteryPurchaseQuote } from ''

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "operation": null,
  "transaction": null,
  "fundsReceiver": null,
  "token": null,
  "tokenMint": null,
  "amount": null,
  "minAmount": null,
  "markupPercent": null,
  "grossCharges": null,
  "gasCharges": null,
  "charges": null,
  "feeLamports": null,
  "lastValidBlockHeight": null,
  "expiresAt": null,
} satisfies SolanaBatteryPurchaseQuote

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SolanaBatteryPurchaseQuote
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


