
# RechargeMethodsMethodsInner


## Properties

Name | Type
------------ | -------------
`chain` | string
`assetId` | string
`image` | string
`jettonMaster` | string
`minBootstrapValue` | string
`type` | string
`rate` | string
`chargesRate` | string
`symbol` | string
`decimals` | number
`supportGasless` | boolean
`supportRecharge` | boolean

## Example

```typescript
import type { RechargeMethodsMethodsInner } from ''

// TODO: Update the object below with actual values
const example = {
  "chain": tron/mainnet,
  "assetId": tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t,
  "image": https://example.com/image.png,
  "jettonMaster": null,
  "minBootstrapValue": 10.0,
  "type": null,
  "rate": 10.250,
  "chargesRate": 3942.3077,
  "symbol": usdt,
  "decimals": 6,
  "supportGasless": true,
  "supportRecharge": true,
} satisfies RechargeMethodsMethodsInner

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RechargeMethodsMethodsInner
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


