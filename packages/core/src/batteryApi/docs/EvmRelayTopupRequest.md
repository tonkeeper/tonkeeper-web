
# EvmRelayTopupRequest


## Properties

Name | Type
------------ | -------------
`chain` | string
`amount` | string
`confirm` | boolean
`currency` | string

## Example

```typescript
import type { EvmRelayTopupRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": bsc,
  "amount": null,
  "confirm": null,
  "currency": null,
} satisfies EvmRelayTopupRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmRelayTopupRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


