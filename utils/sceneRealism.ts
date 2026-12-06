import * as THREE from 'three';
import type {ArenaId} from '../SnowBowlEnvironment';
import {createSeededRandom} from '../utils';

export interface ArenaPbrMaps {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpScale: number;
}

/**
 * Generates matched procedural bump and roughness maps for each arena floor
 * so snow sparkles, asphalt glistens with icy slush, ice shows skate scratches,
 * and cobblestones have physical mortar depth.
 */
export function createArenaPbrMaps(arenaId: ArenaId): ArenaPbrMaps {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const seed =
    arenaId === 'snow_bowl'
      ? 11001
      : arenaId === 'alpine_village'
        ? 22002
        : arenaId === 'frozen_lake'
          ? 33003
          : arenaId === 'frost_fortress'
            ? 44004
            : arenaId === 'aurora_night'
              ? 55005
              : 66006;
  const rng = createSeededRandom(seed);

  if (arenaId === 'frozen_lake') {
    // Glossy hockey ice with skate scratches & subtle frosted patches
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#242424'; // Very smooth glossy ice (~0.14 roughness)
    rCtx.fillRect(0, 0, size, size);

    // Frosted ice patches (higher roughness)
    for (let i = 0; i < 45; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 18 + rng() * 48;
      const g = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(135, 135, 135, 0.55)');
      g.addColorStop(1, 'rgba(135, 135, 135, 0)');
      rCtx.fillStyle = g;
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Crisp skate-blade scratches in bump + roughness
    for (let i = 0; i < 320; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 14 + rng() * 52;
      const ang = rng() * Math.PI * 2;
      const ex = x + Math.cos(ang) * len;
      const ey = y + Math.sin(ang) * len;

      bCtx.strokeStyle = rng() > 0.5 ? 'rgba(220,220,220,0.45)' : 'rgba(55,55,55,0.45)';
      bCtx.lineWidth = 1 + rng() * 1.2;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(ex, ey);
      bCtx.stroke();

      rCtx.strokeStyle = 'rgba(190,190,190,0.5)';
      rCtx.lineWidth = 1.2;
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(ex, ey);
      rCtx.stroke();
    }
  } else if (arenaId === 'frost_fortress') {
    // Deep cobblestone brick mortar joints + snow-dusted stone roughness
    bCtx.fillStyle = '#383838'; // Deep mortar
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e0e0e0';
    rCtx.fillRect(0, 0, size, size);

    const brickH = 16;
    const brickW = 28;
    for (let row = 0; row < size / brickH; row++) {
      const offset = (row % 2) * (brickW / 2);
      for (let col = -1; col < size / brickW + 1; col++) {
        const hVal = 170 + Math.floor(rng() * 55);
        bCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        bCtx.fillRect(
          col * brickW + offset + 2,
          row * brickH + 2,
          brickW - 4,
          brickH - 4,
        );
        const rVal = 155 + Math.floor(rng() * 75);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(
          col * brickW + offset + 2,
          row * brickH + 2,
          brickW - 4,
          brickH - 4,
        );
      }
    }
  } else if (arenaId === 'alpine_village') {
    // Granular winter asphalt with glossy wet/icy slush patches
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8'; // Matte winter asphalt
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 14000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const v = 90 + Math.floor(rng() * 85);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Wet/icy reflective patches on the asphalt
    for (let i = 0; i < 38; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 16 + rng() * 44;
      const g = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(35, 35, 35, 0.72)');
      g.addColorStop(1, 'rgba(35, 35, 35, 0)');
      rCtx.fillStyle = g;
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  } else if (arenaId === 'aurora_night') {
    // Sleek wet obsidian tiles with beveled seams
    bCtx.fillStyle = '#a8a8a8';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#484848'; // Sleek reflective midnight slate
    rCtx.fillRect(0, 0, size, size);

    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 3;
    rCtx.strokeStyle = '#b0b0b0';
    rCtx.lineWidth = 3;
    for (let g = 0; g <= size; g += 32) {
      bCtx.beginPath();
      bCtx.moveTo(g, 0);
      bCtx.lineTo(g, size);
      bCtx.moveTo(0, g);
      bCtx.lineTo(size, g);
      bCtx.stroke();

      rCtx.beginPath();
      rCtx.moveTo(g, 0);
      rCtx.lineTo(g, size);
      rCtx.moveTo(0, g);
      rCtx.lineTo(size, g);
      rCtx.stroke();
    }
  } else if (arenaId === 'glacier_maze') {
    // Weathered concrete dock slabs with damp sea-spray sheen
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 10000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const v = 95 + Math.floor(rng() * 70);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
    }
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 4;
    for (let g = 0; g <= size; g += 64) {
      bCtx.beginPath();
      bCtx.moveTo(g, 0);
      bCtx.lineTo(g, size);
      bCtx.moveTo(0, g);
      bCtx.lineTo(size, g);
      bCtx.stroke();
    }
    for (let i = 0; i < 30; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 20 + rng() * 48;
      const g = rCtx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, 'rgba(45, 45, 45, 0.65)');
      g.addColorStop(1, 'rgba(45, 45, 45, 0)');
      rCtx.fillStyle = g;
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  } else {
    // SNOW BOWL: Wind-sculpted snow ripples + crystalline snow sparkle micro-roughness
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d8d8d8'; // Soft matte snow base
    rCtx.fillRect(0, 0, size, size);

    // Wind-carved snow drift undulations (sastrugi)
    for (let i = 0; i < 95; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 24 + rng() * 58;
      const ry = 8 + rng() * 20;
      const g = bCtx.createRadialGradient(x, y, 1, x, y, rx);
      const bright = rng() > 0.45 ? 215 : 65;
      g.addColorStop(0, `rgba(${bright},${bright},${bright},0.32)`);
      g.addColorStop(1, `rgba(${bright},${bright},${bright},0)`);
      bCtx.save();
      bCtx.translate(x, y);
      bCtx.rotate(0.35 + (rng() - 0.5) * 0.3);
      bCtx.scale(1, ry / rx);
      bCtx.fillStyle = g;
      bCtx.beginPath();
      bCtx.arc(0, 0, rx, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }

    // Fine snow grain & crystalline specular glint dots
    for (let i = 0; i < 9000; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const bv = 110 + Math.floor(rng() * 50);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 1.5, 1.5);
      // Occasional tiny ice-crystal sparkle (very low roughness)
      if (rng() < 0.08) {
        rCtx.fillStyle = '#1a1a1a';
        rCtx.fillRect(x, y, 2, 2);
      }
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  const bumpScale =
    arenaId === 'frost_fortress'
      ? 0.09
      : arenaId === 'frozen_lake'
        ? 0.025
        : arenaId === 'snow_bowl'
          ? 0.055
          : 0.045;

  return {bumpMap, roughnessMap, bumpScale};
}

/**
 * Custom GLSL Atmospheric Sky Dome with zenith-horizon scattering, sun/moon
 * disc + halo, drifting procedural winter clouds, and night starfield.
 */
export function createSkyDomeMaterial(arenaId: ArenaId) {
  const presets: Record<
    ArenaId,
    {
      zenith: string;
      horizon: string;
      ground: string;
      sunColor: string;
      sunDir: [number, number, number];
      cloudColor: string;
      cloudDensity: number;
      stars: number;
    }
  > = {
    snow_bowl: {
      zenith: '#2b6cb0',
      horizon: '#d9eeff',
      ground: '#8fb6d8',
      sunColor: '#fff7e0',
      sunDir: [0.42, 0.45, 0.52],
      cloudColor: '#ffffff',
      cloudDensity: 0.42,
      stars: 0,
    },
    alpine_village: {
      zenith: '#64748b',
      horizon: '#dce6f2',
      ground: '#475569',
      sunColor: '#fef3c7',
      sunDir: [-0.35, 0.32, 0.65],
      cloudColor: '#f1f5f9',
      cloudDensity: 0.68,
      stars: 0,
    },
    frozen_lake: {
      zenith: '#0369a1',
      horizon: '#bae6fd',
      ground: '#4f8bb8',
      sunColor: '#fffbeb',
      sunDir: [0.5, 0.38, -0.45],
      cloudColor: '#f0f9ff',
      cloudDensity: 0.35,
      stars: 0,
    },
    frost_fortress: {
      zenith: '#3b2d63',
      horizon: '#f7b2a6',
      ground: '#6d5c78',
      sunColor: '#fde68a',
      sunDir: [-0.55, 0.2, -0.5],
      cloudColor: '#fecdd3',
      cloudDensity: 0.48,
      stars: 0.18,
    },
    aurora_night: {
      zenith: '#020617',
      horizon: '#0f2744',
      ground: '#060c1a',
      sunColor: '#e0f2fe',
      sunDir: [-0.4, 0.55, -0.45],
      cloudColor: '#1e3a5f',
      cloudDensity: 0.2,
      stars: 1.0,
    },
    glacier_maze: {
      zenith: '#1d4ed8',
      horizon: '#bfdbfe',
      ground: '#0c4a6e',
      sunColor: '#fff7ed',
      sunDir: [0.48, 0.36, 0.48],
      cloudColor: '#e2e8f0',
      cloudDensity: 0.52,
      stars: 0,
    },
  };

  const p = presets[arenaId] ?? presets.snow_bowl;
  const sunVec = new THREE.Vector3(...p.sunDir).normalize();

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: {value: 0},
      uZenith: {value: new THREE.Color(p.zenith)},
      uHorizon: {value: new THREE.Color(p.horizon)},
      uGround: {value: new THREE.Color(p.ground)},
      uSunColor: {value: new THREE.Color(p.sunColor)},
      uSunDir: {value: sunVec},
      uCloudColor: {value: new THREE.Color(p.cloudColor)},
      uCloudDensity: {value: p.cloudDensity},
      uStars: {value: p.stars},
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uCloudColor;
      uniform float uCloudDensity;
      uniform float uStars;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Atmospheric horizon-to-zenith gradient
        vec3 sky = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizon, uGround, clamp(-h * 3.5, 0.0, 1.0));

        // Sun / Moon disc & Mie atmospheric halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 10.0) * 0.36 + pow(sunDot, 80.0) * 0.55;
        float sunDisc = smoothstep(0.9965, 0.9985, sunDot);
        sky += uSunColor * (sunHalo + sunDisc * 1.4);

        // Drifting winter cloud layer in upper sky
        if (h > 0.03 && uCloudDensity > 0.01) {
          vec2 cloudUv = dir.xz / (h + 0.22) * 1.35 + vec2(uTime * 0.012, uTime * 0.006);
          float c = fbm(cloudUv);
          float cloudMask = smoothstep(0.46, 0.78, c) * uCloudDensity * smoothstep(0.03, 0.22, h);
          vec3 litCloud = mix(uCloudColor * 0.85, uCloudColor + uSunColor * 0.18, pow(sunDot, 3.0));
          sky = mix(sky, litCloud, clamp(cloudMask, 0.0, 0.88));
        }

        // Crisp twinkling stars for night / twilight skies
        if (uStars > 0.01 && h > 0.05) {
          vec2 starUv = floor((dir.xz / (h + 0.35)) * 180.0);
          float s = hash21(starUv);
          if (s > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.2 + s * 90.0);
            sky += vec3(0.9, 0.96, 1.0) * uStars * twinkle * smoothstep(0.05, 0.35, h);
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

/**
 * Animated GLSL Arctic Ocean shader for Frost Port with layered swells,
 * Fresnel reflection, and icy sunlight sparkles.
 */
export function createArcticOceanMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uDeepColor: {value: new THREE.Color('#072c47')},
      uShallowColor: {value: new THREE.Color('#0e5a8a')},
      uSkyReflect: {value: new THREE.Color('#93c5fd')},
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyReflect;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.18;
        float w1 = sin(p.x * 2.1 + uTime * 1.15 + sin(p.y * 1.4 - uTime * 0.6));
        float w2 = cos(p.y * 2.7 - uTime * 1.35 + cos(p.x * 1.8 + uTime * 0.8));
        float w3 = sin((p.x + p.y) * 3.8 + uTime * 2.1) * 0.5;
        float wave = (w1 + w2 + w3) * 0.25 + 0.5;

        // Specular sun glints on wave crests
        float crest = smoothstep(0.68, 0.96, wave);
        float glint = smoothstep(0.86, 0.99, wave);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(viewDir.y, 0.0), 3.0);

        vec3 col = mix(uDeepColor, uShallowColor, wave * 0.65);
        col = mix(col, uSkyReflect, clamp(fresnel * 0.55 + crest * 0.2, 0.0, 0.85));
        col += vec3(0.85, 0.95, 1.0) * glint * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL Shimmering Aurora Borealis curtain shader for Neon Night.
 */
export function createAuroraRibbonMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: {value: 0},
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float x = vUv.x;
        float y = vUv.y;
        float curtain1 = sin(x * 18.0 + uTime * 0.75 + sin(x * 7.0 - uTime * 0.4)) * 0.5 + 0.5;
        float curtain2 = sin(x * 34.0 - uTime * 1.1 + y * 4.0) * 0.5 + 0.5;
        float rays = pow(curtain1 * 0.65 + curtain2 * 0.35, 1.6);

        float vertFade = smoothstep(0.0, 0.25, y) * smoothstep(1.0, 0.15, y);
        float horizFade = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.88, x);

        vec3 green = vec3(0.15, 0.95, 0.62);
        vec3 cyan = vec3(0.12, 0.82, 0.98);
        vec3 violet = vec3(0.62, 0.32, 0.96);

        vec3 col = mix(green, cyan, smoothstep(0.15, 0.6, y));
        col = mix(col, violet, smoothstep(0.55, 0.95, y));

        float alpha = rays * vertFade * horizFade * 0.62;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Soft radial glow texture for lamp halos, torches, and floodlights. */
export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.28, 'rgba(255, 245, 210, 0.65)');
  g.addColorStop(0.65, 'rgba(255, 220, 150, 0.16)');
  g.addColorStop(1, 'rgba(255, 220, 150, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
