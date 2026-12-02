
# GaslessV2FeeData


## Properties

Name | Type
------------ | -------------
`amount` | string
`limit` | string
`price` | string
`maxFeePerGas` | string
`maxPriorityFeePerGas` | string

## Example

```typescript
import type { GaslessV2FeeData } from ''

// TODO: Update the object below with actual values
const example = {
  "amount": null,
  "limit": null,
  "price": null,
  "maxFeePerGas": null,
  "maxPriorityFeePerGas": null,
} satisfies GaslessV2FeeData

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2FeeData
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


