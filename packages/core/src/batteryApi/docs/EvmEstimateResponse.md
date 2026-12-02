
# EvmEstimateResponse


## Properties

Name | Type
------------ | -------------
`evmChain` | [EvmChain](EvmChain.md)
`uuid` | string
`expiresAt` | number
`type` | string
`path` | string
`charges` | number
`fee` | [EvmFee](EvmFee.md)
`feeOptions` | [Array&lt;EvmFee&gt;](EvmFee.md)
`account` | [EvmAccountState](EvmAccountState.md)
`gas` | [EvmGas](EvmGas.md)
`sign` | [{ [key: string]: EvmSignable; }](EvmSignable.md)

## Example

```typescript
import type { EvmEstimateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "evmChain": null,
  "uuid": null,
  "expiresAt": null,
  "type": null,
  "path": null,
  "charges": null,
  "fee": null,
  "feeOptions": null,
  "account": null,
  "gas": null,
  "sign": null,
} satisfies EvmEstimateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmEstimateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


