
# EstimateRequest


## Properties

Name | Type
------------ | -------------
`chain` | string
`boc` | string
`enableValidation` | boolean
`wallet` | string
`energy` | number
`bandwidth` | number
`evmChain` | [EvmChain](EvmChain.md)
`type` | string
`path` | string
`asset` | string
`from` | string
`payloads` | [Array&lt;EvmCall&gt;](EvmCall.md)

## Example

```typescript
import type { EstimateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": null,
  "boc": te6ccgECBQEAARUAAkWIAWTtae+KgtbrX26Bep8JSq8lFLfGOoyGR/xwdjfvpvEaHg,
  "enableValidation": null,
  "wallet": null,
  "energy": null,
  "bandwidth": null,
  "evmChain": null,
  "type": null,
  "path": null,
  "asset": eth/mainnet/erc20/0xdAC17F958D2ee523a2206206994597C13D831ec7,
  "from": null,
  "payloads": null,
} satisfies EstimateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EstimateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


