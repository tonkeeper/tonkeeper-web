
# EvmCall

One call the user wants executed.

## Properties

Name | Type
------------ | -------------
`to` | string
`value` | string
`data` | string

## Example

```typescript
import type { EvmCall } from ''

// TODO: Update the object below with actual values
const example = {
  "to": null,
  "value": null,
  "data": null,
} satisfies EvmCall

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmCall
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


