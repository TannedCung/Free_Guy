using FreeGuy.World;
using NUnit.Framework;
using UnityEngine;

namespace FreeGuy.Tests.EditMode
{
    public sealed class GeoProjectionTests
    {
        [Test]
        public void LatLon_UnityXZ_And_ReverieTile_RoundTrip_AreAccurate()
        {
            GeoProjector proj = GeoProjector.CreateDefaultNaHang();

            double sampleLat = 22.36245;
            double sampleLon = 105.39915;
            Vector2 unityXZ = proj.LatLonToUnityXZ(sampleLat, sampleLon);
            proj.UnityXZToLatLon(unityXZ.x, unityXZ.y, out double roundLat, out double roundLon);

            Assert.That(roundLat, Is.EqualTo(sampleLat).Within(1e-5));
            Assert.That(roundLon, Is.EqualTo(sampleLon).Within(1e-5));

            // North (+Z) maps toward tileY = 0; South (-Z) maps toward tileY = 99
            Vector2Int northTile = proj.UnityXZToReverieTile(0f, 520f);
            Vector2Int southTile = proj.UnityXZToReverieTile(0f, -520f);
            Assert.Less(northTile.y, southTile.y);

            Vector2 backNorth = proj.ReverieTileToUnityXZ(northTile.x, northTile.y);
            Assert.Greater(backNorth.y, 480f);
        }

        [Test]
        public void ThreeRhToUnityLh_MirrorsSouthZToNorthZ_And_PreservesEastX()
        {
            Vector2 lh = GeoProjector.ThreeRhToUnityLhXZ(245.0f, 118.0f);
            Assert.That(lh.x, Is.EqualTo(245.0f).Within(1e-4f));
            Assert.That(lh.y, Is.EqualTo(-118.0f).Within(1e-4f));

            // Three.js +pi/2 (+X East) remains +pi/2 (+X East) in left-handed Unity
            float eastYaw = GeoProjector.ThreeRhYawToUnityLhYaw(Mathf.PI * 0.5f);
            Assert.That(eastYaw, Is.EqualTo(Mathf.PI * 0.5f).Within(1e-4f));

            // Three.js pi (North, -Z3) becomes 0 rad (+Z North) in left-handed Unity
            float northYaw = GeoProjector.ThreeRhYawToUnityLhYaw(Mathf.PI);
            Assert.That(Mathf.Abs(northYaw), Is.LessThan(1e-4f));
        }
    }
}
