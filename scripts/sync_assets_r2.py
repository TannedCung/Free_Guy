#!/usr/bin/env python3
"""Sync Free Guy heavy static assets to/from Cloudflare R2 (S3-compatible API).

Maps local asset trees cleanly into the CDN keyspace served via VITE_ASSET_BASE_URL:
  - apps/api/static_dirs/assets/<subpath>  <->  <prefix><subpath>
  - apps/web/public/ghibli-kit/<subpath>   <->  <prefix>ghibli-kit/<subpath>
  - apps/web/public/unity-build/<subpath>  <->  <prefix>unity-build/<subpath>

Sets immutable Cache-Control headers and Brotli Content-Encoding for compressed
Unity Web (.br / .unityweb) payloads.

Required env vars (unless --dry-run):
  R2_ENDPOINT_URL       (e.g. https://<account_id>.r2.cloudflarestorage.com)
  R2_BUCKET             (e.g. freeguy-assets)
  R2_ACCESS_KEY_ID
  R2_SECRET_ACCESS_KEY
"""

from __future__ import annotations

import argparse
import mimetypes
import os
import sys
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

ASSET_GROUPS: list[tuple[str, Path, str]] = [
    ("static_assets", REPO_ROOT / "apps" / "api" / "static_dirs" / "assets", ""),
    ("ghibli_kit", REPO_ROOT / "apps" / "web" / "public" / "ghibli-kit", "ghibli-kit/"),
    ("unity_build", REPO_ROOT / "apps" / "web" / "public" / "unity-build", "unity-build/"),
]

# Skip 2D maze matrix/CSV data that stays versioned inside the Django API container.
SKIP_SUBPATHS = ("the_ville/matrix/", "the_ville/agent_history_init_")


@dataclass(frozen=True)
class UploadSpec:
    local_path: Path
    key: str
    content_type: str
    content_encoding: str | None
    cache_control: str


def infer_headers(path: Path) -> tuple[str, str | None, str]:
    name = path.name.lower()
    if name.endswith(".wasm.br") or name.endswith(".wasm.unityweb"):
        return "application/wasm", "br", "public, max-age=31536000, immutable"
    if name.endswith(".js.br") or name.endswith(".js.unityweb") or name.endswith(".framework.js.br"):
        return "application/javascript", "br", "public, max-age=31536000, immutable"
    if name.endswith(".data.br") or name.endswith(".data.unityweb"):
        return "application/octet-stream", "br", "public, max-age=31536000, immutable"

    guessed, _ = mimetypes.guess_type(path.name)
    if name.endswith(".ogg"):
        guessed = "audio/ogg"
    elif name.endswith(".glb"):
        guessed = "model/gltf-binary"
    elif name.endswith(".wasm"):
        guessed = "application/wasm"

    content_type = guessed or "application/octet-stream"
    if name == "manifest.json" or name.endswith(".json"):
        cache_control = "public, max-age=300, stale-while-revalidate=86400"
    else:
        cache_control = "public, max-age=31536000, immutable"
    return content_type, None, cache_control


def iter_upload_specs(prefix: str = "") -> list[UploadSpec]:
    normalized_prefix = prefix.strip("/") + "/" if prefix.strip("/") else ""
    specs: list[UploadSpec] = []
    for _name, root, key_subprefix in ASSET_GROUPS:
        if not root.exists():
            continue
        for file_path in sorted(root.rglob("*")):
            if not file_path.is_file():
                continue
            rel = file_path.relative_to(root).as_posix()
            if key_subprefix == "" and any(rel.startswith(skip) for skip in SKIP_SUBPATHS):
                continue
            key = f"{normalized_prefix}{key_subprefix}{rel}"
            ctype, cenc, cctrl = infer_headers(file_path)
            specs.append(
                UploadSpec(
                    local_path=file_path,
                    key=key,
                    content_type=ctype,
                    content_encoding=cenc,
                    cache_control=cctrl,
                )
            )
    return specs


def _build_s3_client():
    import boto3

    endpoint = os.environ["R2_ENDPOINT_URL"]
    access_key = os.environ["R2_ACCESS_KEY_ID"]
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"]
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
    )


def cmd_upload(bucket: str, prefix: str, dry_run: bool) -> int:
    specs = iter_upload_specs(prefix)
    total_bytes = sum(s.local_path.stat().st_size for s in specs)
    print(f"Found {len(specs)} asset files ({total_bytes / (1024 * 1024):.2f} MiB)")
    if dry_run:
        for spec in specs[:25]:
            enc = f" enc={spec.content_encoding}" if spec.content_encoding else ""
            print(f"[DRY-RUN] PUT s3://{bucket}/{spec.key} ({spec.content_type}{enc})")
        if len(specs) > 25:
            print(f"... and {len(specs) - 25} more files")
        return 0

    client = _build_s3_client()
    for spec in specs:
        extra: dict[str, str] = {
            "ContentType": spec.content_type,
            "CacheControl": spec.cache_control,
        }
        if spec.content_encoding:
            extra["ContentEncoding"] = spec.content_encoding
        client.upload_file(str(spec.local_path), bucket, spec.key, ExtraArgs=extra)
    print(f"Uploaded {len(specs)} files to R2 bucket '{bucket}'.")
    return 0


def cmd_download(bucket: str, prefix: str, dry_run: bool) -> int:
    normalized_prefix = prefix.strip("/") + "/" if prefix.strip("/") else ""
    client = None if dry_run else _build_s3_client()
    if dry_run:
        print(f"[DRY-RUN] Would list and download prefix '{normalized_prefix}' from bucket '{bucket}'")
        return 0

    assert client is not None
    paginator = client.get_paginator("list_objects_v2")
    downloaded = 0
    for page in paginator.paginate(Bucket=bucket, Prefix=normalized_prefix):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            rel = key[len(normalized_prefix) :] if normalized_prefix and key.startswith(normalized_prefix) else key
            if rel.startswith("ghibli-kit/"):
                dest = REPO_ROOT / "apps" / "web" / "public" / rel
            elif rel.startswith("unity-build/"):
                dest = REPO_ROOT / "apps" / "web" / "public" / rel
            else:
                dest = REPO_ROOT / "apps" / "api" / "static_dirs" / "assets" / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            client.download_file(bucket, key, str(dest))
            downloaded += 1
    print(f"Downloaded {downloaded} files from R2 bucket '{bucket}'.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sync heavy static assets to/from Cloudflare R2.")
    parser.add_argument("action", choices=("upload", "download"))
    parser.add_argument("--bucket", default=os.environ.get("R2_BUCKET", "freeguy-assets"))
    parser.add_argument("--prefix", default="", help="Optional key prefix inside bucket")
    parser.add_argument("--dry-run", action="store_true", help="Print operations without network calls")
    args = parser.parse_args(argv)

    if not args.dry_run:
        missing = [
            k
            for k in ("R2_ENDPOINT_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
            if not os.environ.get(k)
        ]
        if missing:
            print(f"Missing required environment variables: {', '.join(missing)}", file=sys.stderr)
            return 2

    if args.action == "upload":
        return cmd_upload(args.bucket, args.prefix, args.dry_run)
    return cmd_download(args.bucket, args.prefix, args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
