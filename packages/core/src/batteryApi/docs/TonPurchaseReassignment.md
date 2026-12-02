
# TonPurchaseReassignment


## Properties

Name | Type
------------ | -------------
`purchaseId` | number
`targetAccountId` | string
`fromUserId` | number
`toUserId` | number
`balanceIncrease` | string
`fromBalance` | string
`toBalance` | string
`dryRun` | boolean

## Example

```typescript
import type { TonPurchaseReassignment } from ''

// TODO: Update the object below with actual values
const example = {
  "purchaseId": null,
  "targetAccountId": null,
  "fromUserId": null,
  "toUserId": null,
  "balanceIncrease": null,
  "fromBalance": null,
  "toBalance": null,
  "dryRun": null,
} satisfies TonPurchaseReassignment

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TonPurchaseReassignment
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


