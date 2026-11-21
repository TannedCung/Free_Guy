mergeInto(LibraryManager.library, {
  FreeGuyJS_EmitEvent: function (eventTypePtr, jsonPayloadPtr) {
    var eventType = UTF8ToString(eventTypePtr);
    var rawPayload = UTF8ToString(jsonPayloadPtr);
    var parsed = rawPayload;
    try {
      parsed = JSON.parse(rawPayload);
    } catch (_err) {
      // Keep string payload if not JSON
    }

    if (typeof window !== "undefined") {
      if (eventType === "unity_ready" && parsed && typeof parsed === "object" && !parsed.graphicsApi) {
        var api = "WebGL2";
        try {
          if (typeof Module !== "undefined" && (Module.gpuDevice || Module.preinitializedWebGPUDevice)) {
            api = "WebGPU";
          } else if (typeof Module !== "undefined" && Module.ctx) {
            api = "WebGL2";
          } else if (typeof navigator !== "undefined" && navigator.gpu) {
            api = "WebGPU";
          }
        } catch (_gErr) {}
        parsed.graphicsApi = api;
      }

      if (typeof window.dispatchEvent === "function") {
        var evtDetail = { type: eventType, payload: parsed };
        var dispatchAsync = function () {
          try {
            window.dispatchEvent(
              new CustomEvent("freeguy:unity-event", {
                detail: evtDetail
              })
            );
          } catch (_dErr) {}
        };
        // Defer event dispatch out of synchronous C# -> JS WASM stack frame to prevent SendMessage re-entrancy
        if (typeof window.setTimeout === "function") {
          window.setTimeout(dispatchAsync, 0);
        } else {
          dispatchAsync();
        }
      }
    }
  },

  FreeGuyJS_ConnectSimSocket: function (wsUrlPtr) {
    var wsUrl = UTF8ToString(wsUrlPtr);
    if (typeof window === "undefined") return;

    if (window.__freeGuySimSocket) {
      try {
        window.__freeGuySimSocket.close();
      } catch (_e) {}
      window.__freeGuySimSocket = null;
    }

    try {
      var ws = new WebSocket(wsUrl);
      window.__freeGuySimSocket = ws;
      ws.onmessage = function (ev) {
        if (window.__freeGuyUnityInstance && typeof ev.data === "string") {
          try {
            window.__freeGuyUnityInstance.SendMessage(
              "SimulationBridge",
              "OnWebSocketSyncFrame",
              ev.data
            );
          } catch (_wsErr) {}
        }
      };
    } catch (err) {
      console.warn("[FreeGuyWebBridge] WebSocket connection error:", err);
    }
  },

  FreeGuyJS_SendSimMessage: function (jsonMsgPtr) {
    var msg = UTF8ToString(jsonMsgPtr);
    if (
      typeof window !== "undefined" &&
      window.__freeGuySimSocket &&
      window.__freeGuySimSocket.readyState === 1
    ) {
      window.__freeGuySimSocket.send(msg);
    }
  },

  FreeGuyJS_CloseSimSocket: function () {
    if (typeof window !== "undefined" && window.__freeGuySimSocket) {
      try {
        window.__freeGuySimSocket.close();
      } catch (_e) {}
      window.__freeGuySimSocket = null;
    }
  },

  FreeGuyJS_UnlockWebAudio: function () {
    if (typeof window === "undefined") return;

    // 1. Resume Unity's internal Emscripten WEBAudio context if present
    try {
      var webaudio = typeof WEBAudio !== "undefined" ? WEBAudio : null;
      if (webaudio && webaudio.audioContext && webaudio.audioContext.state === "suspended") {
        webaudio.audioContext.resume();
      }
    } catch (_e) {}

    // 2. Self-initializing Browser WebAudio Soundscape + Tày Pentatonic Score + Coupled Workshop Foley Engine
    try {
      if (!window.__freeGuyEnsureWebAudio) {
        window.__freeGuyEnsureWebAudio = function () {
          if (window.__freeGuyWebAudioEngine) {
            return window.__freeGuyWebAudioEngine;
          }

          var isCapture = false;
          try {
            isCapture = window.location && window.location.search.indexOf("capture=1") !== -1;
          } catch (_ce) {}

          var pendingWs = window.__freeGuyPendingWorkshop || null;

          var state = {
            ctx: null,
            noiseBuf: null,
            masterGain: null,
            underwaterFilter: null,
            breezeGain: null,
            spillwayGain: null,
            spillwayFilter: null,
            musicGain: null,
            workshopGain: null,
            workshopOcclusionFilter: null,
            paddleStreamGain: null,
            paddleStreamFilter: null,
            bgmAudioEl: null,
            bgmPlayingAsset: false,
            activeBgmSrc: "",
            schedulerId: null,
            foleyTimerId: null,
            stepIndex: 0,
            unlocked: false,
            headless: false,
            mode: isCapture ? "muted" : (window.__freeGuyPendingMusicMode || "auto"),
            spillway01: 0.15,
            wind01: 0.35,
            submerged: false,
            diurnalCode: 1,
            workshopProximity01: pendingWs ? pendingWs.proximity01 : 0.0,
            sluice01: pendingWs ? pendingWs.sluice01 : 0.85,
            wheelSpeed01: pendingWs ? pendingWs.wheelSpeed01 : 0.85,
            cutawayOpen: pendingWs ? Boolean(pendingWs.cutawayOpen) : false,
            lastHammerStrikeCount: pendingWs ? pendingWs.hammerStrikeCount : -1,
            receivedAuthoritativeStrikes: false,
            wheelPhaseRad: 0.0,
            lastPaddleIdx: 0,
            lastSawStrokeIdx: 0,
            lastCamLobeIdx: 0
          };

          // Tày Hơi Nam / Tính Tẩu highland pentatonic frequencies (D4, F4, G4, A4, C5, D5, F5, G5, A5)
          var TAY_PENTATONIC_HZ = [293.66, 349.23, 392.00, 440.00, 523.25, 587.33, 698.46, 783.99, 880.00];
          var DAN_TINH_MOTIF = [0, 2, 3, 5, -1, 4, 3, 2, 0, -1, 1, 3, 4, 6, -1, -1];

          function resolveBgmUrl(mode, diurnalCode) {
            if (mode === "hat_then_dan_tinh") return "/assets/na_hang_audio/bgm/bgm_hat_then_dan_tinh.ogg";
            if (diurnalCode === 0) return "/assets/na_hang_audio/bgm/bgm_dawn_mist.ogg";
            if (diurnalCode === 2) return "/assets/na_hang_audio/bgm/bgm_sunset_hearth.ogg";
            if (diurnalCode === 3) return "/assets/na_hang_audio/bgm/bgm_night_starlight.ogg";
            return "/assets/na_hang_audio/bgm/bgm_day_terraces.ogg";
          }

          function isMuted() {
            return isCapture || state.mode === "muted" || state.mode === "off";
          }

          function pluckDanTinh(ctx, dest, freqHz, velocity) {
            var now = ctx.currentTime;
            var oscBody = ctx.createOscillator();
            var oscHarm = ctx.createOscillator();
            var bodyFilter = ctx.createBiquadFilter();
            var env = ctx.createGain();

            oscBody.type = "triangle";
            oscBody.frequency.setValueAtTime(freqHz, now);
            oscHarm.type = "sine";
            oscHarm.frequency.setValueAtTime(freqHz * 2.0, now);

            bodyFilter.type = "lowpass";
            bodyFilter.frequency.setValueAtTime(Math.min(1850, freqHz * 3.1), now);
            bodyFilter.Q.setValueAtTime(1.35, now);

            var harmGain = ctx.createGain();
            harmGain.gain.setValueAtTime(0.28, now);

            env.gain.setValueAtTime(0.0001, now);
            env.gain.linearRampToValueAtTime(velocity, now + 0.014);
            env.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);

            oscBody.connect(bodyFilter);
            oscHarm.connect(harmGain);
            harmGain.connect(bodyFilter);
            bodyFilter.connect(env);
            env.connect(dest);

            oscBody.start(now);
            oscHarm.start(now);
            oscBody.stop(now + 1.5);
            oscHarm.stop(now + 1.5);
          }

          function breatheSaoTrucFlute(ctx, dest, freqHz, velocity) {
            var now = ctx.currentTime;
            var osc = ctx.createOscillator();
            var vibOsc = ctx.createOscillator();
            var vibGain = ctx.createGain();
            var env = ctx.createGain();

            osc.type = "sine";
            osc.frequency.setValueAtTime(freqHz, now);

            vibOsc.type = "sine";
            vibOsc.frequency.setValueAtTime(5.1, now);
            vibGain.gain.setValueAtTime(freqHz * 0.009, now);

            env.gain.setValueAtTime(0.0001, now);
            env.gain.linearRampToValueAtTime(velocity, now + 0.22);
            env.gain.setValueAtTime(velocity * 0.88, now + 1.25);
            env.gain.exponentialRampToValueAtTime(0.0008, now + 2.05);

            vibOsc.connect(vibGain);
            vibGain.connect(osc.frequency);
            osc.connect(env);
            env.connect(dest);

            osc.start(now);
            vibOsc.start(now);
            osc.stop(now + 2.1);
            vibOsc.stop(now + 2.1);
          }

          // --- Velocity-Locked Coupled Workshop Foley Synthesizers ---

          function triggerWaterwheelPaddleSplash(ctx, dest, noiseBuf, gainScale, speed01) {
            if (!noiseBuf || gainScale <= 0.001) return;
            var now = ctx.currentTime;

            // Soft overshot bucket splash
            var splashSrc = ctx.createBufferSource();
            splashSrc.buffer = noiseBuf;
            var offset = (Math.random() * 2.8);
            var splashFilter = ctx.createBiquadFilter();
            splashFilter.type = "bandpass";
            splashFilter.frequency.setValueAtTime(560.0 + speed01 * 280.0, now);
            splashFilter.frequency.exponentialRampToValueAtTime(380.0, now + 0.11);
            splashFilter.Q.setValueAtTime(1.55, now);

            var splashEnv = ctx.createGain();
            var peak = Math.min(0.065, gainScale * 0.052);
            splashEnv.gain.setValueAtTime(0.0001, now);
            splashEnv.gain.linearRampToValueAtTime(peak, now + 0.012);
            splashEnv.gain.exponentialRampToValueAtTime(0.0006, now + 0.12);

            splashSrc.connect(splashFilter);
            splashFilter.connect(splashEnv);
            splashEnv.connect(dest);
            splashSrc.start(now, offset, 0.13);

            // Warm damped teak paddle-spoke resonance
            var woodOsc = ctx.createOscillator();
            var woodEnv = ctx.createGain();
            woodOsc.type = "triangle";
            woodOsc.frequency.setValueAtTime(148.0 + speed01 * 28.0, now);
            woodOsc.frequency.exponentialRampToValueAtTime(92.0, now + 0.06);
            woodEnv.gain.setValueAtTime(0.0001, now);
            woodEnv.gain.linearRampToValueAtTime(peak * 0.55, now + 0.006);
            woodEnv.gain.exponentialRampToValueAtTime(0.0005, now + 0.065);
            woodOsc.connect(woodEnv);
            woodEnv.connect(dest);
            woodOsc.start(now);
            woodOsc.stop(now + 0.07);
          }

          function triggerFrameSawSwish(ctx, dest, noiseBuf, gainScale, speed01) {
            if (!noiseBuf || gainScale <= 0.001) return;
            var now = ctx.currentTime;
            var dur = Math.max(0.09, Math.min(0.22, 0.19 - speed01 * 0.06));

            var sawSrc = ctx.createBufferSource();
            sawSrc.buffer = noiseBuf;
            var offset = (Math.random() * 2.5);

            var raspFilter = ctx.createBiquadFilter();
            raspFilter.type = "bandpass";
            raspFilter.frequency.setValueAtTime(1120.0, now);
            raspFilter.frequency.linearRampToValueAtTime(1680.0 + speed01 * 240.0, now + dur * 0.65);
            raspFilter.Q.setValueAtTime(2.75, now);

            var env = ctx.createGain();
            var peak = Math.min(0.055, gainScale * 0.044);
            env.gain.setValueAtTime(0.0001, now);
            env.gain.linearRampToValueAtTime(peak, now + dur * 0.25);
            env.gain.exponentialRampToValueAtTime(0.0006, now + dur);

            sawSrc.connect(raspFilter);
            raspFilter.connect(env);
            env.connect(dest);
            sawSrc.start(now, offset, dur + 0.02);
          }

          function triggerAnvilBellChime(ctx, dest, gainScale, speed01) {
            if (gainScale <= 0.001) return;
            var now = ctx.currentTime;
            var peak = Math.min(0.058, gainScale * (0.028 + 0.026 * speed01));

            // Soft D6 + A6 + E7 pentatonic-harmonious forged iron bell partials
            var oscFund = ctx.createOscillator();
            var oscFifth = ctx.createOscillator();
            var chimeEnv = ctx.createGain();
            var fifthGain = ctx.createGain();

            oscFund.type = "sine";
            oscFund.frequency.setValueAtTime(1174.66, now); // D6
            oscFifth.type = "triangle";
            oscFifth.frequency.setValueAtTime(1760.00, now); // A6

            fifthGain.gain.setValueAtTime(0.36, now);
            chimeEnv.gain.setValueAtTime(0.0001, now);
            chimeEnv.gain.linearRampToValueAtTime(peak, now + 0.005);
            chimeEnv.gain.exponentialRampToValueAtTime(0.0005, now + 0.62);

            oscFund.connect(chimeEnv);
            oscFifth.connect(fifthGain);
            fifthGain.connect(chimeEnv);
            chimeEnv.connect(dest);

            oscFund.start(now);
            oscFifth.start(now);
            oscFund.stop(now + 0.65);
            oscFifth.stop(now + 0.65);

            // Subtle timber helve drop thud
            var thudOsc = ctx.createOscillator();
            var thudEnv = ctx.createGain();
            thudOsc.type = "sine";
            thudOsc.frequency.setValueAtTime(136.0, now);
            thudOsc.frequency.exponentialRampToValueAtTime(68.0, now + 0.045);
            thudEnv.gain.setValueAtTime(0.0001, now);
            thudEnv.gain.linearRampToValueAtTime(peak * 0.65, now + 0.004);
            thudEnv.gain.exponentialRampToValueAtTime(0.0005, now + 0.05);
            thudOsc.connect(thudEnv);
            thudEnv.connect(dest);
            thudOsc.start(now);
            thudOsc.stop(now + 0.055);
          }

          function syncGains() {
            if (!state.ctx || !state.masterGain) return;
            var now = state.ctx.currentTime;
            var muted = isMuted() || !state.unlocked;
            state.masterGain.gain.setTargetAtTime(muted ? 0.0 : 0.78, now, 0.09);
            state.underwaterFilter.frequency.setTargetAtTime(state.submerged ? 380.0 : 20000.0, now, 0.12);
            state.breezeGain.gain.setTargetAtTime(0.032 + state.wind01 * 0.048, now, 0.2);
            state.spillwayGain.gain.setTargetAtTime(0.025 + state.spillway01 * 0.155, now, 0.2);
            state.spillwayFilter.frequency.setTargetAtTime(480.0 + state.spillway01 * 1150.0, now, 0.2);

            // Workshop cutaway wall-occlusion filter & continuous flume stream (strictly 0 when sluice == 0!)
            if (state.workshopOcclusionFilter && state.workshopGain && state.paddleStreamGain) {
              var wsActive = !muted && state.workshopProximity01 > 0.01 && state.wheelSpeed01 > 0.005 && state.sluice01 > 0.001;
              state.workshopOcclusionFilter.frequency.setTargetAtTime(
                state.cutawayOpen ? 9600.0 : 2650.0,
                now,
                0.12
              );
              state.workshopGain.gain.setTargetAtTime(
                muted ? 0.0 : state.workshopProximity01 * (state.cutawayOpen ? 1.0 : 0.78),
                now,
                0.10
              );
              var streamLevel = wsActive
                ? state.workshopProximity01 * state.sluice01 * (0.35 + 0.65 * state.wheelSpeed01) * 0.048
                : 0.0;
              state.paddleStreamGain.gain.setTargetAtTime(streamLevel, now, 0.08);
              if (state.paddleStreamFilter) {
                state.paddleStreamFilter.frequency.setTargetAtTime(520.0 + state.wheelSpeed01 * 480.0, now, 0.12);
              }
            }

            var duck = 1.0 - Math.max(state.spillway01 * 0.68, state.workshopProximity01 * state.wheelSpeed01 * 0.28);
            state.musicGain.gain.setTargetAtTime(0.28 * duck, now, 0.25);

            if (state.bgmAudioEl) {
              if (muted) {
                if (!state.bgmAudioEl.paused) {
                  try { state.bgmAudioEl.pause(); } catch (_pe) {}
                }
              } else {
                var targetUrl = resolveBgmUrl(state.mode, state.diurnalCode);
                if (state.activeBgmSrc !== targetUrl) {
                  state.activeBgmSrc = targetUrl;
                  state.bgmPlayingAsset = false;
                  state.bgmAudioEl.src = targetUrl;
                }
                state.bgmAudioEl.volume = Math.max(0.0, Math.min(1.0, 0.34 * duck));
                if (state.bgmAudioEl.paused) {
                  var p = state.bgmAudioEl.play();
                  if (p && typeof p.then === "function") {
                    p.then(function () { state.bgmPlayingAsset = true; })
                     .catch(function () { state.bgmPlayingAsset = false; });
                  }
                }
              }
            }
          }

          function buildGraphIfNeeded() {
            if (state.ctx || isCapture) return;
            var AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;

            var ctx = new AudioCtx();
            state.ctx = ctx;

            var underwater = ctx.createBiquadFilter();
            underwater.type = "lowpass";
            underwater.frequency.value = 20000.0;
            state.underwaterFilter = underwater;

            var master = ctx.createGain();
            master.gain.value = 0.0;
            state.masterGain = master;

            underwater.connect(master);
            master.connect(ctx.destination);

            // 4-second seamless pink-brown noise buffer for Na Hang valley wind, Sông Gâm & workshop foley
            var sampleCount = ctx.sampleRate * 4;
            var noiseBuf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
            var chan = noiseBuf.getChannelData(0);
            var b0 = 0.0, b1 = 0.0, b2 = 0.0;
            for (var i = 0; i < sampleCount; i++) {
              var white = Math.random() * 2.0 - 1.0;
              b0 = 0.997 * b0 + white * 0.029;
              b1 = 0.985 * b1 + white * 0.032;
              b2 = 0.950 * b2 + white * 0.048;
              var envFade = 1.0;
              if (i < 1200) envFade = i / 1200.0;
              else if (i > sampleCount - 1200) envFade = (sampleCount - i) / 1200.0;
              chan[i] = (b0 + b1 + b2) * 0.32 * envFade;
            }
            state.noiseBuf = noiseBuf;

            var breezeSrc = ctx.createBufferSource();
            breezeSrc.buffer = noiseBuf;
            breezeSrc.loop = true;
            var breezeFilter = ctx.createBiquadFilter();
            breezeFilter.type = "bandpass";
            breezeFilter.frequency.value = 410.0;
            breezeFilter.Q.value = 0.85;
            var breezeGain = ctx.createGain();
            breezeGain.gain.value = 0.04;
            breezeSrc.connect(breezeFilter);
            breezeFilter.connect(breezeGain);
            breezeGain.connect(underwater);
            breezeSrc.start(0);
            state.breezeGain = breezeGain;

            var riverSrc = ctx.createBufferSource();
            riverSrc.buffer = noiseBuf;
            riverSrc.loop = true;
            var riverFilter = ctx.createBiquadFilter();
            riverFilter.type = "lowpass";
            riverFilter.frequency.value = 620.0;
            var riverGain = ctx.createGain();
            riverGain.gain.value = 0.04;
            riverSrc.connect(riverFilter);
            riverFilter.connect(riverGain);
            riverGain.connect(underwater);
            riverSrc.start(0);
            state.spillwayFilter = riverFilter;
            state.spillwayGain = riverGain;

            // Coupled Workshop Foley Bus -> Wall/Cutaway Occlusion Filter -> Underwater Guard
            var wsOcclusion = ctx.createBiquadFilter();
            wsOcclusion.type = "lowpass";
            wsOcclusion.frequency.value = 2650.0;
            state.workshopOcclusionFilter = wsOcclusion;

            var wsBus = ctx.createGain();
            wsBus.gain.value = 0.0;
            state.workshopGain = wsBus;
            wsBus.connect(wsOcclusion);
            wsOcclusion.connect(underwater);

            var flumeSrc = ctx.createBufferSource();
            flumeSrc.buffer = noiseBuf;
            flumeSrc.loop = true;
            var flumeFilter = ctx.createBiquadFilter();
            flumeFilter.type = "bandpass";
            flumeFilter.frequency.value = 760.0;
            flumeFilter.Q.value = 1.1;
            var flumeGain = ctx.createGain();
            flumeGain.gain.value = 0.0;
            flumeSrc.connect(flumeFilter);
            flumeFilter.connect(flumeGain);
            flumeGain.connect(wsBus);
            flumeSrc.start(0);
            state.paddleStreamFilter = flumeFilter;
            state.paddleStreamGain = flumeGain;

            var musicBus = ctx.createGain();
            musicBus.gain.value = 0.25;
            musicBus.connect(underwater);
            state.musicGain = musicBus;

            if (typeof Audio !== "undefined") {
              try {
                var audioEl = new Audio();
                audioEl.loop = true;
                audioEl.preload = "none";
                state.bgmAudioEl = audioEl;
              } catch (_ae) {}
            }

            // Gentle procedural Tày Đàn Tính & Sáo Trúc fallback/accompaniment when .ogg track isn't streaming
            state.schedulerId = window.setInterval(function () {
              if (!state.ctx || state.ctx.state !== "running" || isMuted() || state.bgmPlayingAsset) {
                return;
              }
              var idx = DAN_TINH_MOTIF[state.stepIndex % DAN_TINH_MOTIF.length];
              state.stepIndex++;
              if (idx >= 0 && idx < TAY_PENTATONIC_HZ.length) {
                pluckDanTinh(state.ctx, state.musicGain, TAY_PENTATONIC_HZ[idx], 0.095);
                if (state.stepIndex % 8 === 3 && idx + 2 < TAY_PENTATONIC_HZ.length) {
                  breatheSaoTrucFlute(state.ctx, state.musicGain, TAY_PENTATONIC_HZ[idx + 2], 0.055);
                }
              }
            }, 680);

            // Velocity-locked 25 Hz workshop foley phase integrator (goes 100% silent when sluice == 0%)
            state.foleyTimerId = window.setInterval(function () {
              if (!state.ctx || state.ctx.state !== "running" || isMuted() || !state.unlocked) {
                return;
              }
              // Strict silence when sluice closes to 0% and wheel coasts down, or listener is far away
              if (state.workshopProximity01 < 0.02 || state.wheelSpeed01 < 0.012 || (state.sluice01 <= 0.001 && state.wheelSpeed01 < 0.025)) {
                return;
              }

              var dt = 0.04;
              var wheelOmega = state.wheelSpeed01 * 2.35; // rad/s (~22.4 RPM at 100%)
              state.wheelPhaseRad += wheelOmega * dt;

              var level = state.workshopProximity01 * Math.min(1.0, state.wheelSpeed01 * 1.15);

              // 1. 10-bucket wooden waterwheel paddle splashes per revolution
              var paddleStep = (Math.PI * 2.0) / 10.0;
              var curPaddleIdx = Math.floor(state.wheelPhaseRad / paddleStep);
              if (curPaddleIdx > state.lastPaddleIdx) {
                state.lastPaddleIdx = curPaddleIdx;
                if (state.sluice01 > 0.005 || state.wheelSpeed01 > 0.06) {
                  triggerWaterwheelPaddleSplash(state.ctx, state.workshopGain, state.noiseBuf, level, state.wheelSpeed01);
                }
              }

              // 2. 2.4x pinion-driven vertical timber frame-saw cutting stroke swish
              var sawPeriod = (Math.PI * 2.0) / 2.4;
              var curSawIdx = Math.floor(state.wheelPhaseRad / sawPeriod);
              if (curSawIdx > state.lastSawStrokeIdx) {
                state.lastSawStrokeIdx = curSawIdx;
                triggerFrameSawSwish(state.ctx, state.workshopGain, state.noiseBuf, level, state.wheelSpeed01);
              }

              // 3. Fallback 4-cam trip-hammer anvil bell-chime when C# strike counter hasn't taken over yet
              if (!state.receivedAuthoritativeStrikes && state.wheelSpeed01 > 0.08 && state.sluice01 > 0.01) {
                var camPeriod = (Math.PI * 2.0) / ((24.0 / 18.0) * 4.0);
                var curCamIdx = Math.floor(state.wheelPhaseRad / camPeriod);
                if (curCamIdx > state.lastCamLobeIdx) {
                  state.lastCamLobeIdx = curCamIdx;
                  triggerAnvilBellChime(state.ctx, state.workshopGain, level, state.wheelSpeed01);
                }
              }
            }, 40);
          }

          var api = {
            unlock: function () {
              if (isCapture) return false;
              buildGraphIfNeeded();
              state.unlocked = true;
              if (state.ctx && state.ctx.state === "suspended") {
                state.ctx.resume().catch(function () {});
              }
              syncGains();
              return true;
            },
            setMode: function (nextMode) {
              state.mode = nextMode || "auto";
              if (!isMuted() && state.unlocked) {
                buildGraphIfNeeded();
                if (state.ctx && state.ctx.state === "suspended") {
                  state.ctx.resume().catch(function () {});
                }
              }
              syncGains();
            },
            getMode: function () {
              return state.mode;
            },
            setHeadless: function (nextHeadless) {
              state.headless = Boolean(nextHeadless);
              if (state.headless && state.ctx && state.unlocked && !isMuted() && state.ctx.state === "suspended") {
                state.ctx.resume().catch(function () {});
              }
            },
            isUnlocked: function () {
              return state.unlocked;
            },
            updateParams: function (spillway01, wind01, submerged, diurnalCode) {
              state.spillway01 = Math.max(0.0, Math.min(1.0, Number(spillway01) || 0.0));
              state.wind01 = Math.max(0.0, Math.min(1.0, Number(wind01) || 0.3));
              state.submerged = Boolean(submerged);
              if (typeof diurnalCode === "number" && diurnalCode >= 0) {
                state.diurnalCode = diurnalCode;
              }
              syncGains();
            },
            updateWorkshop: function (proximity01, sluice01, wheelSpeed01, hammerStrikeCount, cutawayOpen) {
              state.workshopProximity01 = Math.max(0.0, Math.min(1.0, Number(proximity01) || 0.0));
              state.sluice01 = Math.max(0.0, Math.min(1.0, Number(sluice01) || 0.0));
              state.wheelSpeed01 = Math.max(0.0, Math.min(1.0, Number(wheelSpeed01) || 0.0));
              state.cutawayOpen = Boolean(cutawayOpen);

              if (typeof hammerStrikeCount === "number" && hammerStrikeCount >= 0) {
                if (state.lastHammerStrikeCount >= 0 && hammerStrikeCount > state.lastHammerStrikeCount) {
                  state.receivedAuthoritativeStrikes = true;
                  if (
                    state.ctx &&
                    state.ctx.state === "running" &&
                    !isMuted() &&
                    state.unlocked &&
                    state.workshopProximity01 > 0.02 &&
                    state.wheelSpeed01 > 0.01 &&
                    (state.sluice01 > 0.001 || state.wheelSpeed01 > 0.04)
                  ) {
                    var strikeLevel = state.workshopProximity01 * Math.min(1.0, 0.35 + state.wheelSpeed01 * 0.8);
                    triggerAnvilBellChime(state.ctx, state.workshopGain, strikeLevel, state.wheelSpeed01);
                  }
                }
                state.lastHammerStrikeCount = hammerStrikeCount;
              }

              syncGains();
            },
            dispose: function () {
              if (state.schedulerId !== null) {
                window.clearInterval(state.schedulerId);
                state.schedulerId = null;
              }
              if (state.foleyTimerId !== null) {
                window.clearInterval(state.foleyTimerId);
                state.foleyTimerId = null;
              }
              if (state.bgmAudioEl) {
                try {
                  state.bgmAudioEl.pause();
                  state.bgmAudioEl.src = "";
                } catch (_e) {}
                state.bgmAudioEl = null;
              }
              if (state.ctx) {
                try { state.ctx.close(); } catch (_ce) {}
                state.ctx = null;
              }
              state.unlocked = false;
            }
          };

          window.__freeGuyWebAudioEngine = api;
          return api;
        };
      }

      window.__freeGuyEnsureWebAudio().unlock();
    } catch (_e2) {}
  },

  FreeGuyJS_SetWebAudioMusicMode: function (modePtr) {
    if (typeof window === "undefined") return;
    var mode = UTF8ToString(modePtr) || "auto";
    try {
      if (typeof window.__freeGuyEnsureWebAudio === "function") {
        window.__freeGuyEnsureWebAudio().setMode(mode);
      } else {
        window.__freeGuyPendingMusicMode = mode;
      }
    } catch (_e) {}
  },

  FreeGuyJS_UpdateWebSoundscape: function (spillwayProximity01, wind01, submergedFlag, diurnalCode) {
    if (typeof window === "undefined") return;
    try {
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.updateParams === "function") {
        eng.updateParams(spillwayProximity01, wind01, submergedFlag !== 0, diurnalCode);
      }
    } catch (_e) {}
  },

  FreeGuyJS_UpdateWorkshopFoley: function (workshopProximity01, sluice01, wheelSpeed01, hammerStrikeCount, cutawayFlag) {
    if (typeof window === "undefined") return;
    try {
      var cutawayOpen = cutawayFlag !== 0;
      window.__freeGuyPendingWorkshop = {
        proximity01: workshopProximity01,
        sluice01: sluice01,
        wheelSpeed01: wheelSpeed01,
        hammerStrikeCount: hammerStrikeCount,
        cutawayOpen: cutawayOpen
      };
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.updateWorkshop === "function") {
        eng.updateWorkshop(workshopProximity01, sluice01, wheelSpeed01, hammerStrikeCount, cutawayOpen);
      }
    } catch (_e) {}
  },

  FreeGuyJS_DisposeWebAudio: function () {
    if (typeof window === "undefined") return;
    try {
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.dispose === "function") {
        eng.dispose();
      }
      window.__freeGuyWebAudioEngine = null;
    } catch (_e) {}
  }
});
