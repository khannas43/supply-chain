/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SHOW_DEMO_ACCOUNTS?: string
  readonly VITE_LANDING_GLOBE?: string
}

declare module 'world-atlas/countries-110m.json' {
  const data: import('topojson-specification').Topology
  export default data
}
