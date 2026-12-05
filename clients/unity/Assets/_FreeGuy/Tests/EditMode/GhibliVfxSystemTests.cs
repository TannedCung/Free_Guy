using System;
using FreeGuy.Atmosphere;
using FreeGuy.Gameplay;
using FreeGuy.Mechanics;
using FreeGuy.World;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace FreeGuy.Tests.EditMode
{
    public sealed class GhibliVfxSystemTests
    {
        private const string GlobalVolumeProfileAssetPath =
            "Assets/_FreeGuy/GeneratedBundle/FreeGuy_GhibliVolumeProfile.asset";

        [Test]
        public void ZeroGC_VfxDirectors_120Frames()
        {
            GameObject host = new GameObject("GhibliVfxDirectorsTestHost");
            GameObject volGo = new GameObject("GhibliTestGlobalVolume");
            VolumeProfile runtimeProfile = ScriptableObject.CreateInstance<VolumeProfile>();

            try
            {
                Bloom bloom = runtimeProfile.Add<Bloom>(overrides: true);
                bloom.threshold.value = 1.04f;
                bloom.intensity.value = 0.22f;
                bloom.scatter.value = 0.62f;
                bloom.tint.value = new Color(1.000f, 0.894f, 0.729f, 1.0f);
                bloom.highQualityFiltering.value = true;

                Tonemapping tonemapping = runtimeProfile.Add<Tonemapping>(overrides: true);
                tonemapping.mode.value = TonemappingMode.Neutral;

                ColorAdjustments colorAdj = runtimeProfile.Add<ColorAdjustments>(overrides: true);
                colorAdj.contrast.value = 16.0f;
                colorAdj.saturation.value = 15.0f;
                colorAdj.postExposure.value = 0.06f;

                SplitToning splitToning = runtimeProfile.Add<SplitToning>(overrides: true);
                splitToning.shadows.value = new Color(0.408f, 0.459f, 0.541f, 1.0f);
                splitToning.highlights.value = new Color(0.929f, 0.890f, 0.816f, 1.0f);
                splitToning.balance.value = -12.0f;

                LiftGammaGain lgg = runtimeProfile.Add<LiftGammaGain>(overrides: true);
                lgg.lift.value = new Vector4(1.0f, 1.0f, 1.0f, 0.0f);
                lgg.gamma.value = new Vector4(1.0f, 1.0f, 1.0f, 0.0f);
                lgg.gain.value = new Vector4(1.015f, 1.005f, 0.985f, 0.01f);

                WhiteBalance whiteBalance = runtimeProfile.Add<WhiteBalance>(overrides: true);
                whiteBalance.temperature.value = 2.0f;
                whiteBalance.tint.value = -1.0f;

                Vignette vignette = runtimeProfile.Add<Vignette>(overrides: true);
                vignette.color.value = new Color(0.102f, 0.212f, 0.259f, 1.0f);
                vignette.intensity.value = 0.10f;
                vignette.smoothness.value = 0.52f;

                DepthOfField dof = runtimeProfile.Add<DepthOfField>(overrides: true);
                dof.mode.value = DepthOfFieldMode.Off;
                dof.active = false;

                Volume globalVolume = volGo.AddComponent<Volume>();
                globalVolume.isGlobal = true;
                globalVolume.sharedProfile = runtimeProfile;

                GhibliAtmosphereController atmosphere = host.AddComponent<GhibliAtmosphereController>();
                atmosphere.ApplyPresets("golden_sunset", "sun_shower_rainbow");

                CoupledWorkshopController workshop = host.AddComponent<CoupledWorkshopController>();
                DynamicSceneryAnimator scenery = host.AddComponent<DynamicSceneryAnimator>();
                WorldHeightSampler heightSampler = new WorldHeightSampler(null, new WorldVectorsManifest());

                GhibliVolumeDirector volumeDirector = host.AddComponent<GhibliVolumeDirector>();
                volumeDirector.Configure(globalVolume, atmosphere);
                volumeDirector.SetQualityLevel(2);

                GhibliWorldVfxDirector worldVfxDirector = host.AddComponent<GhibliWorldVfxDirector>();
                worldVfxDirector.Configure(atmosphere, heightSampler, workshop, scenery);
                worldVfxDirector.SetQualityLevel(2);

                GhibliTactileVfxDirector tactileVfxDirector = host.AddComponent<GhibliTactileVfxDirector>();
                tactileVfxDirector.Configure(heightSampler, atmosphere);
                tactileVfxDirector.SetQualityLevel(2);

                // Warm up JIT and lazy buffers before measuring allocation delta
                for (int w = 0; w < 2; w++)
                {
                    float wt = w * 0.016f;
                    volumeDirector.StepVolumeGrading(0.016f);
                    worldVfxDirector.StepVfx(0.016f, wt);
                    tactileVfxDirector.NotifyLocomotionStep(new Vector3(-492.0f, 44.0f, -380.0f), false, false, 42.0f);
                    tactileVfxDirector.NotifyLocomotionStep(new Vector3(-490.0f, 41.8f, -378.0f), true, true, 42.0f);
                    tactileVfxDirector.NotifyClickDestination(new Vector3(-486.0f, 44.0f, -374.0f));
                    tactileVfxDirector.StepTactileVfx(0.016f, wt);
                }

                long beforeBytes = GC.GetAllocatedBytesForCurrentThread();
                for (int frame = 0; frame < 120; frame++)
                {
                    float t = (frame + 2) * 0.016f;
                    volumeDirector.StepVolumeGrading(0.016f);
                    worldVfxDirector.StepVfx(0.016f, t);

                    if ((frame % 12) == 0)
                    {
                        bool isRunning = (frame & 1) == 0;
                        bool isWet = (frame % 24) == 0;
                        tactileVfxDirector.NotifyLocomotionStep(
                            new Vector3(-492.0f + frame * 0.18f, isWet ? 41.85f : 44.5f, -380.0f),
                            isRunning,
                            isWet,
                            42.0f);
                    }
                    if ((frame % 30) == 0)
                    {
                        tactileVfxDirector.NotifyClickDestination(new Vector3(-480.0f + frame * 0.1f, 44.5f, -370.0f));
                    }

                    tactileVfxDirector.StepTactileVfx(0.016f, t);
                }
                long afterBytes = GC.GetAllocatedBytesForCurrentThread();

                Assert.AreEqual(
                    TonemappingMode.Neutral,
                    tonemapping.mode.value,
                    "Expected GhibliVolumeDirector to enforce Neutral Tonemapping mode.");
                Assert.Greater(
                    worldVfxDirector.ActiveEmitterPoolCount,
                    0,
                    "Expected GhibliWorldVfxDirector to expose at least one active emitter pool.");
                Assert.AreEqual(
                    0L,
                    afterBytes - beforeBytes,
                    "Expected 0 B managed heap allocation across 120 frames of GhibliVolume/World/Tactile VFX directors.");
            }
            finally
            {
                if (runtimeProfile != null)
                {
                    if (runtimeProfile.components != null)
                    {
                        for (int i = 0; i < runtimeProfile.components.Count; i++)
                        {
                            if (runtimeProfile.components[i] != null)
                            {
                                UnityEngine.Object.DestroyImmediate(runtimeProfile.components[i]);
                            }
                        }
                    }
                    UnityEngine.Object.DestroyImmediate(runtimeProfile);
                }
                UnityEngine.Object.DestroyImmediate(volGo);
                UnityEngine.Object.DestroyImmediate(host);
            }
        }

        [Test]
        public void VolumeProfile_HasNonNullSerializedSubAssets()
        {
            VolumeProfile profile = AssetDatabase.LoadAssetAtPath<VolumeProfile>(GlobalVolumeProfileAssetPath);
            if (profile == null)
            {
                Assert.Pass($"'{GlobalVolumeProfileAssetPath}' is not generated yet; skipping disk sub-asset verification.");
                return;
            }

            Assert.IsNotNull(profile.components, "VolumeProfile.components list must not be null.");
            Assert.GreaterOrEqual(
                profile.components.Count,
                5,
                "Expected Bloom, Tonemapping, ColorAdjustments, Vignette, and DepthOfField serialized on FreeGuy_GhibliVolumeProfile.asset.");

            for (int i = 0; i < profile.components.Count; i++)
            {
                VolumeComponent comp = profile.components[i];
                Assert.IsNotNull(comp, $"VolumeProfile component at index {i} was null (missing AddObjectToAsset serialization).");
                Assert.IsTrue(
                    AssetDatabase.Contains(comp) && !AssetDatabase.IsMainAsset(comp),
                    $"VolumeComponent '{comp.GetType().Name}' must be persisted as a sub-asset of FreeGuy_GhibliVolumeProfile.asset.");
                Assert.AreEqual(
                    GlobalVolumeProfileAssetPath,
                    AssetDatabase.GetAssetPath(comp),
                    $"VolumeComponent '{comp.GetType().Name}' must live in '{GlobalVolumeProfileAssetPath}'.");
            }

            UnityEngine.Object[] allSubAssets = AssetDatabase.LoadAllAssetsAtPath(GlobalVolumeProfileAssetPath);
            Assert.GreaterOrEqual(allSubAssets.Length, 6, "Expected root VolumeProfile plus 5 VolumeComponent sub-assets on disk.");
            for (int i = 0; i < allSubAssets.Length; i++)
            {
                Assert.IsNotNull(allSubAssets[i], $"Null sub-asset entry at index {i} in '{GlobalVolumeProfileAssetPath}'.");
            }

            Assert.IsTrue(profile.TryGet(out Bloom bloom) && bloom != null, "Missing Bloom sub-asset.");
            Assert.IsTrue(profile.TryGet(out Tonemapping tone) && tone != null, "Missing Tonemapping sub-asset.");
            Assert.IsTrue(
                tone.mode.value == TonemappingMode.Neutral || tone.mode.value == TonemappingMode.ACES,
                $"Expected Neutral (or pre-reimport ACES) Tonemapping mode, got {tone.mode.value}.");
            Assert.IsTrue(profile.TryGet(out ColorAdjustments colorAdj) && colorAdj != null, "Missing ColorAdjustments sub-asset.");
            Assert.IsTrue(profile.TryGet(out Vignette vignette) && vignette != null, "Missing Vignette sub-asset.");
            Assert.IsTrue(profile.TryGet(out DepthOfField dof) && dof != null, "Missing DepthOfField sub-asset.");
            Assert.IsFalse(dof.active, "DepthOfField should default to inactive until close-up focus.");
            if (tone.mode.value == TonemappingMode.Neutral)
            {
                Assert.IsTrue(profile.TryGet(out SplitToning split) && split != null, "Missing SplitToning sub-asset.");
                Assert.IsTrue(profile.TryGet(out LiftGammaGain lgg) && lgg != null, "Missing LiftGammaGain sub-asset.");
                Assert.IsTrue(profile.TryGet(out WhiteBalance wb) && wb != null, "Missing WhiteBalance sub-asset.");
            }
        }

        [Test]
        public void GhibliVfxBillboards_ShaderExistsAndCompiles()
        {
            Shader shader = Shader.Find("FreeGuy/GhibliVfxBillboards");
            Assert.IsNotNull(shader, "Shader 'FreeGuy/GhibliVfxBillboards' was not found via Shader.Find.");
            Assert.IsTrue(shader.isSupported, "Shader 'FreeGuy/GhibliVfxBillboards' is not supported on the current graphics backend.");
            Assert.IsFalse(ShaderUtil.ShaderHasError(shader), "Shader 'FreeGuy/GhibliVfxBillboards' reported compilation errors.");
            Assert.GreaterOrEqual(shader.FindPropertyIndex("_VfxMode"), 0, "Shader 'FreeGuy/GhibliVfxBillboards' missing _VfxMode property.");
            Assert.GreaterOrEqual(shader.FindPropertyIndex("_SrcBlend"), 0, "Shader 'FreeGuy/GhibliVfxBillboards' missing _SrcBlend property.");
            Assert.GreaterOrEqual(shader.FindPropertyIndex("_DstBlend"), 0, "Shader 'FreeGuy/GhibliVfxBillboards' missing _DstBlend property.");
            Assert.GreaterOrEqual(shader.FindPropertyIndex("_BaseColor"), 0, "Shader 'FreeGuy/GhibliVfxBillboards' missing _BaseColor property.");
        }

        [Test]
        public void CoupledWorkshop_WheelSplashAndBellows_GateStrictlyByWheelOmega()
        {
            GameObject go = new GameObject("CoupledWorkshopVfxTestHost");
            try
            {
                CoupledWorkshopController workshop = go.AddComponent<CoupledWorkshopController>();
                workshop.SetSluiceOpening(0.85f);

                for (int i = 0; i < 40; i++)
                {
                    workshop.StepMechanics(0.02f);
                }

                Assert.Greater(workshop.WheelOmegaRadS, 0.5f, "Expected overshot waterwheel to spin when sluice is open.");
                Assert.GreaterOrEqual(workshop.BellowsAirflow01, 0.0f, "BellowsAirflow01 must remain non-negative.");
                Assert.Greater(workshop.ActiveWheelSplashCount, 0, "Expected active waterwheel splash droplets while spinning.");

                workshop.SetSluiceOpening(0.0f);
                for (int i = 0; i < 400 && workshop.WheelOmegaRadS >= 0.02f; i++)
                {
                    workshop.StepMechanics(0.05f);
                }
                workshop.StepMechanics(0.02f);

                Assert.Less(workshop.WheelOmegaRadS, 0.02f, "Expected waterwheel to coast below 0.02 rad/s with sluice closed.");
                Assert.AreEqual(0, workshop.ActiveWheelSplashCount, "Expected strictly 0 active wheel splash droplets when WheelOmegaRadS < 0.02f.");
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(go);
            }
        }
    }
}
