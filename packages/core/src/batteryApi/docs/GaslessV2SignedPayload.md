
# GaslessV2SignedPayload


## Properties

Name | Type
------------ | -------------
`type` | string
`chainId` | string
`payloadId` | string
`meta` | { [key: string]: any; }

## Example

```typescript
import type { GaslessV2SignedPayload } from ''

// TODO: Update the object below with actual values
const example = {
  "type": null,
  "chainId": null,
  "payloadId": null,
  "meta": null,
} satisfies GaslessV2SignedPayload

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2SignedPayload
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


