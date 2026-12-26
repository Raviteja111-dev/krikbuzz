import { useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import CricketPlayer from './CricketPlayer.jsx';
import { useStadiumTextures } from './stadiumTextures.js';

const STADIUM_X_SCALE = 1.1;
const FIELD_RADIUS = 27;
const BOUNDARY_RADIUS = 26.3;
const STAND_INNER_RADIUS = 27.6;
const STAND_ROWS = 9;
const STAND_ROW_DEPTH = 1.2;
const STAND_ROW_RISE = 0.82;
const STAND_BASE_Y = 0.74;
const STAND_OUTER_RADIUS = STAND_INNER_RADIUS + STAND_ROWS * STAND_ROW_DEPTH;
const STAND_TOP_Y = STAND_BASE_Y + STAND_ROWS * STAND_ROW_RISE;
const TOWER_HEIGHT = 20;
const PITCH_WIDTH = 2.9;
const PITCH_LENGTH = 16.2;
const STUMPS_Z = 6.65;
const POPPING_Z = 5.43;
const PITCH_MARK_Y = 0.093;
const PITCH_GROUND_Y = 0.094;
const GRASS_Y = 0.012;
const CAMERA_POSITION = [11, 25, 54];
const CAMERA_TARGET = [0, 1.4, -2.5];

const CROWD_COLORS = [
  '#2563eb',
  '#3b82f6',
  '#60a5fa',
  '#93c5fd',
  '#e2e8f0',
  '#f8fafc',
  '#fbbf24',
  '#f59e0b',
  '#fb923c',
  '#22c55e',
  '#1d4ed8',
  '#cbd5e1',
];
const HEAD_COLORS = ['#e8b48c', '#d49a6a', '#b97b4e', '#8d5b36', '#efc7a5'];
const CAP_COLORS = ['#f8fafc', '#60a5fa', '#fbbf24', '#34d399'];

const TOWER_POSITIONS = [
  [31, 31],
  [-31, 31],
  [31, -31],
  [-31, -31],
];

const PLAYERS = [
  {
    id: 'striker',
    position: [0.82, 5.92],
    target: [0, -10.2],
    pose: 'batting',
    team: 'blue',
    skinIndex: 1,
    groundY: PITCH_GROUND_Y,
    phase: 0.2,
  },
  {
    id: 'non-striker',
    position: [-0.82, -5.95],
    target: [0, 5.92],
    pose: 'battingReady',
    team: 'blue',
    skinIndex: 3,
    groundY: PITCH_GROUND_Y,
    phase: 1.5,
  },
  {
    id: 'keeper',
    position: [0, 9.35],
    target: [0, 0],
    pose: 'keeper',
    team: 'gold',
    skinIndex: 0,
    groundY: GRASS_Y,
    phase: 2.3,
  },
  {
    id: 'bowler',
    position: [0.18, -10.2],
    target: [0, 5.2],
    pose: 'bowler',
    team: 'gold',
    skinIndex: 2,
    groundY: GRASS_Y,
    phase: 0.9,
    withBall: true,
  },
  {
    id: 'cover',
    position: [17, 13],
    target: [0, 2],
    pose: 'ready',
    team: 'gold',
    skinIndex: 1,
    groundY: GRASS_Y,
    phase: 3.2,
  },
  {
    id: 'midwicket',
    position: [-16, 12],
    target: [0, 2],
    pose: 'ready',
    team: 'gold',
    skinIndex: 4,
    groundY: GRASS_Y,
    phase: 4.1,
  },
  {
    id: 'point',
    position: [22, -5],
    target: [0, 3],
    pose: 'standing',
    team: 'gold',
    skinIndex: 0,
    groundY: GRASS_Y,
    phase: 5.0,
  },
  {
    id: 'fine-leg',
    position: [-21, -7],
    target: [0, 3],
    pose: 'ready',
    team: 'gold',
    skinIndex: 2,
    groundY: GRASS_Y,
    phase: 5.8,
  },
  {
    id: 'long-off',
    position: [9, -21],
    target: [0, 4],
    pose: 'standing',
    team: 'gold',
    skinIndex: 3,
    groundY: GRASS_Y,
    phase: 0.6,
  },
  {
    id: 'long-on',
    position: [-10, -22],
    target: [0, 4],
    pose: 'ready',
    team: 'gold',
    skinIndex: 1,
    groundY: GRASS_Y,
    phase: 1.9,
  },
  {
    id: 'foreground',
    position: [-4, 18],
    target: [0, 6],
    pose: 'ready',
    team: 'gold',
    skinIndex: 0,
    groundY: GRASS_Y,
    phase: 2.8,
  },
];

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function buildStandProfile() {
  const points = [
    new THREE.Vector2(STAND_INNER_RADIUS - 0.12, 0),
    new THREE.Vector2(STAND_INNER_RADIUS - 0.12, STAND_BASE_Y),
    new THREE.Vector2(STAND_INNER_RADIUS, STAND_BASE_Y),
  ];
  for (let row = 0; row < STAND_ROWS; row += 1) {
    const radius = STAND_INNER_RADIUS + (row + 1) * STAND_ROW_DEPTH;
    const y = STAND_BASE_Y + row * STAND_ROW_RISE;
    points.push(new THREE.Vector2(radius, y));
    points.push(new THREE.Vector2(radius, y + STAND_ROW_RISE));
  }
  points.push(new THREE.Vector2(STAND_OUTER_RADIUS + 0.08, STAND_TOP_Y + 0.2));
  return points;
}

function buildCrowd() {
  const random = seededRandom(202602);
  const seats = [];
  for (let row = 0; row < STAND_ROWS; row += 1) {
    const radius = STAND_INNER_RADIUS + row * STAND_ROW_DEPTH + STAND_ROW_DEPTH * 0.62;
    const baseY = STAND_BASE_Y + row * STAND_ROW_RISE;
    const count = Math.floor((Math.PI * 2 * radius) / 0.72);
    for (let index = 0; index < count; index += 1) {
      if (index % 30 < 2 || random() < 0.055) continue;
      const angle = (index / count) * Math.PI * 2 + row * 0.037;
      const seatRadius = radius + (random() - 0.5) * 0.07;
      const capRoll = random();
      seats.push({
        x: Math.cos(angle) * seatRadius,
        z: Math.sin(angle) * seatRadius,
        baseY,
        scale: 0.88 + random() * 0.2,
        rotation: random() * Math.PI * 2,
        bodyColor: CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)],
        headColor:
          capRoll < 0.18
            ? CAP_COLORS[Math.floor(random() * CAP_COLORS.length)]
            : HEAD_COLORS[Math.floor(random() * HEAD_COLORS.length)],
      });
    }
  }
  return seats;
}

function buildSparklePositions() {
  const random = seededRandom(8177);
  const count = 96;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(random() * STAND_ROWS);
    const angle = random() * Math.PI * 2;
    const radius = STAND_INNER_RADIUS + row * STAND_ROW_DEPTH + 0.7 + random() * 0.35;
    positions[index * 3] = Math.cos(angle) * radius;
    positions[index * 3 + 1] = STAND_BASE_Y + row * STAND_ROW_RISE + 0.98 + random() * 0.12;
    positions[index * 3 + 2] = Math.sin(angle) * radius;
  }
  return positions;
}

function buildStarPositions() {
  const random = seededRandom(7731);
  const count = 180;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const y = 24 + random() * 104;
    const radius = Math.sqrt(Math.max(1, 138 * 138 - y * y));
    positions[index * 3] = Math.cos(angle) * radius;
    positions[index * 3 + 1] = y;
    positions[index * 3 + 2] = Math.sin(angle) * radius;
  }
  return positions;
}

function facingToward([x, z], [targetX, targetZ]) {
  return Math.atan2(targetX - x, targetZ - z);
}

function CameraRig() {
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    camera.position.set(
      CAMERA_POSITION[0] + Math.sin(t * 0.085) * 0.75,
      CAMERA_POSITION[1] + Math.sin(t * 0.12) * 0.26,
      CAMERA_POSITION[2] + Math.cos(t * 0.07) * 0.65,
    );
    camera.lookAt(
      CAMERA_TARGET[0] + Math.sin(t * 0.055) * 0.35,
      CAMERA_TARGET[1],
      CAMERA_TARGET[2],
    );
  });
  return null;
}

function FloodlightTower({ x, z, glow, phase, withLight = false }) {
  const glowRef = useRef(null);
  const facing = Math.atan2(-x, -z);

  useFrame(({ clock }) => {
    if (glowRef.current) {
      glowRef.current.material.opacity = 0.5 + Math.sin(clock.elapsedTime * 0.85 + phase) * 0.035;
    }
  });

  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <mesh position={[0, 0.5, 0]} receiveShadow>
        <boxGeometry args={[1.9, 1.1, 1.9]} />
        <meshStandardMaterial color="#0b1729" roughness={0.7} metalness={0.2} />
      </mesh>
      <mesh position={[0, TOWER_HEIGHT / 2 + 0.7, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.42, TOWER_HEIGHT, 10]} />
        <meshStandardMaterial color="#203754" roughness={0.38} metalness={0.68} />
      </mesh>
      <mesh position={[0, TOWER_HEIGHT * 0.56, 0]}>
        <cylinderGeometry args={[0.31, 0.35, 0.45, 10]} />
        <meshStandardMaterial
          color="#2e7bd6"
          emissive="#1c5aa6"
          emissiveIntensity={0.65}
          roughness={0.45}
          metalness={0.25}
        />
      </mesh>
      <mesh position={[0, TOWER_HEIGHT - 0.05, 0.05]} castShadow>
        <boxGeometry args={[3.9, 0.28, 0.32]} />
        <meshStandardMaterial color="#1a2f4a" roughness={0.46} metalness={0.6} />
      </mesh>

      <group position={[0, TOWER_HEIGHT + 0.55, 0.44]} rotation={[0.29, 0, 0]}>
        <mesh position={[0, 0, -0.18]} castShadow>
          <boxGeometry args={[6, 3.05, 0.3]} />
          <meshStandardMaterial color="#15273f" roughness={0.42} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0, 0.018]}>
          <boxGeometry args={[5.45, 2.58, 0.08]} />
          <meshStandardMaterial
            color="#f2faff"
            emissive="#dff1ff"
            emissiveIntensity={2.9}
            roughness={0.3}
            toneMapped={false}
          />
        </mesh>
        {[-0.66, 0, 0.66].map((yPos) => (
          <mesh key={yPos} position={[0, yPos, 0.075]}>
            <boxGeometry args={[5.46, 0.075, 0.055]} />
            <meshStandardMaterial color="#233a58" roughness={0.45} metalness={0.5} />
          </mesh>
        ))}
        {[-2.36, -1.77, -1.18, -0.59, 0, 0.59, 1.18, 1.77, 2.36].map((xPos) => (
          <mesh key={xPos} position={[xPos, 0, 0.075]}>
            <boxGeometry args={[0.065, 2.58, 0.055]} />
            <meshStandardMaterial color="#233a58" roughness={0.45} metalness={0.5} />
          </mesh>
        ))}
        <sprite ref={glowRef} position={[0, 0, 0.24]} scale={[9.5, 7, 1]}>
          <spriteMaterial
            map={glow}
            color="#d8efff"
            transparent
            opacity={0.5}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
      </group>

      {withLight ? (
        <pointLight
          position={[0, TOWER_HEIGHT + 0.1, 1.4]}
          intensity={280}
          distance={92}
          decay={2}
          color="#d7ecff"
        />
      ) : null}
    </group>
  );
}

function CrowdInstances({ seats }) {
  const bodyRef = useRef(null);
  const headRef = useRef(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useLayoutEffect(() => {
    const bodies = bodyRef.current;
    const heads = headRef.current;
    if (!bodies || !heads) return;

    seats.forEach((seat, index) => {
      dummy.position.set(seat.x, seat.baseY + 0.32 * seat.scale, seat.z);
      dummy.rotation.set(0, seat.rotation, 0);
      dummy.scale.setScalar(seat.scale);
      dummy.updateMatrix();
      bodies.setMatrixAt(index, dummy.matrix);
      bodies.setColorAt(index, color.set(seat.bodyColor));

      dummy.position.set(seat.x, seat.baseY + 0.72 * seat.scale, seat.z);
      dummy.rotation.set(0, seat.rotation, 0);
      dummy.scale.setScalar(seat.scale);
      dummy.updateMatrix();
      heads.setMatrixAt(index, dummy.matrix);
      heads.setColorAt(index, color.set(seat.headColor));
    });

    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  }, [seats, dummy, color]);

  return (
    <>
      <instancedMesh
        ref={bodyRef}
        args={[null, null, seats.length]}
        frustumCulled={false}
        castShadow={false}
      >
        <cylinderGeometry args={[0.16, 0.22, 0.52, 6]} />
        <meshStandardMaterial color="#ffffff" roughness={0.84} metalness={0.02} />
      </instancedMesh>
      <instancedMesh
        ref={headRef}
        args={[null, null, seats.length]}
        frustumCulled={false}
        castShadow={false}
      >
        <sphereGeometry args={[0.15, 8, 6]} />
        <meshStandardMaterial color="#ffffff" roughness={0.74} metalness={0.02} />
      </instancedMesh>
    </>
  );
}

function CrowdSparkle({ positions }) {
  const pointsRef = useRef(null);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const material = pointsRef.current.material;
    material.opacity = 0.42 + Math.sin(clock.elapsedTime * 1.15) * 0.13;
    material.size = 0.48 + Math.sin(clock.elapsedTime * 0.72) * 0.07;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#e6f5ff"
        size={0.48}
        sizeAttenuation
        transparent
        opacity={0.46}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}

function YardCircle() {
  return (
    <group>
      {Array.from({ length: 22 }, (_, index) => {
        const angle = (index / 22) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * 14.2, 0.026, Math.sin(angle) * 14.2]}
            rotation={[0, -(angle + Math.PI / 2), 0]}
          >
            <boxGeometry args={[1.05, 0.012, 0.075]} />
            <meshBasicMaterial color="#f8fafc" transparent opacity={0.3} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
}

function StumpSet({ position }) {
  return (
    <group position={position}>
      {[-0.105, 0, 0.105].map((xPos) => (
        <mesh key={xPos} position={[xPos, 0.37, 0]} castShadow>
          <cylinderGeometry args={[0.032, 0.032, 0.74, 8]} />
          <meshStandardMaterial
            color="#f4f7fb"
            roughness={0.42}
            emissive="#dbeafe"
            emissiveIntensity={0.08}
          />
        </mesh>
      ))}
      {[-0.055, 0.055].map((xPos) => (
        <mesh key={xPos} position={[xPos, 0.765, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.021, 0.021, 0.105, 6]} />
          <meshStandardMaterial color="#f3d7a5" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function PitchMarkings() {
  const marks = useMemo(() => {
    const items = [];
    [-1, 1].forEach((sign) => {
      items.push({
        key: `popping-${sign}`,
        position: [0, PITCH_MARK_Y, sign * POPPING_Z],
        size: [3.35, 0.012, 0.095],
      });
      items.push({
        key: `bowling-${sign}`,
        position: [0, PITCH_MARK_Y, sign * STUMPS_Z],
        size: [2.4, 0.012, 0.08],
      });
      [-1, 1].forEach((side) => {
        items.push({
          key: `return-${sign}-${side}`,
          position: [side * 1.32, PITCH_MARK_Y, sign * ((POPPING_Z + STUMPS_Z + 0.6) / 2)],
          size: [0.085, 0.012, STUMPS_Z + 0.6 - POPPING_Z],
        });
      });
    });
    return items;
  }, []);

  return (
    <>
      {marks.map((mark) => (
        <mesh key={mark.key} position={mark.position}>
          <boxGeometry args={mark.size} />
          <meshStandardMaterial
            color="#f8fafc"
            roughness={0.55}
            emissive="#dbeafe"
            emissiveIntensity={0.06}
          />
        </mesh>
      ))}
    </>
  );
}

function StadiumContent() {
  const textures = useStadiumTextures();
  const standProfile = useMemo(buildStandProfile, []);
  const seats = useMemo(buildCrowd, []);
  const sparklePositions = useMemo(buildSparklePositions, []);
  const starPositions = useMemo(buildStarPositions, []);

  return (
    <>
      <CameraRig />
      <color attach="background" args={['#040916']} />
      <fog attach="fog" args={['#071326', 78, 185]} />

      <ambientLight intensity={0.42} color="#8fb4ea" />
      <hemisphereLight args={['#a9ccff', '#0a2a1b', 0.7]} />
      <directionalLight
        position={[18, 35, 22]}
        intensity={2.5}
        color="#edf6ff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={36}
        shadow-camera-bottom={-36}
        shadow-camera-near={1}
        shadow-camera-far={120}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />

      <mesh renderOrder={-10}>
        <sphereGeometry args={[155, 32, 16]} />
        <meshBasicMaterial
          map={textures.sky}
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </mesh>
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#dbeafe"
          size={0.9}
          sizeAttenuation
          transparent
          opacity={0.72}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          fog={false}
          toneMapped={false}
        />
      </points>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow>
        <circleGeometry args={[74, 72]} />
        <meshStandardMaterial color="#040a12" roughness={1} />
      </mesh>

      <group scale={[STADIUM_X_SCALE, 1, 1]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} receiveShadow>
          <circleGeometry args={[STAND_INNER_RADIUS + 0.3, 96]} />
          <meshStandardMaterial color="#07120f" roughness={1} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, GRASS_Y, 0]} receiveShadow>
          <circleGeometry args={[FIELD_RADIUS, 96]} />
          <meshStandardMaterial map={textures.grass} roughness={0.94} metalness={0} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.09, 0]} castShadow>
          <torusGeometry args={[BOUNDARY_RADIUS, 0.075, 8, 140]} />
          <meshStandardMaterial
            color="#f8fafc"
            roughness={0.42}
            emissive="#dbeafe"
            emissiveIntensity={0.16}
          />
        </mesh>
        <YardCircle />
      </group>

      <group>
        <mesh position={[0, 0.04, 0]} receiveShadow>
          <boxGeometry args={[PITCH_WIDTH + 0.14, 0.08, PITCH_LENGTH + 0.28]} />
          <meshStandardMaterial color="#6f5537" roughness={0.95} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.086, 0]} receiveShadow>
          <planeGeometry args={[PITCH_WIDTH, PITCH_LENGTH]} />
          <meshStandardMaterial map={textures.pitch} roughness={0.9} />
        </mesh>
        <PitchMarkings />
        <StumpSet position={[0, PITCH_GROUND_Y, STUMPS_Z]} />
        <StumpSet position={[0, PITCH_GROUND_Y, -STUMPS_Z]} />
      </group>

      {PLAYERS.map((player) => (
        <CricketPlayer
          key={player.id}
          position={[player.position[0], player.groundY + 0.015, player.position[1]]}
          facing={facingToward(player.position, player.target)}
          pose={player.pose}
          team={player.team}
          skinIndex={player.skinIndex}
          withBall={player.withBall}
          phase={player.phase}
        />
      ))}

      <group scale={[STADIUM_X_SCALE, 1, 1]}>
        <mesh receiveShadow>
          <latheGeometry args={[standProfile, 96]} />
          <meshStandardMaterial
            color="#0b1c34"
            roughness={0.84}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>

        <mesh position={[0, STAND_TOP_Y / 2, 0]} receiveShadow>
          <cylinderGeometry
            args={[
              STAND_OUTER_RADIUS + 0.14,
              STAND_OUTER_RADIUS + 0.14,
              STAND_TOP_Y,
              96,
              1,
              true,
            ]}
          />
          <meshStandardMaterial
            color="#08162a"
            roughness={0.55}
            metalness={0.3}
            side={THREE.DoubleSide}
          />
        </mesh>

        <CrowdInstances seats={seats} />

        {[3, 6].map((row) => (
          <mesh
            key={row}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, STAND_BASE_Y + row * STAND_ROW_RISE + 0.025, 0]}
          >
            <torusGeometry
              args={[STAND_INNER_RADIUS + row * STAND_ROW_DEPTH + 0.06, 0.042, 6, 128]}
            />
            <meshStandardMaterial
              color="#2e7bd6"
              emissive="#2e7bd6"
              emissiveIntensity={0.85}
              roughness={0.4}
              toneMapped={false}
            />
          </mesh>
        ))}

        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
          <torusGeometry args={[STAND_INNER_RADIUS - 0.06, 0.15, 8, 128]} />
          <meshStandardMaterial color="#0e1d32" roughness={0.72} metalness={0.22} />
        </mesh>

        <mesh position={[0, STAND_TOP_Y + 0.46, 0]}>
          <cylinderGeometry
            args={[
              STAND_OUTER_RADIUS + 0.21,
              STAND_OUTER_RADIUS + 0.21,
              0.56,
              128,
              1,
              true,
            ]}
          />
          <meshStandardMaterial
            map={textures.led}
            emissiveMap={textures.led}
            emissive="#ffffff"
            emissiveIntensity={0.55}
            roughness={0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, STAND_TOP_Y + 0.9, 0]}>
          <torusGeometry args={[STAND_OUTER_RADIUS + 0.24, 0.22, 8, 128]} />
          <meshStandardMaterial color="#223a5c" roughness={0.38} metalness={0.62} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, STAND_TOP_Y + 1.18, 0]}>
          <torusGeometry args={[STAND_OUTER_RADIUS + 0.28, 0.055, 6, 128]} />
          <meshStandardMaterial
            color="#2e7bd6"
            emissive="#2e7bd6"
            emissiveIntensity={1.4}
            roughness={0.35}
            toneMapped={false}
          />
        </mesh>

        <CrowdSparkle positions={sparklePositions} />
      </group>

      <group scale={[STADIUM_X_SCALE, 1, 1]}>
        <mesh position={[0, 0.63, 0]}>
          <cylinderGeometry args={[27.34, 27.34, 0.98, 128, 1, true]} />
          <meshStandardMaterial
            map={textures.led}
            emissiveMap={textures.led}
            emissive="#ffffff"
            emissiveIntensity={0.55}
            roughness={0.52}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 1.15, 0]}>
          <torusGeometry args={[27.35, 0.055, 6, 128]} />
          <meshStandardMaterial
            color="#b9d7ff"
            emissive="#4f9cff"
            emissiveIntensity={0.9}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, 0.13, 0]}>
          <cylinderGeometry args={[27.36, 27.36, 0.26, 128, 1, true]} />
          <meshStandardMaterial
            color="#0a1729"
            roughness={0.8}
            metalness={0.2}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {TOWER_POSITIONS.map(([x, z], index) => (
        <FloodlightTower
          key={`${x}-${z}`}
          x={x}
          z={z}
          glow={textures.glow}
          phase={index * 1.35}
          withLight={z < 0}
        />
      ))}
    </>
  );
}

export default function StadiumScene() {
  return (
    <Canvas
      data-testid="cinematic-intro-canvas"
      shadows="percentage"
      dpr={[1, 1.5]}
      camera={{ position: CAMERA_POSITION, fov: 44, near: 0.5, far: 320 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      style={{ pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.03;
      }}
      aria-label="Animated 3D cricket stadium under floodlights"
    >
      <StadiumContent />
    </Canvas>
  );
}
