
# PurchaseBatteryEstimateResponse


## Properties

Name | Type
------------ | -------------
`chainId` | string
`senderAddress` | string
`createdAt` | Date
`assetId` | string
`amount` | string
`fee` | [GaslessV2Fee](GaslessV2Fee.md)
`grossCharges` | number
`charges` | number
`fundsReceiver` | string
`promoBonusPercent` | string

## Example

```typescript
import type { PurchaseBatteryEstimateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "senderAddress": null,
  "createdAt": null,
  "assetId": null,
  "amount": null,
  "fee": null,
  "grossCharges": null,
  "charges": null,
  "fundsReceiver": null,
  "promoBonusPercent": null,
} satisfies PurchaseBatteryEstimateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PurchaseBatteryEstimateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


