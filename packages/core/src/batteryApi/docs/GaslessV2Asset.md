
# GaslessV2Asset


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`symbol` | string
`decimals` | number
`image` | string

## Example

```typescript
import type { GaslessV2Asset } from ''

// TODO: Update the object below with actual values
const example = {
  "id": ton/mainnet/jetton/0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe,
  "name": null,
  "symbol": null,
  "decimals": null,
  "image": null,
} satisfies GaslessV2Asset

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2Asset
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


