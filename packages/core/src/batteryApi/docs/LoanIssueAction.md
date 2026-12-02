
# LoanIssueAction

a staking pool lending to a validator, which stakes the loan with the elector

## Properties

Name | Type
------------ | -------------
`borrower` | [AccountAddress](AccountAddress.md)
`pool` | [AccountAddress](AccountAddress.md)
`loan` | [AccountAddress](AccountAddress.md)
`roundSince` | number
`amount` | number
`accrued` | number
`collateral` | number
`minPayment` | number
`implementation` | [PoolImplementationType](PoolImplementationType.md)

## Example

```typescript
import type { LoanIssueAction } from ''

// TODO: Update the object below with actual values
const example = {
  "borrower": null,
  "pool": null,
  "loan": null,
  "roundSince": 1792102152,
  "amount": 1660050553,
  "accrued": 1660050553,
  "collateral": 1660050553,
  "minPayment": 1660050553,
  "implementation": null,
} satisfies LoanIssueAction

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as LoanIssueAction
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


