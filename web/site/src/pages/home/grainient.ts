import { Mount } from "effect/ui";

import { animate } from "./animate.ts";

/**
 * The landing page's moving gradient, a fragment shader over the whole canvas. Its colours are
 * dark enough for white display type (4.5:1 or more on the lightest); `.hero-ground` paints
 * them as a still gradient until the shader draws, and where WebGL is unavailable.
 */

const vertexShader = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const fragmentShader = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time;
out vec4 color;

const vec3 LIGHT = vec3(${[0x6d, 0x5c, 0xff].map((channel) => (channel / 255).toFixed(4)).join()});
const vec3 MIDDLE = vec3(${[0x2b, 0x2f, 0x8f].map((channel) => (channel / 255).toFixed(4)).join()});
const vec3 DARK = vec3(${[0x0e, 0x11, 0x16].map((channel) => (channel / 255).toFixed(4)).join()});

mat2 rotate(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(2127.1, 81.17)), dot(p, vec2(1269.5, 283.37)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(dot(hash(i), f), dot(hash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y);
  return 0.5 + 0.5 * n;
}

void main() {
  float t = time * 0.3;
  float ratio = resolution.x / resolution.y;
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = (uv - 0.5) / 0.9;

  float degree = noise(vec2(t * 0.1, p.x * p.y) * 2.0);
  p.y /= ratio;
  p *= rotate(radians((degree - 0.5) * 500.0 + 180.0));
  p.y *= ratio;
  p.x += sin(p.y * 5.0 + t * 2.0) / 50.0;
  p.y += sin(p.x * 7.5 + t * 2.0) / 25.0;

  float across = smoothstep(-0.35, 0.25, p.x);
  vec3 c = mix(mix(DARK, MIDDLE, across), mix(MIDDLE, LIGHT, across), smoothstep(0.55, -0.35, p.y));
  c += (fract(sin(dot(uv * 2.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.1;
  color = vec4(clamp((c - 0.5) * 1.5 + 0.5, 0.0, 1.0), 1.0);
}
`;

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (shader !== null) {
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
  }
  return shader;
};

/** The canvas drawn by the shader, or nothing without WebGL 2 or when the shader won't link. */
const start = (canvas: HTMLCanvasElement) => {
  const gl = canvas.getContext("webgl2", { antialias: false });
  const program = gl?.createProgram() ?? null;
  const vertex = gl && compile(gl, gl.VERTEX_SHADER, vertexShader);
  const fragment = gl && compile(gl, gl.FRAGMENT_SHADER, fragmentShader);
  if (!gl || !program || !vertex || !fragment) {
    return undefined;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    return undefined;
  }
  gl.useProgram(program);
  // One triangle that covers the canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const resolution = gl.getUniformLocation(program, "resolution");
  const time = gl.getUniformLocation(program, "time");
  const started = performance.now();
  return {
    frame: (now: number) => {
      const scale = Math.min(window.devicePixelRatio, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(resolution, width, height);
      }
      gl.uniform1f(time, (now - started) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    // Browsers cap the live contexts on a page, and free one late without this.
    stop: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
};

export const Grainient = Mount.make("Grainient", {}, (canvas: HTMLCanvasElement) =>
  animate(canvas, () => start(canvas)),
);
