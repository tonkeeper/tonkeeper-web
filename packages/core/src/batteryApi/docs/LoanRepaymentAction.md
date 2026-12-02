
# LoanRepaymentAction

a loan coming back from the elector and its reward being split

## Properties

Name | Type
------------ | -------------
`borrower` | [AccountAddress](AccountAddress.md)
`pool` | [AccountAddress](AccountAddress.md)
`loan` | [AccountAddress](AccountAddress.md)
`roundSince` | number
`amount` | number
`accrued` | number
`recovered` | number
`poolReward` | number
`protocolFee` | number
`borrowerPayout` | number
`burnAmount` | number
`shortfall` | number
`implementation` | [PoolImplementationType](PoolImplementationType.md)

## Example

```typescript
import type { LoanRepaymentAction } from ''

// TODO: Update the object below with actual values
const example = {
  "borrower": null,
  "pool": null,
  "loan": null,
  "roundSince": 1792102152,
  "amount": 1660050553,
  "accrued": 1660050553,
  "recovered": 1660050553,
  "poolReward": 1660050553,
  "protocolFee": 1660050553,
  "borrowerPayout": 1660050553,
  "burnAmount": 1660050553,
  "shortfall": 1660050553,
  "implementation": null,
} satisfies LoanRepaymentAction

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as LoanRepaymentAction
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


