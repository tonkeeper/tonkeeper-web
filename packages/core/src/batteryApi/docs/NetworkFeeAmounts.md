
# NetworkFeeAmounts

Amounts of the native coin, in its smallest units.

## Properties

Name | Type
------------ | -------------
`typical` | string
`high` | string
`safe` | string

## Example

```typescript
import type { NetworkFeeAmounts } from ''

// TODO: Update the object below with actual values
const example = {
  "typical": 118000000000000,
  "high": 694000000000000,
  "safe": 902200000000000,
} satisfies NetworkFeeAmounts

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NetworkFeeAmounts
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


