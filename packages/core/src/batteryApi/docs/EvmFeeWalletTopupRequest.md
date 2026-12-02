
# EvmFeeWalletTopupRequest


## Properties

Name | Type
------------ | -------------
`chain` | string
`amount` | string
`wallet` | string
`confirm` | boolean

## Example

```typescript
import type { EvmFeeWalletTopupRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": eth,
  "amount": 0.003,
  "wallet": null,
  "confirm": null,
} satisfies EvmFeeWalletTopupRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmFeeWalletTopupRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


