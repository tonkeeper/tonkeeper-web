
# SolanaBatteryPurchaseEmulateRequest


## Properties

Name | Type
------------ | -------------
`token` | string
`amount` | string
`from` | string
`promo` | string

## Example

```typescript
import type { SolanaBatteryPurchaseEmulateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "token": USDC,
  "amount": 10,
  "from": null,
  "promo": null,
} satisfies SolanaBatteryPurchaseEmulateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SolanaBatteryPurchaseEmulateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


