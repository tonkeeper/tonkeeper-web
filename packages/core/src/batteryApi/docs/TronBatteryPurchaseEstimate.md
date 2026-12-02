
# TronBatteryPurchaseEstimate


## Properties

Name | Type
------------ | -------------
`fundsReceiver` | string
`usdtContract` | string
`amount` | string
`minAmount` | string
`markupPercent` | string
`promoBonusPercent` | string
`grossCharges` | number
`resourcesCharges` | number
`charges` | number
`energy` | number
`bandwidth` | number
`operation` | [GaslessV2Operation](GaslessV2Operation.md)
`expiresAt` | Date

## Example

```typescript
import type { TronBatteryPurchaseEstimate } from ''

// TODO: Update the object below with actual values
const example = {
  "fundsReceiver": null,
  "usdtContract": TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t,
  "amount": null,
  "minAmount": null,
  "markupPercent": null,
  "promoBonusPercent": null,
  "grossCharges": null,
  "resourcesCharges": null,
  "charges": null,
  "energy": null,
  "bandwidth": null,
  "operation": null,
  "expiresAt": null,
} satisfies TronBatteryPurchaseEstimate

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TronBatteryPurchaseEstimate
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


