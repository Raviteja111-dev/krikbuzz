import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';

const TEAMS = {
  blue: {
    jersey: '#1f61c1',
    pants: '#153d7c',
    trim: '#ff9933',
    helmet: '#1a4c98',
    shoes: '#e8eef7',
  },
  gold: {
    jersey: '#e4a521',
    pants: '#152d52',
    trim: '#0b2b50',
    helmet: '#c88a12',
    shoes: '#e8eef7',
  },
};

const SKIN_TONES = ['#f1c8a2', '#dba57d', '#bc8058', '#94603d', '#6e452c'];

const POSES = {
  batting: {
    rootY: 0,
    torsoLean: 0.13,
    legSpread: 0.2,
    legs: {
      left: { upper: -0.16, knee: 0.24 },
      right: { upper: 0.12, knee: 0.18 },
    },
    arms: {
      left: { x: -0.72, elbow: -0.5, spread: 0.06 },
      right: { x: -0.55, elbow: -0.65, spread: 0.07 },
    },
    bat: { tilt: 1.02 },
    pads: true,
    helmet: true,
    gloves: true,
  },
  battingReady: {
    rootY: 0,
    torsoLean: 0.06,
    legSpread: 0.14,
    legs: {
      left: { upper: -0.12, knee: 0.18 },
      right: { upper: 0.08, knee: 0.12 },
    },
    arms: {
      left: { x: -0.5, elbow: -0.55, spread: 0.08 },
      right: { x: -0.35, elbow: -0.72, spread: 0.07 },
    },
    bat: { tilt: 0.98 },
    pads: true,
    helmet: true,
    gloves: true,
  },
  bowler: {
    rootY: -0.05,
    torsoLean: 0.18,
    legSpread: 0.08,
    legs: {
      left: { upper: -0.58, knee: 0.46 },
      right: { upper: 0.48, knee: 0.36 },
    },
    arms: {
      left: { x: -0.95, elbow: -0.28, spread: 0.22 },
      right: { x: 2.52, elbow: -0.28, spread: 0.22 },
    },
    cap: true,
  },
  keeper: {
    rootY: -0.23,
    torsoLean: 0.55,
    legSpread: 0.25,
    legs: {
      left: { upper: -1.2, knee: 1.65 },
      right: { upper: -1.2, knee: 1.65 },
    },
    arms: {
      left: { x: -0.82, elbow: -0.4, spread: 0.34 },
      right: { x: -0.82, elbow: -0.4, spread: 0.34 },
    },
    pads: true,
    helmet: true,
    gloves: true,
  },
  ready: {
    rootY: -0.01,
    torsoLean: 0.24,
    legSpread: 0.17,
    legs: {
      left: { upper: -0.34, knee: 0.52 },
      right: { upper: -0.34, knee: 0.52 },
    },
    arms: {
      left: { x: -0.36, elbow: -0.58, spread: 0.3 },
      right: { x: -0.36, elbow: -0.58, spread: 0.3 },
    },
    cap: true,
  },
  standing: {
    rootY: 0,
    torsoLean: 0.03,
    legSpread: 0.07,
    legs: {
      left: { upper: 0.02, knee: 0.04 },
      right: { upper: 0.02, knee: 0.04 },
    },
    arms: {
      left: { x: 0.04, elbow: -0.12, spread: 0.11 },
      right: { x: 0.04, elbow: -0.12, spread: 0.11 },
    },
    cap: true,
  },
};

function Leg({ side, config, kit, pads, shoeColor }) {
  return (
    <group position={[side * 0.14, 0.86, 0]} rotation={[config.upper, 0, side * 0.05]}>
      <mesh position={[0, -0.22, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.09, 0.44, 6]} />
        <meshStandardMaterial color={kit.pants} roughness={0.78} />
      </mesh>
      {pads ? (
        <mesh position={[0, -0.21, 0.095]}>
          <boxGeometry args={[0.19, 0.4, 0.085]} />
          <meshStandardMaterial color="#f2f4f8" roughness={0.62} />
        </mesh>
      ) : null}
      <group position={[0, -0.44, 0]} rotation={[config.knee, 0, 0]}>
        <mesh position={[0, -0.2, 0]}>
          <cylinderGeometry args={[0.09, 0.075, 0.4, 6]} />
          <meshStandardMaterial color={kit.pants} roughness={0.78} />
        </mesh>
        {pads ? (
          <mesh position={[0, -0.19, 0.086]}>
            <boxGeometry args={[0.18, 0.4, 0.08]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.58} />
          </mesh>
        ) : null}
        <mesh position={[0, -0.4, 0.075]}>
          <boxGeometry args={[0.165, 0.105, 0.29]} />
          <meshStandardMaterial color={shoeColor} roughness={0.55} />
        </mesh>
        <mesh position={[0, -0.435, 0.075]}>
          <boxGeometry args={[0.17, 0.035, 0.3]} />
          <meshStandardMaterial color={kit.helmet} roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

function Arm({ side, config, kit, skin, gloves, children }) {
  return (
    <group position={[side * 0.28, 0.52, 0]} rotation={[config.x, 0, side * config.spread]}>
      <mesh position={[0, -0.16, 0]} castShadow>
        <cylinderGeometry args={[0.082, 0.07, 0.32, 6]} />
        <meshStandardMaterial color={kit.jersey} roughness={0.68} />
      </mesh>
      <group position={[0, -0.32, 0]} rotation={[config.elbow, 0, 0]}>
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.06, 0.05, 0.3, 6]} />
          <meshStandardMaterial color={skin} roughness={0.72} />
        </mesh>
        <mesh position={[0, -0.32, 0]}>
          <sphereGeometry args={[gloves ? 0.075 : 0.06, 10, 8]} />
          <meshStandardMaterial color={gloves ? '#f1f5f9' : skin} roughness={0.68} />
        </mesh>
        {children}
      </group>
    </group>
  );
}

function Bat({ tilt, trim }) {
  return (
    <group position={[0, -0.32, 0.025]} rotation={[tilt, 0, 0]}>
      <mesh position={[0, -0.04, 0]}>
        <cylinderGeometry args={[0.034, 0.034, 0.09, 6]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
      <mesh position={[0, -0.14, 0]}>
        <cylinderGeometry args={[0.026, 0.032, 0.28, 6]} />
        <meshStandardMaterial color="#cdb68d" roughness={0.56} />
      </mesh>
      <mesh position={[0, -0.6, 0]} castShadow>
        <boxGeometry args={[0.13, 0.64, 0.05]} />
        <meshStandardMaterial color="#e4c590" roughness={0.52} />
      </mesh>
      <mesh position={[0, -0.49, 0.027]}>
        <boxGeometry args={[0.082, 0.17, 0.006]} />
        <meshStandardMaterial color={trim} roughness={0.55} />
      </mesh>
      <mesh position={[0, -0.49, -0.027]}>
        <boxGeometry args={[0.082, 0.17, 0.006]} />
        <meshStandardMaterial color={trim} roughness={0.55} />
      </mesh>
      <mesh position={[0, -0.91, 0]}>
        <boxGeometry args={[0.135, 0.045, 0.055]} />
        <meshStandardMaterial color="#26364f" roughness={0.62} />
      </mesh>
    </group>
  );
}

function Head({ kit, skin, helmet, cap }) {
  return (
    <group>
      <mesh position={[0, 0.63, 0]}>
        <cylinderGeometry args={[0.065, 0.075, 0.13, 8]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.78, 0]} castShadow>
        <sphereGeometry args={[0.155, 12, 10]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      {helmet ? (
        <>
          <mesh position={[0, 0.795, -0.012]} castShadow>
            <sphereGeometry args={[0.182, 12, 10]} />
            <meshStandardMaterial color={kit.helmet} roughness={0.36} metalness={0.08} />
          </mesh>
          <mesh position={[0, 0.77, 0.062]}>
            <sphereGeometry args={[0.13, 10, 8]} />
            <meshStandardMaterial color={skin} roughness={0.72} />
          </mesh>
          {[0.72, 0.765, 0.81].map((y) => (
            <mesh key={y} position={[0, y, 0.19]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.01, 0.01, 0.23, 5]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.34} metalness={0.65} />
            </mesh>
          ))}
          <mesh position={[0, 0.86, 0.12]} rotation={[0.16, 0, 0]}>
            <boxGeometry args={[0.25, 0.045, 0.12]} />
            <meshStandardMaterial color={kit.helmet} roughness={0.38} metalness={0.08} />
          </mesh>
        </>
      ) : null}
      {cap ? (
        <>
          <mesh position={[0, 0.8, 0]} castShadow>
            <sphereGeometry args={[0.165, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={kit.helmet} roughness={0.58} />
          </mesh>
          <mesh position={[0, 0.79, 0.145]} scale={[1.16, 0.13, 0.86]}>
            <sphereGeometry args={[0.14, 10, 6]} />
            <meshStandardMaterial color={kit.helmet} roughness={0.58} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

export default function CricketPlayer({
  position = [0, 0, 0],
  facing = 0,
  pose = 'ready',
  team = 'blue',
  skinIndex = 0,
  withBall = false,
  phase = 0,
  scale = 1,
}) {
  const rootRef = useRef(null);
  const torsoRef = useRef(null);
  const config = POSES[pose] ?? POSES.ready;
  const kit = TEAMS[team] ?? TEAMS.blue;
  const skin = SKIN_TONES[skinIndex % SKIN_TONES.length];

  useFrame(({ clock }) => {
    if (torsoRef.current) {
      torsoRef.current.rotation.x =
        config.torsoLean + Math.sin(clock.elapsedTime * 0.72 + phase) * 0.006;
    }
    if (rootRef.current) {
      rootRef.current.rotation.z = Math.sin(clock.elapsedTime * 0.48 + phase) * 0.006;
    }
  });

  return (
    <group ref={rootRef} position={position} rotation={[0, facing, 0]} scale={scale}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} scale={[1, 0.64, 1]}>
        <circleGeometry args={[0.58, 16]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.38} depthWrite={false} />
      </mesh>

      <group position={[0, config.rootY, 0]}>
        <Leg
          side={-1}
          config={config.legs.left}
          kit={kit}
          pads={config.pads}
          shoeColor={kit.shoes}
        />
        <Leg
          side={1}
          config={config.legs.right}
          kit={kit}
          pads={config.pads}
          shoeColor={kit.shoes}
        />

        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.19, 0.17, 0.17, 8]} />
          <meshStandardMaterial color={kit.pants} roughness={0.76} />
        </mesh>

        <group ref={torsoRef} position={[0, 0.86, 0]} rotation={[config.torsoLean, 0, 0]}>
          <mesh position={[0, 0.32, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.18, 0.54, 8]} />
            <meshStandardMaterial color={kit.jersey} roughness={0.64} />
          </mesh>
          <mesh position={[0, 0.44, 0.004]}>
            <cylinderGeometry args={[0.25, 0.24, 0.072, 8, 1, true]} />
            <meshStandardMaterial color={kit.trim} roughness={0.58} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.26, 0.52, 0]}>
              <sphereGeometry args={[0.095, 10, 8]} />
              <meshStandardMaterial color={kit.jersey} roughness={0.64} />
            </mesh>
          ))}
          <mesh position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.108, 0.026, 6, 14]} />
            <meshStandardMaterial color={kit.trim} roughness={0.58} />
          </mesh>

          <Head kit={kit} skin={skin} helmet={config.helmet} cap={config.cap} />

          <Arm
            side={-1}
            config={config.arms.left}
            kit={kit}
            skin={skin}
            gloves={config.gloves}
          />
          <Arm
            side={1}
            config={config.arms.right}
            kit={kit}
            skin={skin}
            gloves={config.gloves}
          >
            {config.bat ? <Bat tilt={config.bat.tilt} trim={kit.trim} /> : null}
            {withBall ? (
              <mesh position={[0, -0.37, 0.025]} castShadow>
                <sphereGeometry args={[0.07, 12, 10]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  emissive="#dbeafe"
                  emissiveIntensity={0.22}
                  roughness={0.32}
                />
              </mesh>
            ) : null}
          </Arm>
        </group>
      </group>
    </group>
  );
}
