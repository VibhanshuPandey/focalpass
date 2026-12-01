"""Seat inspector geometry: pure Python over the layout export (no Blender), so it is unit-testable
anywhere. Engine axes: x right, y up, z = distance from the screen; the screen's centre line is x = 0,
its centre at z = 0, curved toward the audience with the venue's curveRadius.

Checks and pass marks are the spec's ("Seat inspector checks", docs/superpowers/specs/
2026-11-27-seat-hall-kit-design.md):
  C-value >= 60 mm (good >= 90 mm), head top 0.12 m above the eye of the person in front, every seat in
  front occupied by an upright person (worst case) for upright and reclined viewers;
  vertical angle to the picture top <= 35 deg; horizontal angle flagged < 30 (too far) and > 60 (too
  close); off-centre angle flagged > 30; footrest walkway >= 0.30 m.
"""
import math

HEAD_TOP = 0.12          # head top above the eye of the person in front, metres
HEAD_HALF = 0.2          # a head blocks the sightline when its centre is within this of the line (plan view)
C_PASS, C_GOOD = 60.0, 90.0
VERTICAL_MAX = 35.0
HORIZONTAL_FAR, HORIZONTAL_CLOSE = 30.0, 60.0
OFF_CENTRE_MAX = 30.0
WALKWAY_MIN = 0.30
FORMATS = ("scope", "flat")
# camera_check.py rig limits (m/s, m/s^2), reported as information for the fly-in (owner 2026-12-01:
# the site flight is a fast UI transition; only clearance is a pass/fail check).
RIGS = {"tripod": (0.05, 0.2), "dolly": (1.5, 1.0), "crane": (2.5, 1.5),
        "cablecam": (8.0, 3.0), "drone": (15.0, 6.0), "handheld": (1.5, 2.5)}


def _plan(p):
    return p[0], p[2]


def c_value(eye, front_eye, target):
    """C-value in mm: height of the eye -> target sightline above the head top of the person in front,
    measured at that head's horizontal distance from the target."""
    d_eye = math.hypot(eye[0] - target[0], eye[2] - target[2])
    d_head = math.hypot(front_eye[0] - target[0], front_eye[2] - target[2])
    line = target[1] + (eye[1] - target[1]) * d_head / d_eye
    return (line - (front_eye[1] + HEAD_TOP)) * 1000.0


def _picture(screen, fmt):
    f = screen["formats"][fmt]
    return f["bottom"], f["top"], f["width"]


def _edge(screen, half_width):
    """Picture edge on the curved screen (positive x side)."""
    r = screen["curveRadius"]
    t = half_width / r
    return r * math.sin(t), r * (1 - math.cos(t))


def vertical_angle(eye, screen, fmt="scope"):
    """Degrees from the horizontal up to the picture's top edge at the screen centre."""
    _, top, _ = _picture(screen, fmt)
    return math.degrees(math.atan2(top - eye[1], math.hypot(eye[0], eye[2])))


def horizontal_angle(eye, screen, fmt="scope"):
    """Degrees of view the picture width fills (plan view)."""
    _, _, w = _picture(screen, fmt)
    ex, ez = _edge(screen, w / 2)
    a = (-ex - eye[0], ez - eye[2])
    b = (ex - eye[0], ez - eye[2])
    cos = (a[0] * b[0] + a[1] * b[1]) / (math.hypot(*a) * math.hypot(*b))
    return math.degrees(math.acos(max(-1.0, min(1.0, cos))))


def off_centre(eye):
    """Degrees between the eye -> screen-centre line and the screen normal (plan view)."""
    return math.degrees(math.atan2(abs(eye[0]), abs(eye[2])))


def _facing(seat):
    r = seat["rotationY"]
    return math.sin(r), math.cos(r)


def footrest_walkway(seat, seat_in_front, kit, edge):
    """Clear walkway (m) in front of a reclined seat's extended footrest: to the platform's front edge
    (`edge` m ahead of the seat origin) and to the reclined back of the seat in front, if any.
    kit: tip_reach = footrest tip ahead of the seat origin, back_reach = reclined back behind it."""
    gaps = [edge - kit["tip_reach"]]
    if seat_in_front is not None:
        fx, fz = _facing(seat)
        dx = seat_in_front["position"][0] - seat["position"][0]
        dz = seat_in_front["position"][2] - seat["position"][2]
        gaps.append(dx * fx + dz * fz - kit["tip_reach"] - kit["back_reach"])
    return min(gaps)


def _heads_in_front(lay, seat, eye, target):
    """Seats whose (upright) heads stand near the eye -> target sightline, between the two."""
    ex, ez = _plan(eye)
    tx, tz = target[0], target[2]
    lx, lz = tx - ex, tz - ez
    ll = lx * lx + lz * lz
    out = []
    for s in lay["seats"]:
        if s["id"] == seat["id"]:
            continue
        hx, hz = _plan(s["eye"])
        u = ((hx - ex) * lx + (hz - ez) * lz) / ll
        if not 0.02 < u < 0.98:
            continue
        px, pz = ex + u * lx, ez + u * lz
        if math.hypot(hx - px, hz - pz) <= HEAD_HALF:
            out.append(s)
    return out


def inspect_seat(lay, seat_id, recline=0):
    """Geometric values for one pose: recline 0 upright, 1 reclined (recliners only, else None)."""
    seat = next(s for s in lay["seats"] if s["id"] == seat_id)
    if recline and "eyeReclined" not in seat:
        return None
    eye = seat["eyeReclined"] if recline else seat["eye"]
    screen = lay["screen"]
    c, c_front = {}, {}
    for fmt in FORMATS:
        bottom, _, _ = _picture(screen, fmt)
        target = (0.0, bottom, 0.0)
        worst = None
        for s in _heads_in_front(lay, seat, eye, target):
            v = c_value(eye, s["eye"], target)
            if worst is None or v < worst[0]:
                worst = (v, s["id"])
        c[fmt] = None if worst is None else round(worst[0], 1)
        c_front[fmt] = None if worst is None else worst[1]
    return {
        "eye": eye,
        "c_value_mm": c,
        "c_front": c_front,
        "vertical_deg": {f: round(vertical_angle(eye, screen, f), 2) for f in FORMATS},
        "horizontal_deg": {f: round(horizontal_angle(eye, screen, f), 2) for f in FORMATS},
        "off_centre_deg": round(off_centre(eye), 2),
    }


def _band_edge(lay, seat):
    band = next((b for b in lay["hall"]["bands"] if b["tierId"] == seat["tierId"] and b["row"] == seat["row"]), None)
    if band is None:
        return None
    rad = math.hypot(seat["position"][0], seat["position"][2] - band["centreZ"])
    return rad - band["inner"]


def _seat_in_front(lay, seat):
    rows = []
    for s in lay["seats"]:
        if s["tierId"] == seat["tierId"] and s["row"] not in rows:
            rows.append(s["row"])
    i = rows.index(seat["row"])
    if i == 0:
        return None
    cand = [s for s in lay["seats"] if s["tierId"] == seat["tierId"] and s["row"] == rows[i - 1]]
    return min(cand, key=lambda s: math.hypot(s["position"][0] - seat["position"][0], s["position"][2] - seat["position"][2]))


def seat_report(lay, seat_id, kit):
    """Every geometric spec check for one seat; Blender checks (clearance, camera path, lighting) are
    added by inspect.py. Scores read the upright pose, Scope format."""
    seat = next(s for s in lay["seats"] if s["id"] == seat_id)
    up = inspect_seat(lay, seat_id, 0)
    rec = inspect_seat(lay, seat_id, 1)
    flags = []
    c_up, c_rec = up["c_value_mm"]["scope"], rec["c_value_mm"]["scope"] if rec else None
    c_pass = c_up is None or c_up >= C_PASS
    c_rec_pass = c_rec is None or c_rec >= C_PASS
    if not c_pass:
        flags.append("low sightline")
    if rec and not c_rec_pass:
        flags.append("low sightline reclined")
    v = up["vertical_deg"]["scope"]
    if v > VERTICAL_MAX:
        flags.append("steep")
    h = up["horizontal_deg"]["scope"]
    h_flag = "too close" if h > HORIZONTAL_CLOSE else "too far" if h < HORIZONTAL_FAR else None
    if h_flag:
        flags.append(h_flag)
    o = up["off_centre_deg"]
    if o > OFF_CENTRE_MAX:
        flags.append("off centre")
    walk = None
    if seat["seatType"] == "recliner":
        edge = _band_edge(lay, seat)
        walk = round(footrest_walkway(seat, _seat_in_front(lay, seat), kit, edge if edge is not None else 1e9), 3)
        if walk < 0:
            flags.append("footrest clash")          # the footrest reaches over the reclined seat in front
        elif walk < WALKWAY_MIN:
            flags.append("tight footrest walkway")
    return {
        "seat": seat_id,
        "venue": lay["venue"],
        "row": seat["row"],
        "number": seat["number"],
        "category": seat["category"],
        "seatType": seat["seatType"],
        "kind": "wheelchair" if seat.get("access") == "wheelchair" else "seat",
        "upright": up,
        "reclined": rec,
        "score_input": "upright",
        "checks": {
            "c_value": {"value": c_up, "reclined": c_rec, "pass": c_pass and c_rec_pass, "good": c_up is None or c_up >= C_GOOD},
            "vertical_angle": {"value": v, "pass": v <= VERTICAL_MAX},
            "horizontal_angle": {"value": h, "flag": h_flag, "pass": h_flag is None},
            "off_centre": {"value": o, "pass": o <= OFF_CENTRE_MAX},
            "footrest_walkway": {"value": walk, "pass": walk is None or walk >= WALKWAY_MIN},
        },
        "flags": flags,
    }


def path_motion(samples, fps):
    """camera_check.py's speed / acceleration / zoom maths over exported fly-in samples."""
    pos = [s["position"] for s in samples]
    dt = 1.0 / fps
    vel = [[(b[i] - a[i]) / dt for i in range(3)] for a, b in zip(pos, pos[1:])]
    speed = [math.sqrt(sum(c * c for c in v)) for v in vel]
    acc = [math.sqrt(sum((b[i] - a[i]) ** 2 for i in range(3))) / dt for a, b in zip(vel, vel[1:])]
    zoom = any(abs(b["fov"] - a["fov"]) > 1e-4 for a, b in zip(samples, samples[1:]))
    vmax, amax = max(speed, default=0.0), max(acc, default=0.0)
    within = [k for k, (lv, la) in sorted(RIGS.items(), key=lambda kv: kv[1]) if vmax <= lv and amax <= la]
    return {"max_speed": vmax, "max_accel": amax, "zoom": zoom, "within_rig": within[0] if within else None}
