"""Keeps the GPS simulator running all the time, next to the API (for demos and deployment).

Start it in the background before uvicorn, e.g. as the Start Command on Render:

    alembic upgrade head && (python run_simulator.py &) && uvicorn main:app --host 0.0.0.0 --port $PORT

It only runs when SIM_EMAIL and SIM_PASSWORD are set (use a dedicated admin account, and set
them as environment variables, never in the code). Without them it exits at once and does nothing.

simulate_gps.py stops when the login token expires (60 minutes) or the API is not reachable
yet, so this wrapper restarts it: after a failure it waits and tries again, and it restarts it
on a timer before the token runs out.

Optional settings: SIM_API (default http://127.0.0.1:$PORT), SIM_SPEEDUP (default 25),
SIM_INTERVAL seconds between pings (default 2), SIM_RESTART_MINUTES (default 50).
"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    email = os.getenv("SIM_EMAIL")
    password = os.getenv("SIM_PASSWORD")
    if not email or not password:
        print("run_simulator: SIM_EMAIL / SIM_PASSWORD not set, the GPS simulator is off.")
        return
    api = os.getenv("SIM_API") or f"http://127.0.0.1:{os.getenv('PORT', '8000')}"
    cmd = [
        sys.executable, os.path.join(HERE, "simulate_gps.py"),
        "--api", api, "--email", email, "--password", password,
        "--interval", os.getenv("SIM_INTERVAL", "2"),
        "--speedup", os.getenv("SIM_SPEEDUP", "25"),
    ]
    restart_after = float(os.getenv("SIM_RESTART_MINUTES", "50")) * 60
    retry_wait = float(os.getenv("SIM_RETRY_SECONDS", "20"))
    print(f"run_simulator: keeping the GPS simulator running against {api}")
    while True:
        try:
            subprocess.run(cmd, timeout=restart_after)
            print("run_simulator: the simulator stopped; starting it again.")
        except subprocess.TimeoutExpired:
            print("run_simulator: restarting the simulator to refresh its login.")
            continue
        except Exception as e:  # never let this loop die
            print(f"run_simulator: could not start the simulator ({e}).")
        time.sleep(retry_wait)


if __name__ == "__main__":
    main()
