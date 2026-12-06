import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef} from 'react';
import * as THREE from 'three';

/** Stable defaults: a fresh array each render would fight imperative updates. */
const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const DEFAULT_ROTATION: [number, number, number] = [0, 0, 0];

/**
 * Continuous per-frame animation telemetry driven imperatively from Game.tsx
 * without causing React re-renders.
 */
export interface CharacterAnimTelemetry {
  speed: number;
  vy: number;
  grounded: boolean;
  turnRate: number;
  /** 0 = not throwing, 0..1 = wind-up -> whip -> follow-through. */
  throwProgress: number;
  dashing: boolean;
  /** 0..1 decaying hit stagger/flinch impulse. */
  hitRecoil: number;
  /** 0..1 decaying landing compression impulse. */
  landImpact: number;
  /** Whether the character currently has snowball ammo to hold. */
  hasAmmo: boolean;
}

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
   * Optional mutable telemetry ref for physically grounded continuous
   * animations (stride blending, knee/elbow articulation, jump/landing squash,
   * banking into turns, overhand throw arc, hit recoil, scarf physics).
   */
  animTelemetryRef?: React.MutableRefObject<CharacterAnimTelemetry>;
  /**
   * Whether the character casts shadows from the scene's sun light. Defaults
   * to true; turn it off for large crowds to save shadow-map draw calls.
   */
  castShadow?: boolean;
}

/**
 * Articulated winter character with expressive eyes (auto-blinking), knitted
 * headgear with secondary bounce, 2-segment wind-fluttering scarf, quilted
 * puffer jacket, articulated elbows & knees, and physically grounded
 * locomotion / jump / throw / dash / recoil animations.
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
    animTelemetryRef,
    castShadow = true,
  }: HumanoidCharacterProps,
  ref,
) {
  const squashGroupRef = useRef<THREE.Group>(null);
  const bodyBounceRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const hatTipRef = useRef<THREE.Group>(null);
  const scarfSeg1Ref = useRef<THREE.Group>(null);
  const scarfSeg2Ref = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Group>(null);
  const rightEyeRef = useRef<THREE.Group>(null);

  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);

  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftElbow = useRef<THREE.Group>(null);
  const rightElbow = useRef<THREE.Group>(null);
  const heldSnowballRef = useRef<THREE.Mesh>(null);

  const phaseRef = useRef(0);
  // Deterministic per-instance blink phase offset
  const blinkSeed = useMemo(() => Math.random() * 5.0, []);

  useFrame(({clock}, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const tel = animTelemetryRef?.current;

    // Derive continuous physical parameters from telemetry or discrete state fallback
    const speed = tel
      ? tel.speed
      : state === 'run'
        ? 9.0
        : state === 'walk'
          ? 5.2
          : 0;
    const normSpeed = THREE.MathUtils.clamp(speed / 6.5, 0, 1.8);
    const grounded = tel ? tel.grounded : true;
    const vy = tel ? tel.vy : 0;
    const turnRate = tel ? tel.turnRate : 0;
    const dashing = tel ? tel.dashing : false;
    const hitRecoil = tel ? tel.hitRecoil : 0;
    const landImpact = tel ? tel.landImpact : 0;
    const hasAmmo = tel ? tel.hasAmmo : true;

    // Throw arc: continuous 0..1 from telemetry, or cyclic fallback for discrete 'action'
    let throwP = tel ? tel.throwProgress : 0;
    if (!tel && state === 'action') {
      throwP = (t * 2.8) % 1;
    }
    const isThrowing = throwP > 0.001 && throwP < 0.999;

    // Advance stride phase proportionally to actual ground speed
    const strideRate = grounded
      ? normSpeed > 0.06
        ? 5.5 + normSpeed * 6.2
        : 0
      : 2.2;
    phaseRef.current += dt * strideRate;
    const phase = phaseRef.current;

    const strideAmp = grounded
      ? THREE.MathUtils.clamp(normSpeed * 0.62, 0, 0.85)
      : 0.15;

    // --- 1. LEGS & ARTICULATED KNEES ---
    let targetLeftLegX = Math.sin(phase) * strideAmp;
    let targetRightLegX = Math.sin(phase + Math.PI) * strideAmp;
    // Knee bends naturally backward during leg swing recovery (positive X bends shin back)
    let targetLeftKneeX =
      grounded && normSpeed > 0.08
        ? Math.max(0, Math.sin(phase - 0.55)) * strideAmp * 1.15
        : 0;
    let targetRightKneeX =
      grounded && normSpeed > 0.08
        ? Math.max(0, Math.sin(phase + Math.PI - 0.55)) * strideAmp * 1.15
        : 0;

    if (!grounded) {
      // Airborne jump / fall tuck
      const airTuck = vy > 0 ? 0.42 : -0.15;
      targetLeftLegX = -0.35 + airTuck * 0.4;
      targetRightLegX = 0.25 + airTuck * 0.25;
      targetLeftKneeX = vy > 0 ? 0.72 : 0.32;
      targetRightKneeX = vy > 0 ? 0.55 : 0.22;
    } else if (landImpact > 0.05) {
      // Brief landing knee bend absorption
      targetLeftLegX -= landImpact * 0.28;
      targetRightLegX -= landImpact * 0.28;
      targetLeftKneeX += landImpact * 0.55;
      targetRightKneeX += landImpact * 0.55;
    }

    // --- 2. ARMS & ARTICULATED ELBOWS ---
    let targetLeftArmX = Math.sin(phase + Math.PI) * strideAmp * 0.85;
    let targetRightArmX = Math.sin(phase) * strideAmp * 0.85;
    let targetLeftArmZ = 0.18 + normSpeed * 0.06;
    let targetRightArmZ = -0.18 - normSpeed * 0.06;
    let targetLeftElbowX = grounded
      ? -0.18 - Math.min(0.65, normSpeed * 0.48)
      : -0.45;
    let targetRightElbowX = grounded
      ? -0.18 - Math.min(0.65, normSpeed * 0.48)
      : -0.45;

    if (!grounded) {
      // Arms spread upward for airborne balance
      targetLeftArmZ = 0.65 + (vy < 0 ? 0.25 : 0);
      targetRightArmZ = -0.65 - (vy < 0 ? 0.25 : 0);
      targetLeftArmX = -0.35;
      targetRightArmX = -0.35;
    }

    if (dashing) {
      // Aerodynamic dash lunge: arms swept back
      targetLeftArmX = 0.78;
      targetRightArmX = 0.78;
      targetLeftArmZ = 0.34;
      targetRightArmZ = -0.34;
      targetLeftElbowX = -0.25;
      targetRightElbowX = -0.25;
    }

    // --- 3. OVERHAND SNOWBALL THROW ARC (Wind-up -> Whip -> Follow-through) ---
    let throwTorsoY = 0;
    let throwTorsoX = 0;
    if (isThrowing) {
      if (throwP < 0.28) {
        // Wind-up coil
        const u = throwP / 0.28;
        const ease = u * u * (3 - 2 * u);
        targetRightArmX = THREE.MathUtils.lerp(-0.4, 0.95, ease);
        targetRightArmZ = THREE.MathUtils.lerp(-0.22, -0.58, ease);
        targetRightElbowX = THREE.MathUtils.lerp(-0.3, -1.25, ease);
        targetLeftArmX = THREE.MathUtils.lerp(0, -0.75, ease);
        targetLeftArmZ = 0.28;
        throwTorsoY = -0.44 * ease;
        throwTorsoX = -0.1 * ease;
      } else if (throwP < 0.62) {
        // Explosive overhand whip & release
        const u = (throwP - 0.28) / 0.34;
        const ease = 1 - Math.pow(1 - u, 3);
        targetRightArmX = THREE.MathUtils.lerp(0.95, -1.85, ease);
        targetRightArmZ = THREE.MathUtils.lerp(-0.58, -0.1, ease);
        targetRightElbowX = THREE.MathUtils.lerp(-1.25, -0.12, ease);
        targetLeftArmX = THREE.MathUtils.lerp(-0.75, 0.55, ease);
        targetLeftArmZ = 0.35;
        throwTorsoY = THREE.MathUtils.lerp(-0.44, 0.42, ease);
        throwTorsoX = THREE.MathUtils.lerp(-0.1, 0.22, ease);
      } else {
        // Follow-through settle
        const u = (throwP - 0.62) / 0.38;
        const ease = 1 - Math.pow(1 - u, 2);
        targetRightArmX = THREE.MathUtils.lerp(-1.85, targetRightArmX, ease);
        targetRightArmZ = THREE.MathUtils.lerp(-0.1, targetRightArmZ, ease);
        targetRightElbowX = THREE.MathUtils.lerp(-0.12, targetRightElbowX, ease);
        targetLeftArmX = THREE.MathUtils.lerp(0.55, targetLeftArmX, ease);
        throwTorsoY = THREE.MathUtils.lerp(0.42, 0, ease);
        throwTorsoX = THREE.MathUtils.lerp(0.22, 0, ease);
      }
    }

    // --- 4. HIT RECOIL / STAGGER ---
    if (hitRecoil > 0.01) {
      targetLeftArmZ += hitRecoil * 0.55;
      targetRightArmZ -= hitRecoil * 0.55;
      targetLeftArmX -= hitRecoil * 0.45;
      targetRightArmX -= hitRecoil * 0.45;
    }

    const dampFast = 18;
    const dampMed = 13;

    if (leftLeg.current && rightLeg.current) {
      leftLeg.current.rotation.x = THREE.MathUtils.damp(
        leftLeg.current.rotation.x,
        targetLeftLegX,
        dampMed,
        dt,
      );
      rightLeg.current.rotation.x = THREE.MathUtils.damp(
        rightLeg.current.rotation.x,
        targetRightLegX,
        dampMed,
        dt,
      );
    }
    if (leftKnee.current && rightKnee.current) {
      leftKnee.current.rotation.x = THREE.MathUtils.damp(
        leftKnee.current.rotation.x,
        targetLeftKneeX,
        dampFast,
        dt,
      );
      rightKnee.current.rotation.x = THREE.MathUtils.damp(
        rightKnee.current.rotation.x,
        targetRightKneeX,
        dampFast,
        dt,
      );
    }
    if (leftArm.current && rightArm.current) {
      leftArm.current.rotation.x = THREE.MathUtils.damp(
        leftArm.current.rotation.x,
        targetLeftArmX,
        dampFast,
        dt,
      );
      rightArm.current.rotation.x = THREE.MathUtils.damp(
        rightArm.current.rotation.x,
        targetRightArmX,
        isThrowing ? 28 : dampFast,
        dt,
      );
      leftArm.current.rotation.z = THREE.MathUtils.damp(
        leftArm.current.rotation.z,
        targetLeftArmZ,
        dampMed,
        dt,
      );
      rightArm.current.rotation.z = THREE.MathUtils.damp(
        rightArm.current.rotation.z,
        targetRightArmZ,
        isThrowing ? 24 : dampMed,
        dt,
      );
    }
    if (leftElbow.current && rightElbow.current) {
      leftElbow.current.rotation.x = THREE.MathUtils.damp(
        leftElbow.current.rotation.x,
        targetLeftElbowX,
        dampFast,
        dt,
      );
      rightElbow.current.rotation.x = THREE.MathUtils.damp(
        rightElbow.current.rotation.x,
        targetRightElbowX,
        isThrowing ? 26 : dampFast,
        dt,
      );
    }

    // Held snowball hides right after release and scales smoothly back in
    if (heldSnowballRef.current) {
      const showBall = hasAmmo && (!isThrowing || throwP < 0.42 || throwP > 0.85);
      const targetScale = showBall ? 1 : 0.001;
      const curScale = THREE.MathUtils.damp(
        heldSnowballRef.current.scale.x,
        targetScale,
        24,
        dt,
      );
      heldSnowballRef.current.scale.setScalar(curScale);
    }

    // --- 5. SQUASH & STRETCH (Jump launch, landing impact, breathing) ---
    if (squashGroupRef.current) {
      let targetSy = 1.0;
      let targetSxz = 1.0;
      if (!grounded) {
        const stretch = THREE.MathUtils.clamp(vy * 0.012, -0.05, 0.09);
        targetSy = 1 + stretch;
        targetSxz = 1 - stretch * 0.45;
      } else if (landImpact > 0.02) {
        targetSy = 1 - landImpact * 0.14;
        targetSxz = 1 + landImpact * 0.08;
      } else if (normSpeed < 0.05) {
        // Subtle idle breathing
        const breath = Math.sin(t * 2.2 + blinkSeed) * 0.015;
        targetSy = 1 + breath;
        targetSxz = 1 - breath * 0.4;
      }
      squashGroupRef.current.scale.y = THREE.MathUtils.damp(
        squashGroupRef.current.scale.y,
        targetSy,
        16,
        dt,
      );
      const sxz = THREE.MathUtils.damp(
        squashGroupRef.current.scale.x,
        targetSxz,
        16,
        dt,
      );
      squashGroupRef.current.scale.x = sxz;
      squashGroupRef.current.scale.z = sxz;
    }

    // --- 6. BODY BOUNCE, FORWARD LEAN, TURN BANKING & TORSO TWIST ---
    if (bodyBounceRef.current) {
      const targetBounceY =
        grounded && normSpeed > 0.06
          ? Math.abs(Math.sin(phase)) * (0.03 + Math.min(0.055, normSpeed * 0.035))
          : grounded
            ? Math.sin(t * 2.2 + blinkSeed) * 0.01 + 0.01
            : 0;
      bodyBounceRef.current.position.y = THREE.MathUtils.damp(
        bodyBounceRef.current.position.y,
        targetBounceY - landImpact * 0.08,
        dampMed,
        dt,
      );
    }

    if (torsoRef.current) {
      // Forward pitch into run/dash, backward pitch on hit recoil
      const runLean = dashing
        ? 0.34
        : grounded
          ? Math.min(0.22, normSpeed * 0.14)
          : vy > 0
            ? -0.08
            : 0.1;
      const targetPitch = runLean + throwTorsoX - hitRecoil * 0.38;

      // Bank into turns + subtle walking hip sway
      const bankRoll = THREE.MathUtils.clamp(-turnRate * 0.055, -0.22, 0.22);
      const walkSway = grounded ? Math.sin(phase) * strideAmp * 0.08 : 0;
      const targetRoll = bankRoll + walkSway;

      // Torso counter-rotation during stride + throw coil
      const strideTwist = grounded ? Math.sin(phase) * strideAmp * 0.16 : 0;
      const targetYaw = strideTwist + throwTorsoY;

      torsoRef.current.rotation.x = THREE.MathUtils.damp(
        torsoRef.current.rotation.x,
        targetPitch,
        14,
        dt,
      );
      torsoRef.current.rotation.z = THREE.MathUtils.damp(
        torsoRef.current.rotation.z,
        targetRoll,
        12,
        dt,
      );
      torsoRef.current.rotation.y = THREE.MathUtils.damp(
        torsoRef.current.rotation.y,
        targetYaw,
        isThrowing ? 22 : 13,
        dt,
      );
    }

    // --- 7. HEAD STABILIZATION, MICRO-LOOK & RECOIL ---
    if (headRef.current) {
      // Head counter-pitches slightly to keep eyes level while leaning forward
      const targetHeadX =
        (dashing ? -0.18 : grounded ? -Math.min(0.1, normSpeed * 0.06) : 0) -
        hitRecoil * 0.28 +
        Math.sin(t * 1.4 + blinkSeed) * 0.025;
      const targetHeadZ =
        grounded && normSpeed > 0.06
          ? -Math.sin(phase) * 0.045
          : Math.sin(t * 1.7 + blinkSeed) * 0.03;
      const targetHeadY =
        normSpeed < 0.08
          ? Math.sin(t * 0.9 + blinkSeed) * 0.08
          : THREE.MathUtils.clamp(turnRate * 0.04, -0.18, 0.18);

      headRef.current.rotation.x = THREE.MathUtils.damp(
        headRef.current.rotation.x,
        targetHeadX,
        14,
        dt,
      );
      headRef.current.rotation.z = THREE.MathUtils.damp(
        headRef.current.rotation.z,
        targetHeadZ,
        14,
        dt,
      );
      headRef.current.rotation.y = THREE.MathUtils.damp(
        headRef.current.rotation.y,
        targetHeadY,
        10,
        dt,
      );
    }

    // --- 8. SECONDARY MOTION: HAT POM-POM & 2-SEGMENT WIND-FLUTTERING SCARF ---
    if (hatTipRef.current) {
      const bounceLag = grounded
        ? Math.sin(phase * 2 - 0.7) * Math.min(0.16, normSpeed * 0.12)
        : THREE.MathUtils.clamp(-vy * 0.03, -0.25, 0.25);
      hatTipRef.current.rotation.x = THREE.MathUtils.damp(
        hatTipRef.current.rotation.x,
        0.12 + normSpeed * 0.15 + bounceLag,
        12,
        dt,
      );
      hatTipRef.current.rotation.z = THREE.MathUtils.damp(
        hatTipRef.current.rotation.z,
        Math.sin(t * 3.5 + blinkSeed) * 0.06 - turnRate * 0.04,
        10,
        dt,
      );
    }

    if (scarfSeg1Ref.current && scarfSeg2Ref.current) {
      const windFlutter =
        Math.sin(t * (5.2 + normSpeed * 4.5) + blinkSeed) *
        (0.08 + normSpeed * 0.12);
      const speedTrail = 0.28 + Math.min(0.85, normSpeed * 0.52) + (dashing ? 0.35 : 0);
      scarfSeg1Ref.current.rotation.x = THREE.MathUtils.damp(
        scarfSeg1Ref.current.rotation.x,
        speedTrail + windFlutter * 0.5,
        12,
        dt,
      );
      scarfSeg1Ref.current.rotation.z = THREE.MathUtils.damp(
        scarfSeg1Ref.current.rotation.z,
        -0.12 + windFlutter * 0.7 - THREE.MathUtils.clamp(turnRate * 0.05, -0.35, 0.35),
        10,
        dt,
      );
      const wave2 = Math.sin(t * (6.4 + normSpeed * 5.2) + blinkSeed - 1.1);
      scarfSeg2Ref.current.rotation.x = THREE.MathUtils.damp(
        scarfSeg2Ref.current.rotation.x,
        0.22 + normSpeed * 0.25 + wave2 * (0.14 + normSpeed * 0.14),
        14,
        dt,
      );
      scarfSeg2Ref.current.rotation.z = THREE.MathUtils.damp(
        scarfSeg2Ref.current.rotation.z,
        wave2 * (0.12 + normSpeed * 0.1),
        12,
        dt,
      );
    }

    // --- 9. NATURAL EYE BLINKING ---
    if (leftEyeRef.current && rightEyeRef.current) {
      const blinkCycle = (t + blinkSeed) % 3.8;
      const blinkScale =
        hitRecoil > 0.25
          ? 0.25
          : blinkCycle > 3.66
            ? Math.max(0.08, Math.abs(Math.cos(((blinkCycle - 3.66) / 0.14) * Math.PI)))
            : 1.0;
      leftEyeRef.current.scale.y = blinkScale;
      rightEyeRef.current.scale.y = blinkScale;
    }
  });

  return (
    <group ref={ref} position={position} rotation={rotation}>
      <group ref={squashGroupRef}>
        <group ref={bodyBounceRef}>
          {/* Articulated Upper Body (Torso + Head + Arms + Scarf) */}
          <group ref={torsoRef} position={[0, 0.32, 0]}>
            {/* Oversized Expressive Head (facing -Z) */}
            <group ref={headRef} position={[0, 0.83, 0]}>
              <mesh castShadow={castShadow} receiveShadow>
                <sphereGeometry args={[0.39, 22, 18]} />
                <meshStandardMaterial color={skinColor} roughness={0.68} />
              </mesh>

              {/* Subtle Nose */}
              <mesh position={[0, -0.04, -0.38]} castShadow={castShadow}>
                <sphereGeometry args={[0.042, 10, 8]} />
                <meshStandardMaterial color={skinColor} roughness={0.65} />
              </mesh>

              {/* Expressive Shiny Eyes with Auto-Blink */}
              <group ref={leftEyeRef} position={[-0.14, 0.02, -0.34]}>
                <mesh>
                  <sphereGeometry args={[0.068, 14, 12]} />
                  <meshStandardMaterial
                    color="#0f172a"
                    roughness={0.12}
                    metalness={0.15}
                  />
                </mesh>
                <mesh position={[0.022, 0.024, -0.048]}>
                  <sphereGeometry args={[0.022, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[-0.018, -0.018, -0.05]}>
                  <sphereGeometry args={[0.01, 6, 6]} />
                  <meshBasicMaterial color="#bae6fd" />
                </mesh>
              </group>
              <group ref={rightEyeRef} position={[0.14, 0.02, -0.34]}>
                <mesh>
                  <sphereGeometry args={[0.068, 14, 12]} />
                  <meshStandardMaterial
                    color="#0f172a"
                    roughness={0.12}
                    metalness={0.15}
                  />
                </mesh>
                <mesh position={[0.022, 0.024, -0.048]}>
                  <sphereGeometry args={[0.022, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[-0.018, -0.018, -0.05]}>
                  <sphereGeometry args={[0.01, 6, 6]} />
                  <meshBasicMaterial color="#bae6fd" />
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

              {/* Warm Winter Smile */}
              <mesh
                position={[0, -0.115, -0.37]}
                rotation={[0.2, 0, Math.PI]}
                scale={[1, 0.8, 0.7]}>
                <torusGeometry args={[0.045, 0.014, 8, 12, Math.PI]} />
                <meshStandardMaterial color="#7c2d12" roughness={0.6} />
              </mesh>

              {/* Selectable Winter Headgear with Secondary Bounce */}
              {hatStyle === 'santa' ? (
                <group position={[0, 0.12, 0.02]} rotation={[0.22, 0, 0]}>
                  <mesh
                    position={[0, -0.02, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    castShadow={castShadow}>
                    <torusGeometry args={[0.38, 0.075, 12, 24]} />
                    <meshStandardMaterial color="#f8fafc" roughness={0.92} />
                  </mesh>
                  <group ref={hatTipRef} position={[0, 0.02, 0]}>
                    <mesh position={[0, 0.25, 0.04]} castShadow={castShadow}>
                      <coneGeometry args={[0.37, 0.65, 18]} />
                      <meshStandardMaterial color="#dc2626" roughness={0.82} />
                    </mesh>
                    <mesh position={[0, 0.58, 0.1]} castShadow={castShadow}>
                      <sphereGeometry args={[0.115, 12, 10]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.92} />
                    </mesh>
                  </group>
                </group>
              ) : hatStyle === 'tophat' ? (
                <group ref={hatTipRef} position={[0, 0.34, 0]}>
                  <mesh position={[0, 0, 0]} castShadow={castShadow}>
                    <cylinderGeometry args={[0.48, 0.48, 0.06, 22]} />
                    <meshStandardMaterial
                      color="#0f172a"
                      roughness={0.38}
                      metalness={0.12}
                    />
                  </mesh>
                  <mesh position={[0, 0.26, 0]} castShadow={castShadow}>
                    <cylinderGeometry args={[0.32, 0.34, 0.48, 20]} />
                    <meshStandardMaterial
                      color="#0f172a"
                      roughness={0.38}
                      metalness={0.12}
                    />
                  </mesh>
                  <mesh position={[0, 0.09, 0]}>
                    <cylinderGeometry args={[0.346, 0.346, 0.09, 20]} />
                    <meshStandardMaterial
                      color="#fbbf24"
                      emissive="#d97706"
                      emissiveIntensity={0.35}
                      metalness={0.5}
                      roughness={0.25}
                    />
                  </mesh>
                </group>
              ) : hatStyle === 'visor' ? (
                <group position={[0, 0.09, 0.01]} rotation={[0.1, 0, 0]}>
                  <mesh castShadow={castShadow}>
                    <sphereGeometry
                      args={[0.405, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55]}
                    />
                    <meshStandardMaterial
                      color={clothesColor}
                      roughness={0.45}
                      metalness={0.18}
                    />
                  </mesh>
                  {/* Reflective Alpine Ski Goggles */}
                  <mesh position={[0, 0.06, -0.35]} scale={[1.15, 0.55, 0.45]}>
                    <boxGeometry args={[0.44, 0.22, 0.22]} />
                    <meshPhysicalMaterial
                      color="#38bdf8"
                      emissive="#0284c7"
                      emissiveIntensity={0.65}
                      metalness={0.65}
                      roughness={0.1}
                      clearcoat={1}
                      clearcoatRoughness={0.08}
                    />
                  </mesh>
                </group>
              ) : (
                <group position={[0, 0.09, 0.01]} rotation={[0.14, 0, 0]}>
                  <mesh castShadow={castShadow}>
                    <sphereGeometry
                      args={[0.405, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55]}
                    />
                    <meshStandardMaterial color={clothesColor} roughness={0.86} />
                  </mesh>
                  <mesh
                    position={[0, 0.01, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    castShadow={castShadow}>
                    <torusGeometry args={[0.39, 0.058, 12, 24]} />
                    <meshStandardMaterial color="#f8fafc" roughness={0.92} />
                  </mesh>
                  <group ref={hatTipRef} position={[0, 0.36, 0]}>
                    <mesh position={[0, 0.08, 0]} castShadow={castShadow}>
                      <sphereGeometry args={[0.12, 12, 10]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.92} />
                    </mesh>
                  </group>
                </group>
              )}
            </group>

            {/* Cozy Winter Scarf Around Neck + 2-Segment Fluttering Tail */}
            <group position={[0, 0.47, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow={castShadow}>
                <torusGeometry args={[0.215, 0.078, 12, 22]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.9} />
              </mesh>
              <group ref={scarfSeg1Ref} position={[0.1, -0.02, 0.2]}>
                <mesh position={[0, -0.09, 0.02]} castShadow={castShadow}>
                  <boxGeometry args={[0.125, 0.18, 0.055]} />
                  <meshStandardMaterial color={clothesColor} roughness={0.86} />
                </mesh>
                <group ref={scarfSeg2Ref} position={[0, -0.17, 0.02]}>
                  <mesh position={[0, -0.08, 0]} castShadow={castShadow}>
                    <boxGeometry args={[0.115, 0.16, 0.048]} />
                    <meshStandardMaterial color="#f8fafc" roughness={0.9} />
                  </mesh>
                </group>
              </group>
            </group>

            {/* Quilted Puffer Jacket Torso */}
            <group position={[0, 0.22, 0]}>
              <mesh
                scale={[1.06, 0.94, 0.96]}
                castShadow={castShadow}
                receiveShadow>
                <sphereGeometry args={[0.275, 20, 16]} />
                <meshStandardMaterial
                  color={clothesColor}
                  roughness={0.62}
                  metalness={0.05}
                />
              </mesh>
              {/* Puffer horizontal quilt bands */}
              <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.255, 0.022, 8, 20]} />
                <meshStandardMaterial color={clothesColor} roughness={0.68} />
              </mesh>
              <mesh position={[0, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.258, 0.022, 8, 20]} />
                <meshStandardMaterial color={clothesColor} roughness={0.68} />
              </mesh>
              {/* Front Zipper Strip */}
              <mesh position={[0, 0.0, -0.255]}>
                <boxGeometry args={[0.032, 0.36, 0.02]} />
                <meshStandardMaterial
                  color="#cbd5e1"
                  metalness={0.55}
                  roughness={0.35}
                />
              </mesh>
              {/* Fluffy White Fur Jacket Hem */}
              <mesh position={[0, -0.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.215, 0.048, 10, 20]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.92} />
              </mesh>
            </group>

            {/* Articulated Left Arm + Elbow + Mitten */}
            <group ref={leftArm} position={[-0.31, 0.34, 0]}>
              <ChibiArm
                sleeveColor={clothesColor}
                mittenColor="#f8fafc"
                elbowRef={leftElbow}
                castShadow={castShadow}
              />
            </group>

            {/* Articulated Right Arm + Elbow + Mitten + Held Snowball */}
            <group ref={rightArm} position={[0.31, 0.34, 0]}>
              <ChibiArm
                sleeveColor={clothesColor}
                mittenColor="#f8fafc"
                elbowRef={rightElbow}
                hasTool={toolType !== 'none'}
                toolType={toolType}
                hasSnowball={toolType === 'none'}
                heldSnowballRef={heldSnowballRef}
                castShadow={castShadow}
              />
            </group>
          </group>

          {/* Articulated Legs & Chunky Winter Boots (Bottom rests strictly at Y = 0) */}
          <group ref={leftLeg} position={[-0.13, 0.3, 0]}>
            <ChibiLeg
              pantsColor={pantsColor}
              kneeRef={leftKnee}
              castShadow={castShadow}
            />
          </group>
          <group ref={rightLeg} position={[0.13, 0.3, 0]}>
            <ChibiLeg
              pantsColor={pantsColor}
              kneeRef={rightKnee}
              castShadow={castShadow}
            />
          </group>
        </group>
      </group>
    </group>
  );
});

function ChibiArm({
  sleeveColor,
  mittenColor,
  elbowRef,
  hasTool,
  toolType,
  hasSnowball,
  heldSnowballRef,
  castShadow,
}: {
  sleeveColor: string;
  mittenColor: string;
  elbowRef: React.RefObject<THREE.Group>;
  hasTool?: boolean;
  toolType?: string;
  hasSnowball?: boolean;
  heldSnowballRef?: React.RefObject<THREE.Mesh>;
  castShadow: boolean;
}) {
  return (
    <group>
      {/* Upper Sleeve */}
      <mesh position={[0, -0.075, 0]} castShadow={castShadow}>
        <capsuleGeometry args={[0.076, 0.08, 6, 12]} />
        <meshStandardMaterial color={sleeveColor} roughness={0.65} />
      </mesh>
      {/* Articulated Forearm + Fur Cuff + Mitten */}
      <group ref={elbowRef} position={[0, -0.14, 0]}>
        <mesh position={[0, -0.03, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.078, 0.072, 0.07, 10]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.9} />
        </mesh>
        <mesh position={[0, -0.1, -0.015]} castShadow={castShadow}>
          <sphereGeometry args={[0.086, 12, 10]} />
          <meshStandardMaterial color={mittenColor} roughness={0.85} />
        </mesh>
        {hasSnowball && (
          <mesh
            ref={heldSnowballRef}
            position={[0, -0.11, -0.12]}
            castShadow={castShadow}>
            <sphereGeometry args={[0.11, 12, 10]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.6} />
          </mesh>
        )}
        {hasTool && toolType === 'sword' && (
          <mesh
            position={[0, -0.2, -0.24]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow={castShadow}>
            <boxGeometry args={[0.04, 0.6, 0.08]} />
            <meshStandardMaterial color="#ccc" metalness={0.8} roughness={0.2} />
          </mesh>
        )}
        {hasTool && toolType === 'pickaxe' && (
          <group position={[0, -0.18, -0.24]} rotation={[Math.PI / 2, 0, 0]}>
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
    </group>
  );
}

function ChibiLeg({
  pantsColor,
  kneeRef,
  castShadow,
}: {
  pantsColor: string;
  kneeRef: React.RefObject<THREE.Group>;
  castShadow: boolean;
}) {
  return (
    <group>
      {/* Upper Snow Pant Thigh */}
      <mesh position={[0, -0.075, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.092, 0.085, 0.15, 12]} />
        <meshStandardMaterial color={pantsColor} roughness={0.75} />
      </mesh>
      {/* Articulated Lower Shin + Fur Cuff + Winter Boot (Bottom sits at y=-0.30 => world Y = 0) */}
      <group ref={kneeRef} position={[0, -0.14, 0]}>
        <mesh position={[0, -0.035, 0]} castShadow={castShadow}>
          <cylinderGeometry args={[0.086, 0.082, 0.08, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
        </mesh>
        {/* Boot Upper */}
        <mesh position={[0, -0.095, -0.04]} castShadow={castShadow}>
          <boxGeometry args={[0.17, 0.095, 0.245]} />
          <meshStandardMaterial color="#1e293b" roughness={0.72} />
        </mesh>
        {/* Heavy Rubber Sole */}
        <mesh position={[0, -0.145, -0.042]} castShadow={castShadow}>
          <boxGeometry args={[0.18, 0.03, 0.26]} />
          <meshStandardMaterial color="#0f172a" roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}
