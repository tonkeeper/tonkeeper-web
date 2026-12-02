
# SendRequest


## Properties

Name | Type
------------ | -------------
`chain` | string
`boc` | string
`proof` | string
`wallet` | string
`tx` | string
`energy` | number
`bandwidth` | number
`instantFeeTx` | string
`userPublicKey` | string
`uuid` | string
`combined` | [EvmSignedBatch](EvmSignedBatch.md)
`fee` | [EvmSignedBatch](EvmSignedBatch.md)
`user` | [EvmSignedBatch](EvmSignedBatch.md)
`authorization` | [EvmSignedAuthorization](EvmSignedAuthorization.md)

## Example

```typescript
import type { SendRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": null,
  "boc": null,
  "proof": null,
  "wallet": null,
  "tx": null,
  "energy": null,
  "bandwidth": null,
  "instantFeeTx": null,
  "userPublicKey": null,
  "uuid": null,
  "combined": null,
  "fee": null,
  "user": null,
  "authorization": null,
} satisfies SendRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SendRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


