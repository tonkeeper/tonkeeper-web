
# UserMergeCandidate


## Properties

Name | Type
------------ | -------------
`fromUserId` | number
`toUserId` | number
`toWalletId` | string
`accountId` | string
`fromBalance` | string
`walletUsers` | number

## Example

```typescript
import type { UserMergeCandidate } from ''

// TODO: Update the object below with actual values
const example = {
  "fromUserId": null,
  "toUserId": null,
  "toWalletId": null,
  "accountId": null,
  "fromBalance": null,
  "walletUsers": null,
} satisfies UserMergeCandidate

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UserMergeCandidate
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


