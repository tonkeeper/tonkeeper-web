
# TonEstimateResponse


## Properties

Name | Type
------------ | -------------
`allowedByBattery` | boolean
`supportedByBattery` | boolean
`rejectReason` | string
`excess` | number
`protocolName` | string
`emulation` | { [key: string]: any; }

## Example

```typescript
import type { TonEstimateResponse } from ''

// TODO: Update the object below with actual values
const example = {
  "allowedByBattery": null,
  "supportedByBattery": null,
  "rejectReason": null,
  "excess": null,
  "protocolName": null,
  "emulation": null,
} satisfies TonEstimateResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TonEstimateResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


