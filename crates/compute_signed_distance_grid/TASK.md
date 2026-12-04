# Port `tools.gis_to_unity.compile_region.compute_signed_distance_grid` to Rust

You're in a Rust crate fast-anything generated for this: `/home/tannedcung/side_proj/Free_Guy/.fast/ports/tools.gis_to_unity.compile_region.compute_signed_distance_grid`.
Write `compute_signed_distance_grid` in `src/lib.rs` so it behaves **exactly** like the Python below, and runs fast.
Only edit files in this folder. Don't touch the Python project.

## The original (tools/gis_to_unity/compile_region.py:276)

```python
def compute_signed_distance_grid(
    mask: np.typing.NDArray[np.uint8], step_x: float, step_z: float
) -> np.typing.NDArray[np.float32]:
    """Chamfer 5-7 Euclidean signed distance transform (+ inside mask, - outside mask) in meters."""
    gh, gw = mask.shape
    inf = 1e6
    d_in = np.where(mask > 0, inf, 0.0).astype(np.float32)
    d_out = np.where(mask > 0, 0.0, inf).astype(np.float32)
    diag = math.hypot(step_x, step_z)

    def _sweep(d: np.ndarray) -> None:
        for j in range(gh):
            for i in range(gw):
                v = float(d[j, i])
                if i > 0:
                    v = min(v, float(d[j, i - 1]) + step_x)
                if j > 0:
                    v = min(v, float(d[j - 1, i]) + step_z)
                if i > 0 and j > 0:
                    v = min(v, float(d[j - 1, i - 1]) + diag)
                if i < gw - 1 and j > 0:
                    v = min(v, float(d[j - 1, i + 1]) + diag)
                d[j, i] = v
        for j in range(gh - 1, -1, -1):
            for i in range(gw - 1, -1, -1):
                v = float(d[j, i])
                if i < gw - 1:
                    v = min(v, float(d[j, i + 1]) + step_x)
                if j < gh - 1:
                    v = min(v, float(d[j + 1, i]) + step_z)
                if i < gw - 1 and j < gh - 1:
                    v = min(v, float(d[j + 1, i + 1]) + diag)
                if i > 0 and j < gh - 1:
                    v = min(v, float(d[j + 1, i - 1]) + diag)
                d[j, i] = v

    _sweep(d_in)
    _sweep(d_out)
    half_step = 0.25 * (step_x + step_z)
    return np.where(mask > 0, d_in - half_step, -(d_out - half_step)).astype(np.float32)
```

## Real calls

fast-anything recorded 3 real calls (out of 3 while the app ran). A few:

```
compute_signed_distance_grid(array(shape=(257, 257), dtype=uint8), 5.625, 4.375)  ->  array(shape=(257, 257), dtype=float32)
compute_signed_distance_grid(array(shape=(257, 257), dtype=uint8), 5.625, 4.375)  ->  array(shape=(257, 257), dtype=float32)
compute_signed_distance_grid(array(shape=(257, 257), dtype=uint8), 5.625, 4.375)  ->  array(shape=(257, 257), dtype=float32)
```

## Rules

- Same result for every input, edge cases included: empty input, zero, negatives, NaN and infinity, non-ASCII text, very long input. verify tests these too.
- Python `str` indexes by Unicode code point: use `.chars()` (or bytes only after checking `is_ascii()`).
- Python ints don't overflow. `i64` is fine unless the recorded values are bigger.
- Float results are compared with a relative tolerance of 1e-9. Keep the same order of operations.
- Where Python raises, raise too (`PyValueError::new_err(...)`, `PyKeyError`, ...).
- Make it fast: no needless allocation or cloning, borrow inputs, `with_capacity`, fast paths for common cases.
- std only, unless a crate clearly pays off. Keep the function and module names as they are.
- Note: already uses np, less to gain.
- Note: NDArray parameters arrive as `numpy::PyReadonlyArrayDyn` (`.as_array()` gives an ndarray view, `.as_slice()` a slice when contiguous); return arrays as `Py<numpy::PyArrayDyn<T>>`, e.g. `numpy::ndarray::Array::from(vec).into_dyn().into_pyarray(py).unbind()` with `use numpy::IntoPyArray`. verify compares shape, dtype and values.

## Check

Run `cargo check` here. Then fast-anything builds the crate in release mode and replays all 3 recorded calls against it
(`fast-anything verify tools.gis_to_unity.compile_region.compute_signed_distance_grid`).
