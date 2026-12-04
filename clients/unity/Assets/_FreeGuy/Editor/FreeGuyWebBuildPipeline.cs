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
        public const long MaxBrotliCoreBytes = 30L * 1024L * 1024L; // 30 MB hard ceiling

        [MenuItem("FreeGuy/Build/Build Production Web (WebGPU + WebGL2 Brotli)")]
        public static void BuildProductionWeb()
        {
            // 1. Import Na Hang GIS region bundle into NaHangWorld.unity
            string scenePath = FreeGuyRegionImporter.ImportRegionBundle("na_hang");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, enabled: true) };

            // 2. Configure WebGPU primary + WebGL 2.0 (OpenGLES3) fallback
            List<GraphicsDeviceType> webApis = new List<GraphicsDeviceType>();
            if (Enum.TryParse("WebGPU", ignoreCase: true, out GraphicsDeviceType webGpuType))
            {
                webApis.Add(webGpuType);
            }
            webApis.Add(GraphicsDeviceType.OpenGLES3);
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, webApis.ToArray());

            // 3. Configure Brotli compression, WASM 2023 (SIMD128 + BigInt), Master IL2CPP, and engine stripping
            PlayerSettings.bundleVersion = "2.11.0";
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

            Debug.Log($"[FreeGuyWebBuildPipeline] Brotli core payload: {totalCoreBytes / (1024f * 1024f):F2} MB (budget <= 30.00 MB)");
            if (totalCoreBytes > MaxBrotliCoreBytes)
            {
                throw new InvalidOperationException(
                    $"[FreeGuyWebBuildPipeline] Brotli core payload ({totalCoreBytes} bytes) exceeds 30 MB budget ({MaxBrotliCoreBytes} bytes)!");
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
