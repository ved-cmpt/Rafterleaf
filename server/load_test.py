"""A small check of a running API: 100 reads, 10 at a time, then one full review.

python load_test.py http://127.0.0.1:8020
It stays under the normal request limit for one visitor, so the limits can stay on.
"""

import os
import platform
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from itertools import cycle, islice

import httpx

READS = (
    "/orders",
    "/orders/WO-1042",
    "/evidence/PO-318@v1:Deliveries:8",
    "/documents/search?q=follow-up",
    "/reports/weekly",
)


def main(base: str) -> None:
    with httpx.Client(base_url=base + "/api/v1", timeout=15) as http:
        started = http.post("/demo/sessions").raise_for_status().json()
        http.headers["Authorization"] = f"Bearer {started['token']}"

        def read(path: str) -> float:
            before = time.perf_counter()
            http.get(path).raise_for_status()
            return (time.perf_counter() - before) * 1000

        before = time.perf_counter()
        with ThreadPoolExecutor(10) as pool:
            times = sorted(pool.map(read, islice(cycle(READS), 100)))
        total = time.perf_counter() - before

        order = {"orderId": "WO-1042"}
        path = "/follow-ups/WO-1042"
        http.post("/follow-ups", json=order).raise_for_status()
        http.patch(path, json={"expectedEdit": 1, "equipmentTag": "P-204"}).raise_for_status()
        http.post(f"{path}/submit", json={"expectedEdit": 2}).raise_for_status()
        http.put("/session/persona", json={"personId": "cy-jo"}).raise_for_status()
        done = http.post(f"{path}/decision", json={"version": 1, "outcome": "approved"})
        state = done.raise_for_status().json()["state"]

    print(f"{platform.system()} {platform.machine()}, {os.cpu_count()} logical processors")
    print(f"{len(times)} reads, 10 at a time, 0 failed, {total:.2f} s in total")
    print(f"median {statistics.median(times):.0f} ms, 95th {times[94]:.0f} ms, slowest {times[-1]:.0f} ms")
    print(f"review flow: {state}")


if __name__ == "__main__":
    main(sys.argv[1].rstrip("/"))
