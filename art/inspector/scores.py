"""Seat scores 0-100 from inspector reports (spec "Score formula"): C-value 40%, vertical angle 20%,
horizontal angle closeness to 45 deg 20%, off-centre angle 20%. Upright pose, Scope format. Part scores
are piecewise linear (plan 4, Task 4):
  C-value     0 at <= 0 mm, 60 at 60 mm, 100 at >= 120 mm (nobody in front: 100)
  vertical    100 at <= 25 deg, 0 at >= 45 deg
  horizontal  100 at 45 deg, 0 at <= 20 deg and >= 80 deg
  off-centre  100 at 0 deg, 0 at >= 40 deg
Ranks: equal scores share a rank (1, 1, 3), within the seat's category and across the venue."""
import hashlib
import json
import math
import os

WEIGHTS = {"c_value": 0.4, "vertical_angle": 0.2, "horizontal_angle": 0.2, "off_centre": 0.2}
FORMULA = ("C-value 40% (0 at <= 0 mm, 60 at 60 mm, 100 at >= 120 mm) + vertical angle 20% (100 at <= 25 deg, "
           "0 at >= 45 deg) + horizontal angle 20% (100 at 45 deg, 0 at <= 20 and >= 80 deg) + off-centre 20% "
           "(100 at 0 deg, 0 at >= 40 deg); upright, Scope, every seat in front occupied")


def _lerp(x, pts):
    """Piecewise-linear through (x, y) points, clamped at both ends."""
    if x <= pts[0][0]:
        return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


def part_c(mm):
    return 100.0 if mm is None else _lerp(mm, [(0, 0), (60, 60), (120, 100)])


def part_vertical(deg):
    return _lerp(deg, [(25, 100), (45, 0)])


def part_horizontal(deg):
    return _lerp(deg, [(20, 0), (45, 100), (80, 0)])


def part_off_centre(deg):
    return _lerp(deg, [(0, 100), (40, 0)])


def score(report):
    c = report["checks"]
    s = (WEIGHTS["c_value"] * part_c(c["c_value"]["value"])
         + WEIGHTS["vertical_angle"] * part_vertical(c["vertical_angle"]["value"])
         + WEIGHTS["horizontal_angle"] * part_horizontal(c["horizontal_angle"]["value"])
         + WEIGHTS["off_centre"] * part_off_centre(c["off_centre"]["value"]))
    return int(round(s))


def _ranks(scores):
    """Competition ranking: equal scores share a rank, the next rank skips."""
    order = sorted(scores.values(), reverse=True)
    return {k: 1 + order.index(v) for k, v in scores.items()}


def rank(reports):
    sc = {r["seat"]: score(r) for r in reports}
    venue = _ranks(sc)
    out = {}
    for cat in {r["category"] for r in reports}:
        ids = {r["seat"]: sc[r["seat"]] for r in reports if r["category"] == cat}
        for k, v in _ranks(ids).items():
            out[k] = {"score": sc[k], "rankInCategory": v, "rankInVenue": venue[k], "category": cat}
    for r in reports:
        out[r["seat"]]["flags"] = list(r.get("flags", []))
    return out


def _norm(v):
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, dict):
        return {k: _norm(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_norm(x) for x in v]
    return v


def canonical(obj):
    """Sorted keys, no spaces, integral floats as ints: the same text canonicalJson() makes in TS."""
    return json.dumps(_norm(obj), sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def venue_hash(venue_path):
    return hashlib.sha1(canonical(json.load(open(venue_path, encoding="utf-8"))).encode("utf-8")).hexdigest()


def _r4(v):
    """JavaScript Math.round(v * 1e4) / 1e4, so both sides print the same digits."""
    return math.floor(v * 1e4 + 0.5) / 1e4


def fingerprint(lay):
    """SHA-1 of the seat geometry and picture the scores are measured on (layoutHash() in scores.ts)."""
    seats = [{"id": s["id"], "category": s["category"], "seatType": s["seatType"], "access": s.get("access"),
              "position": [_r4(v) for v in s["position"]], "rotationY": _r4(s["rotationY"]),
              "eye": [_r4(v) for v in s["eye"]],
              "eyeReclined": [_r4(v) for v in s["eyeReclined"]] if s["seatType"] == "recliner" else None}
             for s in lay["seats"]]
    scr = lay["screen"]
    formats = {f: {k: _r4(scr["formats"][f][k]) for k in ("width", "height", "bottom")} for f in ("scope", "flat")}
    return hashlib.sha1(canonical({"seats": seats, "screen": {"curveRadius": _r4(scr["curveRadius"]), "formats": formats}})
                        .encode("utf-8")).hexdigest()


def write_scores(reports, venue_path, out_path=None, layout=None):
    venue = json.load(open(venue_path, encoding="utf-8"))
    seats = rank(reports)
    data = {"venue": venue["id"], "venueHash": venue_hash(venue_path),
            "layoutHash": fingerprint(layout) if layout else None, "formula": FORMULA,
            "seats": {k: seats[k] for k in sorted(seats)}}
    if out_path:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(data, fh, indent=1, ensure_ascii=False)
            fh.write("\n")
    return data
