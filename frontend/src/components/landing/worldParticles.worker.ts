import { generateWorldParticles, type ParticleData } from './worldParticles'

interface ParticleWorkerScope {
  onmessage: ((event: MessageEvent<number>) => void) | null
  postMessage: (data: ParticleData) => void
}

const workerScope = self as unknown as ParticleWorkerScope

workerScope.onmessage = (event) => {
  workerScope.postMessage(generateWorldParticles(event.data))
}
