import {Canvas, useFrame} from '@react-three/fiber';
import React, {useRef} from 'react';
import * as THREE from 'three';
import {HumanoidCharacter} from './HumanoidCharacter';
import type {HatStyle} from '../utils/progression';

interface CharacterPreview3DProps {
  jacketColor: string;
  pantsColor: string;
  hatStyle: HatStyle;
}

function SpinningFighter({
  jacketColor,
  pantsColor,
  hatStyle,
}: CharacterPreview3DProps) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({clock}, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += Math.min(delta, 0.05) * 0.85;
      groupRef.current.position.y = -0.78 + Math.sin(clock.getElapsedTime() * 2.2) * 0.03;
    }
  });

  return (
    <group>
      {/* Snowy Podium Disc */}
      <mesh position={[0, -0.88, 0]} receiveShadow>
        <cylinderGeometry args={[0.92, 1.05, 0.2, 24]} />
        <meshStandardMaterial color="#e0f2fe" roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.77, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.72, 0.86, 24]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.55} />
      </mesh>

      <group ref={groupRef} position={[0, -0.78, 0]}>
        <HumanoidCharacter
          state="idle"
          skinColor="#fcd5b5"
          clothesColor={jacketColor}
          pantsColor={pantsColor}
          hatStyle={hatStyle}
          castShadow={false}
        />
      </group>
    </group>
  );
}

export const CharacterPreview3D = React.memo(function CharacterPreview3D({
  jacketColor,
  pantsColor,
  hatStyle,
}: CharacterPreview3DProps) {
  return (
    <div className="w-full h-44 sm:h-48 rounded-xl overflow-hidden bg-gradient-to-b from-sky-900/70 via-slate-900/80 to-slate-950/95 border border-sky-400/30 relative">
      <Canvas
        dpr={[1, 1.5]}
        camera={{position: [0, 0.55, 3.1], fov: 36}}
        gl={{antialias: true, alpha: true}}>
        <ambientLight intensity={1.15} />
        <directionalLight position={[3, 5, 4]} intensity={1.45} color="#fff7ed" />
        <directionalLight position={[-3, 2, -2]} intensity={0.6} color="#7dd3fc" />
        <SpinningFighter
          jacketColor={jacketColor}
          pantsColor={pantsColor}
          hatStyle={hatStyle}
        />
      </Canvas>
    </div>
  );
});
