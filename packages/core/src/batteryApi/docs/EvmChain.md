
# EvmChain

Which EVM network the operation runs on. \"sepolia\" and \"local\" are test networks — the public Ethereum testnet and a hardhat dev chain — and exist so the flow can be exercised end to end without spending real gas. A deployment only serves the networks named in EVM_CHAINS, and production names neither.

## Properties

Name | Type
------------ | -------------

## Example

```typescript
import type { EvmChain } from ''

// TODO: Update the object below with actual values
const example = {
} satisfies EvmChain

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmChain
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


