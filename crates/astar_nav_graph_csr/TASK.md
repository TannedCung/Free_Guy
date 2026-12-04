# Port `backend.persona.spatial_world.astar_nav_graph_csr` to Rust

You're in a Rust crate fast-anything generated for this: `/home/tannedcung/side_proj/Free_Guy/.fast/ports/backend.persona.spatial_world.astar_nav_graph_csr`.
Write `astar_nav_graph_csr` in `src/lib.rs` so it behaves **exactly** like the Python below, and runs fast.
Only edit files in this folder. Don't touch the Python project.

## The original (backend/persona/spatial_world.py:229)

```python
def astar_nav_graph_csr(
    start_x: float,
    start_z: float,
    goal_idx: int,
    node_xz: np.typing.NDArray[np.float64],
    csr_offsets: np.typing.NDArray[np.int32],
    csr_neighbors: np.typing.NDArray[np.int32],
    csr_weights: np.typing.NDArray[np.float64],
) -> List[int]:
    """
    Pure numeric nearest-node + A* search over a compact CSR 3D navigation graph.
    Returns ordered node indices from nearest start node to `goal_idx`, or `[]` if unreachable.
    """
    if node_xz.ndim != 2 or node_xz.shape[1] < 2:
        return []
    n = int(node_xz.shape[0])
    if n == 0 or goal_idx < 0 or goal_idx >= n:
        return []
    if csr_offsets.ndim != 1 or int(csr_offsets.shape[0]) < n + 1:
        return []
    if csr_neighbors.ndim != 1 or csr_weights.ndim != 1:
        return []
    max_e = min(int(csr_neighbors.shape[0]), int(csr_weights.shape[0]))

    best_idx = 0
    best_d = float("inf")
    for i in range(n):
        d = math.hypot(float(node_xz[i, 0]) - start_x, float(node_xz[i, 1]) - start_z)
        if d < best_d:
            best_d = d
            best_idx = i

    if best_idx == goal_idx:
        return [goal_idx]

    gx = float(node_xz[goal_idx, 0])
    gz = float(node_xz[goal_idx, 1])
    inf = float("inf")
    g_score = [inf] * n
    came_from = [-1] * n
    g_score[best_idx] = 0.0
    open_heap: List[Tuple[float, int]] = [(0.0, best_idx)]
    found = False

    while open_heap:
        _, curr = heapq.heappop(open_heap)
        if curr == goal_idx:
            found = True
            break
        curr_g = g_score[curr]
        start_e = int(csr_offsets[curr])
        end_e = int(csr_offsets[curr + 1])
        if start_e < 0 or end_e < start_e or end_e > max_e:
            continue
        for e in range(start_e, end_e):
            nxt = int(csr_neighbors[e])
            if nxt < 0 or nxt >= n:
                continue
            tentative_g = curr_g + float(csr_weights[e])
            if tentative_g < g_score[nxt]:
                came_from[nxt] = curr
                g_score[nxt] = tentative_g
                h = math.hypot(float(node_xz[nxt, 0]) - gx, float(node_xz[nxt, 1]) - gz)
                heapq.heappush(open_heap, (tentative_g + h, nxt))

    if not found:
        return []

    path: List[int] = []
    curr_trace = goal_idx
    while curr_trace != -1:
        path.append(curr_trace)
        curr_trace = came_from[curr_trace]
    path.reverse()
    return path
```

## Real calls

fast-anything recorded 500 real calls (out of 600 while the app ran). A few:

```
astar_nav_graph_csr(751.93, -527.23, 521, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11, …  ->  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, …
astar_nav_graph_csr(514.22, -570.16, 535, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11, …  ->  [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27…
astar_nav_graph_csr(464.4, -299.71, 549, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11, 1…  ->  [26, 27, 28, 29, 30, 31, 100, 101, 102, 103, 104, 105, 106,…
astar_nav_graph_csr(-622.8, -346.04, 521, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11, …  ->  [303, 302, 301, 300, 299, 91, 90, 89, 88, 87, 86, 85, 84, 8…
astar_nav_graph_csr(-21.85, -462.64, 535, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11, …  ->  [52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66…
astar_nav_graph_csr(-289.02, -385.79, 549, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11,…  ->  [65, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 199,…
astar_nav_graph_csr(-532.02, -484.07, 521, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11,…  ->  [78, 77, 76, 75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64…
astar_nav_graph_csr(-676.25, -373.67, 535, array(shape=(563, 2), dtype=float64), array([0, 1, 3, 5, 7, 9, 11,…  ->  [91, 90, 89, 88, 87, 86, 536, 535]
```

## Rules

- Same result for every input, edge cases included: empty input, zero, negatives, NaN and infinity, non-ASCII text, very long input. verify tests these too.
- Python `str` indexes by Unicode code point: use `.chars()` (or bytes only after checking `is_ascii()`).
- Python ints don't overflow. `i64` is fine unless the recorded values are bigger.
- Float results are compared with a relative tolerance of 1e-9. Keep the same order of operations.
- Where Python raises, raise too (`PyValueError::new_err(...)`, `PyKeyError`, ...).
- Make it fast: no needless allocation or cloning, borrow inputs, `with_capacity`, fast paths for common cases.
- std only, unless a crate clearly pays off. Keep the function and module names as they are.
- Note: NDArray parameters arrive as `numpy::PyReadonlyArrayDyn` (`.as_array()` gives an ndarray view, `.as_slice()` a slice when contiguous); return arrays as `Py<numpy::PyArrayDyn<T>>`, e.g. `numpy::ndarray::Array::from(vec).into_dyn().into_pyarray(py).unbind()` with `use numpy::IntoPyArray`. verify compares shape, dtype and values.

## Check

Run `cargo check` here. Then fast-anything builds the crate in release mode and replays all 500 recorded calls against it
(`fast-anything verify backend.persona.spatial_world.astar_nav_graph_csr`).
