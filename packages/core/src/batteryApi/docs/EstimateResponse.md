
# EstimateResponse


## Properties

Name | Type
------------ | -------------
`allowedByBattery` | boolean
`supportedByBattery` | boolean
`rejectReason` | string
`excess` | number
`protocolName` | string
`emulation` | { [key: string]: any; }
`estimate` | [EstimatedTronTx](EstimatedTronTx.md)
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
import type { EstimateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "allowedByBattery": null,
  "supportedByBattery": null,
  "rejectReason": null,
  "excess": null,
  "protocolName": null,
  "emulation": null,
  "estimate": null,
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
} satisfies EstimateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EstimateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


