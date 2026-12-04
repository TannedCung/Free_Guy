"""
Migration 0021: Seed `na_hang_ghibli` 3D Map in `translator.Map` so Django's
`/api/v1/maps/` and Simulation creation wizard natively list the Unity 6 / Three.js
Na Hang Hydroelectric Dam & Tày Valley 3D world alongside `the_ville`.
"""

from django.db import migrations


def seed_na_hang_ghibli(apps: object, schema_editor: object) -> None:
    Map = apps.get_model("translator", "Map")  # type: ignore[attr-defined]
    Map.objects.get_or_create(
        id="na_hang_ghibli",
        defaults={
            "name": "Na Hang Hydroelectric Dam & Tày Valley (3D)",
            "description": (
                "Studio Ghibli / Kazuo Oga 3D living diorama of Hồ Thủy Điện Tuyên Quang "
                "(Na Hang), featuring 21 landmarks, Sông Gâm valley, Tày stilt villages, "
                "and 10 highland fauna habitats."
            ),
            "preview_image_url": "",
            "maze_name": "na_hang_ghibli",
            "max_agents": 25,
            "is_active": True,
        },
    )


def reverse_seed(apps: object, schema_editor: object) -> None:
    Map = apps.get_model("translator", "Map")  # type: ignore[attr-defined]
    Map.objects.filter(id="na_hang_ghibli").delete()


class Migration(migrations.Migration):
    dependencies = [
        ("translator", "0020_add_game_obj_cleanup_and_step_cache"),
    ]

    operations = [
        migrations.RunPython(seed_na_hang_ghibli, reverse_seed),
    ]
