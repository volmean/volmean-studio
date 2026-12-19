/* Volmean Studio site: "3D Light" demo. Relights the cat clip (Base Color + Normal + AO + Depth + Alpha packed into a
   single 3x2 atlas video for zero-desync frame timing) live in the browser with WebGL. */
(function () {
  "use strict";
  var root = document.getElementById("relightDemo");
  if (!root) return;
  var canvas = root.querySelector("canvas");
  var stage = root.querySelector(".rl-stage");
  var dot = root.querySelector(".rl-dot");
  var fallback = root.querySelector(".rl-fallback");
  var gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false });
  if (!gl) { fallback.hidden = false; canvas.hidden = true; dot.hidden = true; return; }

  // the same key / rim colours as the app's lighting presets
  var PRESETS = {
    studio: { amb: 0.28, key: "#fff2e0", keyI: 1.45, rim: "#c8e4ff", rimI: 0.95, x: 0.30, y: 0.26 },
    sunset: { amb: 0.20, key: "#ff9b54", keyI: 1.9, rim: "#638dff", rimI: 1.35, x: 0.16, y: 0.36 },
    neon: { amb: 0.14, key: "#ff3cac", keyI: 1.8, rim: "#00f0ff", rimI: 1.65, x: 0.20, y: 0.28 },
    moonlit: { amb: 0.16, key: "#9cc4ff", keyI: 1.35, rim: "#d8ebff", rimI: 1.1, x: 0.76, y: 0.18 },
    dramatic: { amb: 0.08, key: "#ffe6c7", keyI: 2.25, rim: "#ffffff", rimI: 1.55, x: 0.12, y: 0.30 }
  };
  var state = { preset: "studio", cel: false, x: 0.30, y: 0.26 };

  var VS = "attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }";
  var FS = [
    "precision mediump float;",
    "varying vec2 uv;",
    "uniform sampler2D uAtlas;",
    "uniform vec3 uKeyPos, uKeyCol, uRimPos, uRimCol;",
    "uniform float uAmb, uCel;",
    "vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }",
    "float band(float x){",
    "  if (uCel < 0.5) return pow(x, 1.3);",
    "  return smoothstep(0.16, 0.2, x) * 0.55 + smoothstep(0.62, 0.66, x) * 0.45;",
    "}",
    "void main(){",
    "  vec2 q = clamp(uv, 0.004, 0.996);",
    "  float qx = q.x / 3.0;",
    "  float qy = q.y * 0.5;",
    "  float a = texture2D(uAtlas, vec2(qx + 1.0 / 3.0, qy)).r;",
    "  if (a < 0.004) { gl_FragColor = vec4(0.0); return; }",
    "  vec3 base = lin(texture2D(uAtlas, vec2(qx, qy + 0.5)).rgb);",
    "  vec3 n = normalize(texture2D(uAtlas, vec2(qx + 1.0 / 3.0, qy + 0.5)).rgb * 2.0 - 1.0);",
    "  float ao = texture2D(uAtlas, vec2(qx + 2.0 / 3.0, qy + 0.5)).r;",
    "  float z = texture2D(uAtlas, vec2(qx, qy)).r * 0.35;",
    "  vec3 p = vec3(uv - 0.5, z);",
    "  vec3 lk = normalize(uKeyPos - p);",
    "  vec3 lr = normalize(uRimPos - p);",
    "  float dk = band(max(dot(n, lk), 0.0));",
    "  float dr = max(dot(n, lr), 0.0);",
    "  dr = uCel > 0.5 ? smoothstep(0.42, 0.46, dr) : dr * dr * dr;",
    "  vec3 amb = vec3(uAmb) * ao * (uCel > 0.5 ? vec3(0.78, 0.8, 1.0) : vec3(1.0));",
    "  vec3 light = amb + (uKeyCol * dk + uRimCol * dr * 1.2) * mix(1.0, ao, 0.35);",
    "  vec3 c = base * light;",
    "  c = c / (1.0 + c * 0.2);",
    "  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));",
    "  gl_FragColor = vec4(c * a, a);",
    "}"
  ].join("\n");

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  var prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fallback.hidden = false; canvas.hidden = true; dot.hidden = true; return; }
  gl.useProgram(prog);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  function U(name) { return gl.getUniformLocation(prog, name); }

  var tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U("uAtlas"), 0);

  var ready = false;
  var dirty = false;
  var visible = !("IntersectionObserver" in window);
  var motionPaused = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var lastVidTime = -1;
  var rafId = 0;

  // 1) Instant first paint from frame-0 poster atlas
  var poster = new Image();
  poster.onload = function () {
    if (lastVidTime < 0) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, poster);
      ready = true;
      root.classList.add("is-ready");
      draw();
    }
  };
  poster.src = "./assets/demo/relight-cat.webp?v=3";

  // 2) Single looping atlas video kept full-size in-viewport behind the canvas so browsers never suspend decoding
  var vid = document.createElement("video");
  vid.setAttribute("muted", "");
  vid.setAttribute("loop", "");
  vid.setAttribute("playsinline", "");
  vid.setAttribute("autoplay", "");
  vid.setAttribute("preload", "auto");
  vid.setAttribute("aria-hidden", "true");
  vid.muted = true;
  vid.loop = true;
  vid.playsInline = true;
  vid.preload = "auto";
  vid.style.cssText = "position:absolute;inset:0;width:100%;height:100%;opacity:0.01;pointer-events:none;object-fit:cover;";
  vid.src = "./assets/demo/relight-cat.mp4?v=3";
  stage.insertBefore(vid, canvas);
  vid.load();

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (c) { return Math.pow(c, 2.2); });
  }
  function scaled(hex, k) { return rgb(hex).map(function (c) { return c * k; }); }

  function draw() {
    dirty = false;
    if (!ready) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    var p = PRESETS[state.preset];
    var kx = state.x - 0.5, ky = 0.5 - state.y;
    gl.uniform3f(U("uKeyPos"), kx * 2.2, ky * 2.2, 0.45);
    gl.uniform3fv(U("uKeyCol"), scaled(p.key, p.keyI * 1.3));
    gl.uniform3f(U("uRimPos"), (kx < 0 ? 1 : -1) * 1.5, 0.6, -0.2);
    gl.uniform3fv(U("uRimCol"), scaled(p.rim, p.rimI));
    gl.uniform1f(U("uAmb"), p.amb * 0.5);
    gl.uniform1f(U("uCel"), state.cel ? 1 : 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    dot.style.left = (state.x * 100) + "%";
    dot.style.top = (state.y * 100) + "%";
    dot.style.setProperty("--dot", p.key);
    stage.setAttribute("aria-valuetext", "Light " + Math.round(state.x * 100) + "% from the left, " + Math.round(state.y * 100) + "% from the top");
  }

  var vfcId = 0;

  function uploadVideoFrame() {
    if (!visible || motionPaused || vid.readyState < 2) return false;
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, vid);
      lastVidTime = vid.currentTime;
      ready = true;
      root.classList.add("is-ready");
      return true;
    } catch (_) {
      return false;
    }
  }

  function onVideoFrame() {
    vfcId = 0;
    if (uploadVideoFrame()) draw();
    if (visible && !motionPaused && !vid.paused && vid.requestVideoFrameCallback) {
      vfcId = vid.requestVideoFrameCallback(onVideoFrame);
    }
  }

  function ensureVideoCallback() {
    if (vid.requestVideoFrameCallback && !vfcId && visible && !motionPaused && !vid.paused) {
      vfcId = vid.requestVideoFrameCallback(onVideoFrame);
    }
  }

  function tick() {
    rafId = 0;
    var uploaded = false;
    if (visible && !motionPaused && vid.readyState >= 2 && !vid.paused && vid.currentTime !== lastVidTime) {
      uploaded = uploadVideoFrame();
    }
    if (dirty || uploaded) draw();
    if (visible && !motionPaused && !vid.paused) {
      rafId = requestAnimationFrame(tick);
      ensureVideoCallback();
    }
  }

  function ensureLoop() {
    if (!rafId) rafId = requestAnimationFrame(tick);
    ensureVideoCallback();
  }

  function redraw() {
    dirty = true;
    ensureLoop();
  }

  function syncPlayback() {
    if (visible && !motionPaused) {
      var pr = vid.play();
      if (pr && pr.then) {
        pr.then(ensureLoop).catch(function () {});
      }
      ensureLoop();
    } else {
      vid.pause();
      if (vfcId && vid.cancelVideoFrameCallback) {
        vid.cancelVideoFrameCallback(vfcId);
        vfcId = 0;
      }
    }
  }

  vid.addEventListener("loadeddata", syncPlayback);
  vid.addEventListener("canplay", syncPlayback);
  vid.addEventListener("playing", ensureLoop);
  vid.addEventListener("play", ensureLoop);
  vid.addEventListener("timeupdate", ensureLoop);

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        visible = entry.isIntersecting;
        syncPlayback();
      });
    }, { threshold: 0.05 });
    io.observe(root);
  } else {
    syncPlayback();
  }

  document.addEventListener("volmean:motion", function (e) {
    motionPaused = !!(e.detail && e.detail.paused);
    syncPlayback();
  });

  function clamp(v) { return Math.max(0.02, Math.min(0.98, v)); }
  function moveTo(e) {
    var r = stage.getBoundingClientRect();
    state.x = clamp((e.clientX - r.left) / r.width);
    state.y = clamp((e.clientY - r.top) / r.height);
    redraw();
  }
  var dragging = false;
  stage.addEventListener("pointerdown", function (e) {
    dragging = true;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("is-dragging");
    if (visible && !motionPaused && vid.paused) syncPlayback();
    moveTo(e);
  });
  stage.addEventListener("pointermove", function (e) { if (dragging) moveTo(e); });
  function stop() { dragging = false; stage.classList.remove("is-dragging"); }
  stage.addEventListener("pointerup", stop);
  stage.addEventListener("pointercancel", stop);
  stage.addEventListener("keydown", function (e) {
    var step = e.shiftKey ? 0.1 : 0.03;
    var d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    state.x = clamp(state.x + d[0]);
    state.y = clamp(state.y + d[1]);
    redraw();
  });

  root.querySelectorAll("[data-rl-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.preset = b.getAttribute("data-rl-preset");
      var p = PRESETS[state.preset];
      state.x = p.x; state.y = p.y;
      root.querySelectorAll("[data-rl-preset]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      redraw();
    });
  });
  root.querySelectorAll("[data-rl-style]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.cel = b.getAttribute("data-rl-style") === "cel";
      root.querySelectorAll("[data-rl-style]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      redraw();
    });
  });
  window.addEventListener("resize", redraw);
})();
