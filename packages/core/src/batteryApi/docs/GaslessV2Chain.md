
# GaslessV2Chain


## Properties

Name | Type
------------ | -------------
`chainId` | string
`payloadTypes` | Array&lt;string&gt;
`assets` | [Array&lt;GaslessV2Asset&gt;](GaslessV2Asset.md)

## Example

```typescript
import type { GaslessV2Chain } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "payloadTypes": null,
  "assets": null,
} satisfies GaslessV2Chain

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2Chain
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


