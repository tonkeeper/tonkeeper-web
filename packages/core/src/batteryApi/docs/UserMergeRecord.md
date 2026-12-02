
# UserMergeRecord


## Properties

Name | Type
------------ | -------------
`id` | number
`fromUserId` | number
`toUserId` | number
`fromBalanceBefore` | string
`toBalanceBefore` | string
`movedBalance` | string
`toBalanceAfter` | string
`movedPurchases` | number
`keptPurchases` | number
`movedAccounts` | number
`movedMessages` | number
`movedPurchaseIds` | Array&lt;string&gt;
`keptPurchaseIds` | Array&lt;string&gt;
`movedAccountIds` | Array&lt;string&gt;
`movedPublicKey` | string
`reason` | string
`createdAt` | Date
`fromBalanceNow` | string
`toBalanceNow` | string
`fromHasPublicKeyNow` | boolean
`toPublicKeyNow` | string

## Example

```typescript
import type { UserMergeRecord } from ''

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "fromUserId": null,
  "toUserId": null,
  "fromBalanceBefore": null,
  "toBalanceBefore": null,
  "movedBalance": null,
  "toBalanceAfter": null,
  "movedPurchases": null,
  "keptPurchases": null,
  "movedAccounts": null,
  "movedMessages": null,
  "movedPurchaseIds": null,
  "keptPurchaseIds": null,
  "movedAccountIds": null,
  "movedPublicKey": null,
  "reason": null,
  "createdAt": null,
  "fromBalanceNow": null,
  "toBalanceNow": null,
  "fromHasPublicKeyNow": null,
  "toPublicKeyNow": null,
} satisfies UserMergeRecord

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UserMergeRecord
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


