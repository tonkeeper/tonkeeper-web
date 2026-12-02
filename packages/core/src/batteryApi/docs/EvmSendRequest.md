
# EvmSendRequest

Echoes the signed artifacts matching the quote\'s path: gasless direct sends combined, gasless delegate sends fee and user, battery sends user.

## Properties

Name | Type
------------ | -------------
`chain` | string
`uuid` | string
`combined` | [EvmSignedBatch](EvmSignedBatch.md)
`fee` | [EvmSignedBatch](EvmSignedBatch.md)
`user` | [EvmSignedBatch](EvmSignedBatch.md)
`authorization` | [EvmSignedAuthorization](EvmSignedAuthorization.md)
`proof` | string

## Example

```typescript
import type { EvmSendRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": null,
  "uuid": null,
  "combined": null,
  "fee": null,
  "user": null,
  "authorization": null,
  "proof": null,
} satisfies EvmSendRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmSendRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


