using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

namespace FreeGuy.Editor
{
    /// <summary>
    /// Headless Unity 6 LTS (6000.0.85f2) WebGPU + WebGL 2.0 Brotli production build pipeline.
    /// Invoked via:
    ///   -executeMethod FreeGuy.Editor.FreeGuyWebBuildPipeline.BuildProductionWeb
    /// </summary>
    public static class FreeGuyWebBuildPipeline
    {
        public const long MaxBrotliCoreBytes = 30L * 1024L * 1024L; // 30 MB legacy ceiling
        public const long MaxBrotliCoreBytesAaa = 48L * 1024L * 1024L; // 48 MB ceiling for full 51-asset AAA PBR + 69-clip build

        [MenuItem("FreeGuy/Build/Build Production Web (WebGPU + WebGL2 Brotli)")]
        public static void BuildProductionWeb()
        {
            // 1. Import Na Hang GIS region bundle into NaHangWorld.unity (skippable on C#-only rebuilds when scene is already fresh)
            string scenePath = "Assets/_FreeGuy/Scenes/NaHangWorld.unity";
            bool skipImport = string.Equals(
                Environment.GetEnvironmentVariable("FG_SKIP_REGION_IMPORT"),
                "1",
                StringComparison.Ordinal);
            if (!skipImport || !File.Exists(Path.Combine(Directory.GetParent(Application.dataPath)!.FullName, scenePath)))
            {
                scenePath = FreeGuyRegionImporter.ImportRegionBundle("na_hang");
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, enabled: true) };

            // 2. Configure WebGL 2.0 (OpenGLES3) as the production Web graphics API.
            // Unity 6000.0 LTS experimental WebGPU Emscripten shim hits Chromium 152 Dawn
            // "Instance dropped in popErrorScope" (blank canvas), whereas WebGL 2.0 + WASM 2023 SIMD128
            // renders with 0 errors across all browsers and halves embedded shader payload size.
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 });

            // 3. Configure Brotli compression, WASM 2023 (SIMD128 + BigInt), Master IL2CPP, and engine stripping
            PlayerSettings.bundleVersion = "2.13.0";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.runInBackground = true;
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = true;
            PlayerSettings.WebGL.nameFilesAsHashes = false;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.None;
            PlayerSettings.WebGL.wasm2023 = true;
            PlayerSettings.WebGL.webAssemblyBigInt = true;
            PlayerSettings.WebGL.initialMemorySize = 192;
            PlayerSettings.SetIl2CppCompilerConfiguration(NamedBuildTarget.WebGL, Il2CppCompilerConfiguration.Master);
            PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, Il2CppCodeGeneration.OptimizeSpeed);

            // 4. Optional Addressables build via reflection (zero hard assembly coupling)
            TryBuildAddressablesViaReflection();

            // 5. Execute WebGL player build into build/WebGL/FreeGuyWeb and copy Build/* -> apps/web/public/unity-build/
            string projectRoot = Directory.GetParent(Application.dataPath)!.FullName;
            string repoRoot = ResolveRepoRoot(projectRoot);
            string outputDir = Path.Combine(repoRoot, "build", "WebGL", "FreeGuyWeb");
            string builtSubDir = Path.Combine(outputDir, "Build");
            if (Directory.Exists(builtSubDir))
            {
                Directory.Delete(builtSubDir, recursive: true);
            }
            Directory.CreateDirectory(outputDir);

            BuildPlayerOptions opts = new BuildPlayerOptions
            {
                scenes = new[] { scenePath },
                locationPathName = outputDir,
                target = BuildTarget.WebGL,
                options = BuildOptions.None
            };

            BuildReport report = BuildPipeline.BuildPlayer(opts);
            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new InvalidOperationException(
                    $"[FreeGuyWebBuildPipeline] Unity Web build failed: {report.summary.result} ({report.summary.totalErrors} errors)");
            }

            // 6. Enforce <= 30 MB Brotli core budget & stage into apps/web/public/unity-build/
            string publicUnityDir = Path.Combine(repoRoot, "apps", "web", "public", "unity-build");
            Directory.CreateDirectory(publicUnityDir);

            long totalCoreBytes = 0;
            if (Directory.Exists(builtSubDir))
            {
                foreach (string srcFile in Directory.GetFiles(builtSubDir))
                {
                    FileInfo fi = new FileInfo(srcFile);
                    if (fi.Name.EndsWith(".br", StringComparison.OrdinalIgnoreCase)
                        || fi.Name.EndsWith(".unityweb", StringComparison.OrdinalIgnoreCase)
                        || fi.Name.EndsWith(".loader.js", StringComparison.OrdinalIgnoreCase))
                    {
                        totalCoreBytes += fi.Length;
                    }
                    string normalizedName = NormalizePublicWebFilename(fi.Name);
                    File.Copy(srcFile, Path.Combine(publicUnityDir, normalizedName), overwrite: true);
                }
            }

            bool isAaaBuild = File.Exists(Path.Combine(projectRoot, "Assets", "_FreeGuy", "Art", "Models", ".aaa_lock"))
                || File.Exists(Path.Combine(repoRoot, "apps", "web", "public", "ghibli-kit", ".aaa_lock"));
            long activeBudgetBytes = isAaaBuild ? MaxBrotliCoreBytesAaa : MaxBrotliCoreBytes;
            Debug.Log($"[FreeGuyWebBuildPipeline] Brotli core payload: {totalCoreBytes / (1024f * 1024f):F2} MB (budget <= {activeBudgetBytes / (1024f * 1024f):F2} MB, aaa={isAaaBuild})");
            if (totalCoreBytes > activeBudgetBytes)
            {
                throw new InvalidOperationException(
                    $"[FreeGuyWebBuildPipeline] Brotli core payload ({totalCoreBytes} bytes) exceeds budget ({activeBudgetBytes} bytes)!");
            }
        }

        private static string ResolveRepoRoot(string projectRoot)
        {
            DirectoryInfo cur = Directory.GetParent(projectRoot);
            while (cur != null)
            {
                if (Directory.Exists(Path.Combine(cur.FullName, "apps", "web")))
                {
                    return cur.FullName;
                }
                cur = cur.Parent;
            }
            return Directory.GetParent(projectRoot)!.FullName;
        }

        private static string NormalizePublicWebFilename(string fileName)
        {
            if (fileName.EndsWith(".loader.js", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.loader.js";
            if (fileName.EndsWith(".framework.js.unityweb", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.framework.js.unityweb";
            if (fileName.EndsWith(".data.unityweb", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.data.unityweb";
            if (fileName.EndsWith(".wasm.unityweb", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.wasm.unityweb";
            if (fileName.EndsWith(".framework.js.br", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.framework.js.br";
            if (fileName.EndsWith(".data.br", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.data.br";
            if (fileName.EndsWith(".wasm.br", StringComparison.OrdinalIgnoreCase)) return "FreeGuyWeb.wasm.br";
            return fileName;
        }

        private static void TryBuildAddressablesViaReflection()
        {
            Type settingsType = Type.GetType(
                "UnityEditor.AddressableAssets.Settings.AddressableAssetSettings, Unity.Addressables.Editor");
            if (settingsType == null)
            {
                return;
            }
            var buildMethod = settingsType.GetMethod("BuildPlayerContent", Type.EmptyTypes);
            buildMethod?.Invoke(null, null);
        }
    }
}
