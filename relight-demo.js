/* Volmean website: "3D Light" demo. Relights one crisp frame of the cat clip (Base Color + Normal + AO + Depth +
   Alpha packed into a single 3x2 WebP atlas) live in the browser with WebGL. */
(function () {
  "use strict";
  var root = document.getElementById("relightDemo");
  var canvas = root.querySelector("canvas");
  var stage = root.querySelector(".rl-stage");
  var dot = root.querySelector(".rl-dot");
  var coords = root.querySelector("#rlCoords");
  var keyDot = root.querySelector("#rlKeyDot");
  var rimDot = root.querySelector("#rlRimDot");
  var rimRow = root.querySelector("#rlRimRow");
  var rimOnInput = root.querySelector("#rlRimOn");
  var intInput = root.querySelector("#rlInt");
  var intVal = root.querySelector("#rlIntVal");
  var colorInput = root.querySelector("#rlColor");
  var depthZInput = root.querySelector("#rlDepthZ");
  var depthZVal = root.querySelector("#rlDepthZVal");
  var ambInput = root.querySelector("#rlAmb");
  var ambVal = root.querySelector("#rlAmbVal");
  var resetBtn = root.querySelector("#rlResetBtn");
  var fallback = root.querySelector(".rl-fallback");
  var gl = null;       // made when the demo comes near the screen
  var uniforms = {};
  var ready = false;
  var queued = false;

  // the same key / rim colours as the app's lighting presets
  var PRESETS = {
    studio: { amb: 0.28, key: "#fff2e0", keyI: 1.45, rim: "#c8e4ff", rimI: 0.95, x: 0.30, y: 0.26 },
    sunset: { amb: 0.20, key: "#ff9b54", keyI: 1.9, rim: "#638dff", rimI: 1.35, x: 0.16, y: 0.36 },
    neon: { amb: 0.14, key: "#ff3cac", keyI: 1.8, rim: "#00f0ff", rimI: 1.65, x: 0.20, y: 0.28 },
    moonlit: { amb: 0.16, key: "#9cc4ff", keyI: 1.35, rim: "#d8ebff", rimI: 1.1, x: 0.76, y: 0.18 },
    dramatic: { amb: 0.08, key: "#ffe6c7", keyI: 2.25, rim: "#ffffff", rimI: 1.55, x: 0.12, y: 0.30 }
  };
  var state = {
    preset: "studio",
    cel: false,
    x: 0.30,
    y: 0.26,
    keyCol: PRESETS.studio.key,
    keyI: PRESETS.studio.keyI,
    keyZ: 0.45,
    amb: PRESETS.studio.amb,
    rimOn: true
  };

  function setRangeFill(el) {
    var min = parseFloat(el.min) || 0;
    var max = parseFloat(el.max) || 1;
    var val = parseFloat(el.value) || 0;
    var pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    el.style.setProperty("--p", pct.toFixed(1) + "%");
  }

  function syncControls() {
    var p = PRESETS[state.preset];
    intInput.value = state.keyI.toFixed(2);
    setRangeFill(intInput);
    intVal.textContent = state.keyI.toFixed(2);
    colorInput.value = state.keyCol;
    depthZInput.value = state.keyZ.toFixed(2);
    setRangeFill(depthZInput);
    depthZVal.textContent = state.keyZ.toFixed(2);
    ambInput.value = state.amb.toFixed(2);
    setRangeFill(ambInput);
    ambVal.textContent = state.amb.toFixed(2);
    rimOnInput.checked = state.rimOn;
    rimRow.classList.toggle("is-off", !state.rimOn);
    keyDot.style.color = state.keyCol;
    rimDot.style.color = p.rim;
  }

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
    "  return smoothstep(0.175, 0.185, x) * 0.55 + smoothstep(0.635, 0.645, x) * 0.45;",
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
    "  dr = uCel > 0.5 ? smoothstep(0.435, 0.445, dr) : dr * dr * dr;",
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
  function noWebgl() { fallback.hidden = false; canvas.hidden = true; dot.hidden = true; }

  function setup() {
    gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false });
    if (!gl) { noWebgl(); return; }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { noWebgl(); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ["uAtlas", "uKeyPos", "uKeyCol", "uRimPos", "uRimCol", "uAmb", "uCel"].forEach(function (name) { uniforms[name] = gl.getUniformLocation(prog, name); });

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniforms.uAtlas, 0);

    var atlas = new Image();
    atlas.onload = function () {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas);
      ready = true;
      root.classList.add("is-ready");
      draw();
    };
    atlas.src = "./assets/demo/relight-cat.webp?v=5";
  }
  // The browser takes the graphics context away now and then (many tabs, a sleeping phone) and gives it back empty
  canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; });
  canvas.addEventListener("webglcontextrestored", setup);

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (c) { return Math.pow(c, 2.2); });
  }
  function scaled(hex, k) { return rgb(hex).map(function (c) { return c * k; }); }

  function showPosition() {
    var x = Math.round(state.x * 100), y = Math.round(state.y * 100);
    dot.style.left = state.x * 100 + "%";
    dot.style.top = state.y * 100 + "%";
    dot.style.setProperty("--dot", state.keyCol);
    coords.textContent = "X " + x + "% · Y " + y + "%";
    stage.setAttribute("aria-valuenow", x);
    stage.setAttribute("aria-valuetext", x + "% from the left, " + y + "% from the top");
  }

  function draw() {
    queued = false;
    showPosition();
    if (!ready) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    var p = PRESETS[state.preset];
    var kx = state.x - 0.5, ky = 0.5 - state.y;
    gl.uniform3f(uniforms.uKeyPos, kx * 2.2, ky * 2.2, state.keyZ);
    gl.uniform3fv(uniforms.uKeyCol, scaled(state.keyCol, state.keyI * 1.3));
    gl.uniform3f(uniforms.uRimPos, -Math.tanh(kx * 3.5) * 1.5, 0.6, -0.2);
    gl.uniform3fv(uniforms.uRimCol, scaled(p.rim, state.rimOn ? p.rimI : 0));
    gl.uniform1f(uniforms.uAmb, state.amb * 0.5);
    gl.uniform1f(uniforms.uCel, state.cel ? 1 : 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function redraw() { if (!queued) { queued = true; requestAnimationFrame(draw); } }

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

  function applyPreset(name) {
    state.preset = name;
    var p = PRESETS[name];
    state.x = p.x;
    state.y = p.y;
    state.keyCol = p.key;
    state.keyI = p.keyI;
    state.keyZ = 0.45;
    state.amb = p.amb;
    state.rimOn = true;
    syncControls();
    redraw();
  }

  root.querySelectorAll("[data-rl-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      var name = b.getAttribute("data-rl-preset");
      root.querySelectorAll("[data-rl-preset]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      applyPreset(name);
    });
  });
  root.querySelectorAll("[data-rl-style]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.cel = b.getAttribute("data-rl-style") === "cel";
      root.querySelectorAll("[data-rl-style]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      redraw();
    });
  });
  intInput.addEventListener("input", function () {
    state.keyI = parseFloat(intInput.value);
    syncControls();
    redraw();
  });
  colorInput.addEventListener("input", function () {
    state.keyCol = colorInput.value;
    syncControls();
    redraw();
  });
  depthZInput.addEventListener("input", function () {
    state.keyZ = parseFloat(depthZInput.value);
    syncControls();
    redraw();
  });
  ambInput.addEventListener("input", function () {
    state.amb = parseFloat(ambInput.value);
    syncControls();
    redraw();
  });
  rimOnInput.addEventListener("change", function () {
    state.rimOn = rimOnInput.checked;
    syncControls();
    redraw();
  });
  resetBtn.addEventListener("click", function () {
    applyPreset(state.preset);
  });
  syncControls();
  showPosition();
  window.addEventListener("resize", redraw);
  var near = new IntersectionObserver(function (entries) {
    if (!entries.some(function (en) { return en.isIntersecting; })) return;
    near.disconnect();
    setup();
  }, { rootMargin: "600px 0px" });
  near.observe(root);
})();
