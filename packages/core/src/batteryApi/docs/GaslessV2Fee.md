
# GaslessV2Fee

The battery answers \"value\" only. \"gas\" and \"eip1559\" are the generic payload\'s network fees, which other services\' quotes (tk-perps /funding/quote) put on a payload a client passes on here as it is. The battery ignores the fee of any payload it is sent.

## Properties

Name | Type
------------ | -------------
`type` | string
`assetId` | string
`data` | [GaslessV2FeeData](GaslessV2FeeData.md)

## Example

```typescript
import type { GaslessV2Fee } from ''

// TODO: Update the object below with actual values
const example = {
  "type": null,
  "assetId": battery/mainnet,
  "data": null,
} satisfies GaslessV2Fee

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2Fee
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


