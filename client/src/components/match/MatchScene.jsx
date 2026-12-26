import { useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import CricketPlayer from '../intro3d/CricketPlayer.jsx';
import { useStadiumTextures } from '../intro3d/stadiumTextures.js';
import { matchBarPositions } from './match3dData.js';

const CROWD_COLORS = ['#38bdf8', '#e2e8f0', '#fbbf24', '#f472b6', '#60a5fa', '#34d399'];

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function CameraRig() {
  useFrame(({ camera, clock, pointer }) => {
    const t = clock.elapsedTime;
    camera.position.set(
      Math.sin(t * 0.2) * 0.45 + pointer.x * 0.3,
      6.9 + Math.sin(t * 0.27) * 0.16,
      14.3 + Math.cos(t * 0.17) * 0.35,
    );
    camera.lookAt(0, 0.55, -1.5);
  });
  return null;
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
      <mesh position={[0, 3.8, 0]}>
        <cylinderGeometry args={[0.09, 0.17, 7.6, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.45} />
      </mesh>
      <mesh position={[0, 7.6, 0.26]} rotation={[-0.4, 0, 0]}>
        <boxGeometry args={[2.6, 0.9, 0.18]} />
        <meshStandardMaterial
          color="#e0f2fe"
          emissive="#bae6fd"
          emissiveIntensity={2.4}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function CrowdLights() {
  const meshRef = useRef(null);
  const lights = useMemo(() => {
    const random = seededRandom(2309);
    return Array.from({ length: 360 }, () => {
      const angle = random() * Math.PI * 2;
      const row = random() * 7;
      const radius = 15.8 + row * 0.38;
      return {
        x: Math.cos(angle) * radius,
        y: 0.65 + row * 0.66,
        z: Math.sin(angle) * radius,
        color: CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)],
        scale: 0.8 + random() * 1.1,
      };
    });
  }, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    lights.forEach((light, index) => {
      dummy.position.set(light.x, light.y, light.z);
      dummy.scale.setScalar(light.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, color.set(light.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [lights]);

  return (
    <instancedMesh ref={meshRef} args={[null, null, lights.length]} frustumCulled={false}>
      <sphereGeometry args={[0.085, 6, 4]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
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
        <ringGeometry args={[0.34, 0.56, 24]} />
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
        <boxGeometry args={[0.36, height, 0.36]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.95}
          roughness={0.35}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={capRef} position={[0, height + 0.2, 0]}>
        <sphereGeometry args={[0.16, 12, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
    </group>
  );
}

function MatchSceneContent({ balls }) {
  const bars = useMemo(() => matchBarPositions(balls), [balls]);
  const textures = useStadiumTextures();

  return (
    <>
      <CameraRig />
      <color attach="background" args={['#040b16']} />
      <fog attach="fog" args={['#040b16', 34, 82]} />

      <ambientLight intensity={0.6} color="#93c5fd" />
      <hemisphereLight args={['#bae6fd', '#052e16', 0.6]} />
      <directionalLight position={[7, 13, 9]} intensity={2.4} color="#e0f2fe" />
      <pointLight position={[-8, 7, -6]} intensity={42} distance={34} decay={2} color="#7dd3fc" />
      <pointLight position={[8, 7, -6]} intensity={42} distance={34} decay={2} color="#fcd34d" />

      {textures.sky ? (
        <mesh>
          <sphereGeometry args={[58, 24, 16]} />
          <meshBasicMaterial map={textures.sky} side={THREE.BackSide} fog={false} depthWrite={false} />
        </mesh>
      ) : null}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[26, 64]} />
        <meshStandardMaterial color="#040b08" roughness={1} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[12.2, 72]} />
        <meshStandardMaterial
          map={textures.grass ?? undefined}
          color={textures.grass ? '#ffffff' : '#0f3b24'}
          roughness={0.92}
        />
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
        <meshStandardMaterial
          map={textures.pitch ?? undefined}
          color={textures.pitch ? '#ffffff' : '#8b6d45'}
          roughness={0.95}
        />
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

      <CricketPlayer
        position={[0.55, 0.08, 4.9]}
        facing={Math.PI}
        pose="batting"
        team="blue"
        skinIndex={0}
        phase={0.3}
        scale={1.03}
      />
      <CricketPlayer
        position={[-0.55, 0.08, -4.9]}
        facing={0}
        pose="battingReady"
        team="blue"
        skinIndex={2}
        phase={1.7}
        scale={1.03}
      />
      <CricketPlayer
        position={[0, 0.01, -8.4]}
        facing={0}
        pose="bowler"
        team="gold"
        skinIndex={1}
        withBall
        phase={2.6}
        scale={1.05}
      />

      {bars.map(({ key, ...bar }, index) => (
        <OverBar key={key} {...bar} isLatest={index === bars.length - 1} />
      ))}

      <mesh position={[0, 2.6, 0]}>
        <cylinderGeometry args={[15.4, 17.2, 5.2, 64, 1, true]} />
        <meshStandardMaterial color="#0a1426" roughness={0.9} metalness={0.2} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 5.65, 0]}>
        <cylinderGeometry args={[17.4, 20.2, 2.7, 64, 1, true]} />
        <meshStandardMaterial color="#081423" roughness={0.92} metalness={0.15} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 5.0, 0]}>
        <torusGeometry args={[15.4, 0.075, 8, 96]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.45} toneMapped={false} />
      </mesh>
      <mesh position={[0, 7.02, 0]}>
        <torusGeometry args={[17.4, 0.08, 8, 96]} />
        <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={0.6} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <torusGeometry args={[17.1, 0.16, 8, 96]} />
        <meshStandardMaterial color="#0f1c33" roughness={0.85} />
      </mesh>

      <CrowdLights />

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
      camera={{ position: [0, 6.9, 14.3], fov: 36, near: 0.1, far: 120 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      aria-label="Animated 3D pitch view of the current over"
    >
      <MatchSceneContent balls={balls} />
    </Canvas>
  );
}
