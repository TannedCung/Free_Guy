"""
Helper for poignancy clamping used across perception and reflection.
"""


def ensure_event_poignancy(val: float) -> float:
    return max(1.0, min(10.0, round(float(val), 2)))
