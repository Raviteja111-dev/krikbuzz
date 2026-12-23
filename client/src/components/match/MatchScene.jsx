import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { matchBarPositions } from './match3dData.js';

const BATTING_COLOR = '#38bdf8';
const BOWLING_COLOR = '#fbbf24';

function CameraRig() {
  useFrame(({ camera, clock, pointer }) => {
    const t = clock.elapsedTime;
    camera.position.set(
      Math.sin(t * 0.2) * 0.6 + pointer.x * 0.35,
      5.2 + Math.sin(t * 0.27) * 0.18,
      11.4 + Math.cos(t * 0.17) * 0.4,
    );
    camera.lookAt(0, 0.7, -0.5);
  });
  return null;
}

function Player({ color, ...props }) {
  return (
    <group {...props}>
      <mesh position={[0, 0.34, 0]}>
        <capsuleGeometry args={[0.16, 0.5, 4, 8]} />
        <meshStandardMaterial color={color} roughness={0.45} emissive={color} emissiveIntensity={0.4} />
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
  const rotation = Math.atan2(-position[0], -position[2]);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 3.6, 0]}>
        <cylinderGeometry args={[0.09, 0.16, 7.2, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.45} />
      </mesh>
      <mesh position={[0, 7.2, 0.26]} rotation={[-0.4, 0, 0]}>
        <boxGeometry args={[2.4, 0.85, 0.18]} />
        <meshStandardMaterial
          color="#e0f2fe"
          emissive="#bae6fd"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function OverBar({ x, z, height, color, isLatest }) {
  const capRef = useRef(null);
  useFrame(({ clock }) => {
    if (!capRef.current || !isLatest) return;
    const scale = 1 + Math.sin(clock.elapsedTime * 3) * 0.16;
    capRef.current.scale.setScalar(scale);
  });

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.3, 0.5, 24]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.8}
          transparent
          opacity={0.7}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, height / 2 + 0.06, 0]}>
        <boxGeometry args={[0.32, height, 0.32]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.95}
          roughness={0.35}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={capRef} position={[0, height + 0.2, 0]}>
        <sphereGeometry args={[0.14, 12, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
    </group>
  );
}

function MatchSceneContent({ balls }) {
  const bars = useMemo(() => matchBarPositions(balls), [balls]);

  return (
    <>
      <CameraRig />
      <color attach="background" args={['#050912']} />
      <fog attach="fog" args={['#050912', 26, 58]} />

      <ambientLight intensity={0.55} color="#93c5fd" />
      <hemisphereLight args={['#bae6fd', '#052e16', 0.55]} />
      <directionalLight position={[6, 12, 8]} intensity={2.2} color="#e0f2fe" />
      <pointLight position={[-7, 6, -3]} intensity={26} distance={28} decay={2} color="#7dd3fc" />
      <pointLight position={[7, 6, -3]} intensity={26} distance={28} decay={2} color="#fcd34d" />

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

      <Player color={BATTING_COLOR} position={[0.55, 0.08, 4.9]} rotation={[0, Math.PI, 0]} />
      <Player color={BATTING_COLOR} position={[-0.55, 0.08, -4.9]} />
      <Player color={BOWLING_COLOR} position={[0, 0.08, -8.4]} />

      {bars.map((bar, index) => (
        <OverBar key={bar.key} {...bar} isLatest={index === bars.length - 1} />
      ))}

      <mesh position={[0, 2.6, 0]}>
        <cylinderGeometry args={[15.4, 17.2, 5.2, 64, 1, true]} />
        <meshStandardMaterial color="#0a1426" roughness={0.9} metalness={0.2} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 4.9, 0]}>
        <torusGeometry args={[15.4, 0.07, 8, 96]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.5} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <torusGeometry args={[17.1, 0.16, 8, 96]} />
        <meshStandardMaterial color="#0f1c33" roughness={0.85} />
      </mesh>

      <Floodlight position={[-9.6, 0, -8.4]} />
      <Floodlight position={[9.6, 0, -8.4]} />
    </>
  );
}

export default function MatchScene({ balls }) {
  return (
    <Canvas
      data-testid="match-3d-canvas"
      dpr={[1, 1.5]}
      camera={{ position: [0, 5.2, 11.4], fov: 38, near: 0.1, far: 90 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      aria-label="Animated 3D pitch view of the current over"
    >
      <MatchSceneContent balls={balls} />
    </Canvas>
  );
}
