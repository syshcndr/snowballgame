import {useFrame} from '@react-three/fiber';
import {forwardRef, useRef} from 'react';
import * as THREE from 'three';

/** Stable defaults: a fresh array each render would fight imperative updates. */
const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const DEFAULT_ROTATION: [number, number, number] = [0, 0, 0];

/**
 * Props for the HumanoidCharacter component.
 */
export interface HumanoidCharacterProps {
  /**
   * Static placement only. For a character that moves every frame, leave this
   * unset and drive the transform through the forwarded ref (or a parent
   * group) inside useFrame.
   */
  position?: [number, number, number];
  rotation?: [number, number, number];
  state?: 'idle' | 'walk' | 'run' | 'action';
  toolType?: 'none' | 'pickaxe' | 'sword';
  skinColor?: string;
  clothesColor?: string;
  pantsColor?: string;
  hatStyle?: 'beanie' | 'santa' | 'tophat' | 'visor';
  /**
   * Whether the character casts shadows from the scene's sun light. Defaults
   * to true; turn it off for large crowds to save shadow-map draw calls.
   */
  castShadow?: boolean;
}

/**
 * Procedural chibi-proportioned winter character (~2 heads tall) with
 * oversized head, expressive eyes & rosy cheeks, knitted pom-pom beanie,
 * cozy scarf, puffy parka torso, and stubby mitten limbs.
 * Uses smooth damped limb & bounce transitions so state changes never snap.
 *
 * The model faces -Z, so a heading computed with Math.atan2(dx, dz) needs a
 * + Math.PI when applied to rotation.y.
 * Bottom of boots rests strictly at Y = 0.
 */
export const HumanoidCharacter = forwardRef<
  THREE.Group,
  HumanoidCharacterProps
>(function HumanoidCharacter(
  {
    position = DEFAULT_POSITION,
    rotation = DEFAULT_ROTATION,
    state = 'idle',
    toolType = 'none',
    skinColor = '#fcd5b5',
    clothesColor = '#3b82f6',
    pantsColor = '#1e3a8a',
    hatStyle = 'beanie',
    castShadow = true,
  }: HumanoidCharacterProps,
  ref,
) {
  const bodyBounceRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const phaseRef = useRef(0);

  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const strideRate = state === 'run' ? 11.5 : state === 'walk' ? 7.2 : 0;
    phaseRef.current += dt * strideRate;
    const phase = phaseRef.current;

    const isAction = state === 'action';
    const intensity = state === 'run' ? 0.68 : state === 'walk' ? 0.44 : 0;

    const targetLeftLegX = Math.sin(phase) * intensity;
    const targetRightLegX = Math.sin(phase + Math.PI) * intensity;

    let targetLeftArmX = Math.sin(phase + Math.PI) * intensity * 0.85;
    let targetRightArmX = Math.sin(phase) * intensity * 0.85;
    let targetLeftArmZ = 0.22;
    let targetRightArmZ = -0.22;

    if (isAction) {
      targetRightArmX = -1.25 - Math.sin(t * 10) * 0.25;
      targetRightArmZ = -0.15;
      targetLeftArmX = 0.3;
      targetLeftArmZ = 0.32;
    }

    const dampLambda = 14;
    if (
      leftLeg.current &&
      rightLeg.current &&
      leftArm.current &&
      rightArm.current
    ) {
      leftLeg.current.rotation.x = THREE.MathUtils.damp(
        leftLeg.current.rotation.x,
        targetLeftLegX,
        dampLambda,
        dt,
      );
      rightLeg.current.rotation.x = THREE.MathUtils.damp(
        rightLeg.current.rotation.x,
        targetRightLegX,
        dampLambda,
        dt,
      );
      leftArm.current.rotation.x = THREE.MathUtils.damp(
        leftArm.current.rotation.x,
        targetLeftArmX,
        dampLambda,
        dt,
      );
      rightArm.current.rotation.x = THREE.MathUtils.damp(
        rightArm.current.rotation.x,
        targetRightArmX,
        18,
        dt,
      );
      leftArm.current.rotation.z = THREE.MathUtils.damp(
        leftArm.current.rotation.z,
        targetLeftArmZ,
        dampLambda,
        dt,
      );
      rightArm.current.rotation.z = THREE.MathUtils.damp(
        rightArm.current.rotation.z,
        targetRightArmZ,
        dampLambda,
        dt,
      );
    }

    if (bodyBounceRef.current) {
      const targetBounceY =
        state === 'run' || state === 'walk'
          ? Math.abs(Math.sin(phase)) * (state === 'run' ? 0.06 : 0.035)
          : state === 'action'
            ? 0.03
            : Math.sin(t * 2.4) * 0.015 + 0.015;
      bodyBounceRef.current.position.y = THREE.MathUtils.damp(
        bodyBounceRef.current.position.y,
        targetBounceY,
        dampLambda,
        dt,
      );
    }

    if (headRef.current) {
      const targetHeadZ =
        state === 'walk' || state === 'run'
          ? Math.sin(phase) * 0.04
          : Math.sin(t * 1.8) * 0.02;
      const targetHeadX = state === 'walk' || state === 'run' ? 0.03 : 0;
      headRef.current.rotation.z = THREE.MathUtils.damp(
        headRef.current.rotation.z,
        targetHeadZ,
        dampLambda,
        dt,
      );
      headRef.current.rotation.x = THREE.MathUtils.damp(
        headRef.current.rotation.x,
        targetHeadX,
        dampLambda,
        dt,
      );
    }
  });

  return (
    <group ref={ref} position={position} rotation={rotation}>
      <group ref={bodyBounceRef}>
        {/* Oversized Chibi Head (facing -Z) */}
        <group ref={headRef} position={[0, 1.15, 0]}>
          {/* Round Chibi Head */}
          <mesh castShadow={castShadow}>
            <sphereGeometry args={[0.39, 18, 16]} />
            <meshStandardMaterial color={skinColor} roughness={0.75} />
          </mesh>

          {/* Big Shiny Chibi Eyes (-Z front) */}
          <group position={[-0.14, 0.01, -0.34]}>
            <mesh>
              <sphereGeometry args={[0.068, 12, 10]} />
              <meshStandardMaterial color="#111827" roughness={0.2} />
            </mesh>
            <mesh position={[0.02, 0.024, -0.048]}>
              <sphereGeometry args={[0.022, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>
          <group position={[0.14, 0.01, -0.34]}>
            <mesh>
              <sphereGeometry args={[0.068, 12, 10]} />
              <meshStandardMaterial color="#111827" roughness={0.2} />
            </mesh>
            <mesh position={[0.02, 0.024, -0.048]}>
              <sphereGeometry args={[0.022, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* Rosy Winter Cheeks */}
          <mesh position={[-0.22, -0.09, -0.31]} scale={[1.25, 0.8, 0.55]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshStandardMaterial color="#fb7185" roughness={0.85} />
          </mesh>
          <mesh position={[0.22, -0.09, -0.31]} scale={[1.25, 0.8, 0.55]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshStandardMaterial color="#fb7185" roughness={0.85} />
          </mesh>

          {/* Cute Little Smile */}
          <mesh
            position={[0, -0.11, -0.37]}
            rotation={[0.2, 0, Math.PI]}
            scale={[1, 0.8, 0.7]}>
            <torusGeometry args={[0.045, 0.014, 8, 12, Math.PI]} />
            <meshStandardMaterial color="#7c2d12" roughness={0.6} />
          </mesh>

          {/* Selectable Winter Headgear */}
          {hatStyle === 'santa' ? (
            <group position={[0, 0.12, 0.02]} rotation={[0.22, 0, 0]}>
              <mesh position={[0, 0.25, 0.04]} castShadow={castShadow}>
                <coneGeometry args={[0.37, 0.65, 16]} />
                <meshStandardMaterial color="#dc2626" roughness={0.75} />
              </mesh>
              <mesh
                position={[0, -0.02, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                castShadow={castShadow}>
                <torusGeometry args={[0.38, 0.075, 10, 22]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.58, 0.1]} castShadow={castShadow}>
                <sphereGeometry args={[0.11, 12, 10]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
            </group>
          ) : hatStyle === 'tophat' ? (
            <group position={[0, 0.34, 0]}>
              <mesh position={[0, 0, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.48, 0.48, 0.06, 20]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.26, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.32, 0.34, 0.48, 18]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.09, 0]}>
                <cylinderGeometry args={[0.345, 0.345, 0.09, 18]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  emissive="#d97706"
                  emissiveIntensity={0.35}
                  roughness={0.3}
                />
              </mesh>
            </group>
          ) : hatStyle === 'visor' ? (
            <group position={[0, 0.09, 0.01]} rotation={[0.1, 0, 0]}>
              <mesh castShadow={castShadow}>
                <sphereGeometry
                  args={[0.405, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]}
                />
                <meshStandardMaterial color={clothesColor} roughness={0.65} />
              </mesh>
              {/* Glowing Cyan Frost Goggles */}
              <mesh position={[0, 0.06, -0.35]} scale={[1.15, 0.55, 0.45]}>
                <boxGeometry args={[0.44, 0.22, 0.22]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#0ea5e9"
                  emissiveIntensity={0.85}
                  metalness={0.5}
                  roughness={0.15}
                />
              </mesh>
            </group>
          ) : (
            <group position={[0, 0.09, 0.01]} rotation={[0.14, 0, 0]}>
              <mesh castShadow={castShadow}>
                <sphereGeometry
                  args={[0.405, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]}
                />
                <meshStandardMaterial color={clothesColor} roughness={0.8} />
              </mesh>
              <mesh
                position={[0, 0.01, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                castShadow={castShadow}>
                <torusGeometry args={[0.39, 0.055, 10, 22]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.43, 0]} castShadow={castShadow}>
                <sphereGeometry args={[0.12, 12, 10]} />
                <meshStandardMaterial color="#ffffff" roughness={0.85} />
              </mesh>
            </group>
          )}
        </group>

        {/* Cozy Winter Scarf Around Neck */}
        <group position={[0, 0.79, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow}>
            <torusGeometry args={[0.21, 0.075, 10, 20]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.85} />
          </mesh>
          {/* Trailing Scarf Tail (+Z back) */}
          <mesh
            position={[0.1, -0.12, 0.22]}
            rotation={[0.4, 0.15, -0.15]}
            castShadow={castShadow}>
            <boxGeometry args={[0.12, 0.28, 0.06]} />
            <meshStandardMaterial color={clothesColor} roughness={0.8} />
          </mesh>
        </group>

        {/* Plump Chibi Puffer Jacket Torso */}
        <group position={[0, 0.54, 0]}>
          <mesh scale={[1.05, 0.92, 0.96]} castShadow={castShadow}>
            <sphereGeometry args={[0.275, 16, 14]} />
            <meshStandardMaterial color={clothesColor} roughness={0.7} />
          </mesh>
          {/* Fluffy White Jacket Trim Hem */}
          <mesh position={[0, -0.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.045, 8, 18]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.85} />
          </mesh>
        </group>

        {/* Stubby Left Arm + Mitten */}
        <group ref={leftArm} position={[-0.31, 0.66, 0]}>
          <ChibiArm
            sleeveColor={clothesColor}
            mittenColor="#f8fafc"
            castShadow={castShadow}
          />
        </group>

        {/* Stubby Right Arm + Mitten + Held Snowball */}
        <group ref={rightArm} position={[0.31, 0.66, 0]}>
          <ChibiArm
            sleeveColor={clothesColor}
            mittenColor="#f8fafc"
            hasTool={toolType !== 'none'}
            toolType={toolType}
            hasSnowball={toolType === 'none'}
            castShadow={castShadow}
          />
        </group>

        {/* Stubby Legs & Chunky Winter Boots (Bottom rests at Y = 0) */}
        <group ref={leftLeg} position={[-0.13, 0.3, 0]}>
          <ChibiLeg pantsColor={pantsColor} castShadow={castShadow} />
        </group>
        <group ref={rightLeg} position={[0.13, 0.3, 0]}>
          <ChibiLeg pantsColor={pantsColor} castShadow={castShadow} />
        </group>
      </group>
    </group>
  );
});

function ChibiArm({
  sleeveColor,
  mittenColor,
  hasTool,
  toolType,
  hasSnowball,
  castShadow,
}: {
  sleeveColor: string;
  mittenColor: string;
  hasTool?: boolean;
  toolType?: string;
  hasSnowball?: boolean;
  castShadow: boolean;
}) {
  return (
    <group>
      <mesh position={[0, -0.11, 0]} castShadow={castShadow}>
        <capsuleGeometry args={[0.078, 0.14, 6, 10]} />
        <meshStandardMaterial color={sleeveColor} roughness={0.7} />
      </mesh>
      <mesh position={[0, -0.23, -0.02]} castShadow={castShadow}>
        <sphereGeometry args={[0.088, 10, 10]} />
        <meshStandardMaterial color={mittenColor} roughness={0.8} />
      </mesh>
      {hasSnowball && (
        <mesh position={[0, -0.24, -0.13]} castShadow={castShadow}>
          <sphereGeometry args={[0.11, 10, 10]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.65} />
        </mesh>
      )}
      {hasTool && toolType === 'sword' && (
        <mesh
          position={[0, -0.34, -0.25]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow={castShadow}>
          <boxGeometry args={[0.04, 0.6, 0.08]} />
          <meshStandardMaterial color="#ccc" metalness={0.8} roughness={0.2} />
        </mesh>
      )}
      {hasTool && toolType === 'pickaxe' && (
        <group position={[0, -0.32, -0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow={castShadow}>
            <cylinderGeometry args={[0.02, 0.02, 0.65]} />
            <meshStandardMaterial color="#8B5A2B" />
          </mesh>
          <mesh
            position={[0, 0.25, 0]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow={castShadow}>
            <boxGeometry args={[0.05, 0.4, 0.05]} />
            <meshStandardMaterial color="#777" />
          </mesh>
        </group>
      )}
    </group>
  );
}

function ChibiLeg({
  pantsColor,
  castShadow,
}: {
  pantsColor: string;
  castShadow: boolean;
}) {
  return (
    <group>
      <mesh position={[0, -0.11, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.09, 0.085, 0.22, 10]} />
        <meshStandardMaterial color={pantsColor} roughness={0.75} />
      </mesh>
      {/* Chunky Snow Boot centered at y=-0.24 with height 0.12 => bottom sits at y=-0.30 (world Y = 0) */}
      <mesh position={[0, -0.24, -0.045]} castShadow={castShadow}>
        <boxGeometry args={[0.17, 0.12, 0.25]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
    </group>
  );
}
