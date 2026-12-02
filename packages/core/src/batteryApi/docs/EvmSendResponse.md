
# EvmSendResponse


## Properties

Name | Type
------------ | -------------
`evmChain` | [EvmChain](EvmChain.md)
`txHash` | string
`mode` | string
`authorizationIncluded` | boolean
`charged` | boolean
`charges` | number

## Example

```typescript
import type { EvmSendResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "evmChain": null,
  "txHash": null,
  "mode": null,
  "authorizationIncluded": null,
  "charged": null,
  "charges": null,
} satisfies EvmSendResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmSendResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


