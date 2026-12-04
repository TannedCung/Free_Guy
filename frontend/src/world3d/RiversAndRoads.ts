import * as THREE from 'three'
import blueprintData from './data/na_hang_blueprint.json'
import type { NaHangAssetBundle } from './AssetLoader'
import {
  DAM_CREST_Y,
  RESERVOIR_WATER_Y,
  RIVER_WATER_Y,
  TURNAROUND_PLAZAS,
  type NaHangHeightSampler,
} from './TerrainAndMountains'

export interface WaterAnimationHandle {
  update: (
    elapsedSec: number,
    waveMultiplier?: number,
    skyHorizonColor?: THREE.Color,
    skyZenithColor?: THREE.Color,
    sunDir?: THREE.Vector3,
  ) => void
}

function createSoftRadialTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
    grad.addColorStop(0, 'rgba(248, 255, 254, 0.92)')
    grad.addColorStop(0.45, 'rgba(220, 250, 246, 0.52)')
    grad.addColorStop(1, 'rgba(220, 250, 246, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Phase 2.1 Hybrid Static-Asset + Dynamic-Shader Reconstruction of:
 * - Hồ thủy điện Na Hang emerald reservoir (strictly clipped to upstream basin)
 * - Sông Gâm tailrace river with directional rapid-flow shader
 * - Đập Thủy điện Tuyên Quang (996X+4RX) with weathered concrete texture, animated spillway chutes & 3D mist spray
 * - Bến Thuyền marina pier + `.gltf` Tourist Boats with gentle wave bobbing & wake foam rings
 * - Quốc lộ 279 highway with painted centerlines, stone curbs, guardrails & Vietnam Km markers
 */
export function buildRiversAndRoads(
  sampler: NaHangHeightSampler,
  assets?: NaHangAssetBundle,
): { group: THREE.Group; waterHandle: WaterAnimationHandle } {
  const group = new THREE.Group()
  group.name = 'NaHangRiversAndRoads'

  const sharedTime = { value: 0 }
  const sharedWaveScale = { value: 1.0 }
  const sharedSkyHorizon = { value: new THREE.Color('#b8e6f7') }
  const sharedSkyZenith = { value: new THREE.Color('#6db8e0') }
  const sharedSunDir = { value: new THREE.Vector3(0.52, 0.78, 0.34).normalize() }

  // 1. Phase 2.3 Realistic & Stylized Water Flow Shader:
  //    - 4-Wave Trochoidal Gerstner Vertex Displacement & Analytical Surface Normals
  //    - Dual-Phase Flow-Map Advection (seamless looping currents with parabolic river velocity profile)
  //    - Beer-Lambert Exponential Depth Absorption (`aWaterDepth`) & Dual-Panning Voronoi Caustics
  //    - Schlick Fresnel Sky Reflection & Blinn-Phong Sun Sparkle Glints
  //    - Voronoi Cellular Shoreline Contact Foam, Tailrace Hydraulic Jump Boil & Bridge Pier Wakes
  const createWaterMaterial = (clipUpstream: number, isRiverFlow: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedTime,
        uWaveScale: sharedWaveScale,
        uDeepColor: { value: new THREE.Color('#063a3b') },
        uMidColor: { value: new THREE.Color('#0d6b5e') },
        uShallowColor: { value: new THREE.Color('#34c9b0') },
        uSkyHorizonColor: sharedSkyHorizon,
        uSkyZenithColor: sharedSkyZenith,
        uFoamColor: { value: new THREE.Color('#f4fffe') },
        uSunDir: sharedSunDir,
        uClipUpstream: { value: clipUpstream },
        uIsRiverFlow: { value: isRiverFlow },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aWaterDepth;
        uniform float uTime;
        uniform float uWaveScale;
        uniform float uIsRiverFlow;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        varying float vWaterDepth;
        varying float vFlowSpeed;

        // Trochoidal Gerstner wave helper returning (dx, dy, dz) and accumulating analytical tangent/bitangent
        vec3 gerstnerWave(vec2 pos, vec2 dir, float steepness, float wavelength, float speed, float time, inout vec3 tangent, inout vec3 binormal) {
          float k = 6.2831853 / wavelength;
          float c = sqrt(9.8 / k) * speed;
          vec2 d = normalize(dir);
          float f = k * (dot(d, pos) - c * time);
          float a = steepness / k;

          tangent += vec3(
            -d.x * d.x * (steepness * sin(f)),
             d.x * (steepness * cos(f)),
            -d.x * d.y * (steepness * sin(f))
          );
          binormal += vec3(
            -d.x * d.y * (steepness * sin(f)),
             d.y * (steepness * cos(f)),
            -d.y * d.y * (steepness * sin(f))
          );

          return vec3(
            d.x * (a * cos(f)),
            a * sin(f),
            d.y * (a * cos(f))
          );
        }

        void main() {
          vUv = uv;
          vWaterDepth = aWaterDepth;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);

          // Dampen wave amplitude in very shallow water near shorelines
          float depthDamp = smoothstep(0.0, 2.2, aWaterDepth) * uWaveScale;
          float riverBoost = uIsRiverFlow > 0.5 ? 1.45 : 1.0;

          // Parabolic cross-channel river velocity profile + tailrace jet boost
          float centerProfile = 1.0 - pow(abs(uv.x - 0.5) * 2.0, 2.0);
          float tailraceJet = uIsRiverFlow > 0.5 ? smoothstep(0.32, 0.0, uv.y) * 0.85 : 0.0;
          vFlowSpeed = uIsRiverFlow > 0.5 ? (0.45 + 0.75 * centerProfile + tailraceJet) : 0.28;

          vec3 tangent = vec3(1.0, 0.0, 0.0);
          vec3 binormal = vec3(0.0, 0.0, 1.0);
          vec3 disp = vec3(0.0);

          disp += gerstnerWave(worldPos.xz, vec2(-0.72, 0.69), 0.08 * depthDamp * riverBoost, 28.0, 1.15, uTime, tangent, binormal);
          disp += gerstnerWave(worldPos.xz, vec2(-0.45, 0.89), 0.06 * depthDamp * riverBoost, 17.0, 1.35, uTime, tangent, binormal);
          disp += gerstnerWave(worldPos.xz, vec2(-0.88, 0.46), 0.045 * depthDamp, 11.5, 1.55, uTime, tangent, binormal);
          disp += gerstnerWave(worldPos.xz, vec2(0.32, 0.94), 0.035 * depthDamp, 7.8, 1.75, uTime, tangent, binormal);

          worldPos.xyz += disp;
          vNormal = normalize(cross(binormal, tangent));
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uMidColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyHorizonColor;
        uniform vec3 uSkyZenithColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunDir;
        uniform float uClipUpstream;
        uniform float uIsRiverFlow;

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;
        varying float vWaterDepth;
        varying float vFlowSpeed;

        vec2 hash22(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453123);
        }

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float valueNoise(vec2 p) {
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
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 3; i++) {
            v += a * valueNoise(p);
            p = rot * p * 2.03;
            a *= 0.5;
          }
          return v;
        }

        // Stylized Ghibli / Wind Waker Voronoi cellular noise for foam & underwater caustics
        vec2 voronoi2D(vec2 st, float animTime) {
          vec2 i = floor(st);
          vec2 f = fract(st);
          float f1 = 8.0;
          float f2 = 8.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 neighbor = vec2(float(x), float(y));
              vec2 rnd = hash22(i + neighbor);
              vec2 pt = 0.5 + 0.42 * sin(animTime + 6.2831853 * rnd);
              vec2 diff = neighbor + pt - f;
              float d = dot(diff, diff);
              if (d < f1) {
                f2 = f1;
                f1 = d;
              } else if (d < f2) {
                f2 = d;
              }
            }
          }
          return vec2(sqrt(f1), sqrt(f2));
        }

        // Procedural wavelet normal perturbation for dual-phase flow mapping
        vec3 sampleWaveNormal(vec2 uvCoord, float t) {
          float eps = 0.18;
          float h0 = fbm(uvCoord + vec2(t * 0.35, -t * 0.25));
          float hx = fbm(uvCoord + vec2(eps, 0.0) + vec2(t * 0.35, -t * 0.25));
          float hz = fbm(uvCoord + vec2(0.0, eps) + vec2(t * 0.35, -t * 0.25));
          return normalize(vec3((h0 - hx) * 1.65, 1.0, (h0 - hz) * 1.65));
        }

        void main() {
          // 1. Strictly clip reservoir water along the Na Hang Dam axis ((-135,-135) to (125,135))
          //    and exclude the NW Đền Pác Tạ mountain foothill sanctuary
          float damSignedDist = (vWorldPos.x + 5.0) * 0.7203 - vWorldPos.z * 0.6936;
          if (uClipUpstream > 0.5 && (damSignedDist < 1.5 || (vWorldPos.x < -170.0 && (vWorldPos.x + vWorldPos.z) < -360.0))) {
            discard;
          }

          // 2. DUAL-PHASE FLOW MAP ADVECTION
          //    Blends two half-cycle offset UV lookups with a triangle wave so currents flow continuously without snapping
          float cycleRate = uIsRiverFlow > 0.5 ? 0.28 : 0.14;
          float phase0 = fract(uTime * cycleRate);
          float phase1 = fract(uTime * cycleRate + 0.5);
          float flowMix = abs(phase0 - 0.5) * 2.0;

          vec2 flowDir;
          vec2 baseFlowCoord;
          if (uIsRiverFlow > 0.5) {
            // Curvilinear river coordinates: vUv.x = cross-channel [0..1], vUv.y = downstream [0..1]
            float eddyCurl = (valueNoise(vec2(vUv.x * 10.0, vUv.y * 28.0 - uTime * 1.4)) - 0.5) * 0.16;
            flowDir = vec2(eddyCurl, -vFlowSpeed * 2.4);
            baseFlowCoord = vec2(vUv.x * 14.0, vUv.y * 38.0);
          } else {
            // Reservoir gently converges toward the Na Hang Dam spillway chutes
            vec2 toSpillway = normalize(vec2(-10.0, 5.0) - vWorldPos.xz + vec2(0.001));
            vec2 windDir = normalize(vec2(-0.68, 0.73));
            flowDir = mix(windDir, toSpillway, smoothstep(260.0, 25.0, length(vWorldPos.xz))) * 1.15;
            baseFlowCoord = vWorldPos.xz * 0.075;
          }

          vec2 flowUv0 = baseFlowCoord + flowDir * phase0 * 3.2;
          vec2 flowUv1 = baseFlowCoord + flowDir * phase1 * 3.2;

          vec3 n0 = sampleWaveNormal(flowUv0, uTime * 0.9);
          vec3 n1 = sampleWaveNormal(flowUv1, uTime * 0.9 + 3.14);
          vec3 flowNormal = normalize(mix(n0, n1, flowMix));
          vec3 N = normalize(vNormal + vec3(flowNormal.x * 0.38, 0.0, flowNormal.z * 0.38));

          // 3. BEER-LAMBERT EXPONENTIAL DEPTH ABSORPTION & UNDERWATER CAUSTICS
          float effDepth = max(0.0, vWaterDepth);
          float shallowTransmittance = exp(-effDepth * 0.52);
          float midTransmittance = exp(-effDepth * 0.19);

          vec3 waterCol = mix(uDeepColor, uMidColor, midTransmittance);
          waterCol = mix(waterCol, uShallowColor, shallowTransmittance * 0.82);

          // Dual-panning Voronoi cell edge caustics visible in shallow & mid-depth water
          vec2 causticUv = (uIsRiverFlow > 0.5 ? baseFlowCoord * 0.85 : vWorldPos.xz * 0.11) + N.xz * 0.65;
          vec2 cVor0 = voronoi2D(causticUv + flowDir * (uTime * 0.35), uTime * 1.6);
          vec2 cVor1 = voronoi2D(causticUv * 1.35 - flowDir * (uTime * 0.25), uTime * 1.4 + 2.0);
          float causticEdge0 = smoothstep(0.18, 0.02, cVor0.y - cVor0.x);
          float causticEdge1 = smoothstep(0.18, 0.02, cVor1.y - cVor1.x);
          float causticMask = (causticEdge0 * 0.65 + causticEdge1 * 0.45) * smoothstep(5.8, 0.3, effDepth);
          waterCol = mix(waterCol, uShallowColor * 1.28, causticMask * 0.48);

          // 4. SCHLICK FRESNEL SKY REFLECTION & BLINN-PHONG SUN GLINTS
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(viewDir, N), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 3.6);
          vec3 skyGrad = mix(uSkyHorizonColor, uSkyZenithColor, clamp(N.y * 0.5 + 0.35, 0.0, 1.0));
          waterCol = mix(waterCol, skyGrad, fresnel * 0.54);

          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(N, halfVec), 0.0), 110.0);
          waterCol += uFoamColor * (spec * 0.72);

          // 5. VORONOI CELLULAR SHORELINE FOAM, RIVER STREAMLINES, TAILRACE HYDRAULIC BOIL & BRIDGE PIER WAKES
          float foamMask = 0.0;

          // 5a. Shoreline contact foam & lapping wave rings wherever water meets land (0.04m < depth < 1.55m)
          if (effDepth > 0.02 && effDepth < 1.65) {
            float shoreProximity = 1.0 - smoothstep(0.08, 1.65, effDepth);
            float shoreRipple = sin(effDepth * 10.5 - uTime * 3.4 + fbm(vWorldPos.xz * 0.16) * 3.0) * 0.5 + 0.5;
            vec2 shoreVor = voronoi2D(vWorldPos.xz * 0.28 + flowDir * 0.4, uTime * 1.8);
            float cellFroth = smoothstep(0.24, 0.04, shoreVor.y - shoreVor.x) * shoreProximity;
            float contactLine = smoothstep(0.42, 0.05, effDepth) * 0.85;
            foamMask = max(foamMask, clamp(contactLine + shoreProximity * shoreRipple * 0.55 + cellFroth * 0.65, 0.0, 1.0));
          }

          // 5b. Upstream dam face wave-lap foam band
          if (uClipUpstream > 0.5 && damSignedDist < 14.0) {
            float damProx = smoothstep(14.0, 1.5, damSignedDist);
            vec2 damVor = voronoi2D(vWorldPos.xz * 0.24, uTime * 2.1);
            float damCells = smoothstep(0.26, 0.04, damVor.y - damVor.x);
            foamMask = max(foamMask, damProx * (0.45 + 0.55 * damCells));
          }

          // 5c. Downstream Sông Gâm River Flow Streamlines, Hydraulic Jump & Bridge Pier Wakes
          float shoreNoise = (fbm(vWorldPos.xz * 0.15) - 0.5) * 0.32;
          float outAlpha = uClipUpstream > 0.5 ? smoothstep(0.08, 0.72, effDepth + shoreNoise) * 0.95 : 0.95;
          if (uIsRiverFlow > 0.5) {
            float edgeDist = abs(vUv.x - 0.5);
            float organicEdge = edgeDist + (fbm(vWorldPos.xz * 0.085) - 0.5) * 0.068;

            // Anisotropic braided longitudinal current filaments (dual-phase advected)
            float s0 = fbm(vec2(vUv.x * 22.0 + flowNormal.x * 0.8, vUv.y * 14.0 - phase0 * 4.5));
            float s1 = fbm(vec2(vUv.x * 22.0 - flowNormal.z * 0.8, vUv.y * 14.0 - phase1 * 4.5 + 3.7));
            float streamFilament = mix(s0, s1, flowMix);
            float streamHighlight = smoothstep(0.56, 0.78, streamFilament) * (1.0 - smoothstep(0.34, 0.47, organicEdge));
            waterCol = mix(waterCol, uShallowColor * 1.22, streamHighlight * 0.42);
            foamMask = max(foamMask, smoothstep(0.68, 0.86, streamFilament) * vFlowSpeed * 0.36);

            // Stilling basin hydraulic jump & aerated tailrace whitewater plume (vUv.y < 0.24)
            // Uses FBM domain-warped longitudinal foam streaks + isotropic world-space cellular web edges (never raw polygon cell centers)
            float jumpZone = smoothstep(0.24, 0.0, vUv.y) * smoothstep(0.45, 0.20, organicEdge);
            if (jumpZone > 0.01) {
              vec2 warp = vec2(
                fbm(vWorldPos.xz * 0.16 + vec2(uTime * 1.4, -uTime * 1.1)),
                fbm(vWorldPos.xz * 0.16 - vec2(uTime * 1.1, uTime * 1.5))
              );
              float plumeStreaks = fbm(vec2(vUv.x * 26.0 + (warp.x - 0.5) * 2.2, vUv.y * 52.0 - uTime * 3.8));
              vec2 boilVor = voronoi2D(vWorldPos.xz * 0.26 + warp * 1.8, uTime * 2.6);
              float boilWeb = smoothstep(0.24, 0.02, boilVor.y - boilVor.x);
              float weirCrestFoam = smoothstep(0.06, 0.0, vUv.y) * 0.85;
              float boilFroth = weirCrestFoam + smoothstep(0.38, 0.72, plumeStreaks) * 0.72 + boilWeb * 0.48;
              foamMask = max(foamMask, clamp(jumpZone * boilFroth, 0.0, 0.94));
            }

            // Powerhouse draft-tube turbine discharge boil around (6, 58)
            float distDraftTube = length(vWorldPos.xz - vec2(4.0, 62.0));
            if (distDraftTube < 26.0) {
              float dtFactor = smoothstep(26.0, 4.0, distDraftTube);
              float dtTurb = fbm(vWorldPos.xz * 0.24 - vec2(-uTime * 2.2, uTime * 1.8));
              vec2 dtVor = voronoi2D(vWorldPos.xz * 0.28 + dtTurb * 1.4, uTime * 2.4);
              float dtWeb = smoothstep(0.22, 0.02, dtVor.y - dtVor.x);
              foamMask = max(foamMask, dtFactor * (0.35 + 0.55 * smoothstep(0.42, 0.74, dtTurb) + 0.35 * dtWeb));
            }

            // Cầu Sông Gâm Bridge Pier Bow-Waves & Trailing Karman Vortex Wakes around (-205, 105)
            // Bridge axis unit vector is (-0.3846, -0.9231), river flow normal is (-0.9231, 0.3846)
            vec2 relBridge = vWorldPos.xz - vec2(-205.0, 105.0);
            float bridgeSpanCoord = dot(relBridge, vec2(-0.3846, -0.9231));
            float bridgeFlowCoord = dot(relBridge, vec2(-0.9231, 0.3846));
            if (abs(bridgeSpanCoord) < 42.0 && bridgeFlowCoord > -8.0 && bridgeFlowCoord < 42.0) {
              // 5 stone piers at span offsets -34, -17, 0, 17, 34
              float pierMod = abs(mod(bridgeSpanCoord + 8.5, 17.0) - 8.5);
              float wakeSpread = max(0.0, bridgeFlowCoord) * 0.14;
              float wakeEnvelope = smoothstep(3.2 + wakeSpread * 0.5, 0.6, pierMod) *
                                   smoothstep(-5.0, 1.5, bridgeFlowCoord) *
                                   smoothstep(42.0, 4.0, bridgeFlowCoord);
              float wakeRipple = sin(bridgeFlowCoord * 1.1 - uTime * 5.2 + pierMod * 1.4) * 0.5 + 0.5;
              foamMask = max(foamMask, wakeEnvelope * (0.48 + 0.52 * wakeRipple));
            }

            // Organic riverbank lapping cellular froth (modulated by world-space noise so it never forms a straight line)
            float bankBand = smoothstep(0.28, 0.41, organicEdge) * (1.0 - smoothstep(0.42, 0.49, organicEdge));
            vec2 bankVor = voronoi2D(vec2(vUv.x * 24.0, vUv.y * 42.0 - uTime * 1.6), uTime * 2.0);
            foamMask = max(foamMask, bankBand * smoothstep(0.26, 0.04, bankVor.y - bankVor.x) * 0.68);

            outAlpha = smoothstep(0.49, 0.33, organicEdge) * smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.93, vUv.y) * 0.96;
          }

          if (outAlpha < 0.02) {
            discard;
          }
          vec3 finalCol = mix(waterCol, uFoamColor, clamp(foamMask, 0.0, 0.95));
          gl_FragColor = vec4(finalCol, outAlpha);
        }
      `,
    })

  const reservoirMat = createWaterMaterial(1.0, 0.0)
  const riverMat = createWaterMaterial(0.0, 1.0)

  // Cascading Spillway & Silk Waterfall Shader (Feathered edges, organic FBM flow streaks & zero blocky edges)
  const spillwayFlowMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTime,
      uDeepChute: { value: new THREE.Color('#137a6e') },
      uTurquoise: { value: new THREE.Color('#42cbb5') },
      uFoamWhite: { value: new THREE.Color('#f5fffe') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepChute;
      uniform vec3 uTurquoise;
      uniform vec3 uFoamWhite;
      varying vec2 vUv;

      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float vNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // High-speed vertical downward flow streaks (vUv.y decreases downward on chute)
        float t = uTime * 4.8;
        float streakCoarse = vNoise(vec2(vUv.x * 16.0, vUv.y * 3.5 + t));
        float streakFine = vNoise(vec2(vUv.x * 34.0 + (streakCoarse - 0.5) * 1.4, vUv.y * 6.5 + t * 1.45));
        float streakMicro = vNoise(vec2(vUv.x * 58.0, vUv.y * 11.0 + t * 1.9));

        // Organic FBM-warped lateral & longitudinal alpha feathering so waterfalls/chutes never look like rectangular blocks
        float edgeWave = (streakCoarse - 0.5) * 0.09 + (streakFine - 0.5) * 0.05;
        float sideAlpha = smoothstep(0.02, 0.18, vUv.x + edgeWave) * smoothstep(0.98, 0.82, vUv.x - edgeWave);
        float endAlpha = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float alpha = sideAlpha * endAlpha * 0.95;
        if (alpha < 0.02) {
          discard;
        }

        // Side-pier boundary shockwaves & toe hydraulic impact aeration
        float pierShock = smoothstep(0.22, 0.04, min(vUv.x, 1.0 - vUv.x)) * 0.38;
        float toeAeration = smoothstep(0.38, 0.0, vUv.y) * 0.48;
        float crestAccel = smoothstep(0.82, 1.0, vUv.y) * 0.22;

        float aeration = clamp(
          streakCoarse * 0.38 + streakFine * 0.36 + streakMicro * 0.26 + pierShock + toeAeration - crestAccel,
          0.12,
          0.98
        );
        vec3 waterBase = mix(uDeepChute, uTurquoise, smoothstep(0.15, 0.55, aeration));
        vec3 col = mix(waterBase, uFoamWhite, smoothstep(0.42, 0.84, aeration));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  // Upstream Hồ thủy điện Na Hang Reservoir water plane (240x240 high-density grid with precomputed aWaterDepth attribute)
  const resGeom = new THREE.PlaneGeometry(920, 820, 240, 240)
  resGeom.rotateX(-Math.PI / 2)
  const resPosAttr = resGeom.attributes.position
  const resDepthArr = new Float32Array(resPosAttr.count)
  for (let i = 0; i < resPosAttr.count; i++) {
    const wx = resPosAttr.getX(i) + 135
    const wz = resPosAttr.getZ(i) - 195
    resDepthArr[i] = Math.max(0, RESERVOIR_WATER_Y - sampler.getTerrainHeight(wx, wz))
  }
  resGeom.setAttribute('aWaterDepth', new THREE.Float32BufferAttribute(resDepthArr, 1))
  const resMesh = new THREE.Mesh(resGeom, reservoirMat)
  resMesh.position.set(135, RESERVOIR_WATER_Y, -195)
  resMesh.name = 'HoThuyDienNaHangWater'
  group.add(resMesh)

  // Downstream Sông Gâm canyon water surface (160 lengthwise x 24 crosswise curvilinear grid starting inside stilling basin)
  const rawRiverWay =
    blueprintData.openstreetmap.waterways.find((w) => w.id === 'way_song_gam_tailrace')
      ?.points_xz ?? []
  const riverWay = [[-22, 22], [-38, 34], ...rawRiverWay]
  if (riverWay.length > 1) {
    const riverPts = riverWay.map(([x, z]) => new THREE.Vector3(x, RIVER_WATER_Y, z))
    const riverCurve = new THREE.CatmullRomCurve3(riverPts)
    const lengthSegs = 160
    const crossSegs = 24
    const spaced = riverCurve.getSpacedPoints(lengthSegs)
    const rPos: number[] = []
    const rNorm: number[] = []
    const rUv: number[] = []
    const rDepth: number[] = []
    const rIdx: number[] = []
    const halfW = 54

    for (let i = 0; i <= lengthSegs; i++) {
      const p = spaced[i]
      const prev = spaced[Math.max(0, i - 1)]
      const next = spaced[Math.min(lengthSegs, i + 1)]
      const tangent = new THREE.Vector3().subVectors(next, prev).setY(0).normalize()
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const vCoord = i / lengthSegs

      for (let j = 0; j <= crossSegs; j++) {
        const uCoord = j / crossSegs
        const offset = (uCoord - 0.5) * 2.0 * halfW
        const wx = p.x + right.x * offset
        const wz = p.z + right.z * offset
        const depth = Math.max(0, RIVER_WATER_Y - sampler.getTerrainHeight(wx, wz))

        rPos.push(wx, RIVER_WATER_Y, wz)
        rNorm.push(0, 1, 0)
        rUv.push(uCoord, vCoord)
        rDepth.push(depth)

        if (i < lengthSegs && j < crossSegs) {
          const rowStride = crossSegs + 1
          const a = i * rowStride + j
          const b = a + 1
          const c = (i + 1) * rowStride + j
          const d = c + 1
          rIdx.push(a, b, c, b, d, c)
        }
      }
    }
    const rGeom = new THREE.BufferGeometry()
    rGeom.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3))
    rGeom.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3))
    rGeom.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2))
    rGeom.setAttribute('aWaterDepth', new THREE.Float32BufferAttribute(rDepth, 1))
    rGeom.setIndex(rIdx)
    const riverMesh = new THREE.Mesh(rGeom, riverMat)
    riverMesh.name = 'SongGamRiverWater'
    group.add(riverMesh)
  }

  // 2. Phase 2.1 Na Hang Hydroelectric Dam & Spillway with Weathered Concrete Texture & 3D Mist Spray
  const damGroup = new THREE.Group()
  damGroup.name = 'NaHangHydroDam'
  const damStart = new THREE.Vector3(-135, 0, -135)
  const damEnd = new THREE.Vector3(125, 0, 135)
  const damCenter = new THREE.Vector3().addVectors(damStart, damEnd).multiplyScalar(0.5)
  const damLength = damStart.distanceTo(damEnd)
  const damAngle = Math.atan2(damEnd.x - damStart.x, damEnd.z - damStart.z)
  const damBaseY = RIVER_WATER_Y - 3.5
  const damHeight = DAM_CREST_Y - damBaseY

  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#e6e2da',
    map: assets?.textures.damConcreteWeathered ?? null,
    roughness: 0.74,
    metalness: 0.05,
  })
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: '#b5b0a8',
    map: assets?.textures.damConcreteWeathered ?? null,
    roughness: 0.8,
  })
  const crestRoadMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: assets?.textures.roadQl279Asphalt ?? null,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  })
  const railWhiteMat = new THREE.MeshStandardMaterial({
    color: '#f7f7f5',
    roughness: 0.48,
  })
  const hoistRedMat = new THREE.MeshStandardMaterial({
    color: '#c84b31',
    roughness: 0.52,
  })
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#6e7b82',
    roughness: 0.42,
    metalness: 0.5,
  })

  const damAnchor = new THREE.Group()
  damAnchor.position.set(damCenter.x, damBaseY, damCenter.z)
  damAnchor.rotation.y = damAngle
  damGroup.add(damAnchor)

  // Crest core wall & sloped downstream face
  const coreWall = new THREE.Mesh(new THREE.BoxGeometry(16, damHeight, damLength - 22), concreteMat)
  coreWall.position.set(0, damHeight * 0.5, 0)
  coreWall.castShadow = true
  coreWall.receiveShadow = true
  damAnchor.add(coreWall)

  const slopeFace = new THREE.Mesh(
    new THREE.BoxGeometry(22, damHeight * 0.96, damLength * 0.92),
    darkConcreteMat,
  )
  slopeFace.position.set(-12, damHeight * 0.44, 0)
  slopeFace.rotation.z = 0.34
  slopeFace.castShadow = true
  slopeFace.receiveShadow = true
  damAnchor.add(slopeFace)

  // Crest Highway Deck (10.8m wide matching QL279, spanning between the ±14m open dam portals)
  const crestDeck = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.4, damLength - 28), crestRoadMat)
  crestDeck.position.set(0, damHeight + 0.5, 0)
  crestDeck.receiveShadow = true
  damAnchor.add(crestDeck)

  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe89c',
    emissive: '#ffba38',
    emissiveIntensity: 0.8,
  })

  for (const sideX of [-5.8, 5.8]) {
    // Leave ±14m open at the East (125, 135) and West (-135, -135) dam crest junctions so QL279,
    // way_pier_branch, way_pac_ta_north_road, and way_song_gam_valley_road enter without barrier walls
    const parapetSpan = damLength - 28
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, parapetSpan), railWhiteMat)
    rail.position.set(sideX, damHeight + 1.8, 0)
    damAnchor.add(rail)

    for (const endZ of [-parapetSpan * 0.5, parapetSpan * 0.5]) {
      const portalPillar = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.5, 1.3), concreteMat)
      portalPillar.position.set(sideX, damHeight + 2.15, endZ)
      damAnchor.add(portalPillar)
    }

    // Crest highway light poles every 42m
    for (let lz = -damLength * 0.44; lz <= damLength * 0.44; lz += 42) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.2, 6), steelMat)
      pole.position.set(sideX, damHeight + 4.5, lz)
      damAnchor.add(pole)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), lampGlowMat)
      bulb.position.set(sideX * 0.85, damHeight + 7.6, lz)
      damAnchor.add(bulb)
    }
  }

  // 5 Spillway Floodgate Piers, Tainter Gate Arms, Hoist Houses & Animated Cascading Chutes
  for (let g = -2; g <= 2; g++) {
    const zOff = g * 26
    const pier = new THREE.Mesh(new THREE.BoxGeometry(28, damHeight + 8, 5.2), darkConcreteMat)
    pier.position.set(-6, (damHeight + 8) * 0.5, zOff)
    pier.castShadow = true
    damAnchor.add(pier)

    const hoist = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.0, 4.6), hoistRedMat)
    hoist.position.set(-2, damHeight + 9.6, zOff)
    hoist.castShadow = true
    damAnchor.add(hoist)

    if (g < 2) {
      // Curved steel Tainter radial floodgate at the top of each chute bay
      const tainterGate = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 7.5, 20.2),
        steelMat,
      )
      tainterGate.position.set(-4.5, damHeight - 3.2, zOff + 13)
      tainterGate.rotation.z = -0.22
      damAnchor.add(tainterGate)

      // Curved Ogee-Crest & Flip-Bucket Hydro-Curtain Sheet (replaces blocky 24m BoxGeometry)
      const chuteRows = 28
      const chuteCols = 16
      const chutePos: number[] = []
      const chuteNorm: number[] = []
      const chuteUv: number[] = []
      const chuteIdx: number[] = []
      const cosSlope = Math.cos(0.34)
      const sinSlope = Math.sin(0.34)
      const xCenter = -12.0
      const yCenter = damHeight * 0.44

      for (let r = 0; r <= chuteRows; r++) {
        const v = r / chuteRows // 0 = bottom toe in stilling basin, 1 = top Tainter gate weir crest
        const ly = THREE.MathUtils.lerp(-damHeight * 0.39, damHeight * 0.43, v)
        const ogeeTopTuck = v > 0.72 ? Math.pow((v - 0.72) / 0.28, 2) * 2.1 : 0.0
        const toeSweepOut = v < 0.26 ? Math.pow((0.26 - v) / 0.26, 2) * 2.8 : 0.0
        const baseLx = -11.45 + ogeeTopTuck - toeSweepOut

        for (let c = 0; c <= chuteCols; c++) {
          const u = c / chuteCols
          const bayZ = zOff + 13.0 + (u - 0.5) * 20.6
          const concaveDepth = Math.sin(u * Math.PI) * 0.42
          const lx = baseLx - concaveDepth
          const wx = xCenter + lx * cosSlope - ly * sinSlope
          const wy = yCenter + lx * sinSlope + ly * cosSlope

          chutePos.push(wx, wy, bayZ)
          chuteNorm.push(-cosSlope, sinSlope, 0)
          chuteUv.push(u, v)

          if (r < chuteRows && c < chuteCols) {
            const stride = chuteCols + 1
            const i0 = r * stride + c
            const i1 = i0 + 1
            const i2 = (r + 1) * stride + c
            const i3 = i2 + 1
            chuteIdx.push(i0, i1, i2, i1, i3, i2)
          }
        }
      }
      const chuteGeom = new THREE.BufferGeometry()
      chuteGeom.setAttribute('position', new THREE.Float32BufferAttribute(chutePos, 3))
      chuteGeom.setAttribute('normal', new THREE.Float32BufferAttribute(chuteNorm, 3))
      chuteGeom.setAttribute('uv', new THREE.Float32BufferAttribute(chuteUv, 2))
      chuteGeom.setIndex(chuteIdx)
      chuteGeom.computeVertexNormals()

      const chute = new THREE.Mesh(chuteGeom, spillwayFlowMat)
      damAnchor.add(chute)

      // Overhead gantry crane beam spanning across floodgate bays
      const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 26), steelMat)
      gantryBeam.position.set(-2, damHeight + 12.0, zOff + 13)
      damAnchor.add(gantryBeam)
    }
  }

  // Structural downstream concrete buttress ribs along both non-overflow wings of the dam
  for (const wingZ of [-145, -115, -85, 85, 115, 145]) {
    const buttress = new THREE.Mesh(
      new THREE.BoxGeometry(14, damHeight * 0.9, 3.4),
      darkConcreteMat,
    )
    buttress.position.set(-16, damHeight * 0.42, wingZ)
    buttress.rotation.z = 0.34
    buttress.castShadow = true
    damAnchor.add(buttress)
  }

  // Feathered Stilling Basin Water Surface with Wing Training Walls & Energy Baffles
  const basinGeom = new THREE.PlaneGeometry(28, 102, 16, 32)
  basinGeom.rotateX(-Math.PI / 2)
  const basinFloor = new THREE.Mesh(basinGeom, spillwayFlowMat)
  basinFloor.position.set(-27, 4.45, 0)
  damAnchor.add(basinFloor)

  for (const wallZ of [-52.5, 52.5]) {
    const trainingWall = new THREE.Mesh(
      new THREE.BoxGeometry(32, 9.2, 3.2),
      darkConcreteMat,
    )
    trainingWall.position.set(-26, 7.2, wallZ)
    trainingWall.castShadow = true
    trainingWall.receiveShadow = true
    damAnchor.add(trainingWall)
  }

  // Downstream end-sill weir & energy dissipator baffle blocks
  const endSill = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 3.6, 104),
    darkConcreteMat,
  )
  endSill.position.set(-41, 4.8, 0)
  damAnchor.add(endSill)
  for (let bz = -42; bz <= 42; bz += 12) {
    const baffle = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 3.2), concreteMat)
    baffle.position.set(-34, 5.2, bz)
    damAnchor.add(baffle)
  }

  // Soft Feathered Radial-Gradient Spillway Mist Billboards (replaces hard opaque sphere balls)
  const softMistTex = createSoftRadialTexture()
  const mistSpriteMat = new THREE.SpriteMaterial({
    map: softMistTex,
    color: '#f0fffd',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  })
  const mistPuffs: { mesh: THREE.Sprite; basePos: THREE.Vector3; phase: number; baseScale: number }[] = []
  for (let m = 0; m < 22; m++) {
    const zOff = (m - 10.5) * 4.4
    const baseScale = 11.5 + (m % 4) * 3.2
    const puff = new THREE.Sprite(mistSpriteMat)
    const basePos = new THREE.Vector3(-25 - (m % 3) * 3.8, 7.2 + (m % 4) * 1.4, zOff)
    puff.position.copy(basePos)
    puff.scale.set(baseScale, baseScale * 0.72, 1)
    damAnchor.add(puff)
    mistPuffs.push({ mesh: puff, basePos, phase: m * 0.7, baseScale })
  }

  // 3D Spillway Water Spray Particle Emitter (THREE.Points with soft circular alpha texture)
  const sprayCount = 240
  const sprayPositions = new Float32Array(sprayCount * 3)
  for (let i = 0; i < sprayCount; i++) {
    sprayPositions[i * 3] = -23 - (i % 15) * 1.2
    sprayPositions[i * 3 + 1] = 5.0 + (i % 12) * 1.4
    sprayPositions[i * 3 + 2] = ((i % 24) - 12) * 3.8
  }
  const sprayGeom = new THREE.BufferGeometry()
  sprayGeom.setAttribute('position', new THREE.BufferAttribute(sprayPositions, 3))
  const sprayMat = new THREE.PointsMaterial({
    color: '#eafffc',
    map: softMistTex,
    size: 2.8,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
    opacity: 0.78,
  })
  const sprayPoints = new THREE.Points(sprayGeom, sprayMat)
  damAnchor.add(sprayPoints)

  group.add(damGroup)

  // 3. Roadside Furniture for Terrain-Integrated OpenStreetMap Roads:
  //    All terrestrial roads, junctions, turnaround cul-de-sacs, and building driveways are generated
  //    directly on the Copernicus DEM terrain surface in TerrainAndMountains.ts (ROAD_SURFACE_OFFSET = 0.0).
  //    Here we place the 3D Vietnamese Highway Kilometer Markers (Cột mốc QL279) and safety bollards.
  for (const road of blueprintData.openstreetmap.roads) {
    if (road.id === 'way_dam_crest_road') continue
    const isPrimary = road.highway === 'primary' || road.id === 'way_song_gam_valley_road'
    const width = road.highway === 'primary' ? 10.8 : road.id === 'way_pier_branch' ? 7.4 : 8.2
    const roadPointsXZ = road.points_xz

    if (isPrimary && roadPointsXZ.length > 2) {
      const curve = new THREE.CatmullRomCurve3(
        roadPointsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      )
      const postCount = 26
      const pts = curve.getSpacedPoints(postCount)
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i]
        const next = pts[i + 1]
        const tang = new THREE.Vector3().subVectors(next, p).setY(0).normalize()
        const right = new THREE.Vector3(-tang.z, 0, tang.x).normalize()
        const postX = p.x + right.x * (width * 0.58)
        const postZ = p.z + right.z * (width * 0.58)
        if (Math.hypot(postX + 205, postZ - 105) < 58) continue
        if (
          TURNAROUND_PLAZAS.some((plaza) => Math.hypot(postX - plaza.x, postZ - plaza.z) < 14.5)
        ) {
          continue
        }
        const postY = sampler.getTerrainHeight(postX, postZ)

        if (i % 5 === 0) {
          // Vietnam QL279 Kilometer Marker (White pillar + red cap)
          const kmBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), railWhiteMat)
          kmBase.position.set(postX, postY + 0.65, postZ)
          kmBase.castShadow = true
          group.add(kmBase)
          const kmTop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.42, 0.58), hoistRedMat)
          kmTop.position.set(postX, postY + 1.45, postZ)
          group.add(kmTop)
        } else {
          // Roadside safety bollard post
          const bollard = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.18, 1.05, 6),
            railWhiteMat,
          )
          bollard.position.set(postX, postY + 0.52, postZ)
          group.add(bollard)
        }
      }
    }
  }

  // Safety bollards around the outer rim of interior dead-end turnaround cul-de-sacs
  for (const plaza of TURNAROUND_PLAZAS) {
    if (!plaza.isDeadEnd) continue
    const plazaGroup = new THREE.Group()
    plazaGroup.name = `RoadPlaza_${plaza.id}`
    const radius = 8.8
    for (let bIdx = 0; bIdx < 6; bIdx++) {
      const ang = (bIdx / 6) * Math.PI * 2
      const bx = plaza.x + Math.cos(ang) * (radius - 0.65)
      const bz = plaza.z + Math.sin(ang) * (radius - 0.65)
      if (sampler.getRoadDistance(bx, bz) < 4.8) continue
      const by = sampler.getTerrainHeight(bx, bz)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.05, 8), railWhiteMat)
      post.position.set(bx, by + 0.52, bz)
      post.castShadow = true
      plazaGroup.add(post)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.24, 8), hoistRedMat)
      cap.position.set(bx, by + 0.96, bz)
      plazaGroup.add(cap)
    }
    group.add(plazaGroup)
  }

  // 4. Bến Thuyền Na Hang Marina Pier + Static `.gltf` Tourist Boats with Dynamic Wave Bobbing
  const marinaGroup = new THREE.Group()
  marinaGroup.name = 'BenThuyenMarinaAndBoats'
  const woodDeckMat = new THREE.MeshStandardMaterial({ color: '#8f5b34', roughness: 0.8 })
  const pilingMat = new THREE.MeshStandardMaterial({ color: '#4d321d', roughness: 0.9 })
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#ffe28a',
    emissive: '#ffae2b',
    emissiveIntensity: 0.75,
  })

  // Pier extends NW from the stone steps of Bến Thuyền Pavilion (196, 78) out into deep water (154, 30)
  const pierX = 176
  const pierZ = 54
  const pierY = RESERVOIR_WATER_Y + 1.5
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.9, 68), woodDeckMat)
  pierDeck.position.set(pierX, pierY, pierZ)
  pierDeck.rotation.y = 0.68
  pierDeck.castShadow = true
  pierDeck.receiveShadow = true
  marinaGroup.add(pierDeck)

  // Sloped timber boardwalk ramp connecting the landward pier end directly into the Pavilion stone plinth
  const pierRamp = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.7, 14), woodDeckMat)
  pierRamp.position.set(0, 0.85, 34)
  pierRamp.rotation.x = -0.14
  pierRamp.castShadow = true
  pierDeck.add(pierRamp)

  for (const xLocal of [-3.6, 3.6]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 62), pilingMat)
    sideRail.position.set(xLocal, 1.35, 0)
    pierDeck.add(sideRail)
  }

  for (const zLocal of [-28, -17, -6, 5, 16, 27]) {
    for (const xLocal of [-3.6, 3.6]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 12, 8), pilingMat)
      post.position.set(xLocal, -3.5, zLocal)
      pierDeck.add(post)

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), lanternMat)
      lamp.position.set(xLocal, 2.75, zLocal)
      pierDeck.add(lamp)
    }
  }

  // Instantiate 4 Na Hang Tourist Boats from `na_hang_tourist_boat.gltf` in verified deep reservoir water
  const canopyColors = ['#e05a47', '#2b8a78', '#e8a838', '#3978b8']
  const boatConfigs: { x: number; z: number; rot: number; cruising: boolean }[] = [
    { x: 162, z: 54, rot: 0.68, cruising: false },
    { x: 180, z: 38, rot: 0.68, cruising: false },
    { x: 138, z: 12, rot: -0.55, cruising: true },
    { x: 185, z: -85, rot: -0.35, cruising: true },
  ]

  const animatedBoats: {
    group: THREE.Group
    wakeRing: THREE.Mesh
    baseY: number
    baseX: number
    baseZ: number
    rot: number
    cruising: boolean
    phase: number
  }[] = []

  const wakeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTime,
      uFoamColor: { value: new THREE.Color('#f0fffe') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFoamColor;
      varying vec2 vUv;
      void main() {
        // Local coordinates centered around hull: x in [-1, 1], y in [-1, 1] (bow at +y, stern at -y)
        vec2 p = vUv * 2.0 - 1.0;
        p.y *= 1.35;
        float ellipDist = length(vec2(p.x * 1.65, p.y * 0.72));

        // Hull contact ring + radiating concentric ripple ring
        float hullRing = smoothstep(0.58, 0.46, ellipDist) * smoothstep(0.32, 0.44, ellipDist);
        float outerRipple = sin(ellipDist * 18.0 - uTime * 3.8) * 0.5 + 0.5;
        float outerMask = smoothstep(0.95, 0.48, ellipDist) * smoothstep(0.36, 0.52, ellipDist) * outerRipple * 0.55;

        // V-shaped Kelvin wake arms trailing toward the stern (p.y < 0.25)
        float wakeY = max(0.0, 0.35 - p.y);
        float vArmDist = abs(abs(p.x) - wakeY * 0.42);
        float vWake = smoothstep(0.16, 0.02, vArmDist) * smoothstep(1.25, 0.15, wakeY) * smoothstep(-0.05, 0.2, wakeY);

        float alpha = clamp((hullRing * 0.75 + outerMask + vWake * 0.65) * (1.0 - smoothstep(0.82, 1.0, length(vUv * 2.0 - 1.0))), 0.0, 0.78);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(uFoamColor, alpha);
      }
    `,
  })

  boatConfigs.forEach((cfg, idx) => {
    const boatWrap = new THREE.Group()
    const baseY = RESERVOIR_WATER_Y + 0.15
    boatWrap.position.set(cfg.x, baseY, cfg.z)
    boatWrap.rotation.y = cfg.rot

    if (assets && assets.models.naHangTouristBoat.children.length > 0) {
      const gltfBoat = assets.models.naHangTouristBoat.clone(true)
      const tint = new THREE.Color(canopyColors[idx % canopyColors.length])
      gltfBoat.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh
          const mat = m.material as THREE.MeshStandardMaterial
          if (mat && mat.name && mat.name.includes('canopy')) {
            const clonedMat = mat.clone()
            clonedMat.color.copy(tint)
            m.material = clonedMat
          }
        }
      })
      boatWrap.add(gltfBoat)
    } else {
      // Fallback geometry if assets not provided
      const fallbackHull = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 1.4, 13.5),
        new THREE.MeshStandardMaterial({ color: '#f4f1ea' }),
      )
      fallbackHull.position.y = 0.6
      boatWrap.add(fallbackHull)
    }

    // Kelvin V-wake & concentric hull ripple plane around the boat hull
    const wakeGeom = new THREE.PlaneGeometry(10.5, 19.5)
    wakeGeom.rotateX(-Math.PI / 2)
    const wakeRing = new THREE.Mesh(wakeGeom, wakeMat)
    wakeRing.position.set(0, 0.12, -1.2)
    boatWrap.add(wakeRing)

    marinaGroup.add(boatWrap)
    animatedBoats.push({
      group: boatWrap,
      wakeRing,
      baseY,
      baseX: cfg.x,
      baseZ: cfg.z,
      rot: cfg.rot,
      cruising: cfg.cruising,
      phase: idx * 1.45,
    })
  })

  // 5. Sông Gâm Arched Stone & Concrete Bridge aligned colinearly with way_song_gam_valley_road
  const bridgeGroup = new THREE.Group()
  bridgeGroup.name = 'SongGamValleyBridge'
  bridgeGroup.position.set(-205, RIVER_WATER_Y + 6.5, 105)
  bridgeGroup.rotation.y = Math.atan2(-50, -120)

  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    color: '#b8bfbc',
    map: assets?.textures.stoneMasonry ?? null,
    roughness: 0.84,
  })

  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.4, 106), crestRoadMat)
  bridgeDeck.castShadow = true
  bridgeDeck.receiveShadow = true
  bridgeGroup.add(bridgeDeck)

  for (const endZ of [-51, 51]) {
    const abutment = new THREE.Mesh(new THREE.BoxGeometry(11.4, 10.5, 8.2), bridgeStoneMat)
    abutment.position.set(0, -4.8, endZ)
    abutment.castShadow = true
    abutment.receiveShadow = true
    bridgeGroup.add(abutment)
  }

  for (const sideX of [-4.4, 4.4]) {
    const bRail = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 106), railWhiteMat)
    bRail.position.set(sideX, 1.4, 0)
    bridgeGroup.add(bRail)

    // 4 Corner Stone Pylon Towers & Warm Bridge Lanterns
    for (const endZ of [-51.5, 51.5]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.6, 1.8), bridgeStoneMat)
      pylon.position.set(sideX, 1.8, endZ)
      pylon.castShadow = true
      bridgeGroup.add(pylon)

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), lanternMat)
      lamp.position.set(sideX, 3.9, endZ)
      bridgeGroup.add(lamp)
    }
  }

  for (const pierZOff of [-34, -17, 0, 17, 34]) {
    const bPier = new THREE.Mesh(new THREE.BoxGeometry(8.2, 12.5, 4.4), bridgeStoneMat)
    bPier.position.set(0, -6.2, pierZOff)
    bPier.castShadow = true
    bridgeGroup.add(bPier)
  }
  marinaGroup.add(bridgeGroup)

  // ── 6. PHASE 2.3 LOCAL SIGNATURES (NÀ HANG, TUYÊN QUANG) ──
  const signaturesGroup = new THREE.Group()
  signaturesGroup.name = 'NaHangLocalSignatures_WaterAndEnv'

  const silverKarstMat = new THREE.MeshStandardMaterial({
    color: '#9ea8a2',
    roughness: 0.86,
    flatShading: true,
  })
  const darkKarstCreviceMat = new THREE.MeshStandardMaterial({
    color: '#78827c',
    roughness: 0.9,
    flatShading: true,
  })
  const mossCapMat = new THREE.MeshStandardMaterial({
    color: '#386e30',
    roughness: 0.84,
    flatShading: true,
  })
  const bambooMat = new THREE.MeshStandardMaterial({
    color: '#a88e4c',
    roughness: 0.78,
  })
  const bambooGreenMat = new THREE.MeshStandardMaterial({
    color: '#5f8a3e',
    roughness: 0.75,
  })
  const clayRoofSigMat = new THREE.MeshStandardMaterial({
    color: '#c84b31',
    map: assets?.textures.roofClayTiles ?? null,
    roughness: 0.72,
  })
  const thatchSigMat = new THREE.MeshStandardMaterial({
    color: '#8f7242',
    map: assets?.textures.roofPalmThatch ?? null,
    roughness: 0.88,
  })
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: '#f2c14e',
    metalness: 0.35,
    roughness: 0.45,
  })

  // 6a. Cọc Vài Phạ ("Cọc buộc trâu trời" — 5-Sample Reference Synthesis)
  //     Weathered silver-grey tower-karst monolith with wave-notched undercut base, vertical crag ribs,
  //     horizontal karst bedding strata, and an irregular craggy pinnacle with cliff-clinging shrubs.
  const cocVaiGroup = new THREE.Group()
  cocVaiGroup.name = 'CocVaiPhaMonolith'
  cocVaiGroup.position.set(68, RESERVOIR_WATER_Y, -115)

  // Submerged & waterline footing
  const cocFoot = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7.8, 4.5, 9), darkKarstCreviceMat)
  cocFoot.position.y = -0.8
  cocVaiGroup.add(cocFoot)

  // Wave-undercut waist ("thắt nhẹ ở chân do nước bào mòn")
  const cocWaist = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.7, 6.2, 9), silverKarstMat)
  cocWaist.position.y = 3.8
  cocWaist.castShadow = true
  cocWaist.receiveShadow = true
  cocVaiGroup.add(cocWaist)

  // Main weathered silver-grey limestone tower shaft
  const cocShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.7, 22.5, 9), silverKarstMat)
  cocShaft.position.y = 17.5
  cocShaft.rotation.z = 0.035
  cocShaft.castShadow = true
  cocShaft.receiveShadow = true
  cocVaiGroup.add(cocShaft)

  // 5 vertical fluted karst crag ribs & horizontal strata ledges
  for (let fl = 0; fl < 5; fl++) {
    const ang = (fl * Math.PI * 2) / 5 + 0.25
    const ribH = 18.0 + (fl % 3) * 3.5
    const flute = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 2.2, ribH, 6),
      fl % 2 === 0 ? silverKarstMat : darkKarstCreviceMat,
    )
    flute.position.set(Math.cos(ang) * 3.7, 11.5 + (fl % 2) * 2.5, Math.sin(ang) * 3.7)
    flute.castShadow = true
    cocVaiGroup.add(flute)
  }

  for (const strataY of [9.5, 16.2, 23.0]) {
    const strataBand = new THREE.Mesh(
      new THREE.CylinderGeometry(5.35, 5.45, 1.1, 8),
      darkKarstCreviceMat,
    )
    strataBand.position.y = strataY
    cocVaiGroup.add(strataBand)
  }

  // Asymmetric craggy limestone summit pinnacle (replaces symmetric mushroom dome)
  const cragPeakMain = new THREE.Mesh(new THREE.DodecahedronGeometry(4.4, 1), silverKarstMat)
  cragPeakMain.scale.set(0.95, 1.45, 0.9)
  cragPeakMain.position.set(0.4, 29.8, -0.3)
  cragPeakMain.castShadow = true
  cocVaiGroup.add(cragPeakMain)

  const cragPeakSide = new THREE.Mesh(new THREE.DodecahedronGeometry(3.1, 1), darkKarstCreviceMat)
  cragPeakSide.scale.set(0.9, 1.3, 0.85)
  cragPeakSide.position.set(-2.1, 27.6, 1.4)
  cocVaiGroup.add(cragPeakSide)

  // Cliff-clinging shrubs & moss patches perched in rock crevices
  for (const [px, py, pz, rx, ry] of [
    [0.5, 33.8, -0.2, 2.6, 2.1],
    [-2.2, 30.2, 1.5, 2.1, 1.6],
    [2.6, 23.8, -2.4, 1.7, 1.3],
    [-2.8, 17.0, -2.1, 1.5, 1.2],
    [1.8, 10.4, 3.1, 1.6, 1.1],
  ]) {
    const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(rx, 1), mossCapMat)
    shrub.scale.set(1.0, ry / rx, 1.0)
    shrub.position.set(px, py, pz)
    shrub.castShadow = true
    cocVaiGroup.add(shrub)
  }

  const cocWakeGeom = new THREE.PlaneGeometry(24, 24)
  cocWakeGeom.rotateX(-Math.PI / 2)
  const cocWake = new THREE.Mesh(cocWakeGeom, wakeMat)
  cocWake.position.y = 0.14
  cocVaiGroup.add(cocWake)
  signaturesGroup.add(cocVaiGroup)

  // 6b. Thác Mơ / Thác Pác Ban (5-Tiered Organic Silk-Ribbon Mountain Waterfall — 5-Sample Reference Synthesis)
  //     Built as a meandering S-curve terrain-draped silk veil (48x16 grid) that fans outward from a narrow
  //     rocky spring at (285, 22) to a wide lower veil at the reservoir cove (216, 33), flanked by mossy karst boulders!
  const thacMoGroup = new THREE.Group()
  thacMoGroup.name = 'ThacMoSilkWaterfall'

  const wfWaypoints: [number, number, number][] = [
    [216.0, 33.5, 13.6], // Plunge pool fan at reservoir cove shoreline
    [230.0, 27.5, 11.4], // Tier 1 lower mossy cascade curve
    [244.0, 31.8, 9.6], // Tier 2 cascade bend
    [258.0, 24.5, 8.0], // Tier 3 mid-mountain gorge
    [272.0, 27.2, 6.4], // Tier 4 upper cliff cascade
    [285.0, 21.8, 4.8], // Tier 5 high karst spring nestled on the front face of the (290, 22) peak
  ]

  const wfCurve = new THREE.CatmullRomCurve3(
    wfWaypoints.map(([x, z, w]) => new THREE.Vector3(x, w, z)),
  )
  const wfRows = 48
  const wfCols = 16
  const wfSpaced = wfCurve.getSpacedPoints(wfRows)
  const wfPos: number[] = []
  const wfNorm: number[] = []
  const wfUv: number[] = []
  const wfIdx: number[] = []

  for (let r = 0; r <= wfRows; r++) {
    const v = r / wfRows // 0 = bottom plunge pool, 1 = top mountain spring
    const pt = wfSpaced[r]
    const prev = wfSpaced[Math.max(0, r - 1)]
    const next = wfSpaced[Math.min(wfRows, r + 1)]
    const tang = new THREE.Vector3(next.x - prev.x, 0, next.z - prev.z).normalize()
    const right = new THREE.Vector3(-tang.z, 0, tang.x).normalize()
    const widthHere = pt.y // stored width in Y of curve control points

    // Stepped tier cascade profile along v so the water forms 5 distinct tumbling silk veils & pools
    const tierStepWave = Math.sin(v * Math.PI * 5.0) * 0.55

    for (let c = 0; c <= wfCols; c++) {
      const u = c / wfCols
      const latOffset = (u - 0.5) * widthHere
      const wx = pt.x + right.x * latOffset
      const wz = pt.z + right.z * latOffset
      const maxGridY = Math.max(
        sampler.getTerrainHeight(wx, wz),
        sampler.getTerrainHeight(pt.x, pt.z),
        sampler.getTerrainHeight(wx - 4.5, wz - 4.5),
        sampler.getTerrainHeight(wx + 4.5, wz - 4.5),
        sampler.getTerrainHeight(wx - 4.5, wz + 4.5),
        sampler.getTerrainHeight(wx + 4.5, wz + 4.5),
      )
      const baseWaterY =
        v < 0.08 ? Math.max(RESERVOIR_WATER_Y + 0.22, maxGridY + 0.65) : maxGridY + 1.85
      const archCrown = Math.sin(u * Math.PI) * 0.65 + tierStepWave * Math.sin(u * Math.PI)
      const wy = Math.max(RESERVOIR_WATER_Y + 0.18, baseWaterY + archCrown)

      wfPos.push(wx, wy, wz)
      wfNorm.push(-0.45, 0.88, 0.15)
      wfUv.push(u, v * 3.2)

      if (r < wfRows && c < wfCols) {
        const stride = wfCols + 1
        const i0 = r * stride + c
        const i1 = i0 + 1
        const i2 = (r + 1) * stride + c
        const i3 = i2 + 1
        wfIdx.push(i0, i1, i2, i1, i3, i2)
      }
    }
  }
  const wfGeom = new THREE.BufferGeometry()
  wfGeom.setAttribute('position', new THREE.Float32BufferAttribute(wfPos, 3))
  wfGeom.setAttribute('normal', new THREE.Float32BufferAttribute(wfNorm, 3))
  wfGeom.setAttribute('uv', new THREE.Float32BufferAttribute(wfUv, 2))
  wfGeom.setIndex(wfIdx)
  wfGeom.computeVertexNormals()
  const wfMesh = new THREE.Mesh(wfGeom, spillwayFlowMat)
  thacMoGroup.add(wfMesh)

  // Velvet-moss limestone boulders ("các bậc đá phủ rêu xanh mượt như thảm nhung") & mist along the 5 tiers
  for (let tier = 0; tier < wfWaypoints.length; tier++) {
    const [bx, bz, tierW] = wfWaypoints[tier]
    const by = Math.max(RESERVOIR_WATER_Y + 0.3, sampler.getTerrainHeight(bx, bz))

    for (const side of [-1, 1]) {
      const rockX = bx + (tier % 2 === 0 ? 1.2 : -0.8)
      const rockZ = bz + side * (tierW * 0.48)
      const rockY = Math.max(RESERVOIR_WATER_Y - 0.5, sampler.getTerrainHeight(rockX, rockZ))
      const rockFlank = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.5 - tier * 0.16, 1),
        silverKarstMat,
      )
      rockFlank.scale.set(1.2, 0.78, 1.35)
      rockFlank.position.set(rockX, rockY + 0.4, rockZ)
      rockFlank.castShadow = true
      thacMoGroup.add(rockFlank)

      const mossCushion = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.75 - tier * 0.12, 1),
        mossCapMat,
      )
      mossCushion.scale.set(1.15, 0.48, 1.2)
      mossCushion.position.set(rockX, rockY + 1.35, rockZ)
      thacMoGroup.add(mossCushion)
    }

    if (tier < wfWaypoints.length - 1) {
      const tierMist = new THREE.Sprite(mistSpriteMat)
      tierMist.position.set(bx, by + 1.8, bz)
      tierMist.scale.set(11.5 - tier * 1.1, 6.8, 1)
      thacMoGroup.add(tierMist)
    }
  }

  const plungeWakeGeom = new THREE.PlaneGeometry(20, 20)
  plungeWakeGeom.rotateX(-Math.PI / 2)
  const plungeWake = new THREE.Mesh(plungeWakeGeom, wakeMat)
  plungeWake.position.set(215, RESERVOIR_WATER_Y + 0.16, 32)
  thacMoGroup.add(plungeWake)
  signaturesGroup.add(thacMoGroup)

  // 6c. Cọn Nước Tày ("Cọn Nặm" Giant Rotating Bamboo Irrigation Waterwheels — 5-Sample Reference Synthesis)
  //     Positioned right at the shallow southern riverbank edge with:
  //     - Heavy wooden hub (trục gỗ nhội), crossed bicycle-spoke bamboo lattice (nang cọn đan chéo),
  //     - Woven bamboo paddles (phên gạt nước), 35-deg bamboo water-scoop tubes (ống bương),
  //     - Hollowed timber receiving trough + elevated bamboo aqueduct flume on crossed X-frame bamboo trestles onto the green bank!
  const rotatingWaterwheels: THREE.Group[] = []
  const wheelSplashSprites: { sprite: THREE.Sprite; baseY: number; phase: number }[] = []
  const bankNormalYawUpstream = Math.atan2(0.3511, 0.9363) // Segment [-125,75] -> [-205,105]: local +Z onto south bank, local -X downstream
  const bankNormalYawDownstream = Math.atan2(0.4061, 0.9138) // Segment [-205,105] -> [-295,145]: local +Z onto south bank, local -X downstream
  const waterwheelConfigs: { x: number; z: number; rotY: number; radius: number }[] = [
    { x: -144.5, z: 105.0, rotY: bankNormalYawUpstream, radius: 5.4 },
    { x: -159.5, z: 110.8, rotY: bankNormalYawUpstream, radius: 4.8 },
    { x: -235.5, z: 141.5, rotY: bankNormalYawDownstream, radius: 5.2 },
  ]

  for (const cfg of waterwheelConfigs) {
    const wwGroup = new THREE.Group()
    wwGroup.name = 'ConNuocTayWaterwheel'
    wwGroup.position.set(cfg.x, RIVER_WATER_Y + cfg.radius - 0.85, cfg.z)
    wwGroup.rotation.y = cfg.rotY

    // Crossed timber A-frame support posts anchored into the shallow riverbed
    for (const sideZ of [-1.15, 1.15]) {
      for (const tilt of [-0.26, 0.26]) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.24, cfg.radius * 1.65, 6),
          pilingMat,
        )
        leg.position.set(Math.sin(tilt) * 1.4, -cfg.radius * 0.45, sideZ)
        leg.rotation.z = tilt
        leg.castShadow = true
        wwGroup.add(leg)
      }
    }

    // Heavy wooden hub (trục gỗ nhội)
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 3.1, 10), pilingMat)
    axle.rotation.x = Math.PI * 0.5
    wwGroup.add(axle)

    const wheelRotor = new THREE.Group()
    for (const rimZ of [-0.68, 0.68]) {
      const outerRim = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, 0.12, 6, 24), bambooMat)
      outerRim.position.z = rimZ
      wheelRotor.add(outerRim)
      const innerRim = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.radius * 0.72, 0.09, 6, 20),
        bambooMat,
      )
      innerRim.position.z = rimZ
      wheelRotor.add(innerRim)
    }

    const spokeCount = 16
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s * Math.PI * 2) / spokeCount
      const cosA = Math.cos(ang)
      const sinA = Math.sin(ang)

      // Radial + diagonally crossed bicycle-lattice bamboo spokes ("nang cọn đan chéo nhau")
      for (const rimZ of [-0.68, 0.68]) {
        const spoke = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.065, cfg.radius * 2, 5),
          bambooMat,
        )
        spoke.position.z = rimZ
        spoke.rotation.z = ang
        wheelRotor.add(spoke)
      }
      const crossSpoke = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.05, cfg.radius * 1.95, 5),
        bambooMat,
      )
      crossSpoke.rotation.set(0.14, 0, ang + 0.18)
      wheelRotor.add(crossSpoke)

      // Woven bamboo water paddle ("phên gạt nước đan nong mốt")
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 1.32), thatchSigMat)
      paddle.position.set(cosA * (cfg.radius - 0.35), sinA * (cfg.radius - 0.35), 0)
      paddle.rotation.z = ang
      wheelRotor.add(paddle)

      // 35-deg angled bamboo water-scoop tube ("ống bương múc nước")
      const scoopTube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6),
        bambooGreenMat,
      )
      scoopTube.position.set(cosA * cfg.radius, sinA * cfg.radius, 0.18)
      scoopTube.rotation.set(0.42, 0, ang + Math.PI * 0.5)
      wheelRotor.add(scoopTube)
    }
    wwGroup.add(wheelRotor)
    rotatingWaterwheels.push(wheelRotor)

    // Hollowed timber receiving trough at the top of the wheel ("máng gỗ nhội hứng nước")
    const receivingBox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 1.15), woodDeckMat)
    receivingBox.position.set(0, cfg.radius - 0.35, 1.25)
    wwGroup.add(receivingBox)

    // Elevated bamboo aqueduct flume ("máng nước tre / mương phai") extending 16.5m perpendicularly onto the green riverbank
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 16.5), bambooGreenMat)
    trough.position.set(0.0, cfg.radius - 0.62, 9.2)
    trough.rotation.x = 0.035
    trough.castShadow = true
    wwGroup.add(trough)

    // Animated water stream flowing inside the bamboo aqueduct flume + pouring splash at top crest
    const aqueductWater = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 16.2), spillwayFlowMat)
    aqueductWater.position.set(0.0, cfg.radius - 0.38, 9.2)
    aqueductWater.rotation.x = 0.035
    wwGroup.add(aqueductWater)

    const crestSplash = new THREE.Sprite(mistSpriteMat)
    crestSplash.position.set(-0.35, cfg.radius - 0.05, 0.85)
    crestSplash.scale.set(2.2, 1.8, 1)
    wwGroup.add(crestSplash)
    wheelSplashSprites.push({
      sprite: crestSplash,
      baseY: cfg.radius - 0.05,
      phase: rotatingWaterwheels.length * 1.1,
    })

    // Crossed X-frame bamboo trestle supports ("giá đỡ chữ X bằng tre") anchored deep into the riverbank
    for (const stiltZ of [4.5, 9.5, 14.5]) {
      for (const tiltX of [-0.18, 0.18]) {
        const tStilt = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.15, cfg.radius * 2.25, 6),
          bambooMat,
        )
        tStilt.position.set(Math.sin(tiltX) * 0.65, -0.85, stiltZ)
        tStilt.rotation.z = tiltX
        wwGroup.add(tStilt)
      }
    }

    signaturesGroup.add(wwGroup)
  }

  // 6d. Cổng Chào Huyện Nà Hang (3-Bay Tam Quan Highland Welcome Arch Gate on Quốc lộ 279 — 5-Sample Reference Synthesis)
  const welcomeGate = new THREE.Group()
  welcomeGate.name = 'CongChaoNaHangArchGate'
  const gateX = 10
  const gateZ = 165
  const gateY = sampler.getWalkableSurfaceHeight(gateX, gateZ)
  welcomeGate.position.set(gateX, gateY, gateZ)
  welcomeGate.rotation.y = Math.atan2(90, -20)

  // Main roadway pillars (±7.6m) + outer Tam Quan side pedestrian arch pillars (±11.2m) with deep sub-bases
  for (const sideX of [-7.6, 7.6]) {
    const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(2.5, 9.2, 2.5), bridgeStoneMat)
    stoneBase.position.set(sideX, -1.5, 0)
    stoneBase.castShadow = true
    welcomeGate.add(stoneBase)

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 9.0, 8), hoistRedMat)
    pillar.position.set(sideX, 6.0, 0)
    pillar.castShadow = true
    welcomeGate.add(pillar)

    const goldRing = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.65, 8), goldTrimMat)
    goldRing.position.set(sideX, 8.6, 0)
    welcomeGate.add(goldRing)
  }

  for (const outerX of [-11.2, 11.2]) {
    const sideBase = new THREE.Mesh(new THREE.BoxGeometry(1.9, 8.6, 1.9), bridgeStoneMat)
    sideBase.position.set(outerX, -1.8, 0)
    welcomeGate.add(sideBase)

    const sidePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 6.4, 8), hoistRedMat)
    sidePillar.position.set(outerX, 4.5, 0)
    sidePillar.castShadow = true
    welcomeGate.add(sidePillar)

    const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.85, 0.95), hoistRedMat)
    sideBeam.position.set(outerX < 0 ? -9.4 : 9.4, 6.8, 0)
    welcomeGate.add(sideBeam)

    const sideRoof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.65, 2.6), clayRoofSigMat)
    sideRoof.position.set(outerX < 0 ? -9.4 : 9.4, 7.5, 0)
    welcomeGate.add(sideRoof)
  }

  // Main crossbeam frieze board, golden plaque, central Cọc Vài / Phượng Hoàng medallion & upturned roofs
  const friezeBeam = new THREE.Mesh(new THREE.BoxGeometry(17.6, 1.5, 1.25), hoistRedMat)
  friezeBeam.position.set(0, 9.4, 0)
  friezeBeam.castShadow = true
  welcomeGate.add(friezeBeam)

  const goldPlaque = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.9, 1.36), goldTrimMat)
  goldPlaque.position.set(0, 9.4, 0)
  welcomeGate.add(goldPlaque)

  const emblemDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.35, 16), goldTrimMat)
  emblemDisc.rotation.x = Math.PI * 0.5
  emblemDisc.position.set(0, 10.6, 0.65)
  welcomeGate.add(emblemDisc)

  const lowerRoof = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.85, 3.6), clayRoofSigMat)
  lowerRoof.position.set(0, 10.4, 0)
  lowerRoof.castShadow = true
  welcomeGate.add(lowerRoof)

  // Upturned dragon-tail roof tips (đầu đao cong)
  for (const tipX of [-9.8, 9.8]) {
    const eaveHorn = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.8, 4), clayRoofSigMat)
    eaveHorn.position.set(tipX, 11.1, 0)
    eaveHorn.rotation.z = tipX < 0 ? 0.55 : -0.55
    welcomeGate.add(eaveHorn)
  }

  const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(8.4, 2.5, 4), clayRoofSigMat)
  upperRoof.rotation.y = Math.PI * 0.25
  upperRoof.scale.set(1.45, 1.0, 0.52)
  upperRoof.position.set(0, 11.8, 0)
  upperRoof.castShadow = true
  welcomeGate.add(upperRoof)

  for (const lx of [-5.2, -2.2, 2.2, 5.2]) {
    const gLantern = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), lanternMat)
    gLantern.scale.set(0.9, 1.25, 0.9)
    gLantern.position.set(lx, 8.2, 0)
    welcomeGate.add(gLantern)
  }
  signaturesGroup.add(welcomeGate)

  // 6e. Biển Chỉ Dẫn Gỗ Khắc Chữ Vùng Cao (Carved Timber & Thatch Trail Signposts at Key Junctions)
  const signpostCoords: [number, number, number][] = [
    [130, 128, 0.45],
    [-222, -216, 0.78],
    [-174, 152, -0.55],
  ]
  for (const [sx, sz, sRot] of signpostCoords) {
    const spGroup = new THREE.Group()
    spGroup.name = 'HighlandTrailSignpost'
    const sy = sampler.getTerrainHeight(sx, sz)
    spGroup.position.set(sx, sy, sz)
    spGroup.rotation.y = sRot

    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 0.9, 6), bridgeStoneMat)
    sBase.position.y = 0.45
    spGroup.add(sBase)

    const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.8, 6), pilingMat)
    sPost.position.y = 2.1
    sPost.castShadow = true
    spGroup.add(sPost)

    const arrow1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.48, 0.14), woodDeckMat)
    arrow1.position.set(0.55, 3.1, 0)
    spGroup.add(arrow1)

    const arrow2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.44, 0.14), woodDeckMat)
    arrow2.position.set(-0.45, 2.45, 0)
    arrow2.rotation.y = 0.55
    spGroup.add(arrow2)

    const sRoof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.85, 6), thatchSigMat)
    sRoof.position.y = 4.15
    spGroup.add(sRoof)

    signaturesGroup.add(spGroup)
  }

  marinaGroup.add(signaturesGroup)
  group.add(marinaGroup)

  return {
    group,
    waterHandle: {
      update: (
        elapsedSec: number,
        waveMultiplier = 1.0,
        skyHorizonColor?: THREE.Color,
        skyZenithColor?: THREE.Color,
        sunDir?: THREE.Vector3,
      ) => {
        sharedTime.value = elapsedSec
        sharedWaveScale.value = waveMultiplier
        if (skyHorizonColor) sharedSkyHorizon.value.copy(skyHorizonColor)
        if (skyZenithColor) sharedSkyZenith.value.copy(skyZenithColor)
        if (sunDir) sharedSunDir.value.copy(sunDir)

        // Animate billowing spillway mist puffs
        for (const item of mistPuffs) {
          const wave = Math.sin(elapsedSec * 2.2 + item.phase)
          item.mesh.position.y = item.basePos.y + wave * 1.2
          item.mesh.position.x = item.basePos.x - Math.abs(wave) * 1.8
          const s = item.baseScale * (0.94 + 0.12 * Math.sin(elapsedSec * 1.7 + item.phase))
          item.mesh.scale.set(s, s * 0.72, 1.0)
        }

        // Animate 3D spillway spray particles rising and resetting
        const posAttr = sprayGeom.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < sprayCount; i++) {
          let py = posAttr.getY(i) + 0.14
          let px = posAttr.getX(i) - 0.06
          if (py > 24.0) {
            py = 4.8 + (i % 5) * 0.8
            px = -24.0 - (i % 10) * 1.1
          }
          posAttr.setX(i, px)
          posAttr.setY(i, py)
        }
        posAttr.needsUpdate = true

        // Animate tourist boats bobbing on the reservoir waves + pulsing wake rings
        const boatWaveAmp = Math.min(2.1, Math.max(0.7, waveMultiplier))
        for (const b of animatedBoats) {
          b.group.position.y = b.baseY + Math.sin(elapsedSec * 2.1 + b.phase) * 0.22 * boatWaveAmp
          b.group.rotation.x = Math.sin(elapsedSec * 1.6 + b.phase) * 0.032 * boatWaveAmp
          b.group.rotation.z = Math.cos(elapsedSec * 1.9 + b.phase) * 0.038 * boatWaveAmp
          if (b.cruising) {
            const drift = Math.sin(elapsedSec * 0.35 + b.phase) * 8.5
            b.group.position.x = b.baseX + Math.sin(b.rot) * drift
            b.group.position.z = b.baseZ + Math.cos(b.rot) * drift
          }
          const wakeScale = 1.0 + 0.18 * Math.sin(elapsedSec * 2.8 + b.phase)
          b.wakeRing.scale.set(wakeScale, wakeScale, 1.0)
        }

        // Rotate Cọn Nước Tày bamboo irrigation waterwheels in the physically driven downstream direction (dφ/dt < 0):
        // Bottom submerged paddles (y = -R) move downstream (-X) with the Sông Gâm current, lifting filled scoop tubes
        // up the downstream (-X) arc to pour into the top receiving trough (y = +R)
        for (let w = 0; w < rotatingWaterwheels.length; w++) {
          rotatingWaterwheels[w].rotation.z = -elapsedSec * 0.68 - w * 0.8
        }
        for (const sp of wheelSplashSprites) {
          sp.sprite.position.y = sp.baseY + Math.sin(elapsedSec * 6.5 + sp.phase) * 0.18
          const s = 2.0 + Math.sin(elapsedSec * 5.2 + sp.phase) * 0.35
          sp.sprite.scale.set(s, s * 0.82, 1)
        }
      },
    },
  }
}
