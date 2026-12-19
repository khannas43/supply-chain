import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'

import {
  Canvas,
  useFrame,
  useThree,
} from '@react-three/fiber'

import * as THREE from 'three'

import type { ParticleData } from './worldParticles'

// ============================================================
// CONFIGURATION
// ============================================================

const CAMERA_DISTANCE = 12.5
const CAMERA_FOV = 45

const MAP_WIDTH = 9.8
const MAP_HEIGHT = 4.9

const GLOBE_DIAMETER = 9.8

const SMALL_GLOBE_SCALE = 0.32
const SMALL_GLOBE_MOBILE_SCALE = 0.2

const MAX_GLOBE_SCALE = 1.35
const MAX_FLAT_MAP_SCALE = 1.65

interface WorldParticlesProps {
  progress: MutableRefObject<number>
  globePlacementProgress: MutableRefObject<number>
  globeTargetY: MutableRefObject<number>
  sceneVisibility: MutableRefObject<number>
  isMobile: boolean
  reducedMotion: boolean
}

// ============================================================
// PARTICLE CLOUD
// ============================================================

function ParticleCloud({
  progress,
  globePlacementProgress,
  globeTargetY,
  sceneVisibility,
  isMobile,
  reducedMotion,
}: WorldParticlesProps) {
  const groupRef = useRef<THREE.Group>(null)

  const materialRef =
    useRef<THREE.ShaderMaterial | null>(null)

  const { size } = useThree()

  const count = isMobile ? 1800 : 7000

  const [data, setData] =
    useState<ParticleData | null>(null)

  // ==========================================================
  // LOAD PARTICLES
  // ==========================================================

  useEffect(() => {
    let active = true

    const worker = new Worker(
      new URL(
        './worldParticles.worker.ts',
        import.meta.url
      ),
      { type: 'module' }
    )

    worker.onmessage = (
      event: MessageEvent<ParticleData>
    ) => {
      if (!active) return

      setData(event.data)

      worker.terminate()
    }

    worker.onerror = (event) => {
      if (active) {
        console.error(
          'World particle generation failed:',
          event.message
        )
      }

      worker.terminate()
    }

    worker.postMessage(count)

    return () => {
      active = false
      worker.terminate()
    }
  }, [count])

  // ==========================================================
  // PARTICLE GEOMETRY
  // ==========================================================

  const geometry = useMemo(() => {
    if (!data) return null

    const geo = new THREE.BufferGeometry()

    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        data.mapPositions,
        3
      )
    )

    geo.setAttribute(
      'aGlobe',
      new THREE.BufferAttribute(
        data.globePositions,
        3
      )
    )

    geo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(
        data.sizes,
        1
      )
    )

    return geo
  }, [data])

  // ==========================================================
  // PARTICLE SHADER
  // ==========================================================

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,

        depthWrite: false,

        blending: THREE.AdditiveBlending,

        uniforms: {
          uOpacity: { value: 0.92 },
          uMorph: { value: 0 },
          uRotation: { value: 0 },
        },

        vertexShader: `
          attribute vec3 aGlobe;
          attribute float aSize;

          uniform float uMorph;
          uniform float uRotation;

          varying float vBrightness;

          void main() {
            vBrightness = aSize;

            float sine = sin(uRotation);
            float cosine = cos(uRotation);

            vec3 rotatedGlobe = vec3(
              aGlobe.x * cosine + aGlobe.z * sine,
              aGlobe.y,
              -aGlobe.x * sine + aGlobe.z * cosine
            );

            vec3 pointPosition = mix(
              position,
              rotatedGlobe,
              uMorph
            );

            vec4 mvPosition =
              modelViewMatrix *
              vec4(pointPosition, 1.0);

            gl_Position =
              projectionMatrix * mvPosition;

            gl_PointSize = min(
              5.0,
              aSize * 3.0 *
              (12.5 / -mvPosition.z)
            );
          }
        `,

        fragmentShader: `
          varying float vBrightness;

          uniform float uOpacity;

          void main() {
            vec2 uv =
              gl_PointCoord - vec2(0.5);

            float distanceFromCenter =
              length(uv);

            float alpha =
              1.0 -
              smoothstep(
                0.12,
                0.5,
                distanceFromCenter
              );

            vec3 champagneGold = vec3(
              0.835,
              0.678,
              0.408
            );

            vec3 highlightGold = vec3(
              0.941,
              0.804,
              0.529
            );

            float brightness = clamp(
              (vBrightness - 0.65) / 0.75,
              0.0,
              1.0
            );

            vec3 particleColor = mix(
              champagneGold,
              highlightGold,
              brightness
            );

            float glow =
              1.0 -
              smoothstep(
                0.0,
                0.45,
                distanceFromCenter
              );

            float finalOpacity =
              alpha *
              uOpacity *
              (0.75 + brightness * 0.25);

            vec3 finalColor =
              particleColor *
              (1.0 + glow * 0.12);

            gl_FragColor = vec4(
              finalColor,
              finalOpacity
            );
          }
        `,
      }),
    []
  )

  // ==========================================================
  // CLEANUP
  // ==========================================================

  useEffect(() => {
    return () => {
      geometry?.dispose()
    }
  }, [geometry])

  useEffect(() => {
    materialRef.current = material

    return () => {
      materialRef.current = null
      material.dispose()
    }
  }, [material])

  // ==========================================================
  // VIEWPORT CALCULATION
  // ==========================================================

  const viewport = useMemo(() => {
    const viewHeight =
      2 *
      CAMERA_DISTANCE *
      Math.tan(
        THREE.MathUtils.degToRad(
          CAMERA_FOV / 2
        )
      )

    const aspectRatio =
      size.width /
      Math.max(1, size.height)

    const viewWidth =
      viewHeight * aspectRatio

    return {
      viewHeight,
      viewWidth,
    }
  }, [size.height, size.width])

  // ==========================================================
  // ENLARGED FLAT MAP
  // ==========================================================

  const mapScale = Math.min(
    MAX_FLAT_MAP_SCALE,
    (viewport.viewHeight * 1.08) / MAP_HEIGHT,
    (viewport.viewWidth * 1.18) / MAP_WIDTH
  )

  // Preserve original globe dimensions

  const globeScale = Math.min(
    MAX_GLOBE_SCALE,
    (viewport.viewHeight * 0.85) / GLOBE_DIAMETER,
    (viewport.viewWidth * 0.85) / GLOBE_DIAMETER
  )

  // ==========================================================
  // SCROLL ANIMATION
  // ==========================================================

  useFrame((state) => {
    const group = groupRef.current
    const shader = materialRef.current

    if (!group || !shader) return

    const t = THREE.MathUtils.clamp(
      progress.current,
      0,
      1
    )

    const morph = THREE.MathUtils.smoothstep(
      t,
      0.08,
      0.76
    )

    const shift = THREE.MathUtils.smoothstep(
      t,
      0.58,
      1
    )

    const placement = THREE.MathUtils.smoothstep(
      THREE.MathUtils.clamp(
        globePlacementProgress.current,
        0,
        1
      ),
      0,
      1
    )

    const globeSize =
      GLOBE_DIAMETER * globeScale

    const horizontalMargin = Math.max(
      0,
      (viewport.viewWidth - globeSize) / 2
    )

    const globeShiftX = isMobile
      ? 0
      : -Math.min(
          2.4 * globeScale,
          horizontalMargin * 0.95
        )

    const targetX =
      viewport.viewWidth *
      (isMobile ? 0.38 : 0.31)

    const canvasHeight =
      Math.max(1, size.height)

    const targetY =
      globeTargetY.current > 0
        ? (
            (
              canvasHeight / 2 -
              globeTargetY.current
            ) *
            viewport.viewHeight
          ) / canvasHeight
        : viewport.viewHeight *
          (isMobile ? 0.18 : 0.15)

    const targetScale =
      globeScale *
      (
        isMobile
          ? SMALL_GLOBE_MOBILE_SCALE
          : SMALL_GLOBE_SCALE
      )

    const globeX = THREE.MathUtils.lerp(
      0,
      globeShiftX,
      shift
    )

    group.position.x = THREE.MathUtils.lerp(
      globeX,
      targetX,
      placement
    )

    group.position.y = THREE.MathUtils.lerp(
      0,
      targetY,
      placement
    )

    group.scale.setScalar(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(
          mapScale,
          globeScale,
          morph
        ),
        targetScale,
        placement
      )
    )

    // Preserve morph animation

    shader.uniforms.uMorph.value = morph

    // Subtle breathing glow

    const breathingGlow = reducedMotion
      ? 1
      : 0.96 +
        Math.sin(
          state.clock.elapsedTime * 0.8
        ) * 0.04

    shader.uniforms.uOpacity.value =
      0.92 *
      breathingGlow *
      sceneVisibility.current

    // Preserve globe rotation

    shader.uniforms.uRotation.value =
      reducedMotion
        ? 0
        : state.clock.elapsedTime *
          0.045 *
          THREE.MathUtils.smoothstep(
            morph,
            0.82,
            1
          )
  })

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <group ref={groupRef}>
      {geometry && (
        <points
          geometry={geometry}
          material={material}
          frustumCulled={false}
        />
      )}
    </group>
  )
}

// ============================================================
// CANVAS
// ============================================================

export default function WorldParticleSystem(
  props: WorldParticlesProps
) {
  return (
    <Canvas
      camera={{
        position: [
          0,
          0,
          CAMERA_DISTANCE,
        ],
        fov: CAMERA_FOV,
        near: 0.1,
        far: 100,
      }}
      dpr={[1, 1.5]}
      gl={{
        antialias: false,
        alpha: true,
        powerPreference: 'high-performance',
      }}
      style={{
        width: '100%',
        height: '100%',
        background: 'transparent',
      }}
    >
      <ParticleCloud {...props} />
    </Canvas>
  )
}
