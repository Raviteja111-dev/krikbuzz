import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const CYCLE_SECONDS = 6;
const DELIVERY_SECONDS = 2.6;
const RELEASE = new THREE.Vector3(0.12, 0.62, -8.4);
const CONTACT = new THREE.Vector3(0.24, 0.34, 4.25);
const HIT_TARGET = new THREE.Vector3(6.4, 5.4, 12.2);

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function Player({ color = '#38bdf8', ...props }) {
  return (
    <group {...props}>
      <mesh position={[0, 0.34, 0]}>
        <capsuleGeometry args={[0.16, 0.5, 4, 8]} />
        <meshStandardMaterial color={color} roughness={0.45} emissive={color} emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <sphereGeometry args={[0.11, 12, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
      </mesh>
    </group>
  );
}

function Stumps({ position }) {
  return (
    <group position={position}>
      {[-0.11, 0, 0.11].map((x) => (
        <mesh key={x} position={[x, 0.36, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 0.72, 8]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.74, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.022, 0.34, 6]} />
        <meshStandardMaterial color="#fde68a" roughness={0.6} />
      </mesh>
    </group>
  );
}

function Floodlight({ position }) {
  const lightRef = useRef(null);
  const rotation = Math.atan2(-position[0], -position[2]);
  useFrame(({ clock }) => {
    if (!lightRef.current) return;
    const pulse = Math.sin(clock.elapsedTime * 1.4 + position[0] * 0.4);
    lightRef.current.intensity = 40 + pulse * 4;
  });

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 4, 0]}>
        <cylinderGeometry args={[0.09, 0.16, 8, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.45} />
      </mesh>
      <mesh position={[0, 8, 0.28]} rotation={[-0.4, 0, 0]}>
        <boxGeometry args={[2.6, 0.9, 0.18]} />
        <meshStandardMaterial
          color="#e0f2fe"
          emissive="#bae6fd"
          emissiveIntensity={2.4}
          toneMapped={false}
        />
      </mesh>
      <pointLight
        ref={lightRef}
        position={[0, 7.4, 0.9]}
        intensity={40}
        distance={38}
        decay={2}
        color="#bae6fd"
      />
    </group>
  );
}

function CrowdFlashes() {
  const ref = useRef(null);
  const positions = useMemo(() => {
    const random = seededRandom(2026);
    const points = new Float32Array(54 * 3);
    for (let index = 0; index < 54; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 13 + random() * 2.6;
      points[index * 3] = Math.cos(angle) * radius;
      points[index * 3 + 1] = 1.6 + random() * 3.4;
      points[index * 3 + 2] = Math.sin(angle) * radius;
    }
    return points;
  }, []);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.y = clock.elapsedTime * 0.025;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#a5f3fc" size={0.13} sizeAttenuation transparent opacity={0.75} />
    </points>
  );
}

function Bowler() {
  const ref = useRef(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const cycle = clock.elapsedTime % CYCLE_SECONDS;
    const run = Math.min(cycle / (DELIVERY_SECONDS * 0.72), 1);
    const eased = 1 - (1 - run) ** 2;
    ref.current.position.set(0, 0.1 + Math.abs(Math.sin(run * Math.PI * 5)) * 0.05, -10.6 + eased * 1.5);
    ref.current.visible = cycle < DELIVERY_SECONDS + 0.4;
  });
  return (
    <group ref={ref} position={[0, 0.1, -10.6]}>
      <Player color="#fbbf24" />
    </group>
  );
}

function MatchBall() {
  const ref = useRef(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const cycle = clock.elapsedTime % CYCLE_SECONDS;
    if (cycle < DELIVERY_SECONDS) {
      const progress = cycle / DELIVERY_SECONDS;
      const x = THREE.MathUtils.lerp(RELEASE.x, CONTACT.x, progress);
      const z = THREE.MathUtils.lerp(RELEASE.z, CONTACT.z, progress);
      const bounceSplit = 0.56;
      const height =
        progress < bounceSplit
          ? THREE.MathUtils.lerp(RELEASE.y, 0.13, progress / bounceSplit)
          : THREE.MathUtils.lerp(0.13, CONTACT.y, (progress - bounceSplit) / (1 - bounceSplit)) +
            Math.sin(((progress - bounceSplit) / (1 - bounceSplit)) * Math.PI) * 0.24;
      ref.current.position.set(x, height, z);
      ref.current.scale.setScalar(THREE.MathUtils.lerp(0.78, 1.08, progress));
      ref.current.visible = true;
      return;
    }
    const progress = (cycle - DELIVERY_SECONDS) / (CYCLE_SECONDS - DELIVERY_SECONDS);
    const eased = 1 - (1 - progress) ** 3;
    ref.current.position.set(
      THREE.MathUtils.lerp(CONTACT.x, HIT_TARGET.x, eased),
      THREE.MathUtils.lerp(CONTACT.y, HIT_TARGET.y, eased) + Math.sin(progress * Math.PI) * 2.1,
      THREE.MathUtils.lerp(CONTACT.z, HIT_TARGET.z, eased),
    );
    ref.current.scale.setScalar(1.08 + eased * 1.5);
    ref.current.visible = progress < 0.97;
  });

  return (
    <mesh ref={ref} position={[RELEASE.x, RELEASE.y, RELEASE.z]}>
      <sphereGeometry args={[0.11, 16, 16]} />
      <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={3} toneMapped={false} />
    </mesh>
  );
}

function CameraRig() {
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    camera.position.set(Math.sin(t * 0.18) * 0.9, 4.5 + Math.sin(t * 0.24) * 0.25, 11.8 + Math.cos(t * 0.16) * 0.7);
    camera.lookAt(0, 0.8, 1.2);
  });
  return null;
}

function Stadium() {
  return (
    <>
      <CameraRig />
      <color attach="background" args={['#050912']} />
      <fog attach="fog" args={['#050912', 24, 52]} />

      <ambientLight intensity={0.5} color="#93c5fd" />
      <hemisphereLight args={['#bae6fd', '#052e16', 0.55]} />
      <directionalLight position={[7, 13, 9]} intensity={2.4} color="#e0f2fe" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[20, 64]} />
        <meshStandardMaterial color="#040b08" roughness={1} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[12.2, 64]} />
        <meshStandardMaterial color="#0f3b24" roughness={0.95} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[11.35, 11.65, 96]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <ringGeometry args={[11.1, 11.32, 96]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.7} toneMapped={false} />
      </mesh>

      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[2.8, 0.08, 8.4]} />
        <meshStandardMaterial color="#8b6d45" roughness={0.95} />
      </mesh>
      {[-3.9, 3.9].map((z) => (
        <mesh key={z} position={[0, 0.07, z]}>
          <boxGeometry args={[2.8, 0.015, 0.07]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
      ))}
      {[-1.25, 1.25].map((x) =>
        [-3.5, 3.5].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.07, z]}>
            <boxGeometry args={[0.07, 0.015, 1.3]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        )),
      )}

      <Stumps position={[0, 0.04, 4.2]} />
      <Stumps position={[0, 0.04, -4.2]} />

      <Player color="#38bdf8" position={[0.55, 0.08, 4.9]} rotation={[0, Math.PI, 0]} />
      <Player color="#38bdf8" position={[-0.55, 0.08, -4.9]} />
      <Player color="#38bdf8" position={[0, 0.04, 5.7]} rotation={[0.2, Math.PI, 0]} />
      <Bowler />

      <Player color="#fbbf24" position={[-4.8, 0.06, 2.2]} />
      <Player color="#fbbf24" position={[5.6, 0.06, -1.4]} />
      <Player color="#38bdf8" position={[-2.6, 0.06, -6.2]} />
      <Player color="#fbbf24" position={[4.4, 0.06, 6.4]} />
      <Player color="#38bdf8" position={[7.2, 0.06, 2.6]} />

      <MatchBall />
      <CrowdFlashes />

      <mesh position={[0, 2.6, 0]}>
        <cylinderGeometry args={[15.4, 17.2, 5.2, 64, 1, true]} />
        <meshStandardMaterial color="#0a1426" roughness={0.9} metalness={0.2} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 4.9, 0]}>
        <torusGeometry args={[15.4, 0.07, 8, 96]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <torusGeometry args={[17.1, 0.16, 8, 96]} />
        <meshStandardMaterial color="#0f1c33" roughness={0.85} />
      </mesh>

      <Floodlight position={[11.5, 0, 9]} />
      <Floodlight position={[-11.5, 0, 9]} />
      <Floodlight position={[11.5, 0, -9]} />
      <Floodlight position={[-11.5, 0, -9]} />
    </>
  );
}

export default function StadiumScene() {
  return (
    <Canvas
      data-testid="cinematic-intro-canvas"
      dpr={[1, 1.75]}
      camera={{ position: [0, 4.5, 11.8], fov: 40, near: 0.1, far: 90 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      aria-label="Animated 3D cricket stadium under floodlights"
    >
      <Stadium />
    </Canvas>
  );
}
