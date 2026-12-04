import * as THREE from 'three';

export interface SkyDomeOptions {
  topColor: string;
  midColor: string;
  horizonColor: string;
  sunColor: string;
  sunDirection: THREE.Vector3;
  radius?: number;
  panoramaUrl?: string;
  panoramaRotationY?: number;
  panoramaTint?: string;
}

export function createSkyDome(opts: SkyDomeOptions): THREE.Mesh {
  const geo = new THREE.SphereGeometry(opts.radius ?? 260, 48, 32);
  const sunDir = opts.sunDirection.clone().normalize();

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(opts.topColor) },
      uMidColor: { value: new THREE.Color(opts.midColor) },
      uHorizonColor: { value: new THREE.Color(opts.horizonColor) },
      uSunColor: { value: new THREE.Color(opts.sunColor) },
      uSunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.25, 1.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.08, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.22, 0.88, h));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.35;
        col += uSunColor * pow(sunAmt, 180.0) * 0.85;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh<THREE.SphereGeometry, THREE.Material>(geo, mat);
  mesh.name = 'SkyDome';
  mesh.renderOrder = -10;
  if (opts.panoramaRotationY) {
    mesh.rotation.y = opts.panoramaRotationY;
  }

  // Upgrade smoothly to our bespoke painterly 360 skybox texture if available
  if (opts.panoramaUrl) {
    const loader = new THREE.TextureLoader();
    loader.load(
      opts.panoramaUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        const panoMat = new THREE.MeshBasicMaterial({
          map: tex,
          color: new THREE.Color(opts.panoramaTint ?? '#ffffff'),
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
        });
        mesh.material = panoMat;
        mat.dispose();
      },
      undefined,
      () => {
        // Keep clean procedural sky dome fallback on network error
      }
    );
  }

  return mesh;
}

export interface CloudSeaOptions {
  baseColor: string;
  crestColor: string;
  fadeColor: string;
  size?: number;
  speed?: number;
  opacity?: number;
}

export interface CloudSeaHandle {
  mesh: THREE.Mesh;
  update: (elapsed: number) => void;
}

export function createCloudSea(opts: CloudSeaOptions): CloudSeaHandle {
  const size = opts.size ?? 420;
  const geo = new THREE.PlaneGeometry(size, size, 96, 96);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: opts.speed ?? 0.12 },
    uBaseColor: { value: new THREE.Color(opts.baseColor) },
    uCrestColor: { value: new THREE.Color(opts.crestColor) },
    uFadeColor: { value: new THREE.Color(opts.fadeColor) },
    uOpacity: { value: opts.opacity ?? 0.94 },
    uHalfSize: { value: size * 0.48 },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      varying vec2 vWorldXZ;
      varying float vElev;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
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
        vec3 pos = position;
        vec2 flow = pos.xz * 0.028 + vec2(uTime * uSpeed, uTime * uSpeed * 0.45);
        float n = fbm(flow);
        float n2 = fbm(pos.xz * 0.055 - vec2(uTime * uSpeed * 0.65, 0.0));
        float h = (n * 0.65 + n2 * 0.35);
        pos.y += (h - 0.5) * 6.5;

        vElev = h;
        vWorldXZ = pos.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uCrestColor;
      uniform vec3 uFadeColor;
      uniform float uOpacity;
      uniform float uHalfSize;
      varying vec2 vWorldXZ;
      varying float vElev;

      void main() {
        float crest = smoothstep(0.32, 0.78, vElev);
        vec3 col = mix(uBaseColor, uCrestColor, crest);

        float dist = length(vWorldXZ) / uHalfSize;
        float edgeFade = 1.0 - smoothstep(0.55, 1.0, dist);
        col = mix(uFadeColor, col, edgeFade);

        gl_FragColor = vec4(col, uOpacity * edgeFade);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CloudSea';
  return {
    mesh,
    update: (elapsed: number) => {
      uniforms.uTime.value = elapsed;
    },
  };
}

export interface MotesHandle {
  points: THREE.Points;
  update: (elapsed: number) => void;
}

export function createFloatingMotes(options: {
  count: number;
  spread: [number, number, number];
  center?: [number, number, number];
  color: string;
  size?: number;
  opacity?: number;
}): MotesHandle {
  const { count, spread, color } = options;
  const center = options.center ?? [0, 0, 0];
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = center[0] + (Math.random() - 0.5) * spread[0];
    positions[i * 3 + 1] = center[1] + (Math.random() - 0.5) * spread[1];
    positions[i * 3 + 2] = center[2] + (Math.random() - 0.5) * spread[2];
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(color) },
    uSize: { value: options.size ?? 16.0 },
    uOpacity: { value: options.opacity ?? 0.65 },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      uniform float uSize;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.7 + aPhase) * 0.35;
        p.x += cos(uTime * 0.45 + aPhase * 1.3) * 0.25;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize * (10.0 / max(1.0, -mvPos.z));
        vAlpha = 0.55 + 0.45 * sin(uTime * 1.3 + aPhase * 2.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        float glow = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(uColor, glow * uOpacity * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'FloatingMotes';
  return {
    points,
    update: (elapsed: number) => {
      uniforms.uTime.value = elapsed;
    },
  };
}
