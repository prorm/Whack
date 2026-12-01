// Practice runs stay on the learner's device. The page terminates this worker after a time limit,
// so an infinite loop cannot freeze the tab.
import { runSuite, type TestCase } from '../codelab.ts'

const reply = self.postMessage.bind(self)
// The serving CSP blocks all connections and child workers. Remove ambient capabilities
// before running the practice handler as a second layer of containment.
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource',
  'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'importScripts', 'postMessage']) {
  Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false })
}

self.onmessage = (e: MessageEvent<{ code: string; cases: TestCase[] }>) => {
  reply(runSuite(e.data.code, e.data.cases))
}
