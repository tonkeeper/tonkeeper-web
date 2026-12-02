
# EvmAccountState


## Properties

Name | Type
------------ | -------------
`address` | string
`delegated` | boolean
`delegatedTo` | string
`requiresAuthorization` | boolean
`authorization` | [EvmAuthorizationTemplate](EvmAuthorizationTemplate.md)

## Example

```typescript
import type { EvmAccountState } from ''

// TODO: Update the object below with actual values
const example = {
  "address": null,
  "delegated": null,
  "delegatedTo": null,
  "requiresAuthorization": null,
  "authorization": null,
} satisfies EvmAccountState

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as EvmAccountState
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


