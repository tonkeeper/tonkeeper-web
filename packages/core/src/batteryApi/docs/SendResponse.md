
# SendResponse


## Properties

Name | Type
------------ | -------------
`protocolName` | string
`status` | string
`evmChain` | [EvmChain](EvmChain.md)
`txHash` | string
`mode` | string
`authorizationIncluded` | boolean
`charged` | boolean
`charges` | number

## Example

```typescript
import type { SendResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "protocolName": null,
  "status": null,
  "evmChain": null,
  "txHash": null,
  "mode": null,
  "authorizationIncluded": null,
  "charged": null,
  "charges": null,
} satisfies SendResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SendResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


