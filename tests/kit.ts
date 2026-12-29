// The test kit as the mod's tests use it: import `test` from here, and everything else from 'claude-code/testing'.
//
// No event waits for the map (`inOrder` in hooks/board.ts): its work goes on after the event that asked for it has gone
// on. A test that looked at the map straight after an event would look too soon, now and then or always. So here every
// call on `$` comes back once the event loop has settled, and a stream does so at its end. A test of what an event
// itself waits for takes the kit's own `test`.
import { mock, test as kitTest } from 'claude-code/testing'

// Asked only whether the event loop has settled: a clock that answers nothing, since its hooks go nowhere.
const still = mock.clock((() => {}) as never)

type Call = (...given: unknown[]) => unknown

/** What a call on `$` gave, back once the map's own work is done: a promise's answer, or the end of a stream. */
function settled(answer: unknown): unknown {
  const stream = answer as AsyncIterable<unknown> | undefined
  if (typeof stream?.[Symbol.asyncIterator] === 'function') {
    return {
      [Symbol.asyncIterator]() {
        const pieces = stream[Symbol.asyncIterator]()
        return {
          next: async () => {
            const piece = await pieces.next()
            if (piece.done === true) await still.settle()
            return piece
          },
        }
      },
    }
  }
  if (!(answer instanceof Promise)) return answer
  return answer.finally(() => still.settle())
}

/** The engine's `$`, each noun's calls settled. It is frozen, so what stands before it is an object of its own. */
function settling(engine: object): object {
  return new Proxy({}, {
    get(_, name) {
      const noun: unknown = Reflect.get(engine, name)
      if (typeof noun !== 'object' || noun === null) return noun
      return new Proxy({}, {
        get(_, verb) {
          const call: unknown = Reflect.get(noun, verb)
          return typeof call === 'function' ? (...given: unknown[]) => settled((call as Call)(...given)) : call
        },
      })
    },
  })
}

export const test: typeof kitTest = ((name: string, ...rest: unknown[]) => {
  const body = rest.pop() as (engine: object, on: unknown) => unknown
  ;(kitTest as Call)(name, ...rest, (engine: object, on: unknown) => body(settling(engine), on))
}) as never
