
# NetworkFee

A swap is any swap from the asset but a deposit into perps; perps is that deposit (through Relay or fun.xyz) and is absent where perps take no deposits from the chain.

## Properties

Name | Type
------------ | -------------
`assetId` | string
`feeAssetId` | string
`feeDecimals` | number
`swap` | [NetworkFeeAmounts](NetworkFeeAmounts.md)
`perps` | [NetworkFeeAmounts](NetworkFeeAmounts.md)

## Example

```typescript
import type { NetworkFee } from ''

// TODO: Update the object below with actual values
const example = {
  "assetId": eth/mainnet/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7,
  "feeAssetId": eth/mainnet/coin,
  "feeDecimals": 18,
  "swap": null,
  "perps": null,
} satisfies NetworkFee

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NetworkFee
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


