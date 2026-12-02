
# GaslessV2EmulateRequest


## Properties

Name | Type
------------ | -------------
`chainId` | string
`senderAddress` | string
`senderPublicKey` | string
`type` | string
`gaslessAsset` | string
`payloads` | [Array&lt;GaslessV2Payload&gt;](GaslessV2Payload.md)

## Example

```typescript
import type { GaslessV2EmulateRequest } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "senderAddress": null,
  "senderPublicKey": null,
  "type": null,
  "gaslessAsset": battery/mainnet,
  "payloads": null,
} satisfies GaslessV2EmulateRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2EmulateRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


