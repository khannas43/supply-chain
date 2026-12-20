// Default on: unset, or any value other than 0 / false, keeps the feature.
const off = (value: string | undefined) => value === '0' || value === 'false'

export const SHOW_DEMO_ACCOUNTS = !off(import.meta.env.VITE_SHOW_DEMO_ACCOUNTS)
export const LANDING_GLOBE = !off(import.meta.env.VITE_LANDING_GLOBE)

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}
