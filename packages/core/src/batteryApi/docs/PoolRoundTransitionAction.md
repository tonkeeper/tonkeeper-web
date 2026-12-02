
# PoolRoundTransitionAction

a staking pool moving one of its validation rounds to its next stage

## Properties

Name | Type
------------ | -------------
`pool` | [AccountAddress](AccountAddress.md)
`roundSince` | number
`transition` | [PoolRoundTransition](PoolRoundTransition.md)
`totalStaked` | number
`totalRecovered` | number
`implementation` | [PoolImplementationType](PoolImplementationType.md)

## Example

```typescript
import type { PoolRoundTransitionAction } from ''

// TODO: Update the object below with actual values
const example = {
  "pool": null,
  "roundSince": 1792102152,
  "transition": null,
  "totalStaked": 1660050553,
  "totalRecovered": 1660050553,
  "implementation": null,
} satisfies PoolRoundTransitionAction

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PoolRoundTransitionAction
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


