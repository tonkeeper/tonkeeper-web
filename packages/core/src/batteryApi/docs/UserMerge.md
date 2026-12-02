
# UserMerge


## Properties

Name | Type
------------ | -------------
`fromUserId` | number
`toUserId` | number
`sharedAccounts` | Array&lt;string&gt;
`movedBalance` | string
`toBalance` | string
`movedPurchases` | number
`keptPurchases` | number
`movedAccounts` | number
`movedMessages` | number
`alreadyMerged` | boolean
`movedPublicKey` | boolean
`movedPurchaseIds` | Array&lt;string&gt;
`keptPurchaseIds` | Array&lt;string&gt;
`movedAccountIds` | Array&lt;string&gt;
`dryRun` | boolean

## Example

```typescript
import type { UserMerge } from ''

// TODO: Update the object below with actual values
const example = {
  "fromUserId": null,
  "toUserId": null,
  "sharedAccounts": null,
  "movedBalance": null,
  "toBalance": null,
  "movedPurchases": null,
  "keptPurchases": null,
  "movedAccounts": null,
  "movedMessages": null,
  "alreadyMerged": null,
  "movedPublicKey": null,
  "movedPurchaseIds": null,
  "keptPurchaseIds": null,
  "movedAccountIds": null,
  "dryRun": null,
} satisfies UserMerge

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UserMerge
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


