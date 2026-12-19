import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import DIMS, box, reset_collection  # noqa: E402


def test_dims_match_spec():
    assert DIMS["standard"]["eye"] == 1.15
    assert DIMS["recliner"]["eye_upright"] == 1.12
    assert DIMS["recliner"]["back_deg"] == (100, 150)
    assert DIMS["recliner"]["footrest_reach"] == 0.5


def test_reset_collection_idempotent():
    for _ in range(2):
        coll = reset_collection("COL_Test")
        box("SM_TestBox", (1, 1, 1), (0, 0, 0), coll)
    objs = [o for o in bpy.data.objects if o.name.startswith("SM_TestBox")]
    meshes = [m for m in bpy.data.meshes if m.name.startswith("SM_TestBox")]
    assert [o.name for o in objs] == ["SM_TestBox"], [o.name for o in objs]
    assert [m.name for m in meshes] == ["SM_TestBox"], [m.name for m in meshes]


harness.run(globals())
