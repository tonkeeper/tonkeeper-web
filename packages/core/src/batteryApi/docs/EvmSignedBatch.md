
# EvmSignedBatch

An echoed artifact plus its signature.

## Properties

Name | Type
------------ | -------------
`typedData` | { [key: string]: any; }
`signature` | string

## Example

```typescript
import type { EvmSignedBatch } from ''

// TODO: Update the object below with actual values
const example = {
  "typedData": null,
  "signature": null,
} satisfies EvmSignedBatch

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmSignedBatch
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


