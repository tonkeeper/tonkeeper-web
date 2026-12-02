
# GaslessV2Payload


## Properties

Name | Type
------------ | -------------
`id` | string
`type` | string
`chainId` | string
`version` | number
`fee` | [GaslessV2Fee](GaslessV2Fee.md)
`meta` | { [key: string]: any; }

## Example

```typescript
import type { GaslessV2Payload } from ''

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "type": null,
  "chainId": ton/mainnet,
  "version": null,
  "fee": null,
  "meta": null,
} satisfies GaslessV2Payload

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2Payload
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


