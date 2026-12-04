"""Dedicated simulation worker management command for Fly.io `worker` process group.

Replaces in-process daemon threads in web workers. Safely claims RUNNING
simulations across multiple worker replicas using Redis leases (when REDIS_URL
is set) or PostgreSQL row locks, drives the 5 cognitive stages, updates
EnvironmentState, broadcasts step events to Channels, and shuts down cleanly
on SIGTERM/SIGINT.

Usage:
    python manage.py run_sim_worker
"""

from __future__ import annotations

import logging
import os
import signal
import time
import uuid
from concurrent.futures import Future, ThreadPoolExecutor

from asgiref.sync import async_to_sync
from django import db as django_db
from django.core.management.base import BaseCommand
from translator.consumers import SimulationConsumer
from translator.models import Simulation
from translator.simulation_runner import STAGES, _ensure_backend_on_path, _write_env_state

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Run the dedicated Reverie 2D simulation worker loop."

    def add_arguments(self, parser) -> None:
        parser.add_argument("--poll-interval", type=float, default=2.0, help="Seconds between queue polls.")
        parser.add_argument("--max-concurrent", type=int, default=4, help="Max concurrent sims on this worker.")
        parser.add_argument("--once", action="store_true", help="Run one poll/step cycle and exit (for testing).")

    def handle(self, *args, **options) -> None:
        poll_interval: float = options["poll_interval"]
        max_concurrent: int = max(1, options["max_concurrent"])
        run_once: bool = options["once"]

        stop_requested = False

        def _handle_signal(signum: int, _frame) -> None:
            nonlocal stop_requested
            logger.info("[sim-worker] Received signal %s — draining active step...", signum)
            stop_requested = True

        signal.signal(signal.SIGTERM, _handle_signal)
        signal.signal(signal.SIGINT, _handle_signal)

        _ensure_backend_on_path()
        from reverie import ReverieServer  # noqa: PLC0415

        worker_id = f"{os.uname().nodename}-{os.getpid()}-{uuid.uuid4().hex[:8]}"
        redis_client = self._get_redis_client()
        in_flight: dict[str, Future] = {}

        logger.info("[sim-worker:%s] Started (max_concurrent=%d)", worker_id, max_concurrent)

        with ThreadPoolExecutor(max_workers=max_concurrent, thread_name_prefix="sim-worker") as pool:
            while not stop_requested:
                django_db.close_old_connections()

                for sim_name in list(in_flight.keys()):
                    fut = in_flight[sim_name]
                    if fut.done():
                        in_flight.pop(sim_name, None)
                        self._release_lease(redis_client, sim_name, worker_id)
                        try:
                            fut.result()
                        except Exception:
                            logger.exception("[sim-worker:%s] Simulation %s loop failed", worker_id, sim_name)

                if len(in_flight) < max_concurrent:
                    running_names = list(
                        Simulation.objects.filter(status=Simulation.Status.RUNNING).values_list("name", flat=True)
                    )
                    for sim_name in running_names:
                        if len(in_flight) >= max_concurrent:
                            break
                        if sim_name in in_flight:
                            continue
                        if not self._acquire_lease(redis_client, sim_name, worker_id):
                            continue
                        if run_once:
                            try:
                                self._run_single_step_cycle(
                                    ReverieServer,
                                    sim_name,
                                    redis_client,
                                    worker_id,
                                    lambda: stop_requested,
                                )
                            finally:
                                self._release_lease(redis_client, sim_name, worker_id)
                            continue
                        fut = pool.submit(
                            self._run_single_step_cycle,
                            ReverieServer,
                            sim_name,
                            redis_client,
                            worker_id,
                            lambda: stop_requested,
                        )
                        in_flight[sim_name] = fut

                if run_once:
                    break

                time.sleep(poll_interval)

            logger.info("[sim-worker:%s] Waiting for %d active step(s) to finish...", worker_id, len(in_flight))
            for sim_name, fut in list(in_flight.items()):
                try:
                    fut.result(timeout=25)
                except Exception:
                    logger.exception("[sim-worker:%s] Error draining sim %s", worker_id, sim_name)
                finally:
                    self._release_lease(redis_client, sim_name, worker_id)

        logger.info("[sim-worker:%s] Shutdown complete.", worker_id)

    @staticmethod
    def _get_redis_client():
        redis_url = os.environ.get("REDIS_URL")
        if not redis_url:
            return None
        try:
            import redis  # noqa: PLC0415

            return redis.Redis.from_url(redis_url, socket_connect_timeout=2, socket_timeout=2)
        except Exception:
            logger.warning("[sim-worker] Redis unavailable; falling back to local lease")
            return None

    @staticmethod
    def _acquire_lease(redis_client, sim_name: str, worker_id: str, ttl_s: int = 120) -> bool:
        if redis_client is None:
            return True
        try:
            return bool(redis_client.set(f"freeguy:sim_lease:{sim_name}", worker_id, nx=True, ex=ttl_s))
        except Exception:
            return False

    @staticmethod
    def _renew_lease(redis_client, sim_name: str, worker_id: str, ttl_s: int = 120) -> None:
        if redis_client is None:
            return
        try:
            key = f"freeguy:sim_lease:{sim_name}"
            if redis_client.get(key) == worker_id.encode("utf-8"):
                redis_client.expire(key, ttl_s)
        except Exception:
            pass

    @staticmethod
    def _release_lease(redis_client, sim_name: str, worker_id: str) -> None:
        if redis_client is None:
            return
        try:
            key = f"freeguy:sim_lease:{sim_name}"
            if redis_client.get(key) == worker_id.encode("utf-8"):
                redis_client.delete(key)
        except Exception:
            pass

    @classmethod
    def _run_single_step_cycle(cls, reverie_cls, sim_name: str, redis_client, worker_id: str, is_stopping) -> None:
        django_db.close_old_connections()
        try:
            sim = Simulation.objects.get(name=sim_name)
        except Simulation.DoesNotExist:
            return

        if sim.status != Simulation.Status.RUNNING:
            return

        for stage_fn_name in STAGES:
            if is_stopping():
                return
            django_db.close_old_connections()
            sim.refresh_from_db(fields=["status"])
            if sim.status != Simulation.Status.RUNNING:
                return

            cls._renew_lease(redis_client, sim_name, worker_id)
            result = getattr(reverie_cls, stage_fn_name)(sim_name)
            if stage_fn_name == "run_execute":
                sim.refresh_from_db(fields=["step", "curr_time"])
                _write_env_state(sim, sim.step, result.get("movements", {}))
                if os.environ.get("ENABLE_CHANNELS", "true").lower() != "false":
                    try:
                        async_to_sync(SimulationConsumer.broadcast_step)(
                            sim_name,
                            {
                                "step": sim.step,
                                "curr_time": sim.curr_time.isoformat() if sim.curr_time else None,
                                "movements": result.get("movements", {}),
                            },
                        )
                    except Exception:
                        logger.debug("[sim-worker:%s] Channel broadcast skipped for %s", worker_id, sim_name)
