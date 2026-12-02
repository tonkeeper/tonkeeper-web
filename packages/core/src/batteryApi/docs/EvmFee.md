
# EvmFee


## Properties

Name | Type
------------ | -------------
`asset` | string
`amount` | string
`amountFormatted` | string
`symbol` | string
`decimals` | number

## Example

```typescript
import type { EvmFee } from ''

// TODO: Update the object below with actual values
const example = {
  "asset": eth/mainnet/erc20/0xdAC17F958D2ee523a2206206994597C13D831ec7,
  "amount": null,
  "amountFormatted": null,
  "symbol": null,
  "decimals": null,
} satisfies EvmFee

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmFee
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


