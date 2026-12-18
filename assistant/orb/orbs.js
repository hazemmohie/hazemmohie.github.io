/*  OrbKit — plain-JS renderers for the VoiceOrbs components used in the assistant.
 *  Upstream: https://github.com/amunozdev/voiceorbs — MIT, Copyright (c) 2026 Alexis Munoz.
 *  The shaders, the per-state parameter tables and the motion maths are copied
 *  verbatim from the upstream components; only the React wrapper is gone.
 */
(function (global) {
  'use strict';

  var KEYS = ['idle', 'connecting', 'listening', 'thinking', 'speaking', 'error', 'disabled'];

  function approach(cur, target, rate, dt) {
    return cur + (target - cur) * (1 - Math.exp(-rate * dt));
  }

  function stateRate(state) {
    if (state === 'idle' || state === 'disabled') return 5;
    if (state === 'error') return 10;
    return 14;
  }

  function createStateMix(initial) {
    var weights = {};
    KEYS.forEach(function (k) { weights[k] = k === initial ? 1 : 0; });
    return {
      weights: weights,
      update: function (state, dt) {
        var rate = stateRate(state);
        var total = 0;
        KEYS.forEach(function (k) {
          var target = k === state ? 1 : 0;
          var next = approach(weights[k], target, rate, dt);
          weights[k] = (target === 0 && next < 0.001) ? 0 : next;
          total += weights[k];
        });
        if (total > 0) KEYS.forEach(function (k) { weights[k] /= total; });
        return weights;
      }
    };
  }

  function blendStates(weights, table) {
    var out = {};
    KEYS.forEach(function (k) {
      var w = weights[k];
      if (w === 0) return;
      var row = table[k];
      Object.keys(row).forEach(function (param) {
        out[param] = (out[param] || 0) + row[param] * w;
      });
    });
    return out;
  }

  function wave(x) { return 0.5 - 0.5 * Math.cos(x); }

  function stateEnergy(state, t) {
    switch (state) {
      case 'listening': return 0.4 + 0.32 * wave(t * 17) + 0.18 * wave(t * 8.2 + 3);
      case 'speaking':  return 0.3 + 0.24 * wave(t * 12.4) + 0.16 * wave(t * 6 + 1.2);
      case 'thinking':  return 0.24 + 0.2 * wave(t * 4.8);
      case 'connecting':return 0.12 + 0.1 * wave(t * 3.2);
      case 'error':     return 0.2;
      default:          return 0;
    }
  }

  function blendEnergy(weights, t) {
    var e = 0;
    KEYS.forEach(function (k) { if (weights[k] > 0) e += weights[k] * stateEnergy(k, t); });
    return e;
  }

  function clamp01(v) { return Math.min(1, Math.max(0, v)); }

  function hexToRgb(hex) {
    var clean = hex.replace('#', '');
    var full = clean.length === 3 ? clean.split('').map(function (c) { return c + c; }).join('') : clean;
    var n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function toLinear(c) { var v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function toSrgb(v) { var c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; return Math.min(255, Math.max(0, c * 255)); }
  function mixRgb(a, b, t) {
    return [
      toSrgb(toLinear(a[0]) + (toLinear(b[0]) - toLinear(a[0])) * t),
      toSrgb(toLinear(a[1]) + (toLinear(b[1]) - toLinear(a[1])) * t),
      toSrgb(toLinear(a[2]) + (toLinear(b[2]) - toLinear(a[2])) * t)
    ];
  }
  function rotateHue(rgb, degrees) {
    var a = (degrees * Math.PI) / 180;
    var c = Math.cos(a), s = Math.sin(a), k = 1 / 3, q = Math.sqrt(k);
    var m0 = c + (1 - c) * k, m1 = k * (1 - c) - q * s, m2 = k * (1 - c) + q * s;
    var cl = function (v) { return Math.min(255, Math.max(0, v)); };
    var r = rgb[0], g = rgb[1], b = rgb[2];
    return [cl(r * m0 + g * m1 + b * m2), cl(r * m2 + g * m0 + b * m1), cl(r * m1 + g * m2 + b * m0)];
  }
  function muteRgb(rgb, amount) {
    var lum = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    return mixRgb(rgb, [lum, lum, lum], amount);
  }
  var WHITE = [255, 255, 255];
  function toUnit(c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; }
  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + Math.min(1, Math.max(0, a)).toFixed(3) + ')';
  }
  function buildPalette(from, to, mute) {
    var a = muteRgb(from, mute);
    var b = muteRgb(to, mute);
    var c = muteRgb(rotateHue(mixRgb(from, to, 0.35), -38), mute);
    var d = muteRgb(rotateHue(mixRgb(from, to, 0.65), 42), mute);
    var mid = mixRgb(a, b, 0.5);
    return {
      a: toUnit(a), b: toUnit(b), c: toUnit(c), d: toUnit(d),
      hi: toUnit(mixRgb(mid, WHITE, 0.82)),
      cool: toUnit(mixRgb(a, WHITE, 0.15)),
      warm: toUnit(mixRgb(d, WHITE, 0.1)),
      glow: toUnit(mid)
    };
  }

  var VERT = 'attribute vec2 aPos;\nvoid main() { gl_Position = vec4(aPos, 0.0, 1.0); }';

  function makeGL(canvas, frag, names, dprCap) {
    var gl = canvas.getContext('webgl', {
      alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power'
    });
    if (!gl) return null;
    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        if (global.console) global.console.error('[OrbKit]', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, frag);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    var loc = {};
    names.forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    return { gl: gl, loc: loc };
  }

  function fitCanvas(canvas, gl, size, dprCap) {
    var dpr = Math.min(global.devicePixelRatio || 1, dprCap || 2);
    var px = Math.max(1, Math.round(size * dpr));
    canvas.width = px;
    canvas.height = px;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    gl.viewport(0, 0, px, px);
    return { dpr: dpr, px: px };
  }

  /* ================================================================== *
   *  Siri Sheet — registry/orbe/siri-sheet
   * ================================================================== */

  var SHEET_TABLE = {
    idle:       { speed: 0.3,  warp: 0.52, ridge: 0.48, sharp: 0.9,  zoom: 0.94, exposure: 0.68, mute: 0.4,  glow: 0.12, rim: 0.55, hear: 0, voice: 0, fade: 1 },
    connecting: { speed: 0.5,  warp: 0.78, ridge: 0.72, sharp: 0.95, zoom: 0.97, exposure: 0.84, mute: 0.16, glow: 0.22, rim: 0.7,  hear: 0, voice: 0, fade: 1 },
    listening:  { speed: 0.55, warp: 0.66, ridge: 0.7,  sharp: 1,    zoom: 1,    exposure: 1.04, mute: 0,    glow: 0.3,  rim: 0.85, hear: 1, voice: 0, fade: 1 },
    thinking:   { speed: 1,    warp: 1,    ridge: 1,    sharp: 1,    zoom: 1,    exposure: 1,    mute: 0,    glow: 0.28, rim: 0.8,  hear: 0, voice: 0, fade: 1 },
    speaking:   { speed: 0.78, warp: 0.72, ridge: 0.9,  sharp: 1,    zoom: 1,    exposure: 0.96, mute: 0,    glow: 0.34, rim: 0.8,  hear: 0, voice: 1, fade: 1 },
    error:      { speed: 0.5,  warp: 0.7,  ridge: 0.8,  sharp: 1,    zoom: 0.98, exposure: 0.94, mute: 0,    glow: 0.3,  rim: 0.8,  hear: 0, voice: 0, fade: 1 },
    disabled:   { speed: 0,    warp: 0.42, ridge: 0.36, sharp: 0.88, zoom: 0.93, exposure: 0.42, mute: 0.92, glow: 0,    rim: 0.35, hear: 0, voice: 0, fade: 0.62 }
  };

  var SHEET_FRAG = [
'precision highp float;',
'uniform float uSize; uniform float uPhase; uniform float uLevel; uniform float uWarp;',
'uniform float uRidge; uniform float uSharp; uniform float uZoom; uniform float uExposure;',
'uniform float uGlow; uniform float uRim; uniform float uHear; uniform float uFade;',
'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uColC; uniform vec3 uColD;',
'uniform vec3 uHi; uniform vec3 uCool; uniform vec3 uWarm; uniform vec3 uGlowCol;',
'const float RAD = 0.86;',
'const float SOFT = 0.005;',
'float hash(vec2 p) {',
'  p = fract(p * vec2(123.34, 456.21));',
'  p += dot(p, p + 45.32);',
'  return fract(p.x * p.y);',
'}',
'float noise(vec2 p) {',
'  vec2 i = floor(p);',
'  vec2 f = fract(p);',
'  f = f * f * (3.0 - 2.0 * f);',
'  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),',
'             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
'}',
'float fbm(vec2 p) {',
'  float s = 0.0;',
'  float a = 0.5;',
'  for (int i = 0; i < 4; i++) {',
'    s += a * noise(p);',
'    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03;',
'    a *= 0.5;',
'  }',
'  return s / 0.9375;',
'}',
'vec2 band(vec2 q, float drift, float offset, float amp, float mainY, float env, float soft) {',
'  float y = amp * env * sin(q.x * 1.0 + drift + offset);',
'  float d = abs(q.y - y);',
'  float line = 0.018 / (sqrt(d * d + soft * soft) + 0.026);',
'  float bd = max(0.0, max(q.y - max(mainY, y), min(mainY, y) - q.y));',
'  float fillB = 0.014 / (bd * bd * 5.0 + 0.06);',
'  return vec2(line, fillB);',
'}',
'vec3 sheet(vec2 p, float t) {',
'  float scale = 0.74 + uZoom * 0.34;',
'  vec2 q = p / scale;',
'  vec2 w = vec2(fbm(q * 1.1 + vec2(0.0, t * 0.09)), fbm(q * 1.1 + vec2(7.7, -t * 0.07))) - 0.5;',
'  q += uWarp * 0.075 * w;',
'  float xn = q.x;',
'  float envB = cos(1.57079633 * min(abs(0.9 * xn), 1.0));',
'  float env = envB * envB;',
'  float low = 0.5 + 0.5 * cos(t * 0.37);',
'  float mid = 0.5 + 0.5 * sin(t * 0.51 + 1.2);',
'  float high = 0.5 + 0.5 * cos(t * 0.73 + 2.1);',
'  float drift = t * 2.4;',
'  float mainAmp = 0.1 + uRidge * 0.17 + low * 0.018;',
'  float bandAmp = mainAmp + mid * 0.025 + high * 0.018;',
'  float mainY = mainAmp * env * sin(q.x * 1.1 + drift);',
'  float sep = 1.85 + uWarp * 0.12 + mid * 0.28;',
'  float soft = 0.03 / max(uSharp, 0.2) + mid * 0.006;',
'  vec2 b0 = band(q, drift, -sep, bandAmp, mainY, env, soft);',
'  vec2 b1 = band(q, drift, -sep * 0.34, bandAmp, mainY, env, soft);',
'  vec2 b2 = band(q, drift, sep * 0.34, bandAmp, mainY, env, soft);',
'  vec2 b3 = band(q, drift, sep, bandAmp, mainY, env, soft);',
'  float w0 = b0.x + b0.y;',
'  float w1 = b1.x + b1.y;',
'  float w2 = b2.x + b2.y;',
'  float w3 = b3.x + b3.y;',
'  float total = w0 + w1 + w2 + w3;',
'  float d0 = w0 * w0;',
'  float d1 = w1 * w1;',
'  float d2 = w2 * w2;',
'  float d3 = w3 * w3;',
'  vec3 spectral = (uColA * d0 + uColC * d1 + uColB * d2 + uColD * d3) / max(d0 + d1 + d2 + d3, 0.0001);',
'  float energy = (1.0 - exp(-max(total - 0.12, 0.0) * 0.75)) * env;',
'  float md = abs(q.y - mainY);',
'  float core = exp(-md * md / (0.0028 / max(uSharp, 0.2))) * env;',
'  float haze = fbm(q * 1.6 + vec2(t * 0.05, -t * 0.03));',
'  vec3 atmos = mix(uColD, uColB, smoothstep(-0.7, 0.7, q.y)) * (0.012 + 0.022 * haze);',
'  atmos += mix(uColA, uColC, haze) * 0.035 * exp(-q.y * q.y * 7.0) * haze;',
'  vec3 col = atmos + spectral * energy * 1.14;',
'  col += uHi * core * (0.2 + 0.1 * low);',
'  col = col / (1.0 + col * 0.18);',
'  col = mix(col, uHi, 0.06 * smoothstep(0.15, 1.15, dot(p, vec2(-0.32, 0.78))));',
'  col *= 1.0 - 0.3 * smoothstep(-0.1, 1.2, dot(p, vec2(0.45, -0.62)));',
'  return col;',
'}',
'float profile(float t) {',
'  float d = clamp(t, 0.0, 1.0);',
'  return 1.0 - sqrt(max(1.0 - (1.0 - d) * (1.0 - d), 0.0));',
'}',
'float lobe(vec2 n, vec2 dir, float cut, float power) {',
'  return pow(clamp((dot(n, dir) - cut) / max(1.0 - cut, 0.001), 0.0, 1.0), power);',
'}',
'vec3 over(vec3 dst, vec3 src, float a) {',
'  float k = clamp(a, 0.0, 1.0);',
'  return src * k + dst * (1.0 - k);',
'}',
'void main() {',
'  vec2 uv = (gl_FragCoord.xy * 2.0 - uSize) / uSize;',
'  float r = length(uv);',
'  float ang = atan(uv.y, uv.x);',
'  float t = uPhase;',
'  float contour = uHear * uLevel * (0.011 * sin(ang * 3.0 + t * 1.9) + 0.006 * sin(ang * 5.0 - t * 1.3 + 1.7));',
'  float rad = RAD * (1.0 + contour);',
'  vec3 glowCol = uGlowCol * (0.6 + 0.4 * uHear * uLevel);',
'  float glowAmt = uGlow * (1.0 + 0.9 * uHear * uLevel);',
'  if (r > rad * (1.01 + SOFT)) {',
'    vec3 halo = glowCol * glowAmt * exp(-(r - rad) * 11.0) * (1.0 - smoothstep(rad, 0.995, r));',
'    halo = clamp(halo, 0.0, 1.0);',
'    gl_FragColor = vec4(halo, max(halo.r, max(halo.g, halo.b))) * uFade;',
'    return;',
'  }',
'  vec2 p = uv / rad;',
'  float pd = length(p);',
'  vec2 n = pd > 0.0001 ? p / pd : vec2(0.0);',
'  float edge = max(1.0 - pd, 0.0);',
'  float prof = pow(profile(edge / 0.3), 0.68);',
'  vec2 rp = p - n * prof * 0.5;',
'  vec3 fcol;',
'  if (prof > 0.002) {',
'    float split = 0.12 * prof;',
'    fcol = vec3(sheet(rp - n * split, t).r, sheet(rp, t).g, sheet(rp + n * split, t).b);',
'  } else {',
'    fcol = sheet(p, t);',
'  }',
'  float lum = dot(fcol, vec3(0.213, 0.715, 0.072));',
'  vec3 col = clamp(vec3(lum) + (fcol - vec3(lum)) * 1.18, 0.0, 1.0);',
'  float rimReact = uRim * (1.0 + 0.45 * uHear * uLevel);',
'  float surfW = 0.035 + 0.03 * uHear * uLevel;',
'  float surf = 1.0 - smoothstep(0.0, surfW, edge);',
'  float optical = pow(surf, 1.8);',
'  col = over(col, mix(uColA, uHi, 0.5) * 0.35, optical * 0.1 * rimReact);',
'  float coolS = lobe(n, normalize(vec2(0.84, 0.54)), 0.05, 1.6);',
'  float warmS = lobe(n, normalize(vec2(-0.62, -0.78)), 0.05, 1.8);',
'  float disp = optical * 0.5 * rimReact;',
'  col = over(col, uCool, disp * coolS);',
'  col = over(col, uWarm, disp * warmS);',
'  col *= 1.0 - optical * 0.12 * (0.15 + 0.85 * max(dot(n, vec2(0.45, -0.89)), 0.0));',
'  float key = optical * lobe(n, normalize(vec2(-0.68, 0.73)), 0.2, 2.8) * 0.6 * rimReact;',
'  float fillL = optical * lobe(n, normalize(vec2(0.74, -0.67)), 0.4, 3.6) * 0.4 * rimReact;',
'  col = over(col, mix(uHi, vec3(1.0), 0.35), key);',
'  col = over(col, mix(uColC, uHi, 0.55), fillL);',
'  col *= 1.0 - 0.4 * smoothstep(0.95, 1.0, pd);',
'  col += mix(uColA, uColB, 0.3 + 0.3 * sin(ang + t * 0.6)) * optical * 0.3 * uHear * uLevel;',
'  float spec = exp(-dot(p - vec2(-0.38, 0.46), p - vec2(-0.38, 0.46)) * 22.0);',
'  col += uHi * spec * 0.07 * uRim;',
'  float ballA = 1.0 - smoothstep(0.99 - SOFT, 1.01 + SOFT, pd);',
'  col = clamp(col * max(uExposure, 0.0), 0.0, 1.0) * ballA;',
'  float outside = smoothstep(rad - SOFT, rad + SOFT, r);',
'  col += glowCol * glowAmt * exp(-max(r - rad, 0.0) * 11.0) * (1.0 - smoothstep(rad, 0.995, r)) * outside;',
'  col = clamp(col, 0.0, 1.0);',
'  float a = clamp(max(ballA, max(col.r, max(col.g, col.b))), 0.0, 1.0);',
'  gl_FragColor = vec4(col, a) * uFade;',
'}'
  ].join('\n');;

  var SHEET_UNIFORMS = ['uSize', 'uPhase', 'uLevel', 'uWarp', 'uRidge', 'uSharp', 'uZoom', 'uExposure',
    'uGlow', 'uRim', 'uHear', 'uFade', 'uColA', 'uColB', 'uColC', 'uColD', 'uHi', 'uCool', 'uWarm', 'uGlowCol'];

  function createSheet(canvas, opts) {
    opts = opts || {};
    var from = hexToRgb(opts.from || '#82f4ff');
    var to = hexToRgb(opts.to || '#8e6cff');
    var g = makeGL(canvas, SHEET_FRAG, SHEET_UNIFORMS, 2);
    if (!g) return null;
    var gl = g.gl, loc = g.loc;
    var size = opts.size || 168;
    var fit = fitCanvas(canvas, gl, size, 2);
    gl.uniform1f(loc.uSize, fit.px);
    var motion = { sheet: 1.7 };

    return {
      type: 'gl',
      resize: function (next) {
        size = next;
        fit = fitCanvas(canvas, gl, size, 2);
        gl.uniform1f(loc.uSize, fit.px);
      },
      render: function (frame) {
        var p = blendStates(frame.weights, SHEET_TABLE);
        var level = clamp01(frame.level);
        var voice = p.voice * level;
        motion.sheet += frame.dt * p.speed * (1 + 0.7 * voice);
        var pal = buildPalette(from, to, clamp01(p.mute));
        gl.uniform1f(loc.uPhase, motion.sheet);
        gl.uniform1f(loc.uLevel, level);
        gl.uniform1f(loc.uWarp, p.warp * 3.2 + 0.85 * voice);
        gl.uniform1f(loc.uRidge, p.ridge + 0.35 * voice + 0.25 * p.hear * level);
        gl.uniform1f(loc.uSharp, p.sharp * 2.2);
        gl.uniform1f(loc.uZoom, p.zoom);
        gl.uniform1f(loc.uExposure, p.exposure * 1.9 * (1 + 0.12 * voice + 0.1 * p.hear * level));
        gl.uniform1f(loc.uGlow, p.glow * 0.45);
        gl.uniform1f(loc.uRim, p.rim);
        gl.uniform1f(loc.uHear, p.hear);
        gl.uniform1f(loc.uFade, p.fade);
        gl.uniform3f(loc.uColA, pal.a[0], pal.a[1], pal.a[2]);
        gl.uniform3f(loc.uColB, pal.b[0], pal.b[1], pal.b[2]);
        gl.uniform3f(loc.uColC, pal.c[0], pal.c[1], pal.c[2]);
        gl.uniform3f(loc.uColD, pal.d[0], pal.d[1], pal.d[2]);
        gl.uniform3f(loc.uHi, pal.hi[0], pal.hi[1], pal.hi[2]);
        gl.uniform3f(loc.uCool, pal.cool[0], pal.cool[1], pal.cool[2]);
        gl.uniform3f(loc.uWarm, pal.warm[0], pal.warm[1], pal.warm[2]);
        gl.uniform3f(loc.uGlowCol, pal.glow[0], pal.glow[1], pal.glow[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  /* ================================================================== *
   *  Siri Wave Line — registry/orbe/siri-wave-line (canvas 2D)
   * ================================================================== */

  var CURVES = 4;
  var SAMPLES = 120;
  var X_RANGE = 2;

  var WAVE_PARAMS = {
    idle:       { amp: 0.035, ampLevel: 0,    freq: 1.6, freqLevel: 0,   flow: 0.7, spread: 0.35, width: 1.5,  wobble: 0.35, jitter: 0,   line: 0.6,  dim: 1,    fill: 0.22, f0: 1, f1: 0.7,  f2: 0.5,  f3: 0.35 },
    connecting: { amp: 0.26,  ampLevel: 0.05, freq: 2.6, freqLevel: 0,   flow: 1.4, spread: 0,    width: 0.5,  wobble: 0.1,  jitter: 0,   line: 0.45, dim: 0.92, fill: 0.28, f0: 1, f1: 0.3,  f2: 0.18, f3: 0.1 },
    listening:  { amp: 0.06,  ampLevel: 0.5,  freq: 2.6, freqLevel: 1.6, flow: 2.4, spread: 0.55, width: 1,    wobble: 0.3,  jitter: 0,   line: 0.35, dim: 1,    fill: 0.26, f0: 1, f1: 0.8,  f2: 0.65, f3: 0.5 },
    thinking:   { amp: 0.22,  ampLevel: 0.05, freq: 3.4, freqLevel: 0,   flow: 2,   spread: 0,    width: 0.5,  wobble: 0.15, jitter: 0,   line: 0.4,  dim: 1,    fill: 0.28, f0: 1, f1: 0.85, f2: 0.7,  f3: 0.55 },
    speaking:   { amp: 0.06,  ampLevel: 0.6,  freq: 2.8, freqLevel: 3.2, flow: 3.4, spread: 1,    width: 1.05, wobble: 0.3,  jitter: 0,   line: 0.25, dim: 1,    fill: 0.3,  f0: 1, f1: 0.9,  f2: 0.8,  f3: 0.7 },
    error:      { amp: 0.13,  ampLevel: 0,    freq: 7.5, freqLevel: 0,   flow: 4,   spread: 0.2,  width: 0.55, wobble: 0,    jitter: 0.8, line: 0.45, dim: 1,    fill: 0.3,  f0: 1, f1: 0.8,  f2: 0.6,  f3: 0.45 },
    disabled:   { amp: 0.006, ampLevel: 0,    freq: 1.2, freqLevel: 0,   flow: 0.2, spread: 0.2,  width: 1.8,  wobble: 0,    jitter: 0,   line: 0.35, dim: 0.45, fill: 0.15, f0: 1, f1: 0.3,  f2: 0.2,  f3: 0.1 }
  };

  var BASE_CENTER = [-0.35, 0.4, 0.05, -0.7];
  var FREQ_MUL = [1, 1.3, 0.75, 1.55];
  var FLOW_MUL = [1, 1.2, 0.85, 1.4];
  var WOBBLE_RATE = [1.3, 1.7, 2.1, 1.1];
  var WAVE_SEED = [0.3, 2.1, 4.2, 5.4];
  var BLACK = [0, 0, 0];

  function createWaveLine(canvas, opts) {
    opts = opts || {};
    var from = hexToRgb(opts.from || '#22d3ee');
    var to = hexToRgb(opts.to || '#e879f9');
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var size = opts.size || 168;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var cy = size / 2;
    var pad = size * 0.04;
    var halfH = size * 0.5;
    var unit = size / 168;
    var xs = new Float32Array(SAMPLES);
    var xn = new Float32Array(SAMPLES);
    var edge = new Float32Array(SAMPLES);
    var ys = new Float32Array(SAMPLES);
    for (var j = 0; j < SAMPLES; j += 1) {
      var u = j / (SAMPLES - 1);
      xs[j] = pad + u * (size - pad * 2);
      xn[j] = (u * 2 - 1) * X_RANGE;
      var e = 1 - (u * 2 - 1) * (u * 2 - 1);
      edge[j] = e * e;
    }

    var ampS = new Float32Array(CURVES);
    var centerS = new Float32Array(CURVES);
    var phs = new Float32Array(CURVES);
    for (var i = 0; i < CURVES; i += 1) {
      centerS[i] = BASE_CENTER[i] * 0.35;
      phs[i] = WAVE_SEED[i];
    }
    var factors = new Float32Array(CURVES);
    var fillStr = ['', '', '', ''];
    var glowGrad = [null, null, null, null];
    var lineGrad = [null, null, null, null];
    var baseGrad = null;
    var freqS = WAVE_PARAMS.idle.freq;
    var first = true;

    function edgeGradient(c) {
      var gr = ctx.createLinearGradient(pad, 0, size - pad, 0);
      gr.addColorStop(0, rgba(c, 0));
      gr.addColorStop(0.18, rgba(c, 0.55));
      gr.addColorStop(0.5, rgba(c, 1));
      gr.addColorStop(0.82, rgba(c, 0.55));
      gr.addColorStop(1, rgba(c, 0));
      return gr;
    }

    var palette = [from, to, mixRgb(from, to, 0.5), mixRgb(mixRgb(from, to, 0.25), WHITE, 0.2)];
    for (var k = 0; k < CURVES; k += 1) {
      fillStr[k] = rgba(palette[k], 1);
      glowGrad[k] = edgeGradient(palette[k]);
      lineGrad[k] = edgeGradient(mixRgb(palette[k], WHITE, 0.3));
    }
    baseGrad = edgeGradient(mixRgb(from, to, 0.5));

    return {
      type: 'canvas2d',
      resize: function (next) { size = next; },
      render: function (frame) {
        var p = blendStates(frame.weights, WAVE_PARAMS);
        var snap = first;
        first = false;
        var dPhase = frame.dt;
        var level = clamp01(frame.level);

        var targetFreq = p.freq + p.freqLevel * level;
        freqS = snap ? targetFreq : approach(freqS, targetFreq, 6, frame.dt);
        factors[0] = p.f0; factors[1] = p.f1; factors[2] = p.f2; factors[3] = p.f3;

        var baseAmp = p.amp + p.ampLevel * level;
        var thinkT = frame.phase * 1.3;
        var sweep = Math.sin(frame.phase * 0.8) * 1.3;

        for (var i = 0; i < CURVES; i += 1) {
          var target = baseAmp * factors[i];
          var rate = target > ampS[i] ? 12 : 5;
          ampS[i] = snap ? target : approach(ampS[i], target, rate, frame.dt);
          var center = p.spread * BASE_CENTER[i] + frame.weights.thinking * Math.sin(thinkT + i * 1.35) * 1.2 + frame.weights.connecting * sweep;
          centerS[i] = snap ? center : approach(centerS[i], center, 10, frame.dt);
          phs[i] += dPhase * p.flow * FLOW_MUL[i];
        }

        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, size, size);

        var dim = p.dim;
        if (baseGrad) {
          ctx.globalAlpha = clamp01(p.line * dim);
          ctx.fillStyle = baseGrad;
          ctx.fillRect(pad, cy - 0.5 * unit, size - pad * 2, unit);
        }

        ctx.globalCompositeOperation = 'lighter';
        for (var c2 = CURVES - 1; c2 >= 0; c2 -= 1) {
          var wob = 1 - p.wobble * (0.5 + 0.5 * Math.sin(frame.phase * WOBBLE_RATE[c2] + WAVE_SEED[c2]));
          var jit = 1 + p.jitter * (0.6 * Math.sin(frame.phase * 31 + c2 * 1.7) + 0.4 * Math.sin(frame.phase * 47 + c2 * 2.9));
          var amp = ampS[c2] * wob * jit * halfH;
          if (amp < 0.05) continue;
          var width = Math.max(0.2, p.width);
          var cc = centerS[c2];
          var fk = freqS * FREQ_MUL[c2];
          var ph = phs[c2];
          for (var s = 0; s < SAMPLES; s += 1) {
            var uu = (xn[s] - cc) / width;
            var u4 = uu * uu * uu * uu;
            var env = 2 / (2 + u4);
            ys[s] = amp * env * env * edge[s] * Math.sin(fk * xn[s] - ph);
          }
          ctx.beginPath();
          ctx.moveTo(xs[0], cy - ys[0]);
          for (var a = 1; a < SAMPLES; a += 1) ctx.lineTo(xs[a], cy - ys[a]);
          for (var b = SAMPLES - 1; b >= 0; b -= 1) ctx.lineTo(xs[b], cy + ys[b]);
          ctx.closePath();

          ctx.globalAlpha = clamp01(p.fill * dim);
          ctx.fillStyle = fillStr[c2];
          ctx.fill();

          ctx.globalAlpha = clamp01(0.14 * dim);
          ctx.strokeStyle = glowGrad[c2];
          ctx.lineWidth = 4.5 * unit;
          ctx.stroke();

          ctx.globalAlpha = clamp01(0.85 * dim);
          ctx.strokeStyle = lineGrad[c2];
          ctx.lineWidth = 1.1 * unit;
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    };
  }

  /* ================================================================== *
   *  Aura Field — registry/orbe/aura-field
   * ================================================================== */

  var AURA_TABLE = {
    idle:       { speed: 10, scale: 0.24, thick: 0.05,  warp: 0.055, brightLo: 1,   brightHi: 1,   shimmer: 0,   sweepRate: 0.6, desat: 0 },
    connecting: { speed: 14, scale: 0.22, thick: 0.045, warp: 0.04,  brightLo: 0.9, brightHi: 0.9, shimmer: 1,   sweepRate: 1.3, desat: 0 },
    listening:  { speed: 20, scale: 0.3,  thick: 0.058, warp: 0.1,   brightLo: 1.5, brightHi: 2,   shimmer: 0,   sweepRate: 0.8, desat: 0 },
    thinking:   { speed: 30, scale: 0.27, thick: 0.05,  warp: 0.14,  brightLo: 0.5, brightHi: 2.5, shimmer: 0.6, sweepRate: 2.8, desat: 0 },
    speaking:   { speed: 70, scale: 0.2,  thick: 0.06,  warp: 0.12,  brightLo: 1.6, brightHi: 1.6, shimmer: 0,   sweepRate: 1,   desat: 0 },
    error:      { speed: 25, scale: 0.24, thick: 0.058, warp: 0.18,  brightLo: 1.4, brightHi: 1.4, shimmer: 0,   sweepRate: 0.6, desat: 0 },
    disabled:   { speed: 0,  scale: 0.2,  thick: 0.04,  warp: 0.05,  brightLo: 0.5, brightHi: 0.5, shimmer: 0,   sweepRate: 0,   desat: 0.85 }
  };

  var SPEED_UNIT = 0.02;
  var PULSE_HALF_PERIOD = 0.35;
  var RADIUS_BASE = 0.26;
  var RADIUS_GAIN = 1.05;
  var SPEAK_SCALE_GAIN = 0.2;
  var BOUNCY_SPRING = { omega: (2 * Math.PI) / 1, zeta: 1 - 0.35 };
  var SMOOTH_SPRING = { omega: (2 * Math.PI) / 0.8, zeta: 1 };

  function stepSpring(spring, target, omega, zeta, dt) {
    if (dt <= 0) return;
    var x0 = spring.x - target;
    var v0 = spring.v;
    if (zeta < 1) {
      var wd = omega * Math.sqrt(1 - zeta * zeta);
      var decay = Math.exp(-zeta * omega * dt);
      var cos = Math.cos(wd * dt);
      var sin = Math.sin(wd * dt);
      var bb = (v0 + zeta * omega * x0) / wd;
      var x = decay * (x0 * cos + bb * sin);
      spring.x = target + x;
      spring.v = -zeta * omega * x + decay * wd * (bb * cos - x0 * sin);
      return;
    }
    var d2 = Math.exp(-omega * dt);
    var kk = v0 + omega * x0;
    spring.x = target + (x0 + kk * dt) * d2;
    spring.v = (v0 - omega * dt * kk) * d2;
  }

  function pingPong(t) {
    var p = t / PULSE_HALF_PERIOD;
    var leg = Math.floor(p);
    var f = p - leg;
    var eased = 1 - (1 - f) * (1 - f);
    return leg % 2 === 0 ? eased : 1 - eased;
  }

  var AURA_FRAG = `
precision highp float;

uniform float uRes;
uniform float uPhase;
uniform float uSweep;
uniform float uRadius;
uniform float uThick;
uniform float uWarp;
uniform float uBright;
uniform float uShimmer;
uniform float uDesat;
uniform vec3 uFrom;
uniform vec3 uTo;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uRes) / uRes;
  float r = length(p);
  float edge = 1.0 - smoothstep(0.8, 1.0, r);
  if (edge <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float a = atan(p.y, p.x);

  vec3 acc = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = uPhase * (1.0 + 0.35 * fi) + fi * 2.1;
    float amp1 = 0.6 + 0.8 * noise(vec2(ph * 0.35, fi * 7.3));
    float amp2 = 0.4 + 0.8 * noise(vec2(fi * 3.9, ph * 0.28 + 4.0));
    float n = 0.5 * amp1 * sin(3.0 * a + ph * 1.3)
      + 0.32 * amp2 * sin(5.0 * a - ph * 1.7 + fi * 2.0)
      + 0.22 * sin(2.0 * a + ph * 0.8 + fi);
    n *= 0.5;
    float rr = uRadius * (1.0 + n * uWarp * 2.2) + (fi - 1.0) * uThick * 0.9;
    float d = abs(r - rr);
    float w = uThick * (0.8 + 0.6 * abs(n));
    float band = exp(-(d * d) / (w * w));
    float bloom = exp(-d / (w * 2.6));
    float hue = 0.5 + 0.5 * sin(a + uPhase * 0.3 + fi * 1.4 + n * 3.0);
    vec3 c = mix(uFrom, uTo, smoothstep(0.1, 0.9, hue));
    float layer = i == 1 ? 1.0 : 0.55;
    acc += c * (band * 1.0 + bloom * 0.28) * layer;
    acc += mix(c, vec3(1.0), 0.45) * pow(band, 6.0) * 0.35 * layer;
  }

  float hollow = smoothstep(uRadius * 0.25, uRadius * 0.95, r);
  acc *= mix(0.1, 1.0, hollow);

  float sweep = pow(0.5 + 0.5 * cos(a - uSweep), 6.0);
  float sweep2 = pow(0.5 + 0.5 * cos(a - uSweep * 0.7 + 2.6), 10.0);
  acc *= 1.0 + uShimmer * (sweep * 1.5 + sweep2 * 0.8);

  acc *= uBright;

  float lum = dot(acc, vec3(0.299, 0.587, 0.114));
  acc = mix(acc, vec3(lum), uDesat);

  float peak = max(max(acc.r, acc.g), acc.b);
  vec3 hueKeep = acc * ((1.0 - exp(-peak * 1.3)) / max(peak, 1e-4));
  vec3 col = mix(hueKeep, 1.0 - exp(-acc * 1.3), 0.45);
  col *= edge;
  float alpha = clamp(max(max(col.r, col.g), col.b) * 1.25, 0.0, 1.0);
  col *= mix(1.0, 0.78, uDesat);
  gl_FragColor = vec4(col, alpha);
}
`;

  var AURA_UNIFORMS = ['uRes', 'uPhase', 'uSweep', 'uRadius', 'uThick', 'uWarp', 'uBright', 'uShimmer', 'uDesat', 'uFrom', 'uTo'];

  function createAura(canvas, opts) {
    opts = opts || {};
    var from = toUnit(hexToRgb(opts.from || '#34d399'));
    var to = toUnit(hexToRgb(opts.to || '#60a5fa'));
    var g = makeGL(canvas, AURA_FRAG, AURA_UNIFORMS, 2);
    if (!g) return null;
    var gl = g.gl, loc = g.loc;
    var size = opts.size || 168;
    var fit = fitCanvas(canvas, gl, size, 2);
    gl.clearColor(0, 0, 0, 0);
    gl.uniform1f(loc.uRes, fit.px);

    var motion = { phase: 0, sweep: 0, pulse: 0, spring: { x: AURA_TABLE.idle.scale, v: 0 } };

    return {
      type: 'gl',
      resize: function (next) {
        size = next;
        fit = fitCanvas(canvas, gl, size, 2);
        gl.uniform1f(loc.uRes, fit.px);
      },
      render: function (frame) {
        var p = blendStates(frame.weights, AURA_TABLE);
        var m = motion;
        var current = frame.state;
        var target = AURA_TABLE[current].scale;
        var cfg = current === 'listening' ? BOUNCY_SPRING : SMOOTH_SPRING;
        stepSpring(m.spring, target, cfg.omega, cfg.zeta, frame.dt);
        m.phase += frame.dt * p.speed * SPEED_UNIT;
        m.sweep += frame.dt * p.sweepRate;
        m.pulse += frame.dt;

        var pulse = pingPong(m.pulse);
        var bright = p.brightLo + (p.brightHi - p.brightLo) * pulse;
        var speak = frame.weights.speaking * frame.level;
        var scale = m.spring.x + SPEAK_SCALE_GAIN * speak;
        var radius = RADIUS_BASE + RADIUS_GAIN * scale;
        var thick = p.thick + 0.035 * speak;
        var warp = p.warp + 0.14 * speak + 0.04 * frame.weights.listening * frame.level;
        var shade = 0.5 + 0.42 * bright;

        gl.uniform1f(loc.uPhase, m.phase);
        gl.uniform1f(loc.uSweep, m.sweep);
        gl.uniform1f(loc.uRadius, radius);
        gl.uniform1f(loc.uThick, thick);
        gl.uniform1f(loc.uWarp, warp);
        gl.uniform1f(loc.uBright, shade);
        gl.uniform1f(loc.uShimmer, p.shimmer);
        gl.uniform1f(loc.uDesat, p.desat);
        gl.uniform3f(loc.uFrom, from[0], from[1], from[2]);
        gl.uniform3f(loc.uTo, to[0], to[1], to[2]);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  global.OrbKit = {
    KEYS: KEYS,
    approach: approach,
    createStateMix: createStateMix,
    blendStates: blendStates,
    stateEnergy: stateEnergy,
    blendEnergy: blendEnergy,
    clamp01: clamp01,
    createSheet: createSheet,
    createWaveLine: createWaveLine,
    createAura: createAura
  };
})(window);
