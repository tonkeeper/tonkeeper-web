
# GaslessV2ErrorBody


## Properties

Name | Type
------------ | -------------
`code` | string
`message` | string
`details` | { [key: string]: any; }

## Example

```typescript
import type { GaslessV2ErrorBody } from ''

// TODO: Update the object below with actual values
const example = {
  "code": null,
  "message": null,
  "details": null,
} satisfies GaslessV2ErrorBody

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2ErrorBody
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


