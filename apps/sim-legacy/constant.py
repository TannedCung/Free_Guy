import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# OpenAI API key — validated lazily when OpenAIProvider executes a request
# so importing simulation modules in tests, CI, or web workers never crashes.
openai_api_key = os.environ.get("OPENAI_API_KEY", "")

# Put your name
key_owner = os.environ.get("KEY_OWNER", "unknown")

_DEFAULT_ASSETS = str(Path(__file__).resolve().parents[1] / "api" / "static_dirs" / "assets")
maze_assets_loc = os.environ.get("MAZE_ASSETS_LOC", _DEFAULT_ASSETS)
env_matrix = f"{maze_assets_loc}/the_ville/matrix"
env_visuals = f"{maze_assets_loc}/the_ville/visuals"

collision_block_id = "32125"

# Verbose
debug = os.environ.get("DEBUG", "false").lower() == "true"
