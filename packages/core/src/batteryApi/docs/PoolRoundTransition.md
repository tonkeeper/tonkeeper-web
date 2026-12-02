
# PoolRoundTransition

election: the pool decided which loans to make and staked them with the elector; began: the validation round started; validated: the round\'s validators finished validating and the stakes are held until the elector releases them; ended: the round\'s stakes were released and the pool is recovering them; settled: every loan was recovered and the round\'s deposits and withdrawals were settled 

## Properties

Name | Type
------------ | -------------

## Example

```typescript
import type { PoolRoundTransition } from ''

// TODO: Update the object below with actual values
const example = {
} satisfies PoolRoundTransition

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PoolRoundTransition
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


