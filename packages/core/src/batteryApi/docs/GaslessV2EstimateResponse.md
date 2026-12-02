
# GaslessV2EstimateResponse


## Properties

Name | Type
------------ | -------------
`chainId` | string
`senderAddress` | string
`createdAt` | Date
`expiresAt` | Date
`estimations` | [Array&lt;GaslessV2Estimation&gt;](GaslessV2Estimation.md)

## Example

```typescript
import type { GaslessV2EstimateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "senderAddress": null,
  "createdAt": null,
  "expiresAt": null,
  "estimations": null,
} satisfies GaslessV2EstimateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GaslessV2EstimateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


