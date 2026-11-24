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

    // 2. Delegate directly to shared 5-specialist NaHangSpatialAudioEngine bridge (or record pending unlock)
    try {
      if (typeof window.__freeGuyEnsureWebAudio === "function") {
        window.__freeGuyEnsureWebAudio().unlock();
      } else {
        window.__freeGuyPendingAudioUnlock = true;
      }
    } catch (_e2) {}
  },

  FreeGuyJS_SetWebAudioMusicMode: function (modePtr) {
    if (typeof window === "undefined") return;
    var mode = UTF8ToString(modePtr) || "auto";
    try {
      window.__freeGuyPendingMusicMode = mode;
      if (typeof window.__freeGuyEnsureWebAudio === "function") {
        window.__freeGuyEnsureWebAudio().setMode(mode);
      } else if (
        window.__freeGuyWebAudioEngine &&
        typeof window.__freeGuyWebAudioEngine.setMode === "function"
      ) {
        window.__freeGuyWebAudioEngine.setMode(mode);
      }
    } catch (_e) {}
  },

  FreeGuyJS_UpdateWebSoundscape: function (spillwayProximity01, wind01, submergedFlag, diurnalCode) {
    if (typeof window === "undefined") return;
    try {
      var submerged = submergedFlag !== 0;
      window.__freeGuyPendingSoundscape = {
        spillway01: spillwayProximity01,
        wind01: wind01,
        submerged: submerged,
        diurnalCode: diurnalCode
      };
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.updateParams === "function") {
        eng.updateParams(spillwayProximity01, wind01, submerged, diurnalCode);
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

  FreeGuyJS_UpdateListenerPose: function (px, py, pz, fx, fy, fz, weatherCode, rain01) {
    if (typeof window === "undefined") return;
    try {
      window.__freeGuyPendingListenerPose = {
        px: px,
        py: py,
        pz: pz,
        fx: fx,
        fy: fy,
        fz: fz,
        weatherCode: weatherCode,
        rain01: rain01
      };
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.updateListenerPose === "function") {
        eng.updateListenerPose(px, py, pz, fx, fy, fz, weatherCode, rain01);
      }
    } catch (_e) {}
  },

  FreeGuyJS_DisposeWebAudio: function () {
    if (typeof window === "undefined") return;
    try {
      window.__freeGuyPendingAudioUnlock = false;
      var eng = window.__freeGuyWebAudioEngine;
      if (eng && typeof eng.dispose === "function") {
        eng.dispose();
      }
      window.__freeGuyWebAudioEngine = null;
    } catch (_e) {}
  }
});
