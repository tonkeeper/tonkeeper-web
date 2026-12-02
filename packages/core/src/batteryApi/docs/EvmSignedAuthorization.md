
# EvmSignedAuthorization

Signed EIP-7702 authorization.

## Properties

Name | Type
------------ | -------------
`chainId` | string
`address` | string
`nonce` | string
`yParity` | number
`r` | string
`s` | string

## Example

```typescript
import type { EvmSignedAuthorization } from ''

// TODO: Update the object below with actual values
const example = {
  "chainId": null,
  "address": null,
  "nonce": null,
  "yParity": null,
  "r": null,
  "s": null,
} satisfies EvmSignedAuthorization

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmSignedAuthorization
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


