
# GaslessV2Estimation


## Properties

Name | Type
------------ | -------------
`asset` | [GaslessV2Asset](GaslessV2Asset.md)
`available` | boolean
`fee` | [GaslessV2Fee](GaslessV2Fee.md)
`error` | [GaslessV2ErrorBody](GaslessV2ErrorBody.md)

## Example

```typescript
import type { GaslessV2Estimation } from ''

// TODO: Update the object below with actual values
const example = {
  "asset": null,
  "available": null,
  "fee": null,
  "error": null,
} satisfies GaslessV2Estimation

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2Estimation
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


