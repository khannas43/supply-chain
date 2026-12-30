import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { generateWorldParticles, type ParticleData } from "./worldParticles";

const CAMERA_DISTANCE = 12.5;
const CAMERA_FOV = 45;
const MAP_WIDTH = 9.8;
const MAP_HEIGHT = 4.9;
const GLOBE_DIAMETER = 9.8;
const DEFAULT_GLOBE_SCALE = 0.9;

type Props = {
  progress: MutableRefObject<number>;
  globePlacementProgress: MutableRefObject<number>;
  globeTargetY: MutableRefObject<number>;
  sceneVisibility: MutableRefObject<number>;
  isMobile: boolean;
  reducedMotion: boolean;
};

function loadParticles(count: number, onData: (data: ParticleData) => void) {
  let active = true;
  const finish = (data: ParticleData) => {
    if (active) onData(data);
  };
  const fallback = () => finish(generateWorldParticles(count));
  try {
    const worker = new Worker(
      new URL("./worldParticles.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (event: MessageEvent<ParticleData>) => {
      finish(event.data);
      worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      fallback();
    };
    worker.postMessage(count);
    return () => {
      active = false;
      worker.terminate();
    };
  } catch {
    fallback();
    return () => {
      active = false;
    };
  }
}

// Geographic locations are illustrative light centers, not live city data.
// [longitude, latitude, relative glow strength]
const CITY_LIGHTS: Array<[number, number, number]> = [
  [-74.0, 40.7, 1],
  [-118.2, 34.1, 0.75],
  [-87.6, 41.9, 0.65],
  [-0.13, 51.5, 0.85],
  [2.35, 48.86, 1],
  [13.4, 52.5, 0.85],
  [9.2, 45.5, 0.8],
  [28.98, 41.0, 0.65],
  [55.3, 25.2, 0.75],
  [72.9, 19.1, 0.9],
  [77.2, 28.6, 0.9],
  [77.6, 12.9, 0.8],
  [103.8, 1.3, 0.9],
  [116.4, 39.9, 1],
  [121.5, 31.2, 1],
  [139.7, 35.7, 1],
  [126.98, 37.56, 0.85],
  [151.2, -33.9, 0.7],
  [-46.6, -23.5, 0.85],
  [28.0, -26.2, 0.7],
];

function buildWarmth(data: ParticleData) {
  const warmth = new Float32Array(data.count);
  for (let i = 0; i < data.count; i++) {
    // Original map coordinates directly encode longitude and latitude.
    const lon = (data.mapPositions[i * 3] / 4.9) * 180;
    const lat = (data.mapPositions[i * 3 + 1] / 2.45) * 90;
    let intensity = 0;
    for (const [cityLon, cityLat, strength] of CITY_LIGHTS) {
      const latitudeDistance = lat - cityLat;
      let longitudeDistance = Math.abs(lon - cityLon);
      longitudeDistance = Math.min(longitudeDistance, 360 - longitudeDistance);
      longitudeDistance *= Math.cos(
        THREE.MathUtils.degToRad((lat + cityLat) * 0.5),
      );
      const distanceSquared = longitudeDistance ** 2 + latitudeDistance ** 2;
      // Small, softly blended clusters, not giant gold patches.
      intensity = Math.max(
        intensity,
        strength * Math.exp(-distanceSquared / (7.5 * 7.5)),
      );
    }
    const sparkle = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(i * 17.31));
    warmth[i] = Math.min(1, intensity * sparkle);
  }
  return warmth;
}

// Soft Fresnel atmosphere: no wireframe circle and no opaque planet surface.
function GlobeAtmosphere({
  visibility,
}: {
  visibility: MutableRefObject<number>;
}) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uOpacity: { value: 0 } },
        vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-viewPosition.xyz);
        vLocal = position;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
        fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      uniform float uOpacity;
      void main() {
        float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
        // Nearly zero at the center, gradually brighter near the silhouette.
        float rim = pow(1.0 - facing, 9.0);
        float colorMix = smoothstep(-3.5, 3.5, vLocal.x);
        vec3 teal = vec3(0.306, 0.667, 0.659);
        vec3 blue = vec3(0.439, 0.749, 1.0);
        vec3 color = mix(teal, blue, colorMix);
        float alpha = rim * 0.2 * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    material.uniforms.uOpacity.value = visibility.current;
  });
  return (
    <mesh material={material} renderOrder={1}>
      <sphereGeometry args={[4.94, 96, 64]} />
    </mesh>
  );
}

// Geographic routes use the same lon/lat-to-sphere mapping as worldParticles.ts.
const CONNECTIONS: Array<{
  from: [number, number];
  to: [number, number];
  color: string;
}> = [
  { from: [-74, 40.7], to: [2.35, 48.86], color: "#5C9DC4" },
  { from: [-74, 40.7], to: [-46.6, -23.5], color: "#5C9DC4" },
  { from: [-46.6, -23.5], to: [2.35, 48.86], color: "#5C9DC4" },
  { from: [2.35, 48.86], to: [72.9, 19.1], color: "#5C9DC4" },
];

function globePoint([lon, lat]: [number, number]) {
  const longitude = THREE.MathUtils.degToRad(lon);
  const latitude = THREE.MathUtils.degToRad(lat);
  return new THREE.Vector3(
    4.9 * Math.cos(latitude) * Math.sin(longitude),
    4.9 * Math.sin(latitude),
    4.9 * Math.cos(latitude) * Math.cos(longitude),
  );
}

function SupplyRoutes({
  visibility,
  reducedMotion,
}: {
  visibility: MutableRefObject<number>;
  reducedMotion: boolean;
}) {
  const pulseRefs = useRef<Array<THREE.Group | null>>([]);
  const routes = useMemo(
    () =>
      CONNECTIONS.map(({ from, to, color }) => {
        const start = globePoint(from);
        const end = globePoint(to);
        const middle = start.clone().add(end).normalize().multiplyScalar(5.7);
        const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
        const geometry = new THREE.BufferGeometry().setFromPoints(
          curve.getPoints(96),
        );
        const material = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        return {
          curve,
          geometry,
          material,
          line: new THREE.Line(geometry, material),
          color,
        };
      }),
    [],
  );
  useEffect(
    () => () =>
      routes.forEach((r) => {
        r.geometry.dispose();
        r.material.dispose();
      }),
    [routes],
  );
  useFrame(({ clock }) => {
    routes.forEach((route, i) => {
      route.material.opacity = visibility.current * 0.48;
      const pulse = pulseRefs.current[i];
      if (!pulse) return;
      pulse.visible = visibility.current > 0.05;
      const t = reducedMotion
        ? 0.5
        : (clock.elapsedTime * 0.085 + i * 0.23) % 1;
      pulse.position.copy(route.curve.getPoint(t));
      pulse.children.forEach((child, index) => {
        const mesh = child as THREE.Mesh;
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.opacity = visibility.current * (index === 0 ? 0.95 : 0.22);
      });
    });
  });
  return (
    <group>
      {routes.map((route, i) => (
        <group key={i}>
          <primitive object={route.line} />
          <group
            ref={(node) => {
              pulseRefs.current[i] = node;
            }}
          >
            <mesh>
              <sphereGeometry args={[0.085, 12, 12]} />
              <meshBasicMaterial
                color="#DCEEFF"
                transparent
                opacity={0}
                depthWrite={false}
                depthTest={false}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.19, 16, 16]} />
              <meshBasicMaterial
                color={route.color}
                transparent
                opacity={0}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                depthTest={false}
              />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

function ParticleCloud({
  progress,
  globePlacementProgress,
  globeTargetY,
  sceneVisibility,
  isMobile,
  reducedMotion,
}: Props) {
  const groupRef = useRef<THREE.Group>(null);
  const rimVisibility = useRef(0);
  const routeGroup = useRef<THREE.Group>(null);
  const { size } = useThree();
  const count = isMobile ? 5000 : 18000;
  const [data, setData] = useState<ParticleData | null>(null);
  useEffect(() => loadParticles(count, setData), [count]);
  useEffect(() => {
    document
      .querySelector(".landing-globe")
      ?.setAttribute("data-globe-ready", data ? "true" : "false");
  }, [data]);

  const geometry = useMemo(() => {
    if (!data) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(data.mapPositions, 3),
    );
    geo.setAttribute(
      "aGlobe",
      new THREE.BufferAttribute(data.globePositions, 3),
    );
    geo.setAttribute("aSize", new THREE.BufferAttribute(data.sizes, 1));
    geo.setAttribute(
      "aWarmth",
      new THREE.BufferAttribute(buildWarmth(data), 1),
    );
    return geo;
  }, [data]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uOpacity: { value: 0.95 },
          uMorph: { value: 1 },
          uRotation: { value: 0 },
          uTime: { value: 0 },
        },
        vertexShader: `
      attribute vec3 aGlobe;
      attribute float aSize;
      attribute float aWarmth;
      uniform float uMorph;
      uniform float uRotation;
      uniform float uTime;
      varying float vWarmth;
      varying float vBrightness;
      varying float vLatitude;
      varying float vPulse;
      void main() {
        float s = sin(uRotation);
        float c = cos(uRotation);
        vec3 rotated = vec3(aGlobe.x*c + aGlobe.z*s, aGlobe.y, -aGlobe.x*s + aGlobe.z*c);
        vec3 p = mix(position, rotated, uMorph);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * 2.6 * (12.5 / max(1.0, -mv.z)), 1.0, 4.2);
        vWarmth = aWarmth;
        vBrightness = aSize;
        vLatitude = aGlobe.y / 4.9;
        vPulse = 0.97 + 0.03 * sin(uTime * 0.6 + aGlobe.x * 2.0);
      }
    `,
        fragmentShader: `
      uniform float uOpacity;
      varying float vWarmth;
      varying float vBrightness;
      varying float vLatitude;
      varying float vPulse;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float core = 1.0 - smoothstep(0.05, 0.36, d);
        float halo = 1.0 - smoothstep(0.2, 0.5, d);
        vec3 primaryBlue = vec3(0.353, 0.663, 0.973);
        vec3 secondaryBlue = vec3(0.235, 0.514, 0.776);
        vec3 ice = vec3(0.78, 0.91, 1.0);
        float secondaryMix = smoothstep(-0.7, 0.8, vLatitude) * 0.28;
        vec3 color = mix(primaryBlue, secondaryBlue, secondaryMix);
        color = mix(color, ice, smoothstep(1.1, 1.4, vBrightness) * 0.32);
        float gold = smoothstep(0.22, 0.75, vWarmth);
        color = mix(color, vec3(0.780, 0.651, 0.369), gold * 0.88);
        float alpha = (core * 0.92 + halo * 0.10) * uOpacity * vPulse;
        gl_FragColor = vec4(color, alpha);
      }
    `,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  const viewport = useMemo(() => {
    const viewHeight =
      2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    return {
      viewHeight,
      viewWidth: (viewHeight * size.width) / Math.max(1, size.height),
    };
  }, [size.width, size.height]);
  const mapScale = Math.min(
    1.65,
    (viewport.viewHeight * 1.08) / MAP_HEIGHT,
    (viewport.viewWidth * 1.18) / MAP_WIDTH,
  );
  const globeScale = Math.min(
    1.35,
    (viewport.viewHeight * 0.85) / GLOBE_DIAMETER,
    (viewport.viewWidth * 0.85) / GLOBE_DIAMETER,
  );

  useFrame(({ clock }) => {
    const group = groupRef.current;
    if (!group) return;
    const t = THREE.MathUtils.clamp(progress.current, 0, 1);
    const morph = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0.08, 0.76);
    const shift = reducedMotion ? 1 : THREE.MathUtils.smoothstep(t, 0.58, 1);
    const placement = THREE.MathUtils.smoothstep(
      THREE.MathUtils.clamp(globePlacementProgress.current, 0, 1),
      0,
      1,
    );
    const globeSize = GLOBE_DIAMETER * globeScale;
    const margin = Math.max(0, (viewport.viewWidth - globeSize) / 2);
    const globeShiftX = isMobile
      ? 0
      : -Math.min(viewport.viewWidth * 0.19, margin * 0.98);
    const targetX = viewport.viewWidth * (isMobile ? 0.38 : 0.31);
    const targetY =
      globeTargetY.current > 0
        ? ((size.height / 2 - globeTargetY.current) * viewport.viewHeight) /
          Math.max(1, size.height)
        : viewport.viewHeight * (isMobile ? 0.18 : 0.15);
    group.position.set(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0, globeShiftX, shift),
        targetX,
        placement,
      ),
      THREE.MathUtils.lerp(0, targetY, placement),
      0,
    );
    group.scale.setScalar(
      THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(mapScale, globeScale, morph),
        globeScale * (isMobile ? 0.2 : 0.32),
        placement,
      ) * DEFAULT_GLOBE_SCALE,
    );
    material.uniforms.uMorph.value = morph;
    material.uniforms.uRotation.value = reducedMotion
      ? 0
      : clock.elapsedTime * 0.045 * THREE.MathUtils.smoothstep(morph, 0.82, 1);
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime;
    if (routeGroup.current)
      routeGroup.current.rotation.y = material.uniforms.uRotation.value;
    rimVisibility.current = morph * sceneVisibility.current * (1 - placement);
    material.uniforms.uOpacity.value = 0.95 * sceneVisibility.current;
  });

  return (
    <group ref={groupRef}>
      {geometry && (
        <points geometry={geometry} material={material} frustumCulled={false} />
      )}
      <GlobeAtmosphere visibility={rimVisibility} />
      <group ref={routeGroup}>
        <SupplyRoutes
          visibility={rimVisibility}
          reducedMotion={reducedMotion}
        />
      </group>
    </group>
  );
}

export default function WorldParticleSystem(props: Props) {
  return (
    <Canvas
      camera={{
        position: [0, 0, CAMERA_DISTANCE],
        fov: CAMERA_FOV,
        near: 0.1,
        far: 100,
      }}
      dpr={[1, 1.5]}
      gl={{
        antialias: false,
        alpha: true,
        powerPreference: "high-performance",
      }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
    >
      <ParticleCloud {...props} />
    </Canvas>
  );
}
