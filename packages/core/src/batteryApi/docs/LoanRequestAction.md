
# LoanRequestAction

a validator asking a staking pool for a loan to stake in the next validation round

## Properties

Name | Type
------------ | -------------
`borrower` | [AccountAddress](AccountAddress.md)
`pool` | [AccountAddress](AccountAddress.md)
`roundSince` | number
`amount` | number
`minPayment` | number
`tonAttached` | number
`implementation` | [PoolImplementationType](PoolImplementationType.md)

## Example

```typescript
import type { LoanRequestAction } from ''

// TODO: Update the object below with actual values
const example = {
  "borrower": null,
  "pool": null,
  "roundSince": 1792102152,
  "amount": 1660050553,
  "minPayment": 1660050553,
  "tonAttached": 1660050553,
  "implementation": null,
} satisfies LoanRequestAction

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as LoanRequestAction
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


