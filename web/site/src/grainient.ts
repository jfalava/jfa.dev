import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

/** One canvas behind the whole workspace. CSS tints both the shader and its still fallback. */

const vertexShader = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const fragmentShader = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time;
uniform vec3 accent;
uniform vec3 action;
uniform vec3 background;
out vec4 color;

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
  float along = 1.0 - smoothstep(-0.35, 0.55, p.y);
  float grain = 0.24 * (fract(sin(dot(uv * 2.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5);
  // Purple covers the ground; the gold is only a glow over it, so text keeps its contrast.
  vec3 ground = mix(background, accent, clamp(across + grain, 0.0, 1.0));
  color = vec4(mix(ground, action, 0.14 * clamp(along + grain, 0.0, 1.0)), 1.0);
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
  // Let the browser convert the brand's colour tokens to the shader's sRGB channels.
  const sample = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  if (!sample) {
    return undefined;
  }
  const palette = () => {
    const style = getComputedStyle(canvas);
    for (const name of ["accent", "action", "background"]) {
      sample.fillStyle = style.getPropertyValue(`--${name}`);
      sample.fillRect(0, 0, 1, 1);
      const rgb = sample.getImageData(0, 0, 1, 1).data;
      gl.uniform3fv(
        gl.getUniformLocation(program, name),
        Float32Array.from(rgb.subarray(0, 3), (channel) => channel / 255),
      );
    }
  };
  const started = performance.now();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let request = 0;
  const draw = (now: number) => {
    gl.uniform1f(time, (now - started) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!reduced.matches) {
      request = requestAnimationFrame(draw);
    }
  };
  const resize = () => {
    cancelAnimationFrame(request);
    const scale = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    draw(performance.now());
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  palette();
  const theme = new MutationObserver(() => {
    palette();
    if (reduced.matches) {
      draw(performance.now());
    }
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
  reduced.addEventListener("change", resize);
  return () => {
    theme.disconnect();
    observer.disconnect();
    reduced.removeEventListener("change", resize);
    cancelAnimationFrame(request);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
};

export const Grainient = Mount.make("Grainient", {}, (canvas: HTMLCanvasElement) =>
  Effect.acquireRelease(
    Effect.sync(() => start(canvas)),
    (stop) => Effect.sync(() => stop?.()),
  ).pipe(Effect.as(Component.noop)),
);
