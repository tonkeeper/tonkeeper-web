
# EvmSignable


## Properties

Name | Type
------------ | -------------
`typedData` | { [key: string]: any; }
`digest` | string

## Example

```typescript
import type { EvmSignable } from ''

// TODO: Update the object below with actual values
const example = {
  "typedData": null,
  "digest": null,
} satisfies EvmSignable

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmSignable
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


