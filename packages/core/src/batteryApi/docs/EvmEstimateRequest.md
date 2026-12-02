
# EvmEstimateRequest

Quote an EVM operation. The answer carries the batch(es) to sign and a uuid to echo back to /send. Quotes are short-lived: expires_at is when the signature deadline runs out.

## Properties

Name | Type
------------ | -------------
`chain` | string
`evmChain` | [EvmChain](EvmChain.md)
`type` | string
`path` | string
`asset` | string
`from` | string
`payloads` | [Array&lt;EvmCall&gt;](EvmCall.md)

## Example

```typescript
import type { EvmEstimateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": null,
  "evmChain": null,
  "type": null,
  "path": null,
  "asset": eth/mainnet/erc20/0xdAC17F958D2ee523a2206206994597C13D831ec7,
  "from": null,
  "payloads": null,
} satisfies EvmEstimateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmEstimateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


