"""
Structured Inter-Persona Dialogue Generator (`converse.py`) for Free Guy 2.
Generates context-aware dialogue turns between two personas meeting on the 3D Na Hang map
and records the exchange into both personas' `AssociativeMemory`.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from ..memory.associative import AssociativeMemory
from ..models import (
    DialogueTurn,
    EnvironmentState3D,
    MemoryNodeType,
    PersonaState,
    RetrievalResult,
)
from .llm_client import StructuredLLMClient


async def generate_dialogue_turn(
    speaker: PersonaState,
    listener: PersonaState,
    speaker_retrieval: RetrievalResult,
    speaker_memory: AssociativeMemory,
    listener_memory: AssociativeMemory,
    llm_client: Optional[StructuredLLMClient] = None,
    env_state: Optional[EnvironmentState3D] = None,
    environment: Optional[EnvironmentState3D] = None,
    turn_index: int = 0,
    now: Optional[datetime] = None,
) -> DialogueTurn:
    client = llm_client or StructuredLLMClient()
    active_env = environment or env_state
    lm_name = speaker.current_landmark_name or speaker.current_landmark_id
    wx_str = active_env.weather.value if active_env else "shiny"

    def _fallback_turn() -> DialogueTurn:
        topic = (
            speaker_retrieval.retrieved_nodes[0].description
            if speaker_retrieval.retrieved_nodes
            else speaker.current_action
        )
        if turn_index == 0:
            utterance = (
                f"Chào {listener.identity.name}! The {wx_str} atmosphere at {lm_name} is remarkable today — "
                f"I was just thinking about '{topic}' while {speaker.current_action.lower()}."
            )
        else:
            utterance = (
                f"Rất vui gặp bạn, {listener.identity.name}! Let's share stories by {lm_name} "
                f"after we finish {speaker.current_action.lower()}."
            )
        return DialogueTurn(
            speaker_id=speaker.identity.persona_id,
            speaker_name=speaker.identity.name,
            listener_id=listener.identity.persona_id,
            listener_name=listener.identity.name,
            utterance=utterance,
            emotion="friendly",
            thought=f"Share update with {listener.identity.name} at {lm_name}.",
            landmark_id=speaker.current_landmark_id,
            weather_context=wx_str,
        )

    turn = await client.complete_structured(
        system_prompt="Generate a single natural dialogue turn in JSON matching DialogueTurn.",
        user_prompt=(
            f"Speaker: {speaker.identity.name} ({speaker.identity.occupation}) at {lm_name}\n"
            f"Listener: {listener.identity.name} ({listener.identity.occupation})\n"
            f"Weather: {wx_str}\n"
            f"Speaker action: {speaker.current_action}"
        ),
        response_model=DialogueTurn,
        fallback_factory=_fallback_turn,
    )

    chat_desc = f"{speaker.identity.name} chatted with {listener.identity.name} at {lm_name}: \"{turn.utterance}\""
    for mem in (speaker_memory, listener_memory):
        mem.add_memory(
            node_type=MemoryNodeType.CHAT,
            subject=speaker.identity.name,
            predicate="chatted with",
            obj=listener.identity.name,
            description=chat_desc,
            poignancy=7.2,
            keywords=[
                speaker.identity.persona_id,
                listener.identity.persona_id,
                speaker.current_landmark_id,
                "dialogue",
            ],
            landmark_id=speaker.current_landmark_id,
            x=speaker.current_x,
            y=speaker.current_y,
            z=speaker.current_z,
            created_at=now,
        )

    return turn
