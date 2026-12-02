
# EvmGas


## Properties

Name | Type
------------ | -------------
`estimated` | string
`charged` | string
`authorizationGas` | string
`gasPriceWei` | string
`source` | string
`gasPriceSource` | string
`feeNativeWei` | string

## Example

```typescript
import type { EvmGas } from ''

// TODO: Update the object below with actual values
const example = {
  "estimated": null,
  "charged": null,
  "authorizationGas": null,
  "gasPriceWei": null,
  "source": null,
  "gasPriceSource": null,
  "feeNativeWei": null,
} satisfies EvmGas

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmGas
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


