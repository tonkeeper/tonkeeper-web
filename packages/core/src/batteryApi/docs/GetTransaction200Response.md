
# GetTransaction200Response


## Properties

Name | Type
------------ | -------------
`chain` | string
`hash` | string
`charges` | number
`isPending` | boolean
`isFailed` | boolean
`timestamp` | number

## Example

```typescript
import type { GetTransaction200Response } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": null,
  "hash": null,
  "charges": null,
  "isPending": null,
  "isFailed": null,
  "timestamp": null,
} satisfies GetTransaction200Response

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GetTransaction200Response
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


